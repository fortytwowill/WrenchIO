/** Response shapes of work orders and everything that shares Java's `WorkOrderBaseShowDTO`. */
import { eq, inArray } from "drizzle-orm";
import {
  asset,
  customer,
  db,
  file,
  location,
  preventiveMaintenance,
  request,
  team,
  workOrder,
  workOrderCategory,
  workOrderFiles,
  type Tx,
} from "../db/index.ts";
import {
  assetMini,
  auditFields,
  byIds,
  customerMini,
  fileMini,
  fileShow,
  fileThumbnail,
  locationMini,
  named,
  teamMini,
  userMinis,
} from "../lib/dto.ts";
import { enumName, Priority, StatusStatus } from "../lib/enums.ts";
import { linked, teamUsers } from "./links.ts";
import { type BaseLinks, baseLinks } from "./planning-base.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";

export interface BaseRow {
  id: number;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: Date;
  updatedAt: Date;
  dueDate: Date | null;
  priority: number | null;
  estimatedDuration: number;
  estimatedStartDate: Date | null;
  description: string | null;
  title: string;
  requiredSignature: boolean;
  categoryId: number | null;
  locationId: number | null;
  teamId: number | null;
  primaryUserId: number | null;
  assetId: number | null;
  imageId: number | null;
}

/** `AuditShowDTO` plus every `WorkOrderBaseShowDTO` field, in the order of `rows`. */
export async function workOrderBaseShows(rows: BaseRow[], links: BaseLinks): Promise<Record<string, unknown>[]> {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [assigned, chosen, attached, customFieldValues] = await Promise.all([
    linked(links.assignedTo, ids),
    linked(links.customers, ids),
    linked(links.files, ids),
    customFieldValuesByOwner(links.files.owner, ids),
  ]);
  const teamIds = [...new Set(rows.map((r) => r.teamId).filter((id) => id !== null))];
  const members = await linked(teamUsers, teamIds);
  const [users, categories, locations, teams, assets, customers, files] = await Promise.all([
    userMinis([
      ...rows.map((r) => r.primaryUserId),
      ...[...assigned.values()].flat(),
      ...[...members.values()].flat(),
    ]),
    byIds(workOrderCategory, rows.map((r) => r.categoryId)),
    byIds(location, rows.map((r) => r.locationId)),
    byIds(team, teamIds),
    byIds(asset, rows.map((r) => r.assetId)),
    byIds(customer, [...chosen.values()].flat()),
    byIds(file, [...rows.map((r) => r.imageId), ...[...attached.values()].flat()]),
  ]);
  return rows.map((row) => {
    const memberIds = row.teamId ? (members.get(row.teamId) ?? []) : [];
    const teamRow = row.teamId ? teams.get(row.teamId) : null;
    return {
      ...auditFields(row),
      dueDate: row.dueDate,
      priority: enumName(Priority, row.priority) ?? "NONE",
      estimatedDuration: row.estimatedDuration,
      estimatedStartDate: row.estimatedStartDate,
      description: row.description,
      title: row.title,
      requiredSignature: row.requiredSignature,
      category: named(row.categoryId ? categories.get(row.categoryId) : null),
      location: locationMini(row.locationId ? locations.get(row.locationId) : null),
      team: teamRow ? { ...teamMini(teamRow, memberIds.map((id) => users.get(id) ?? null)), userIds: memberIds } : null,
      primaryUser: row.primaryUserId ? (users.get(row.primaryUserId) ?? null) : null,
      assignedTo: (assigned.get(row.id) ?? []).map((id) => users.get(id)),
      customers: (chosen.get(row.id) ?? []).map((id) => customerMini(customers.get(id))),
      asset: assetMini(row.assetId ? assets.get(row.assetId) : null),
      files: (attached.get(row.id) ?? []).map((id) => fileMini(files.get(id))),
      image: fileThumbnail(row.imageId ? files.get(row.imageId) : null),
      customFieldValues: customFieldValues.get(row.id) ?? [],
    };
  });
}

/** Rows of the given ids, in the order given. */
export async function orderedWorkOrders(ids: number[]): Promise<(typeof workOrder.$inferSelect)[]> {
  if (!ids.length) return [];
  const rows = await db.select().from(workOrder).where(inArray(workOrder.id, ids));
  const found = new Map(rows.map((r) => [r.id, r]));
  return ids.flatMap((id) => found.get(id) ?? []);
}

/** Java `WorkOrderShowDTO` for each id, order kept. */
export async function workOrderShows(ids: number[]): Promise<Record<string, unknown>[]> {
  const rows = await orderedWorkOrders(ids);
  const [bases, completers, requests, maintenances] = await Promise.all([
    workOrderBaseShows(rows, baseLinks.workOrder),
    userMinis(rows.map((r) => r.completedById)),
    byIds(request, rows.map((r) => r.parentRequestId)),
    byIds(preventiveMaintenance, rows.map((r) => r.parentPreventiveMaintenanceId)),
  ]);
  const audio = await byIds(file, [...requests.values()].map((r) => r.audioDescriptionId));
  return rows.map((row, index) => {
    const parent = row.parentRequestId ? requests.get(row.parentRequestId) : null;
    const pm = row.parentPreventiveMaintenanceId ? maintenances.get(row.parentPreventiveMaintenanceId) : null;
    const audioFile = parent?.audioDescriptionId ? audio.get(parent.audioDescriptionId) : null;
    return {
      ...bases[index],
      completedBy: row.completedById ? (completers.get(row.completedById) ?? null) : null,
      completedOn: row.completedOn,
      archived: row.archived,
      parentRequest: parent ? { ...auditFields(parent), title: parent.title, customId: parent.customId } : null,
      parentPreventiveMaintenance: pm ? { id: pm.id, name: pm.name, title: pm.title, customId: pm.customId } : null,
      signature: row.signature,
      status: enumName(StatusStatus, row.status) ?? "OPEN",
      timerStatusRevision: row.timerStatusRevision,
      feedback: row.feedback,
      audioDescription: audioFile ? fileShow(audioFile) : null,
      customId: row.customId,
    };
  });
}

export async function workOrderShow(id: number): Promise<Record<string, unknown>> {
  const [shown] = await workOrderShows([id]);
  return shown!;
}

export const miniOf = (row: typeof workOrder.$inferSelect) => ({
  id: row.id,
  title: row.title,
  dueDate: row.dueDate,
  customId: row.customId,
  status: enumName(StatusStatus, row.status) ?? "OPEN",
  createdAt: row.createdAt,
});

/** Java `WorkOrderMiniDTO` for each id, order kept. */
export async function workOrderMinis(ids: number[]) {
  return (await orderedWorkOrders(ids)).map(miniOf);
}

/** Java `WorkOrderBaseMiniDTO`. */
export const baseMiniOf = (row: typeof workOrder.$inferSelect) => ({
  ...miniOf(row),
  priority: enumName(Priority, row.priority) ?? "NONE",
});

/** File rows of a work order, for the file endpoints. */
export async function workOrderFileRows(workOrderId: number, tx: Tx | typeof db = db): Promise<(typeof file.$inferSelect)[]> {
  const rows = await tx
    .select({ file })
    .from(workOrderFiles)
    .innerJoin(file, eq(file.id, workOrderFiles.filesId))
    .where(eq(workOrderFiles.workOrderId, workOrderId));
  return rows.map((r) => r.file);
}
