# Sentry Server-Side instanceof 문제 분석

## 문제 상황

Server Side에서 에러가 던져졌을 때 `instanceof` 연산자 결과가 달라지는 현상

- **Step 1** (`src/app/(service)/(private)/product/package/(list)/page.tsx:23`): `true`
- **Step 2** (`src/libs/sentry.ts:41`): `false`

Client Side에서는 정상 작동하며, `instanceof` 제외한 나머지 에러 인스턴스 정보(name, 커스텀 필드 등)는 모두 유지됨

## 관련 코드

### 1. page.tsx (Step 1 - instanceof: true)

```typescript
// src/app/(service)/(private)/product/package/(list)/page.tsx:22-25
try {
  await queryClient.fetchInfiniteQuery(...);
} catch (error: any) {
  console.log('Step 1', error instanceof ApiResponseError); // true
  Sentry.captureException(error);
}
```

### 2. sentry.ts (Step 2 - instanceof: false)

```typescript
// src/libs/sentry.ts:38-48
function isSkipSentry(hint: EventHint): boolean {
  const { originalException } = hint;

  console.log('Step 2', hint.originalException instanceof ApiResponseError); // false

  if (originalException instanceof ApiResponseError) {
    return originalException.response.status === 403;
  }

  return false;
}
```

### 3. ApiResponseError 클래스 정의

```typescript
// src/libs/Errors/ApiResponseError.ts
export default class ApiResponseError extends BaseError {
  readonly request: RequestInit | undefined;
  readonly response: InstanceType<typeof ResponseUtil>;

  constructor(request: RequestInit | undefined, response: InstanceType<typeof ResponseUtil>) {
    super(`${request?.method ?? 'GET'} ${response.status} ${response.url}`, {
      level: 'warning',
    });
    this.name = 'ApiResponseError';
    this.request = request;
    this.response = response;
  }
}
```

### 4. Sentry 설정

```typescript
// sentry.server.config.ts
import * as Sentry from '@sentry/nextjs';
import { beforeSend } from '@/libs/sentry';

Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  debug: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT === 'development',
  enabled: process.env.NEXT_PUBLIC_SENTRY_ENABLED === 'true',
  environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT,
  beforeSend,
});
```

## 추론된 원인 (출처 미확인)

Sentry SDK가 에러를 캡처하는 과정에서 내부적으로 직렬화/역직렬화를 수행하면서 프로토타입 체인이 손실된다는 가설

- JSON 직렬화 과정에서 클래스 인스턴스가 일반 객체로 변환
- 프로토타입 정보는 사라지지만 name, message, 커스텀 필드는 유지
- **주의: 이 설명에 대한 직접적인 공식 출처는 찾지 못함**

## 웹 검색 결과

### Sentry 공식 패턴
- `beforeSend` 콜백에서 `hint.originalException instanceof CustomError` 체크는 일반적인 패턴으로 사용됨
- 다른 언어(PHP, Java)에서도 `instanceof` 체크가 정상 작동하는 것으로 문서화됨

### Next.js 관련 이슈
- Next.js SSR 환경에서 Sentry가 서버 에러를 제대로 캡처하지 못하는 이슈 보고 다수
- 프로토타입 체인 손실에 대한 직접적인 언급은 없음

## 가능한 다른 원인들

### 1. Next.js 서버 컴포넌트의 모듈 중복 로드
- 서버에서 같은 클래스가 여러 컨텍스트에서 로드되어 다른 프로토타입을 참조
- Server Component와 Middleware/Edge Runtime이 별도의 번들로 분리될 수 있음

### 2. Next.js의 서버 번들링 이슈
- Server Actions/Components와 미들웨어가 다른 번들로 분리
- 클래스 정의가 중복되어 각각 다른 프로토타입 생성

### 3. Sentry SDK의 내부 처리
- beforeSend가 실행되는 시점과 컨텍스트가 다를 수 있음
- Sentry가 에러를 다른 프로세스나 스레드로 전달하는 과정에서 변환 발생 가능

## 임시 해결 방법

`instanceof` 대신 `name` 속성을 체크:

```typescript
function isApiResponseError(error: unknown): error is ApiResponseError {
  return (
    error instanceof Error &&
    error.name === 'ApiResponseError' &&
    'response' in error &&
    'request' in error
  );
}

function isSkipSentry(hint: EventHint): boolean {
  const { originalException } = hint;

  if (isApiResponseError(originalException)) {
    return originalException.response.status === 403;
  }

  return false;
}
```

또는 더 간단하게:

```typescript
function isSkipSentry(hint: EventHint): boolean {
  const { originalException } = hint;

  if (originalException instanceof Error && originalException.name === 'ApiResponseError') {
    return (originalException as any).response?.status === 403;
  }

  return false;
}
```

## 추가 조사 필요 사항

1. **Sentry SDK 소스코드 직접 확인**
   - `captureException` → `beforeSend` 사이의 처리 과정
   - 에러 객체가 변환되는 지점 파악

2. **Next.js 서버 번들 구조 분석**
   - Server Component와 Sentry 초기화 코드가 같은 번들에 포함되는지 확인
   - `sentry.server.config.ts`가 로드되는 시점과 컨텍스트

3. **디버깅**
   - Step 1과 Step 2에서 `ApiResponseError` 생성자 함수가 동일한지 확인
   - `console.log(error.constructor === ApiResponseError)`
   - `console.log(Object.getPrototypeOf(error))`

4. **Client Side와 비교**
   - Client Side에서는 왜 정상 작동하는지 차이점 분석
   - `sentry.client.config.ts`와 `sentry.server.config.ts`의 차이

## 참고 링크

- Sentry Next.js 문서: https://docs.sentry.io/platforms/javascript/guides/nextjs/
- Sentry Filtering 문서: https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/filtering/
