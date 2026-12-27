import * as Sentry from "@sentry/bun";
import { DrizzleQueryError } from "drizzle-orm";
import { config } from "../config.ts";

if (config.SENTRY_DSN) {
  Sentry.init({ dsn: config.SENTRY_DSN, release: config.APP_VERSION });
}

/** A failed query's message repeats the values it was given (e-mails, password hashes, tokens). */
export const withoutQueryValues = (error: unknown): unknown =>
  error instanceof DrizzleQueryError ? (error.cause ?? new Error("Database query failed")) : error;

export function reportError(error: unknown): void {
  if (config.SENTRY_DSN) Sentry.captureException(withoutQueryValues(error));
}

/** For a failure the caller does not see: written to the log and sent to Sentry. */
export function logFailure(error: unknown, context?: string): void {
  const safe = withoutQueryValues(error);
  console.error(...(context ? [context, safe] : [safe]));
  reportError(safe);
}
