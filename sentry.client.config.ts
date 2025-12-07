import * as Sentry from '@sentry/nextjs';
import CustomApiError from '@/lib/errors/CustomApiError';

Sentry.init({
  dsn: "https://b5c5637f5e4be5ef4312511ae856b8fc@o4508301096714240.ingest.us.sentry.io/4510401567916032",
  debug: true,
  enabled: true,
  environment: 'development',
  beforeSend: function beforeSend(event, hint) {
    console.log('=== Step 2: beforeSend ===');
    console.log('instanceof CustomApiError:', hint.originalException instanceof CustomApiError);
    console.log('error.name:', hint.originalException instanceof Error ? hint.originalException.name : 'N/A');
    console.log('error.constructor.name:', hint.originalException?.constructor?.name);

    if (hint.originalException instanceof CustomApiError) {
      console.log('✅ instanceof check passed!');
      // 403 에러는 Sentry로 보내지 않음
      if (hint.originalException.status === 403) {
        return null;
      }
    } else {
      console.log('❌ instanceof check failed!');
    }

    return event;
  }
});
