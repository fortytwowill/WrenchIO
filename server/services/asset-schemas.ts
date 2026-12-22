/** zod pieces shared by the asset, location and meter bodies. */
import { z } from "zod";

const id = z.coerce.number().int();
/** `{id}` or nothing; unknown properties are dropped. */
export const zRef = z
  .object({ id: id.nullish() })
  .nullish()
  .transform((r) => r?.id ?? null);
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
/** varchar(255) column. */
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
export const zBool = z
  .boolean()
  .nullish()
  .transform((v) => v ?? false);
export const zCustomValues = z
  .array(z.object({ id: id.nullish(), value: z.coerce.string().nullish() }))
  .nullish()
  .transform((v) => v ?? []);
