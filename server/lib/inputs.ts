/** zod pieces of the request bodies. On a PATCH, a key left out stays as it is and null clears it (`patchBody`). */
import { z } from "zod";

const id = z.coerce.number().int();
/** `{id}` or nothing, as the id. */
export const zRef = z
  .object({ id: id.nullish() })
  .nullish()
  .transform((r) => r?.id ?? null);
/** `{id}` of a record that must be named. */
export const zRequiredRef = z.object({ id }).transform((r) => r.id);
export const zRefs = z
  .array(z.object({ id: id.nullish() }))
  .nullish()
  .transform((list) => [...new Set((list ?? []).flatMap((r) => (r.id == null ? [] : [r.id])))]);
export const zDate = z
  .union([z.string(), z.number()])
  .nullish()
  .transform((v, ctx) => {
    if (v == null || v === "") return null;
    const date = new Date(v);
    if (!Number.isNaN(date.getTime())) return date;
    ctx.addIssue({ code: "custom", message: "invalid date" });
    return z.NEVER;
  });
/** A required varchar(255) column. */
export const zName = z
  .string()
  .max(255)
  .refine((v) => v.trim() !== "");
/** An optional varchar(255) column. */
export const zShort = z
  .string()
  .max(255)
  .nullish()
  .transform((v) => v ?? null);
export const zLong = z
  .string()
  .nullish()
  .transform((v) => v ?? null);
export const zNumber = z
  .number()
  .nullish()
  .transform((v) => v ?? null);
/** For a column that is never empty: nothing means zero. */
export const zAmount = z
  .number()
  .nullish()
  .transform((v) => v ?? 0);
export const zBool = z
  .boolean()
  .nullish()
  .transform((v) => v ?? false);
export const zCustomValues = z
  .array(z.object({ id: id.nullish(), value: z.coerce.string().nullish() }))
  .nullish()
  .transform((v) => v ?? []);

function knownTimeZone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone });
    return true;
  } catch {
    return false;
  }
}
export const zTimeZone = z.string().refine(knownTimeZone);

/** Columns built from a whole body instead of a PATCH: none of them is left out. */
export const complete = <T extends object>(columns: T) => columns as { [K in keyof T]-?: Exclude<T[K], undefined> };
