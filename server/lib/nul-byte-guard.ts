import type { NextFunction, Request, Response } from "express";
import { badRequest } from "./errors.ts";

/**
 * Postgres cannot encode U+0000 in a text parameter, so without this guard a `%00` in an address or a
 * NUL in a JSON field would come back as a 500.
 */
function hasNul(value: unknown): boolean {
  if (typeof value === "string") return value.includes("\u0000");
  if (Array.isArray(value)) return value.some(hasNul);
  if (value && typeof value === "object") {
    return Object.entries(value).some(([key, nested]) => key.includes("\u0000") || hasNul(nested));
  }
  return false;
}

export function rejectNulBytes(req: Request, _res: Response, next: NextFunction): void {
  // The raw URL keeps the percent-encoding, so both forms need checking.
  if (req.originalUrl.includes("%00") || (req.body && hasNul(req.body))) throw badRequest("errors.invalidCharacters");
  next();
}
