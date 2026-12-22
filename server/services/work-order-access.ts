/** Who is on a work order, and who may see, edit or delete it (Java `WorkOrder.canBe*By`). */
import { and, eq, exists, inArray, or, sql, type SQL } from "drizzle-orm";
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

/** On the actor's own list: assigned to, primary user, or a member of the team. */
export function assignedToMe(): SQL {
  const me = actor().id;
  return or(
    exists(
      db
        .select({ x: sql`1` })
        .from(workOrderAssignedTo)
        .where(and(eq(workOrderAssignedTo.workOrderId, workOrder.id), eq(workOrderAssignedTo.assignedToId, me))),
    ),
    eq(workOrder.primaryUserId, me),
    inArray(
      workOrder.teamId,
      db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, me)),
    ),
  )!;
}

/**
 * The one rule for which work orders a person may see. Direct open, search, the calendar, and the
 * asset, location and part lists all use it, so they cannot disagree.
 */
export function viewableWhere(): SQL {
  // Raised from a request this actor made: visible even without the work order permission.
  const raisedByMe = exists(
    db
      .select({ x: sql`1` })
      .from(request)
      .where(and(eq(request.id, workOrder.parentRequestId), eq(request.createdBy, actor().id))),
  );
  if (!can("view", "WORK_ORDERS")) return raisedByMe;
  if (can("viewOther", "WORK_ORDERS")) return sql`true`;
  return or(eq(workOrder.createdBy, actor().id), assignedToMe(), raisedByMe)!;
}

/** Whether the actor may open this work order; the same rule as the lists, checked in the database. */
export async function canViewWorkOrder(row: WorkOrderRow): Promise<boolean> {
  const [hit] = await db
    .select({ id: workOrder.id })
    .from(workOrder)
    .where(and(eq(workOrder.id, row.id), viewableWhere()))
    .limit(1);
  return hit !== undefined;
}

export async function canEditWorkOrder(row: WorkOrderRow): Promise<boolean> {
  return can("editOther", "WORK_ORDERS") || row.createdBy === actor().id || (await workOrderUserIds(row)).includes(actor().id);
}

/** Comments follow edit rights; a requester may still talk on the work order raised from their request. */
export async function canCommentWorkOrder(row: WorkOrderRow): Promise<boolean> {
  if (await canEditWorkOrder(row)) return true;
  if (!row.parentRequestId) return false;
  const [parent] = await db.select({ createdBy: request.createdBy }).from(request).where(eq(request.id, row.parentRequestId));
  return parent?.createdBy === actor().id;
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
