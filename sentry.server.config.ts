import * as Sentry from '@sentry/nextjs';
import { beforeSend } from './lib/sentry';

Sentry.init({
  dsn: "https://b5c5637f5e4be5ef4312511ae856b8fc@o4508301096714240.ingest.us.sentry.io/4510401567916032",
  debug: true,
  enabled: true,
  environment: 'development',
  beforeSend,
});
