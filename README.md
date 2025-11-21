# Sentry instanceof Issue Reproduction

This repository reproduces an issue where `instanceof` checks fail for custom error classes in Sentry's `beforeSend` hook on the **server side** of Next.js applications.

## Issue Description

When a custom error class is thrown in a Next.js Server Component and captured by Sentry, the `instanceof` operator returns `false` in the `beforeSend` hook, even though:
- The `instanceof` check returns `true` immediately after the error is thrown
- The error's `name` property and custom fields are preserved
- The same code works correctly on the **client side**

## Environment

- **Next.js**: 14.2.4
- **React**: 18.3.1
- **@sentry/nextjs**: 8
- **TypeScript**: 5.8.3
- **Node**: 20.15.0

## Project Structure

```
sentry-instanceof-repro/
├── app/
│   ├── layout.tsx          # Root layout
│   └── page.tsx            # Server component that throws error
├── lib/
│   ├── errors/
│   │   ├── BaseError.ts    # Base error class
│   │   └── CustomApiError.ts  # Custom API error class
│   └── sentry.ts           # Sentry beforeSend hook
├── sentry.server.config.ts # Sentry server configuration
├── sentry.client.config.ts # Sentry client configuration
└── next.config.mjs         # Next.js config with Sentry
```

## Reproduction Steps

### 1. Install dependencies

```bash
npm install
```

### 2. Run the development server

```bash
npm run dev
```

### 3. Open the app

Navigate to `http://localhost:3000`

### 4. Check the console output

You will see logs showing:

```
=== Step 1: Server Component catch block ===
instanceof CustomApiError: true ✅
error.name: CustomApiError
error.status: 403
error.url: https://api.example.com/test
error.constructor.name: CustomApiError

=== Step 2: beforeSend ===
instanceof CustomApiError: false ❌
error.name: CustomApiError
error.constructor.name: CustomApiError
❌ instanceof check failed!
```

## Expected vs Actual Behavior

### Expected
- **Step 1** (Server Component): `instanceof CustomApiError` → `true` ✅
- **Step 2** (Sentry beforeSend): `instanceof CustomApiError` → `true` ✅

### Actual
- **Step 1** (Server Component): `instanceof CustomApiError` → `true` ✅
- **Step 2** (Sentry beforeSend): `instanceof CustomApiError` → `false` ❌

## Key Code

### Custom Error Class
```typescript
// lib/errors/CustomApiError.ts
export default class CustomApiError extends BaseError {
  readonly status: number;
  readonly url: string;

  constructor(status: number, url: string) {
    super(`API Error: ${status} - ${url}`);
    this.name = 'CustomApiError';
    this.status = status;
    this.url = url;
  }
}
```

### Server Component
```typescript
// app/page.tsx
export default async function Page() {
  try {
    throw new CustomApiError(403, 'https://api.example.com/test');
  } catch (error: any) {
    console.log('Step 1:', error instanceof CustomApiError); // true
    Sentry.captureException(error);
  }
  // ...
}
```

### Sentry beforeSend Hook
```typescript
// lib/sentry.ts
export function beforeSend(event: ErrorEvent, hint: EventHint) {
  console.log('Step 2:', hint.originalException instanceof CustomApiError); // false

  if (hint.originalException instanceof CustomApiError) {
    if (hint.originalException.status === 403) {
      return null; // Don't send 403 errors to Sentry
    }
  }

  return event;
}
```

## Workaround

Use `name` property check instead of `instanceof`:

```typescript
function isCustomApiError(error: unknown): error is CustomApiError {
  return (
    error instanceof Error &&
    error.name === 'CustomApiError' &&
    'status' in error &&
    'url' in error
  );
}

export function beforeSend(event: ErrorEvent, hint: EventHint) {
  if (isCustomApiError(hint.originalException)) {
    if (hint.originalException.status === 403) {
      return null;
    }
  }
  return event;
}
```

## Observations

1. **Client side works fine**: The same code works correctly when errors are thrown in client components
2. **Properties are preserved**: All custom properties (`status`, `url`) and the `name` property remain intact
3. **Constructor name is preserved**: `error.constructor.name` returns `'CustomApiError'`
4. **Only instanceof fails**: The prototype chain appears to be broken specifically for `instanceof` checks

## Possible Causes

1. **Module duplication**: Next.js server bundles may load the same class multiple times in different contexts
2. **Serialization**: Sentry SDK might serialize/deserialize errors, breaking the prototype chain
3. **Cross-bundle communication**: Server Components and Sentry initialization may run in separate bundles

## Questions for Sentry Team

1. Does Sentry SDK serialize/deserialize errors between `captureException` and `beforeSend`?
2. Is there a known issue with Next.js Server Components and custom error classes?
3. Is using `name` property checks instead of `instanceof` the recommended approach?

## Related Issues

- [Link to any related GitHub issues if found]

## License

MIT
