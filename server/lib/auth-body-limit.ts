import type { NextFunction, Request, Response } from "express";
import { badRequest, HttpError } from "./errors.ts";

/** 64 KiB. Every body on this surface is a handful of short fields. */
export const AUTH_BODY_LIMIT_BYTES = 64 * 1024;

const BODYLESS_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Caps the body of `/api/auth`, which anyone can call and which `app.ts` mounts before `express.json`
 * because Better Auth reads the raw stream. Only the declared length is checked: better-call cuts a
 * longer body off at that declaration, so a body without one is refused.
 */
export function limitAuthBody(req: Request, _res: Response, next: NextFunction): void {
  if (BODYLESS_METHODS.has(req.method)) return next();
  // A chunked body declares no length, and better-call would then read it without any limit.
  if (req.headers["transfer-encoding"] !== undefined) throw new HttpError(411, "errors.lengthRequired");
  const declared = req.headers["content-length"];
  if (declared === undefined) return next();
  const length = declared.trim() === "" ? Number.NaN : Number(declared);
  if (!Number.isInteger(length) || length < 0) throw badRequest("errors.http400");
  if (length > AUTH_BODY_LIMIT_BYTES) throw new HttpError(413, "errors.http413");
  next();
}
