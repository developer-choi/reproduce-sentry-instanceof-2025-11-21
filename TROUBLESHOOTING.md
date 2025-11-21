# Troubleshooting Guide

## Quick Diagnostics

### Verify the Issue Exists

1. **Start the development server:**
   ```bash
   npm run dev
   ```

2. **Open the application:**
   Navigate to `http://localhost:3000`

3. **Check console output:**
   You should see two log groups:
   - **Step 1** (Server Component catch block): `instanceof CustomApiError: true`
   - **Step 2** (Sentry beforeSend hook): `instanceof CustomApiError: false`

If Step 2 shows `true`, the issue may have been resolved in newer versions or your environment differs from the reproduction case.

## Debugging Steps

### 1. Verify Constructor Identity

Add this debugging code to understand if the constructor reference is the same:

**In `src/app/page.tsx` (Step 1):**
```typescript
try {
  throw new CustomApiError(403, 'https://api.example.com/test');
} catch (error: any) {
  console.log('=== Step 1: Constructor Analysis ===');
  console.log('error.constructor === CustomApiError:', error.constructor === CustomApiError);
  console.log('CustomApiError constructor:', CustomApiError);
  console.log('error.constructor:', error.constructor);
  console.log('Prototype chain:', Object.getPrototypeOf(error));

  Sentry.captureException(error);
}
```

**In `lib/sentry.ts` (Step 2):**
```typescript
export function beforeSend(event: ErrorEvent, hint: EventHint) {
  const error = hint.originalException;

  console.log('=== Step 2: Constructor Analysis ===');
  console.log('error.constructor === CustomApiError:', error?.constructor === CustomApiError);
  console.log('CustomApiError constructor:', CustomApiError);
  console.log('error.constructor:', error?.constructor);
  console.log('Prototype chain:', error instanceof Error ? Object.getPrototypeOf(error) : 'N/A');

  // ... rest of code
}
```

**What to look for:**
- If `error.constructor === CustomApiError` is `false` in Step 2, the constructors are different objects
- This confirms module duplication or deserialization is occurring

### 2. Test Prototype Chain

Examine the prototype chain to see if it's intact:

```typescript
function analyzePrototypeChain(error: any, label: string) {
  console.log(`=== ${label}: Prototype Chain ===`);

  let current = error;
  let depth = 0;

  while (current && depth < 10) {
    console.log(`[${depth}]`, {
      constructor: current.constructor?.name,
      isError: current instanceof Error,
      isBaseError: current instanceof BaseError,
      isCustomApiError: current instanceof CustomApiError,
    });

    current = Object.getPrototypeOf(current);
    depth++;
  }
}

// Use in catch block (Step 1)
analyzePrototypeChain(error, 'Step 1');

// Use in beforeSend (Step 2)
analyzePrototypeChain(hint.originalException, 'Step 2');
```

**What to look for:**
- Step 1 should show proper inheritance chain: CustomApiError → BaseError → Error → Object
- Step 2 may show broken chain or different constructors

### 3. Check for Serialization

Test if the error is being serialized:

```typescript
export function beforeSend(event: ErrorEvent, hint: EventHint) {
  const error = hint.originalException;

  console.log('=== Serialization Check ===');
  console.log('Is plain object?', Object.getPrototypeOf(error) === Object.prototype);
  console.log('Has Error in chain?', error instanceof Error);
  console.log('Enumerable properties:', Object.keys(error));
  console.log('Own properties:', Object.getOwnPropertyNames(error));

  // Check for serialization markers
  const serialized = JSON.parse(JSON.stringify(error));
  console.log('JSON.stringify result:', serialized);
  console.log('After JSON roundtrip instanceof:', serialized instanceof CustomApiError);

  return event;
}
```

**What to look for:**
- If error is a plain object, it was likely deserialized
- Own properties should include `message`, `name`, `status`, `url`
- JSON roundtrip will definitely break instanceof

### 4. Inspect Sentry Event Object

Check what Sentry is actually sending:

```typescript
export function beforeSend(event: ErrorEvent, hint: EventHint) {
  console.log('=== Sentry Event Inspection ===');
  console.log('Event:', JSON.stringify(event, null, 2));
  console.log('Hint keys:', Object.keys(hint));
  console.log('originalException type:', typeof hint.originalException);
  console.log('originalException:', hint.originalException);

  return event;
}
```

**What to look for:**
- Structure of the event object
- How error information is stored
- Whether originalException is the actual error or a copy

### 5. Test Different Runtimes

Compare behavior between Node.js and Edge runtime:

**Add to `src/app/page.tsx`:**
```typescript
export const runtime = 'edge'; // or 'nodejs' (default)
```

Test both runtimes and compare results:
- Does the issue persist in Edge runtime?
- Is there a difference in how constructors are handled?

### 6. Check Module Resolution

Verify that the same module is being loaded:

**Create a unique identifier in `lib/errors/CustomApiError.ts`:**
```typescript
const moduleId = Math.random().toString(36);

export default class CustomApiError extends BaseError {
  static moduleId = moduleId;

  // ... rest of code
}
```

**Then check in both locations:**
```typescript
// Step 1
console.log('Step 1 moduleId:', CustomApiError.moduleId);

// Step 2
console.log('Step 2 moduleId:', CustomApiError.moduleId);
```

**What to look for:**
- If moduleIds are different, the class is being loaded twice from different bundles
- This proves module duplication is the root cause

### 7. Test Client-Side Behavior

Convert the page to a Client Component to verify client-side works:

```typescript
'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import CustomApiError from '@/lib/errors/CustomApiError';

export default function Page() {
  useEffect(() => {
    try {
      throw new CustomApiError(403, 'https://api.example.com/test');
    } catch (error: any) {
      console.log('=== Client-Side Step 1 ===');
      console.log('instanceof:', error instanceof CustomApiError);
      Sentry.captureException(error);
    }
  }, []);

  return (/* ... */);
}
```

**What to look for:**
- Does Step 2 show `instanceof: true` for client-side errors?
- This confirms the issue is specific to server-side

## Common Issues and Solutions

### Issue: No logs appearing

**Symptom:** Console is empty, no Step 1 or Step 2 logs

**Solution:**
1. Ensure you're looking at the correct console (terminal for server logs, browser for client logs)
2. Check that Sentry is properly initialized in `sentry.server.config.ts`
3. Verify `beforeSend` is being called by adding a simple `console.log('beforeSend called')`

### Issue: beforeSend not executing

**Symptom:** Step 1 logs appear but Step 2 logs don't

**Possible causes:**
1. Sentry initialization failed
2. `beforeSend` hook not registered properly
3. Error occurred before Sentry was initialized

**Solution:**
```typescript
// In sentry.server.config.ts
Sentry.init({
  dsn: 'YOUR_DSN', // Ensure DSN is set
  debug: true, // Enable debug mode
  beforeSend: (event, hint) => {
    console.log('beforeSend CALLED'); // This should always log
    return beforeSend(event, hint);
  },
});
```

### Issue: Different behavior in production build

**Symptom:** Issue doesn't reproduce in production build (`npm run build && npm start`)

**Explanation:**
- Production builds may have different bundling behavior
- Tree shaking and code optimization may affect module structure
- This suggests the issue is related to Next.js development mode

**Investigation:**
1. Test both development and production builds
2. Compare bundle structures using `next build --debug`
3. Check if Sentry's source maps affect the behavior

### Issue: Environment-specific behavior

**Symptom:** Issue occurs on Windows but not macOS, or vice versa

**Possible causes:**
- File system case sensitivity
- Path resolution differences
- Module caching behavior

**Solution:**
1. Clear Next.js cache: `rm -rf .next`
2. Reinstall dependencies: `rm -rf node_modules && npm install`
3. Test on both environments to identify platform-specific issues

## Advanced Debugging

### Enable Next.js Debug Mode

```bash
NODE_OPTIONS='--inspect' npm run dev
```

Then attach a debugger:
1. Open Chrome DevTools
2. Click the Node.js icon (green cube)
3. Set breakpoints in `page.tsx` and `sentry.ts`
4. Step through code to see when constructor identity changes

### Trace Sentry SDK Execution

Install Sentry SDK from source to add debug logging:

```bash
# Clone Sentry SDK
git clone https://github.com/getsentry/sentry-javascript.git
cd sentry-javascript/packages/nextjs

# Add debug logs to captureException
# Then link locally
npm link

# In your project
npm link @sentry/nextjs
```

Add logging in Sentry SDK's `captureException` implementation to trace the error object.

### Analyze Webpack Bundles

Check how Next.js bundles the application:

```bash
# Build with bundle analyzer
npm install -D @next/bundle-analyzer

# Add to next.config.mjs
import bundleAnalyzer from '@next/bundle-analyzer';

const withBundleAnalyzer = bundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
});

export default withBundleAnalyzer(withSentryConfig(nextConfig, sentryConfig));

# Build and analyze
ANALYZE=true npm run build
```

Look for:
- Multiple instances of `CustomApiError` in different chunks
- Shared modules vs. duplicated modules
- Server bundle structure

## Verification Checklist

Before reporting findings or claiming the issue is resolved, verify:

- [ ] Clean install: `rm -rf node_modules .next && npm install`
- [ ] Tested in development mode: `npm run dev`
- [ ] Tested in production mode: `npm run build && npm start`
- [ ] Checked both server console and browser console
- [ ] Verified Sentry is capturing the exception (check Sentry dashboard if DSN is configured)
- [ ] Tested with different error types (not just CustomApiError)
- [ ] Compared client-side vs server-side behavior
- [ ] Documented exact Node.js and npm versions used
- [ ] Noted any environment-specific conditions (OS, Docker, etc.)

## Reporting Findings

When documenting your findings, include:

1. **Environment details:**
   - OS and version
   - Node.js version (`node --version`)
   - npm version (`npm --version`)
   - Package versions from `package.json`

2. **Reproduction consistency:**
   - Does it happen every time?
   - Only in development or production?
   - Any specific conditions required?

3. **Debug output:**
   - Console logs from debugging steps above
   - Constructor comparison results
   - Prototype chain analysis

4. **Test results:**
   - Client-side vs server-side comparison
   - Different runtime environments (nodejs vs edge)
   - Production vs development builds

5. **Workaround effectiveness:**
   - Which workaround was used?
   - Does it fully resolve the issue?
   - Any edge cases or limitations?

## Getting Help

If you're unable to resolve the issue:

1. **Check Sentry documentation:**
   - https://docs.sentry.io/platforms/javascript/guides/nextjs/

2. **Search existing issues:**
   - Sentry JavaScript SDK: https://github.com/getsentry/sentry-javascript/issues
   - Next.js: https://github.com/vercel/next.js/issues

3. **Ask in communities:**
   - Sentry Discord: https://discord.gg/sentry
   - Next.js Discussions: https://github.com/vercel/next.js/discussions

4. **File a new issue:**
   - Include all information from "Reporting Findings" above
   - Link to this reproduction repository
   - Provide minimal reproduction if possible

## Success Metrics

You've successfully debugged the issue when you can answer:

1. **What is the root cause?**
   - Module duplication, serialization, or other?

2. **When does the constructor identity change?**
   - Between `captureException` and `beforeSend`?
   - During Sentry SDK internal processing?

3. **Why does client-side work correctly?**
   - Different bundling strategy?
   - Single context execution?

4. **Can the issue be fixed?**
   - In user code?
   - Requires Sentry SDK changes?
   - Requires Next.js changes?

5. **What's the recommended solution?**
   - Use name-based checks?
   - Modify Sentry configuration?
   - Change error handling approach?
