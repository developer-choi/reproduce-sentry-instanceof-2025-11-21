# Project Overview

## Purpose

This repository is a minimal reproduction case for investigating an `instanceof` operator failure with custom Error classes in Sentry's `beforeSend` hook when used with Next.js Server Components.

## Problem Statement

When a custom error class (`CustomApiError`) is thrown in a Next.js Server Component and captured by Sentry:

- ✅ `instanceof` returns `true` in the catch block (Step 1)
- ❌ `instanceof` returns `false` in Sentry's `beforeSend` hook (Step 2)
- ✅ All custom properties (`status`, `url`) are preserved
- ✅ The `name` property remains correct (`'CustomApiError'`)
- ✅ Client-side behavior works correctly

This breaks conditional logic that depends on `instanceof` checks for filtering or processing specific error types before sending them to Sentry.

## Tech Stack

| Technology | Version | Purpose |
|------------|---------|---------|
| Next.js | 14.2.4 | React framework with Server Components |
| React | 18.3.1 | UI library |
| @sentry/nextjs | 8.x | Error monitoring SDK |
| TypeScript | 5.8.3 | Type safety |
| Node.js | 20.15.0 | Runtime environment |

## Project Structure

```
reproduce-sentry-instanceof-2025-11-21/
├── src/
│   ├── app/
│   │   ├── layout.tsx           # Root layout component
│   │   └── page.tsx             # Server Component that demonstrates the issue
│   └── instrumentation.ts       # Next.js instrumentation hooks
│
├── lib/
│   ├── errors/
│   │   ├── BaseError.ts         # Base error class extending Error
│   │   └── CustomApiError.ts    # Custom API error with status & url
│   └── sentry.ts                # Sentry beforeSend hook implementation
│
├── sentry.server.config.ts      # Sentry configuration for server-side
├── sentry.client.config.ts      # Sentry configuration for client-side
├── next.config.mjs              # Next.js config with Sentry integration
├── tsconfig.json                # TypeScript configuration
├── package.json                 # Dependencies and scripts
│
├── README.md                    # Quick setup and reproduction steps
├── sentry-instanceof-issue.md   # Detailed issue analysis (Korean)
└── PROJECT_OVERVIEW.md          # This file
```

## Core Components

### Error Classes

**BaseError** (`lib/errors/BaseError.ts`)
- Extends native `Error` class
- Sets `name` property to `'BaseError'`
- Foundation for all custom errors

**CustomApiError** (`lib/errors/CustomApiError.ts`)
- Extends `BaseError`
- Properties:
  - `status: number` - HTTP status code
  - `url: string` - API endpoint URL
  - `name: 'CustomApiError'` - Error identifier
- Used to represent API failures with contextual information

### Reproduction Flow

**Step 1: Server Component** (`src/app/page.tsx`)
```typescript
try {
  throw new CustomApiError(403, 'https://api.example.com/test');
} catch (error: any) {
  console.log(error instanceof CustomApiError); // ✅ true
  Sentry.captureException(error);
}
```

**Step 2: Sentry Hook** (`lib/sentry.ts`)
```typescript
export function beforeSend(event: ErrorEvent, hint: EventHint) {
  console.log(hint.originalException instanceof CustomApiError); // ❌ false

  if (hint.originalException instanceof CustomApiError) {
    // This condition never executes despite error being CustomApiError
    if (hint.originalException.status === 403) {
      return null; // Intent: Skip 403 errors
    }
  }

  return event;
}
```

### Sentry Configuration

The project has separate Sentry configurations for server and client:

- **Server**: `sentry.server.config.ts` - Runs in Node.js environment
- **Client**: `sentry.client.config.ts` - Runs in browser environment

Both configurations use the `beforeSend` hook from `lib/sentry.ts`.

## Environment Setup

### Prerequisites

- Node.js 20.15.0 (specified in `package.json` engines)
- npm or compatible package manager

### Installation

```bash
npm install
```

### Running the Application

```bash
# Development mode
npm run dev

# Production build
npm run build
npm start
```

### Viewing the Reproduction

1. Start the development server: `npm run dev`
2. Navigate to `http://localhost:3000`
3. Check the terminal console output for logs:

```
=== Step 1: Server Component catch block ===
instanceof CustomApiError: true
error.name: CustomApiError
error.status: 403
error.url: https://api.example.com/test
error.constructor.name: CustomApiError

=== Step 2: beforeSend ===
instanceof CustomApiError: false
error.name: CustomApiError
error.constructor.name: CustomApiError
❌ instanceof check failed!
```

## Key Observations

### What Works
- Custom properties are preserved (`status`, `url`)
- `error.name` property is correct
- `error.constructor.name` is correct
- `instanceof` works in the initial catch block
- Client-side instanceof checks work correctly

### What Doesn't Work
- `instanceof CustomApiError` returns false in `beforeSend`
- This breaks type-based filtering logic
- Issue is specific to server-side rendering
- Prototype chain appears broken

## Hypotheses

### Possible Causes

1. **Serialization/Deserialization**
   - Sentry SDK may serialize errors internally
   - Deserialization creates new objects without prototype chain
   - Properties are copied but class identity is lost

2. **Module Duplication**
   - Next.js server bundles may load classes multiple times
   - Different contexts may have different class constructors
   - `instanceof` compares constructor references, not structure

3. **Cross-Bundle Communication**
   - Server Components and Sentry initialization may run in separate bundles
   - Class definitions might be duplicated across bundles
   - Each bundle has its own `CustomApiError` constructor

4. **Sentry SDK Internal Processing**
   - `captureException` and `beforeSend` may run in different contexts
   - Error object might be transformed or cloned
   - Prototype chain could be intentionally stripped for serialization

## Workarounds

### Type Guard Approach (Recommended)

```typescript
function isCustomApiError(error: unknown): error is CustomApiError {
  return (
    error instanceof Error &&
    error.name === 'CustomApiError' &&
    'status' in error &&
    typeof (error as any).status === 'number' &&
    'url' in error &&
    typeof (error as any).url === 'string'
  );
}

export function beforeSend(event: ErrorEvent, hint: EventHint) {
  if (isCustomApiError(hint.originalException)) {
    if (hint.originalException.status === 403) {
      return null; // Successfully filters 403 errors
    }
  }
  return event;
}
```

### Name-Based Check (Simpler)

```typescript
export function beforeSend(event: ErrorEvent, hint: EventHint) {
  const error = hint.originalException;

  if (error instanceof Error && error.name === 'CustomApiError') {
    const apiError = error as any;
    if (apiError.status === 403) {
      return null;
    }
  }

  return event;
}
```

## Testing Client-Side Behavior

To verify that client-side instanceof checks work correctly:

1. Convert `page.tsx` to a Client Component:
   ```typescript
   'use client';

   import { useEffect } from 'react';
   // ... rest of imports

   export default function Page() {
     useEffect(() => {
       try {
         throw new CustomApiError(403, 'https://api.example.com/test');
       } catch (error: any) {
         console.log(error instanceof CustomApiError); // true
         Sentry.captureException(error);
       }
     }, []);

     // ... rest of component
   }
   ```

2. In `beforeSend`, the instanceof check will return `true` for client-side errors

## Next Steps for Investigation

1. **Examine Sentry SDK Source Code**
   - Trace `captureException` implementation
   - Identify where error transformation occurs
   - Check if serialization happens between capture and beforeSend

2. **Debug Constructor Identity**
   ```typescript
   console.log('Step 1 constructor:', error.constructor);
   console.log('Step 1 vs class:', error.constructor === CustomApiError);

   // In beforeSend:
   console.log('Step 2 constructor:', hint.originalException?.constructor);
   console.log('Step 2 vs class:', hint.originalException?.constructor === CustomApiError);
   ```

3. **Analyze Next.js Bundle Behavior**
   - Check if Server Components bundle separately from middleware
   - Verify if `sentry.server.config.ts` runs in same context as page.tsx
   - Investigate module resolution in server bundles

4. **Test Edge Runtime**
   - Add `export const runtime = 'edge'` to page.tsx
   - Check if issue persists in Edge Runtime
   - Compare behavior with Node.js runtime

## Contributing

This is a reproduction repository. If you discover additional insights:

1. Document findings in the appropriate markdown file
2. Add new test cases to demonstrate specific behaviors
3. Update workarounds if better solutions are found

## Related Resources

- [Sentry Next.js Documentation](https://docs.sentry.io/platforms/javascript/guides/nextjs/)
- [Sentry Filtering Documentation](https://docs.sentry.io/platforms/javascript/guides/nextjs/configuration/filtering/)
- [Next.js Server Components](https://nextjs.org/docs/app/building-your-application/rendering/server-components)
- [JavaScript instanceof operator](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Operators/instanceof)

## License

MIT
