import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { localeOf, t } from "../i18n/index.ts";
import { reportError, withoutQueryValues } from "./sentry.ts";

/** An error the caller should see. `key` is a server i18n key; unknown keys are sent as they are. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly key: string,
    readonly params?: Record<string, unknown>,
  ) {
    super(key);
  }
}

export const badRequest = (key: string, params?: Record<string, unknown>) => new HttpError(400, key, params);
export const forbidden = (key = "errors.forbidden") => new HttpError(403, key);
export const notFound = (key = "errors.notFound") => new HttpError(404, key);
export const conflict = (key: string) => new HttpError(409, key);

/** PostgreSQL error code, looking through Drizzle's wrapper. */
export function pgCode(error: unknown): string | undefined {
  if (!error || typeof error !== "object") return undefined;
  if ("cause" in error && error.cause) return pgCode(error.cause);
  return "code" in error && typeof error.code === "string" ? error.code : undefined;
}

export function errorHandler(error: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) return next(error);
  const locale = localeOf(req);
  const send = (status: number, message: string) => void res.status(status).json({ success: false, message });

  if (error instanceof HttpError) return send(error.status, t(locale, error.key, error.params));
  if (error instanceof ZodError) {
    const issue = error.issues[0];
    return send(400, t(locale, "errors.invalidField", { field: issue?.path.join(".") || "body" }));
  }
  // body-parser and multer errors carry their HTTP status.
  const status = error && typeof error === "object" && "status" in error ? error.status : undefined;
  if (status === 400 || status === 413 || status === 415) return send(status, t(locale, `errors.http${status}`));
  // A file a newer release removed (express.static with fallthrough off) is a plain 404, not a fault.
  if (status === 404) return send(404, t(locale, "errors.notFound"));
  const code = pgCode(error);
  if (code === "23505") return send(409, t(locale, "errors.duplicate"));
  if (code === "23503") return send(409, t(locale, "errors.inUse"));

  const safe = withoutQueryValues(error);
  console.error(safe);
  reportError(safe);
  send(500, t(locale, "errors.unexpected"));
}
