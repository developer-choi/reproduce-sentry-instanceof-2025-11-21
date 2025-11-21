import * as Sentry from '@sentry/nextjs';
import CustomApiError from '@/lib/errors/CustomApiError';

export const revalidate = 0;

export default async function Page() {
  try {
    // 서버 컴포넌트에서 커스텀 에러 발생
    throw new CustomApiError(403, 'https://api.example.com/test');
  } catch (error: any) {
    console.log('=== Step 1: Server Component catch block ===');
    console.log('instanceof CustomApiError:', error instanceof CustomApiError);
    console.log('error.name:', error.name);
    console.log('error.status:', error.status);
    console.log('error.url:', error.url);
    console.log('error.constructor.name:', error.constructor.name);

    // Sentry로 에러 전송
    Sentry.captureException(error);
  }

  return (
    <main style={{ padding: '2rem' }}>
      <h1>Sentry instanceof Reproduction</h1>
      <p>Check your console for logs!</p>
      <p>This is a server component that throws CustomApiError and captures it with Sentry.</p>
      <div style={{ marginTop: '2rem', padding: '1rem', backgroundColor: '#f0f0f0' }}>
        <h2>Expected behavior:</h2>
        <ul>
          <li>Step 1 (Server Component): instanceof should be <strong>true</strong></li>
          <li>Step 2 (Sentry beforeSend): instanceof should be <strong>true</strong></li>
        </ul>
        <h2>Actual behavior:</h2>
        <ul>
          <li>Step 1 (Server Component): instanceof is <strong>true</strong> ✅</li>
          <li>Step 2 (Sentry beforeSend): instanceof is <strong>false</strong> ❌</li>
        </ul>
      </div>
    </main>
  );
}
