# Reproduction: `instanceof` failure for custom error classes in Next.js Server Components

This repository reproduces an issue where `instanceof` checks fail for custom error classes when captured in Sentry's `beforeSend` hook on the **server side** of Next.js applications.

## Summary

I initially reported this issue to the Sentry JavaScript SDK repository ([Issue #18277](https://github.com/getsentry/sentry-javascript/issues/18277)).

After investigation, it appears that this might be an issue with how Next.js handles module resolution or bundling on the server side, causing the same class to be loaded multiple times from different locations, thus breaking `instanceof` checks.

https://github.com/getsentry/sentry-javascript/issues/18277#issuecomment-3626440802

In this reproduction, you can see that an error instance created from a custom class returns `true` for `instanceof` immediately after being thrown, but returns `false` inside the Sentry `beforeSend` hook, even though the object remains the same.

## The Problem

When a custom error class is thrown in a Next.js Server Component:
- **Step 1 (Inside the Component):** `error instanceof CustomApiError` is `true`.
- **Step 2 (Inside `sentry.server.config.ts`):** `hint.originalException instanceof CustomApiError` is `false`.

This suggests that the `CustomApiError` class recognized by the Server Component is a different reference than the one recognized by the Sentry configuration, despite them being imported from the same file path.

## Environment

- **Next.js**: 14.2.4
- **React**: 18.3.1
- **@sentry/nextjs**: 8.x
- **Node**: 20.15.0

## Reproduction Steps

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Run the development server**
   ```bash
   npm run dev
   ```

3. **Open the app**
   Navigate to `http://localhost:3000`

4. **Check the terminal output**
   Observe the logs in your terminal:
   ```text
   === Step 1: Server Component catch block ===
   instanceof CustomApiError: true ✅

   === Step 2: beforeSend (sentry.server.config.ts) ===
   instanceof CustomApiError: false ❌
   ❌ instanceof check failed!
   ```

## Expected Behavior
The `instanceof` check should consistently return `true` as long as the error instance hasn't been modified or re-instantiated, especially since both imports point to the same file.

## Original Sentry Issue
- [Sentry JavaScript SDK Issue #18277](https://github.com/getsentry/sentry-javascript/issues/18277)

## Project Structure
- `lib/errors/CustomApiError.ts`: The custom error class definition.
- `src/app/page.tsx`: Server component where the error is thrown and caught (Step 1).
- `sentry.server.config.ts`: Sentry server-side initialization where `beforeSend` is defined (Step 2).