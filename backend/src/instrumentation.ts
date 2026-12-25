import * as Sentry from "@sentry/nextjs";

/**
 * Sentry error monitoring. Off unless SENTRY_DSN is set, so local runs and
 * tests send nothing. No personal data: no IP, cookies or request bodies
 * (phone numbers, chat text, GPS) are sent.
 */
export async function register() {
  const dsn = process.env.SENTRY_DSN?.trim();
  if (!dsn) return;
  Sentry.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.2),
    // Collect stack traces and URLs only: no user info, cookies, bodies,
    // query strings, SQL parameters or local variables.
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: { allow: ["user-agent", "content-type"] },
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
    },
  });
}

/** Errors Next.js catches itself (outside our route() wrapper). */
export const onRequestError = Sentry.captureRequestError;
