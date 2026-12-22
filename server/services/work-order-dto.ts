/** Response shapes of work orders and everything that shares Java's `WorkOrderBaseShowDTO`. */
import { eq, inArray } from "drizzle-orm";
import {
  asset,
  customer,
  db,
  file,
  location,
  ownUser,
  preventiveMaintenance,
  request,
  tTeamUserAssociations,
  team,
  workOrder,
  workOrderAssignedTo,
  workOrderCategory,
  workOrderCustomers,
  workOrderFiles,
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
  userMini,
  type UserMini,
} from "../lib/dto.ts";
import { enumName, Priority, StatusStatus } from "../lib/enums.ts";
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

/** Many-to-many and child rows of each record, keyed by record id. */
export interface BaseLinks {
  assignedTo: Map<number, number[]>;
  customers: Map<number, number[]>;
  files: Map<number, number[]>;
  customFieldValues: Map<number, unknown[]>;
}

export function grouped<T>(rows: T[], key: (row: T) => number, value: (row: T) => number): Map<number, number[]> {
  const map = new Map<number, number[]>();
  for (const row of rows) {
    const list = map.get(key(row));
    if (list) list.push(value(row));
    else map.set(key(row), [value(row)]);
  }
  return map;
}

export async function userMinisById(ids: (number | null | undefined)[]): Promise<Map<number, UserMini>> {
  const users = await byIds(ownUser, ids);
  const images = await byIds(file, [...users.values()].map((u) => u.imageId));
  return new Map([...users.values()].map((u) => [u.id, userMini(u, u.imageId ? images.get(u.imageId) : null)!]));
}

/** `AuditShowDTO` plus every `WorkOrderBaseShowDTO` field, in the order of `rows`. */
export async function workOrderBaseShows(rows: BaseRow[], links: BaseLinks): Promise<Record<string, unknown>[]> {
  const teamIds = [...new Set(rows.map((r) => r.teamId).filter((id) => id !== null))];
  const members = teamIds.length
    ? await db.select().from(tTeamUserAssociations).where(inArray(tTeamUserAssociations.idTeam, teamIds))
    : [];
  const membersByTeam = grouped(members, (m) => m.idTeam, (m) => m.idUser);
  const [users, categories, locations, teams, assets, customers, files] = await Promise.all([
    userMinisById([
      ...rows.map((r) => r.primaryUserId),
      ...[...links.assignedTo.values()].flat(),
      ...members.map((m) => m.idUser),
    ]),
    byIds(workOrderCategory, rows.map((r) => r.categoryId)),
    byIds(location, rows.map((r) => r.locationId)),
    byIds(team, teamIds),
    byIds(asset, rows.map((r) => r.assetId)),
    byIds(customer, [...links.customers.values()].flat()),
    byIds(file, [...rows.map((r) => r.imageId), ...[...links.files.values()].flat()]),
  ]);
  return rows.map((row) => {
    const memberIds = row.teamId ? (membersByTeam.get(row.teamId) ?? []) : [];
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
      assignedTo: (links.assignedTo.get(row.id) ?? []).map((id) => users.get(id)),
      customers: (links.customers.get(row.id) ?? []).map((id) => customerMini(customers.get(id))),
      asset: assetMini(row.assetId ? assets.get(row.assetId) : null),
      files: (links.files.get(row.id) ?? []).map((id) => fileMini(files.get(id))),
      image: fileThumbnail(row.imageId ? files.get(row.imageId) : null),
      customFieldValues: links.customFieldValues.get(row.id) ?? [],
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

export async function workOrderLinks(ids: number[]): Promise<BaseLinks> {
  if (!ids.length) return { assignedTo: new Map(), customers: new Map(), files: new Map(), customFieldValues: new Map() };
  const [assigned, customers, files, customFieldValues] = await Promise.all([
    db.select().from(workOrderAssignedTo).where(inArray(workOrderAssignedTo.workOrderId, ids)),
    db.select().from(workOrderCustomers).where(inArray(workOrderCustomers.workOrderId, ids)),
    db.select().from(workOrderFiles).where(inArray(workOrderFiles.workOrderId, ids)),
    customFieldValuesByOwner("workOrderId", ids),
  ]);
  return {
    assignedTo: grouped(assigned, (r) => r.workOrderId, (r) => r.assignedToId),
    customers: grouped(customers, (r) => r.workOrderId, (r) => r.customersId),
    files: grouped(files, (r) => r.workOrderId, (r) => r.filesId),
    customFieldValues,
  };
}

/** Java `WorkOrderShowDTO` for each id, order kept. */
export async function workOrderShows(ids: number[]): Promise<Record<string, unknown>[]> {
  const rows = await orderedWorkOrders(ids);
  const links = await workOrderLinks(rows.map((r) => r.id));
  const [bases, completers, requests, maintenances] = await Promise.all([
    workOrderBaseShows(rows, links),
    userMinisById(rows.map((r) => r.completedById)),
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
export async function workOrderFileRows(workOrderId: number): Promise<(typeof file.$inferSelect)[]> {
  const rows = await db
    .select({ file })
    .from(workOrderFiles)
    .innerJoin(file, eq(file.id, workOrderFiles.filesId))
    .where(eq(workOrderFiles.workOrderId, workOrderId));
  return rows.map((r) => r.file);
}
