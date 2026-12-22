import { and, asc, count, eq, inArray } from "drizzle-orm";
import { type Request, Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { companyCustomFieldOptions, customField, db, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields } from "../lib/dto.ts";
import { CustomFieldEntityType, CustomFieldType } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

type FieldRow = typeof customField.$inferSelect;

async function showDtos(rows: FieldRow[]) {
  const options = rows.length
    ? await db
        .select()
        .from(companyCustomFieldOptions)
        .where(inArray(companyCustomFieldOptions.fieldId, rows.map((f) => f.id)))
    : [];
  return rows.map((f) => ({
    ...auditFields(f),
    label: f.label,
    fieldType: f.fieldType,
    entityType: f.entityType,
    required: f.required,
    copyOnRepeat: f.copyOnRepeat,
    options: options.filter((o) => o.fieldId === f.id).map((o) => o.optionValue),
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

const switches = { required: z.boolean().nullish(), copyOnRepeat: z.boolean().nullish(), options: z.array(z.string()).nullish() };
const fieldBody = z.object({ label: z.string().trim().min(1), fieldType: z.enum(CustomFieldType), ...switches });

router.patch("/custom-fields/reorder", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const ids = body(req, z.array(z.number().int()));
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
    const [existing] = await tx
      .select({ n: count() })
      .from(customField)
      .where(and(eq(customField.companySettingsId, companySettingsId), eq(customField.entityType, input.entityType)));
    const [row] = await tx
      .insert(customField)
      .values({
        ...createdByActor(),
        label: cleanText(input.label),
        fieldType: input.fieldType,
        entityType: input.entityType,
        required: input.required ?? false,
        copyOnRepeat: input.copyOnRepeat ?? false,
        companySettingsId,
        fieldOrder: existing!.n,
      })
      .returning();
    await writeOptions(tx, row!.id, input.options ?? []);
    return row!;
  });
  res.json((await showDtos([made]))[0]);
});

router.patch("/custom-fields/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await ownField(req);
  const input = body(req, fieldBody);
  const updated = await db.transaction(async (tx) => {
    const [row] = await tx
      .update(customField)
      .set({
        ...updatedByActor(),
        label: cleanText(input.label),
        fieldType: input.fieldType,
        required: input.required ?? undefined,
        copyOnRepeat: input.copyOnRepeat ?? undefined,
      })
      .where(eq(customField.id, found.id))
      .returning();
    await writeOptions(tx, found.id, input.options ?? []);
    return row!;
  });
  res.json((await showDtos([updated]))[0]);
});

router.delete("/custom-fields/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await ownField(req);
  await db.transaction(async (tx) => {
    await writeOptions(tx, found.id, []);
    await tx.delete(customField).where(eq(customField.id, found.id));
  });
  res.json(ok("Deleted successfully"));
});
