/** What work orders, requests, preventive maintenances and meter triggers share: Java `WorkOrderBase`. */
import { z } from "zod";
import {
  asset,
  customer,
  db,
  file,
  location,
  ownUser,
  preventiveMaintenanceAssignedTo,
  preventiveMaintenanceCustomers,
  preventiveMaintenanceFiles,
  requestAssignedTo,
  requestCustomers,
  requestFiles,
  team,
  type Tx,
  workOrderAssignedTo,
  workOrderCategory,
  workOrderCustomers,
  workOrderFiles,
  workOrderMeterTriggerAssignedTo,
  workOrderMeterTriggerCustomers,
  workOrderMeterTriggerFiles,
} from "../db/index.ts";
import { enumName, Priority } from "../lib/enums.ts";
import { HttpError } from "../lib/errors.ts";
import { zBool, zCustomValues, zDate, zName, zRef, zRefs } from "../lib/inputs.ts";
import { assertAttachable, assertPickable, assertRefs, assertSettingsRefs } from "../lib/tenant.ts";
import type { CustomFieldOwner } from "./custom-fields.ts";
import { linked, type Link, setLinks, teamUsers } from "./links.ts";
import { cleanText } from "./sanitize.ts";

const linksOf = (tables: Record<"assignedTo" | "customers" | "files", Link["table"]>, owner: CustomFieldOwner) => ({
  assignedTo: { table: tables.assignedTo, owner, ref: "assignedToId" },
  customers: { table: tables.customers, owner, ref: "customersId" },
  files: { table: tables.files, owner, ref: "filesId" },
});
export type BaseLinks = ReturnType<typeof linksOf>;

export const baseLinks = {
  workOrder: linksOf({ assignedTo: workOrderAssignedTo, customers: workOrderCustomers, files: workOrderFiles }, "workOrderId"),
  request: linksOf({ assignedTo: requestAssignedTo, customers: requestCustomers, files: requestFiles }, "requestId"),
  preventiveMaintenance: linksOf(
    { assignedTo: preventiveMaintenanceAssignedTo, customers: preventiveMaintenanceCustomers, files: preventiveMaintenanceFiles },
    "preventiveMaintenanceId",
  ),
  trigger: linksOf(
    { assignedTo: workOrderMeterTriggerAssignedTo, customers: workOrderMeterTriggerCustomers, files: workOrderMeterTriggerFiles },
    "workOrderMeterTriggerId",
  ),
};

export const baseShape = {
  dueDate: zDate,
  priority: z.enum(Priority).nullable().default("NONE"),
  estimatedDuration: z
    .number()
    .nullish()
    .transform((value) => {
      if ((value ?? 0) < 0) throw new HttpError(406, "workOrders.negativeDuration");
      return value ?? 0;
    }),
  estimatedStartDate: zDate,
  description: z
    .string()
    .max(10_000)
    .nullish()
    .transform((v) => v ?? null),
  title: zName,
  requiredSignature: zBool,
  image: zRef,
  category: zRef,
  location: zRef,
  team: zRef,
  primaryUser: zRef,
  assignedTo: zRefs,
  customers: zRefs,
  files: zRefs,
  asset: zRef,
  customFields: zCustomValues,
};
export type BaseInput = z.infer<z.ZodObject<typeof baseShape>>;

/** Every record the body points at must belong to the actor's company, and new files and customers be ones they may add. */
export async function assertBaseRefs(input: Partial<BaseInput>, held?: { links: BaseLinks; row: { id: number; imageId: number | null } }): Promise<void> {
  const current = async (link: Link) => (held ? (await linked(link, [held.row.id])).get(held.row.id) : undefined) ?? [];
  await assertRefs(file, "image", input.image);
  await assertRefs(file, "files", input.files ?? []);
  await assertRefs(location, "location", input.location);
  await assertRefs(team, "team", input.team);
  await assertRefs(ownUser, "primaryUser", input.primaryUser);
  await assertRefs(ownUser, "assignedTo", input.assignedTo ?? []);
  await assertRefs(customer, "customers", input.customers ?? []);
  await assertRefs(asset, "asset", input.asset);
  await assertSettingsRefs(workOrderCategory, "category", input.category);
  if (input.customers?.length) await assertPickable(customer, input.customers, held && (await current(held.links.customers)));
  if (input.image || input.files?.length)
    await assertAttachable([input.image, ...(input.files ?? [])], held && [held.row.imageId, ...(await current(held.links.files))]);
}

/** Columns written by create and PATCH; what the input leaves out is undefined and stays as it is. */
export const baseColumns = (input: Partial<BaseInput>) => ({
  dueDate: input.dueDate,
  priority: input.priority && Priority.indexOf(input.priority),
  estimatedDuration: input.estimatedDuration,
  estimatedStartDate: input.estimatedStartDate,
  description: cleanText(input.description),
  title: cleanText(input.title),
  requiredSignature: input.requiredSignature,
  imageId: input.image,
  categoryId: input.category,
  locationId: input.location,
  teamId: input.team,
  primaryUserId: input.primaryUser,
  assetId: input.asset,
});

/** Replaces the people, customers and files the input names. */
export async function writeBaseLinks(tx: Tx, links: BaseLinks, id: number, input: Partial<Pick<BaseInput, "assignedTo" | "customers" | "files">>): Promise<void> {
  await setLinks(links.assignedTo, id, input.assignedTo, tx);
  await setLinks(links.customers, id, input.customers, tx);
  await setLinks(links.files, id, input.files, tx);
}

/** Ids of the people who work on a record: primary user, team members and assignees. */
export async function workers(row: { primaryUserId: number | null; teamId: number | null }, assignedTo: number[], tx: Tx | typeof db = db): Promise<number[]> {
  const members = row.teamId ? ((await linked(teamUsers, [row.teamId], tx)).get(row.teamId) ?? []) : [];
  return [...new Set([...(row.primaryUserId ? [row.primaryUserId] : []), ...members, ...assignedTo])];
}

interface Source {
  id: number;
  companyId: number;
  title: string;
  description: string | null;
  priority: number | null;
  estimatedDuration: number;
  requiredSignature: boolean;
  imageId: number | null;
  categoryId: number | null;
  locationId: number | null;
  teamId: number | null;
  primaryUserId: number | null;
  assetId: number | null;
}

/**
 * What a new work order takes from the request, preventive maintenance or trigger behind it. As in Java,
 * the due date, the start date and the customers are not carried over; a caller that keeps one adds it.
 */
export async function workOrderFrom(row: Source, links: BaseLinks, tx: Tx) {
  const [assigned, files] = await Promise.all([linked(links.assignedTo, [row.id], tx), linked(links.files, [row.id], tx)]);
  return {
    companyId: row.companyId,
    title: row.title,
    description: row.description,
    priority: enumName(Priority, row.priority),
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
  };
}
