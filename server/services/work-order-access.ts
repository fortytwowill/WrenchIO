/** Who is on a work order, and who may see, edit or delete it (Java `WorkOrder.canBe*By`). */
import { eq, inArray } from "drizzle-orm";
import {
  db,
  request,
  tTeamUserAssociations,
  workOrder,
  workOrderAssignedTo,
  type Tx,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { canReach } from "../lib/tenant.ts";

export type WorkOrderRow = typeof workOrder.$inferSelect;

/** Primary user, team members and additional assignees, without duplicates, ordered by id. */
export async function workOrderUserIds(row: WorkOrderRow, tx: Tx | typeof db = db): Promise<number[]> {
  const assigned = await tx
    .select({ id: workOrderAssignedTo.assignedToId })
    .from(workOrderAssignedTo)
    .where(eq(workOrderAssignedTo.workOrderId, row.id));
  const team = row.teamId
    ? await tx
        .select({ id: tTeamUserAssociations.idUser })
        .from(tTeamUserAssociations)
        .where(eq(tTeamUserAssociations.idTeam, row.teamId))
    : [];
  const ids = new Set([...assigned, ...team].map((r) => r.id));
  if (row.primaryUserId) ids.add(row.primaryUserId);
  return [...ids].sort((a, b) => a - b);
}

export async function teamIdsOfUser(userId: number): Promise<number[]> {
  const rows = await db
    .select({ id: tTeamUserAssociations.idTeam })
    .from(tTeamUserAssociations)
    .where(eq(tTeamUserAssociations.idUser, userId));
  return rows.map((r) => r.id);
}

const isAssigned = async (row: WorkOrderRow) => (await workOrderUserIds(row)).includes(actor().id);

export async function canViewWorkOrder(row: WorkOrderRow): Promise<boolean> {
  const me = actor().id;
  if (can("view", "WORK_ORDERS") && (can("viewOther", "WORK_ORDERS") || row.createdBy === me || (await isAssigned(row))))
    return true;
  if (!row.parentRequestId) return false;
  const [parent] = await db
    .select({ createdBy: request.createdBy })
    .from(request)
    .where(eq(request.id, row.parentRequestId));
  return parent?.createdBy === me;
}

export async function canEditWorkOrder(row: WorkOrderRow): Promise<boolean> {
  return can("editOther", "WORK_ORDERS") || row.createdBy === actor().id || (await isAssigned(row));
}

export const canDeleteWorkOrder = (row: WorkOrderRow): boolean =>
  can("deleteOther", "WORK_ORDERS") || row.createdBy === actor().id;

export async function findWorkOrder(id: number, tx: Tx | typeof db = db): Promise<WorkOrderRow> {
  const [row] = await tx.select().from(workOrder).where(eq(workOrder.id, id));
  if (!row) throw notFound();
  if (!canReach(row.companyId)) throw forbidden();
  return row;
}

/** Loads a work order the actor may see, or fails with 404/403. */
export async function viewableWorkOrder(id: number): Promise<WorkOrderRow> {
  const row = await findWorkOrder(id);
  if (!(await canViewWorkOrder(row))) throw forbidden();
  return row;
}

export async function editableWorkOrder(id: number, tx: Tx | typeof db = db): Promise<WorkOrderRow> {
  const row = await findWorkOrder(id, tx);
  if (!(await canEditWorkOrder(row))) throw forbidden();
  return row;
}

/** Row lock shared by status changes and timers. */
export async function lockWorkOrder(id: number, tx: Tx): Promise<WorkOrderRow> {
  const [row] = await tx.select().from(workOrder).where(eq(workOrder.id, id)).for("update");
  if (!row) throw notFound();
  if (!canReach(row.companyId)) throw forbidden();
  return row;
}

export const workOrdersByIds = (ids: number[]) =>
  ids.length ? db.select().from(workOrder).where(inArray(workOrder.id, ids)) : Promise.resolve([]);
