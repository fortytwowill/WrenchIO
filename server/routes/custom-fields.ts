import { zName, zBool } from "../lib/inputs.ts";
import { and, asc, count, eq, inArray } from "drizzle-orm";
import { type Request, Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { companyCustomFieldOptions, companySettings, customField, db, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields } from "../lib/dto.ts";
import { CustomFieldEntityType, CustomFieldType } from "../lib/enums.ts";
import { badRequest, forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { optionsByField } from "../services/custom-fields.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

type FieldRow = typeof customField.$inferSelect;

async function showDtos(rows: FieldRow[]) {
  const options = await optionsByField(rows.map((f) => f.id));
  return rows.map((f) => ({
    ...auditFields(f),
    label: f.label,
    fieldType: f.fieldType,
    entityType: f.entityType,
    required: f.required,
    copyOnRepeat: f.copyOnRepeat,
    options: options.get(f.id) ?? [],
    order: f.fieldOrder,
  }));
}

async function writeOptions(tx: Tx, fieldId: number, options: string[]) {
  await tx.delete(companyCustomFieldOptions).where(eq(companyCustomFieldOptions.fieldId, fieldId));
  const values = options.map((o) => ({ fieldId, optionValue: cleanText(o) }));
  if (values.length) await tx.insert(companyCustomFieldOptions).values(values);
}

async function ownField(req: Request) {
  const [found] = await db.select().from(customField).where(eq(customField.id, intParam(req)));
  if (!found) throw notFound("accounts.customFieldNotFound");
  if (found.companySettingsId !== actor().companySettings.id) throw forbidden();
  return found;
}

router.get("/custom-fields", async (_req, res) => {
  const rows = await db
    .select()
    .from(customField)
    .where(eq(customField.companySettingsId, actor().companySettings.id))
    .orderBy(asc(customField.fieldOrder), asc(customField.id));
  res.json(await showDtos(rows));
});

/** Of one entity type: a list shows every field of each record. */
const MAX_FIELDS = 50;
const MAX_OPTIONS = 500;
const MAX_OPTIONS_LENGTH = 10_000;

const fieldBody = z.object({
  label: zName,
  fieldType: z.enum(CustomFieldType),
  required: zBool,
  copyOnRepeat: zBool,
  options: z
    .array(z.string())
    .max(MAX_OPTIONS)
    .refine((options) => options.reduce((sum, o) => sum + o.length, 0) <= MAX_OPTIONS_LENGTH)
    .nullish()
    .transform((options) => options ?? []),
});

router.patch("/custom-fields/reorder", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const ids = body(req, z.array(z.number().int()).max(1000).refine((all) => new Set(all).size === all.length));
  const settingsId = actor().companySettings.id;
  const rows = ids.length ? await db.select().from(customField).where(inArray(customField.id, ids)) : [];
  for (const id of ids) {
    const found = rows.find((f) => f.id === id);
    if (!found) throw notFound("accounts.customFieldNotFound");
    if (found.companySettingsId !== settingsId) throw forbidden();
  }
  await db.transaction(async (tx) => {
    for (const [fieldOrder, id] of ids.entries()) await tx.update(customField).set({ fieldOrder }).where(eq(customField.id, id));
  });
  res.json(ok("Reordered successfully"));
});

router.get("/custom-fields/:id", async (req, res) => {
  res.json((await showDtos([await ownField(req)]))[0]);
});

router.post("/custom-fields", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = body(req, fieldBody.extend({ entityType: z.enum(CustomFieldEntityType) }));
  const companySettingsId = actor().companySettings.id;
  const made = await db.transaction(async (tx) => {
    // Fields created at the same time are counted one after the other.
    await tx.select({ id: companySettings.id }).from(companySettings).where(eq(companySettings.id, companySettingsId)).for("no key update");
    const [existing] = await tx
      .select({ n: count() })
      .from(customField)
      .where(and(eq(customField.companySettingsId, companySettingsId), eq(customField.entityType, input.entityType)));
    if (existing!.n >= MAX_FIELDS) throw badRequest("accounts.customFieldLimit", { max: MAX_FIELDS });
    const [row] = await tx
      .insert(customField)
      .values({
        ...createdByActor(),
        label: cleanText(input.label),
        fieldType: input.fieldType,
        entityType: input.entityType,
        required: input.required,
        copyOnRepeat: input.copyOnRepeat,
        companySettingsId,
        fieldOrder: existing!.n,
      })
      .returning();
    await writeOptions(tx, row!.id, input.options);
    return row!;
  });
  res.json((await showDtos([made]))[0]);
});

router.patch("/custom-fields/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await ownField(req);
  const input = patchBody(req, fieldBody);
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(customField)
      .set({
        ...updatedByActor(),
        label: cleanText(input.label),
        fieldType: input.fieldType,
        required: input.required,
        copyOnRepeat: input.copyOnRepeat,
      })
      .where(eq(customField.id, found.id))
      .returning();
    if (input.options) await writeOptions(tx, found.id, input.options);
    return row!;
  });
  res.json((await showDtos([updated]))[0]);
});

router.delete("/custom-fields/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await ownField(req);
  await db.delete(customField).where(eq(customField.id, found.id));
  res.json(ok("Deleted successfully"));
});
