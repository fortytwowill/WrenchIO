import type { Request } from "express";
import { z } from "zod";
import { badRequest } from "./errors.ts";

/** Parses a JSON body; unknown properties are dropped, as Jackson did. */
export function body<T extends z.ZodType>(req: Request, schema: T): z.infer<T> {
  return schema.parse(req.body ?? {});
}

/**
 * Parses part of a record for a PATCH: only the keys sent. What is left out comes back undefined, which
 * Drizzle does not write, so it stays as it is; null reaches the schema, which clears or refuses it.
 */
export function parsePatch<S extends z.ZodRawShape>(schema: z.ZodObject<S>, value: unknown): Partial<z.infer<z.ZodObject<S>>> {
  const sent = (value ?? {}) as Record<string, unknown>;
  const named = Object.keys(schema.shape).filter((key) => sent[key] !== undefined);
  return z.object(Object.fromEntries(named.map((key) => [key, schema.shape[key]!]))).parse(sent) as Partial<z.infer<z.ZodObject<S>>>;
}

export const patchBody = <S extends z.ZodRawShape>(req: Request, schema: z.ZodObject<S>) => parsePatch(schema, req.body);

/** A numeric path or query parameter. */
export function intParam(req: Request, name = "id"): number {
  const raw = req.params[name] ?? req.query[name];
  const value = Number(raw);
  if (typeof raw !== "string" || !Number.isSafeInteger(value)) throw badRequest("errors.invalidField", { field: name });
  return value;
}

/** The reply Java sent after deletes and other actions without a resource. */
export const ok = (message = "OK") => ({ success: true, message });
