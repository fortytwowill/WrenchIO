/** Time entries and the work order timer (Java `LaborService`). */
import { randomUUID } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { db, labor, ownUser, timeCategory, workOrder, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds } from "../lib/dto.ts";
import { enumName, ordinal, StatusStatus, TimeStatus } from "../lib/enums.ts";
import { conflict, notFound } from "../lib/errors.ts";
import { canEditWorkOrder, lockWorkOrder, type WorkOrderRow } from "./work-order-access.ts";
import { recordWorkOrderRevision } from "./work-order-audit.ts";
import { canViewPerson } from "./users.ts";
import { userMinisById } from "./work-order-dto.ts";

export type LaborRow = typeof labor.$inferSelect;
export const RUNNING = TimeStatus.indexOf("RUNNING");
export const STOPPED = TimeStatus.indexOf("STOPPED");

/** What a person earns is for those who may view that person, and for themselves. Without an assignee it is nobody's. */
export async function rateVisibility(rows: Pick<LaborRow, "assignedToId">[]): Promise<(row: Pick<LaborRow, "assignedToId">) => boolean> {
  const people = await byIds(ownUser, rows.map((r) => r.assignedToId));
  return ({ assignedToId }) => {
    if (assignedToId === null || assignedToId === actor().id) return true;
    const person = people.get(assignedToId);
    return person !== undefined && canViewPerson(person);
  };
}

/** `hourlyRate` and `cost` are null when the actor may not see the assignee's rate. */
export async function laborShows(rows: LaborRow[]): Promise<Record<string, unknown>[]> {
  const [rateShown, users, categories] = await Promise.all([
    rateVisibility(rows),
    userMinisById(rows.map((r) => r.assignedToId)),
    byIds(timeCategory, rows.map((r) => r.timeCategoryId)),
  ]);
  return rows.map((r) => {
    const category = r.timeCategoryId ? categories.get(r.timeCategoryId) : null;
    const hours = Math.floor(r.duration / 3600);
    const minutes = Math.floor(r.duration / 60);
    return {
      ...auditFields(r),
      duration: r.duration,
      version: r.version,
      timerRunId: r.timerRunId,
      assignedTo: r.assignedToId ? (users.get(r.assignedToId) ?? null) : null,
      includeToTotalTime: r.includeToTotalTime,
      logged: r.logged,
      hourlyRate: rateShown(r) ? r.hourlyRate : null,
      startedAt: r.startedAt,
      status: enumName(TimeStatus, r.status),
      timeCategory: category
        ? { ...auditFields(category), name: category.name, description: category.description, demo: category.isDemo }
        : null,
      demo: r.isDemo,
      cost: rateShown(r) ? laborCost(r) : null,
      endedAt: r.startedAt ? new Date(r.startedAt.getTime() + r.duration * 1000) : null,
      formattedDuration: [Math.floor(r.duration / 86_400), hours % 24, minutes - hours * 60, r.duration - minutes * 60],
    };
  });
}

export const laborCost = (row: Pick<LaborRow, "hourlyRate" | "duration">): number => Math.trunc((row.hourlyRate * row.duration) / 3600);

export async function laborShow(row: LaborRow): Promise<Record<string, unknown>> {
  const [shown] = await laborShows([row]);
  return shown!;
}

export const laborsOfWorkOrder = (workOrderId: number, tx: Tx | typeof db = db) =>
  tx.select().from(labor).where(eq(labor.workOrderId, workOrderId)).orderBy(asc(labor.id));

export const runningLabors = (workOrderId: number, tx: Tx | typeof db = db) =>
  tx
    .select()
    .from(labor)
    .where(and(eq(labor.workOrderId, workOrderId), eq(labor.logged, true), eq(labor.status, RUNNING)))
    .orderBy(asc(labor.id));

/** An entry without a rate takes the assignee's. */
export async function rateFor(hourlyRate: number, userId: number | null, tx: Tx | typeof db): Promise<number> {
  if (hourlyRate > 0 || !userId) return hourlyRate;
  const [user] = await tx.select({ rate: ownUser.rate }).from(ownUser).where(eq(ownUser.id, userId));
  return user && user.rate > 0 ? user.rate : hourlyRate;
}

/** Stops a running clock. The caller holds the work order's row lock. */
export async function stopLabor(row: LaborRow, tx: Tx): Promise<LaborRow> {
  if (row.status === STOPPED) return row;
  const elapsed = row.startedAt ? Math.floor((Date.now() - row.startedAt.getTime()) / 1000) : 0;
  const [stopped] = await tx
    .update(labor)
    .set({
      status: STOPPED,
      duration: row.duration + Math.max(0, elapsed),
      timerRunId: row.timerRunId ?? randomUUID(),
      version: row.version + 1,
      ...updatedByActor(),
    })
    .where(eq(labor.id, row.id))
    .returning();
  return stopped!;
}

/** Starting a timer also starts the work order. */
async function startWorkOrder(row: WorkOrderRow, tx: Tx): Promise<void> {
  const [after] = await tx
    .update(workOrder)
    .set({
      status: ordinal(StatusStatus, "IN_PROGRESS"),
      firstTimeToReact: row.firstTimeToReact ?? new Date(),
      ...updatedByActor(),
    })
    .where(eq(workOrder.id, row.id))
    .returning();
  await recordWorkOrderRevision(row, after!, tx);
}

export interface TimerRequest {
  start: boolean;
  laborId: number | null;
  timerRunId: string | null;
  version: number | null;
}

/** `POST /labors/work-order/{id}`: each person has one logged timer per work order. */
export async function controlTimer(workOrderId: number, request: TimerRequest): Promise<LaborRow> {
  const me = actor();
  return db.transaction(async (tx) => {
    const wo = await lockWorkOrder(workOrderId, tx);
    if (wo.companyId !== me.companyId || !(await canEditWorkOrder(wo))) throw notFound();
    const mine = await tx
      .select()
      .from(labor)
      .where(and(eq(labor.workOrderId, wo.id), eq(labor.logged, true), eq(labor.assignedToId, me.id)))
      .orderBy(asc(labor.id));
    if (request.start) {
      const now = new Date();
      await startWorkOrder(wo, tx);
      const current = mine[0];
      if (!current) {
        const [created] = await tx
          .insert(labor)
          .values({
            companyId: me.companyId,
            workOrderId: wo.id,
            assignedToId: me.id,
            hourlyRate: me.user.rate,
            startedAt: now,
            logged: true,
            status: RUNNING,
            timerRunId: randomUUID(),
            duration: 0,
            includeToTotalTime: true,
            isDemo: false,
            version: 0,
            ...createdByActor(),
          })
          .returning();
        return created!;
      }
      if (current.status === RUNNING && current.timerRunId) return current;
      const [resumed] = await tx
        .update(labor)
        .set({
          startedAt: current.status === RUNNING ? current.startedAt : now,
          status: RUNNING,
          timerRunId: randomUUID(),
          version: current.version + 1,
          ...updatedByActor(),
        })
        .where(eq(labor.id, current.id))
        .returning();
      return resumed!;
    }
    const { laborId, timerRunId, version } = request;
    if (laborId === null && timerRunId === null && version === null) {
      if (!mine[0]) throw notFound("workOrders.noTimer");
      return stopLabor(mine[0], tx);
    }
    if (laborId === null || timerRunId === null) throw conflict("workOrders.timerRunChanged");
    const target = mine.find((l) => l.id === laborId);
    if (!target) throw conflict("workOrders.laborTargetChanged");
    checkVersion(target, version);
    if (target.timerRunId !== timerRunId) throw conflict("workOrders.timerRunChanged");
    return stopLabor(target, tx);
  });
}

export function checkVersion(row: LaborRow, version: number | null): void {
  if (version === null) throw conflict("workOrders.laborVersionRequired");
  if (row.version !== version) throw conflict("workOrders.laborVersionConflict");
}
