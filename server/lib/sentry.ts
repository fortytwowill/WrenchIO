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
