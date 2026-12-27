/** Work order meter triggers: links, show DTOs and the work order a trigger stands for. */
import { eq } from "drizzle-orm";
import {
  asset,
  customer,
  customFieldValue,
  file,
  location,
  workOrderCategory,
  workOrderMeterTrigger,
  type Tx,
} from "../db/index.ts";
import { assetMini, auditFields, byIds, fileMini, fileThumbnail, locationMini, named, userMinis, customerMini } from "../lib/dto.ts";
import { Priority, WorkOrderMeterTriggerCondition } from "../lib/enums.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";
import { linked, pick, teamMinis } from "./links.ts";
import { baseLinks, workOrderFrom } from "./planning-base.ts";

export type TriggerRow = typeof workOrderMeterTrigger.$inferSelect;

export const triggerLinks = baseLinks.trigger;

/** The work order a trigger stands for. */
export async function workOrderInput(row: TriggerRow, tx: Tx) {
  const custom = await tx.select().from(customFieldValue).where(eq(customFieldValue.workOrderMeterTriggerId, row.id));
  return {
    ...(await workOrderFrom(row, triggerLinks, tx)),
    customFields: custom.map((c) => ({ id: c.customFieldId, value: c.value ?? "" })),
  };
}

/** `WorkOrderMeterTriggerShowDTO` for many rows at once. */
export async function triggerShows(rows: TriggerRow[]) {
  const ids = rows.map((r) => r.id);
  const [assigned, customerIds, fileIds, custom] = await Promise.all([
    linked(triggerLinks.assignedTo, ids),
    linked(triggerLinks.customers, ids),
    linked(triggerLinks.files, ids),
    customFieldValuesByOwner("workOrderMeterTriggerId", ids),
  ]);
  const all = (map: Map<number, number[]>) => [...map.values()].flat();
  const [users, teams, customers, files, categories, locations, assets] = await Promise.all([
    userMinis([...all(assigned), ...rows.map((r) => r.primaryUserId)]),
    teamMinis(rows.flatMap((r) => (r.teamId == null ? [] : [r.teamId]))),
    byIds(customer, all(customerIds)),
    byIds(file, [...all(fileIds), ...rows.map((r) => r.imageId)]),
    byIds(workOrderCategory, rows.map((r) => r.categoryId)),
    byIds(location, rows.map((r) => r.locationId)),
    byIds(asset, rows.map((r) => r.assetId)),
  ]);
  return rows.map((row) => ({
    ...auditFields(row),
    dueDate: row.dueDate,
    priority: Priority[row.priority ?? 0],
    estimatedDuration: row.estimatedDuration,
    estimatedStartDate: row.estimatedStartDate,
    description: row.description,
    title: row.title,
    requiredSignature: row.requiredSignature,
    category: named(categories.get(row.categoryId ?? 0)),
    location: locationMini(locations.get(row.locationId ?? 0)),
    team: teams.get(row.teamId ?? 0) ?? null,
    primaryUser: users.get(row.primaryUserId ?? 0) ?? null,
    assignedTo: pick(users, assigned.get(row.id)),
    customers: pick(customers, customerIds.get(row.id)).map(customerMini),
    asset: assetMini(assets.get(row.assetId ?? 0)),
    files: pick(files, fileIds.get(row.id)).map((f) => fileMini(f)!),
    image: fileThumbnail(files.get(row.imageId ?? 0)),
    customFieldValues: custom.get(row.id) ?? [],
    name: row.name,
    triggerCondition: WorkOrderMeterTriggerCondition[row.triggerCondition]!,
    value: row.value,
  }));
}
