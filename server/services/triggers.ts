/** Work order meter triggers: links, show DTOs and the work order a trigger stands for. */
import { eq } from "drizzle-orm";
import {
  asset,
  customer,
  customFieldValue,
  file,
  location,
  team,
  workOrderCategory,
  workOrderMeterTrigger,
  workOrderMeterTriggerAssignedTo,
  workOrderMeterTriggerCustomers,
  workOrderMeterTriggerFiles,
  type Tx,
} from "../db/index.ts";
import { assetMini, auditFields, byIds, fileMini, fileThumbnail, locationMini, named } from "../lib/dto.ts";
import { Priority, WorkOrderMeterTriggerCondition } from "../lib/enums.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";
import { linked, pick, teamMinis, userMinis, type Link } from "./links.ts";
import type { createWorkOrder } from "./work-orders.ts";

export type TriggerRow = typeof workOrderMeterTrigger.$inferSelect;
type WorkOrderInput = Parameters<typeof createWorkOrder>[0];

export const triggerLinks = {
  assignedTo: { table: workOrderMeterTriggerAssignedTo, owner: "workOrderMeterTriggerId", ref: "assignedToId" },
  customers: { table: workOrderMeterTriggerCustomers, owner: "workOrderMeterTriggerId", ref: "customersId" },
  files: { table: workOrderMeterTriggerFiles, owner: "workOrderMeterTriggerId", ref: "filesId" },
} satisfies Record<string, Link>;

/** Java `getWorkOrderFromWorkOrderBase`: the due date and customers are not carried over. */
export async function workOrderInput(row: TriggerRow, tx: Tx): Promise<WorkOrderInput> {
  const [assigned, files, custom] = await Promise.all([
    linked(triggerLinks.assignedTo, [row.id], tx),
    linked(triggerLinks.files, [row.id], tx),
    tx.select().from(customFieldValue).where(eq(customFieldValue.workOrderMeterTriggerId, row.id)),
  ]);
  return {
    companyId: row.companyId,
    title: row.title,
    description: row.description,
    priority: Priority[row.priority ?? 0],
    estimatedDuration: row.estimatedDuration,
    requiredSignature: row.requiredSignature,
    imageId: row.imageId,
    categoryId: row.categoryId,
    locationId: row.locationId,
    teamId: row.teamId,
    primaryUserId: row.primaryUserId,
    assetId: row.assetId,
    assignedToIds: assigned.get(row.id) ?? [],
    fileIds: files.get(row.id) ?? [],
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
    customers: pick(customers, customerIds.get(row.id)).map((c) => ({ id: c.id, name: c.name })),
    asset: assetMini(assets.get(row.assetId ?? 0)),
    files: pick(files, fileIds.get(row.id)).map((f) => fileMini(f)!),
    image: fileThumbnail(files.get(row.imageId ?? 0)),
    customFieldValues: custom.get(row.id) ?? [],
    recurrent: row.recurrent,
    name: row.name,
    triggerCondition: WorkOrderMeterTriggerCondition[row.triggerCondition]!,
    value: row.value,
    waitBefore: row.waitBefore,
  }));
}
