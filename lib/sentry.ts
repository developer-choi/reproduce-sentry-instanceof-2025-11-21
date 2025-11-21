import { ErrorEvent, EventHint } from '@sentry/core';
import CustomApiError from './errors/CustomApiError';

export function beforeSend(event: ErrorEvent, hint: EventHint) {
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
