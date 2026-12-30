/** Custom field VALUES on any record (Java CustomFieldValueService). Definitions belong to Accounts. */
import { and, asc, eq, inArray } from "drizzle-orm";
import { companyCustomFieldOptions, customField, customFieldValue, db, type Tx } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { createdByActor } from "../lib/audit.ts";
import type { CustomFieldEntityType } from "../lib/enums.ts";
import { HttpError } from "../lib/errors.ts";
import { cleanText } from "./sanitize.ts";

export type CustomFieldOwner =
  | "workOrderId"
  | "assetId"
  | "locationId"
  | "customerId"
  | "vendorId"
  | "partId"
  | "meterId"
  | "preventiveMaintenanceId"
  | "requestId"
  | "workOrderMeterTriggerId"
  | "purchaseOrderId";

export interface CustomFieldValueInput {
  id?: number | null;
  value?: string | null;
}

/**
 * Replaces a record's custom field values; undefined keeps them. `id` is the CustomField id; it must be a
 * field of this company for `entityType`. A field sent more than once keeps its last value.
 */
export async function setCustomFieldValues(
  entityType: CustomFieldEntityType,
  ownerColumn: CustomFieldOwner,
  ownerId: number,
  values: CustomFieldValueInput[] | undefined,
  tx: Tx | typeof db = db,
  companySettingsId: number = actor().companySettings.id,
): Promise<void> {
  if (!values) return;
  const fields = await tx
    .select({ id: customField.id })
    .from(customField)
    .where(and(eq(customField.companySettingsId, companySettingsId), eq(customField.entityType, entityType)));
  const known = new Set(fields.map((f) => f.id));
  if (values.some((v) => v.id == null || !known.has(v.id))) throw new HttpError(404, "assets.customFieldNotFound");
  await tx.delete(customFieldValue).where(eq(customFieldValue[ownerColumn], ownerId));
  if (values.length) {
    await tx.insert(customFieldValue).values(
      [...new Map(values.map((v) => [v.id!, v.value]))].map(([customFieldId, value]) => ({
        customFieldId,
        value: cleanText(value),
        [ownerColumn]: ownerId,
        ...createdByActor(),
      })),
    );
  }
}

export interface CustomFieldValueShow {
  customField: Record<string, unknown>;
  value: string | null;
}

/** The options of each field that has any, keyed by field id. */
export async function optionsByField(fieldIds: number[], tx: Tx | typeof db = db): Promise<Map<number, string[]>> {
  const out = new Map<number, string[]>();
  if (!fieldIds.length) return out;
  const rows = await tx.select().from(companyCustomFieldOptions).where(inArray(companyCustomFieldOptions.fieldId, fieldIds));
  for (const { fieldId, optionValue } of rows) {
    const list = out.get(fieldId);
    if (list) list.push(optionValue);
    else out.set(fieldId, [optionValue]);
  }
  return out;
}

/**
 * `CustomFieldValueShowDTO` lists for many records, keyed by owner id. Without the options of a choice
 * field: repeated in every value, they would multiply the size of a list. `/custom-fields` has them.
 */
export async function customFieldValuesByOwner(
  ownerColumn: CustomFieldOwner,
  ids: number[],
  tx: Tx | typeof db = db,
): Promise<Map<number, CustomFieldValueShow[]>> {
  const out = new Map<number, CustomFieldValueShow[]>();
  if (!ids.length) return out;
  const rows = await tx
    .select({ value: customFieldValue, field: customField })
    .from(customFieldValue)
    .innerJoin(customField, eq(customField.id, customFieldValue.customFieldId))
    .where(inArray(customFieldValue[ownerColumn], ids))
    .orderBy(asc(customFieldValue.id));
  for (const { value, field } of rows) {
    const owner = value[ownerColumn]!;
    const list = out.get(owner) ?? [];
    list.push({
      customField: {
        id: field.id,
        createdBy: field.createdBy,
        updatedBy: field.updatedBy,
        createdAt: field.createdAt,
        updatedAt: field.updatedAt,
        label: field.label,
        fieldType: field.fieldType,
        entityType: field.entityType,
        required: field.required,
        copyOnRepeat: field.copyOnRepeat,
        order: field.fieldOrder,
      },
      value: value.value,
    });
    out.set(owner, list);
  }
  return out;
}
