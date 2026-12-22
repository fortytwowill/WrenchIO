import type { Request } from "express";
import type { z } from "zod";
import { badRequest } from "./errors.ts";

/** Parses a JSON body; unknown properties are dropped, as Jackson did. */
export function body<T extends z.ZodType>(req: Request, schema: T): z.infer<T> {
  return schema.parse(req.body ?? {});
}

/** A numeric path or query parameter. */
export function intParam(req: Request, name = "id"): number {
  const raw = req.params[name] ?? req.query[name];
  const value = Number(raw);
  if (typeof raw !== "string" || !Number.isSafeInteger(value)) throw badRequest("errors.invalidField", { field: name });
  return value;
}

/** The reply Java sent after deletes and other actions without a resource. */
export const ok = (message = "OK") => ({ success: true, message });
