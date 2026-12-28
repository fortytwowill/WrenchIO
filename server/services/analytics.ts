import { and, between, eq, inArray, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Request } from "express";
import { z } from "zod";
import { additionalCost, db, labor, ownUser, part, partQuantity, request, role, workOrder } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { StatusStatus } from "../lib/enums.ts";
import { forbidden } from "../lib/errors.ts";
import { body } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { laborCost, rateVisibility } from "./labors.ts";
import { workingRole } from "./audience.ts";
import { viewableWhere } from "./work-order-access.ts";

export const COMPLETE = StatusStatus.indexOf("COMPLETE");

const DAY = 86_400_000;
export const HOUR = 3_600_000;

/** Whole units between two dates, truncated toward zero as Java's TimeUnit does. */
export const diff = (from: Date, to: Date, unit: number): number => Math.trunc((to.getTime() - from.getTime()) / unit);
export const days = (from: Date, to: Date): number => diff(from, to, DAY);
export const intDiv = (a: number, b: number): number => (b === 0 ? 0 : Math.trunc(a / b));
export const sum = <T>(rows: T[], value: (row: T) => number): number => rows.reduce((total, row) => total + value(row), 0);

/** Jackson's `java.util.Date` notation. */
export const javaDate = (date: Date): string => date.toISOString().replace("Z", "+00:00");

export const startOfDay = (date: Date): Date => new Date(Math.floor(date.getTime() / DAY) * DAY);
export const addDays = (date: Date, n: number): Date => new Date(date.getTime() + n * DAY);

export interface Range {
  start: Date;
  end: Date;
}

const dateRange = z.object({ start: z.coerce.date(), end: z.coerce.date() });

/** Up to 15 consecutive day-aligned segments covering the range. */
export function buckets({ start, end }: Range): { from: Date; to: Date }[] {
  const last = startOfDay(end);
  let from = startOfDay(start);
  const total = days(from, addDays(last, 1));
  const points = Math.min(15, total);
  const result: { from: Date; to: Date }[] = [];
  for (let i = 0; i < points; i++) {
    let to = addDays(from, Math.trunc(total / points));
    if (to > last) to = last;
    result.push({ from, to });
    from = to;
  }
  return result;
}

/** The company analytics are computed for: the actor's own, or one of their child companies. */
export function analyticsCompany(req: Request): number {
  if (!can("view", "ANALYTICS")) throw forbidden();
  const who = actor();
  const raw = req.query.companyId;
  if (raw === undefined || raw === "") return who.companyId;
  const id = Number(raw);
  if (id !== who.companyId && !who.childCompanyIds.includes(id)) throw forbidden();
  return id;
}

export function rangeAndCompany(req: Request): { range: Range; companyId: number } {
  const companyId = analyticsCompany(req);
  return { companyId, range: body(req, dateRange) };
}

export const parseRange = (req: Request): Range => body(req, dateRange);

export const inRange = (column: PgColumn, { start, end }: Range): SQL => between(column, start, end);

export type WorkOrderRow = typeof workOrder.$inferSelect;

export const workOrders = (...where: (SQL | undefined)[]): Promise<WorkOrderRow[]> =>
  db.select().from(workOrder).where(and(...where));

/** For figures open to people without the analytics permission: only the work orders they may see count. */
export const countedWhere = (): SQL | undefined => (can("view", "ANALYTICS") ? undefined : viewableWhere());

export const createdBetween = (companyId: number, range: Range): Promise<WorkOrderRow[]> =>
  workOrders(eq(workOrder.companyId, companyId), inRange(workOrder.createdAt, range));

/** createdAt of the request a work order came from, else its own. */
export async function realCreatedAt(rows: WorkOrderRow[]): Promise<(row: WorkOrderRow) => Date> {
  const ids = rows.flatMap((r) => (r.parentRequestId == null ? [] : [r.parentRequestId]));
  const parents = ids.length
    ? await db.select({ id: request.id, createdAt: request.createdAt }).from(request).where(inArray(request.id, ids))
    : [];
  const byId = new Map(parents.map((p) => [p.id, p.createdAt]));
  return (row) => (row.parentRequestId == null ? undefined : byId.get(row.parentRequestId)) ?? row.createdAt;
}

/** Mean days from creation to completion. */
export async function averageAge(completed: WorkOrderRow[]): Promise<number> {
  const createdAt = await realCreatedAt(completed);
  const ages = completed.flatMap((w) => (w.completedOn ? [days(createdAt(w), w.completedOn)] : []));
  return intDiv(sum(ages, (a) => a), ages.length);
}

export const laborsOf = async (rows: WorkOrderRow[]) =>
  rows.length
    ? db
        .select()
        .from(labor)
        .where(
          inArray(
            labor.workOrderId,
            rows.map((w) => w.id),
          ),
        )
    : [];

/** Whether labour counts towards a total cost; the labour cost itself is always reported. */
export const includeLabor = (): boolean => actor().preferences.laborCostInTotalCost;

/** `visibleRates` leaves out the labour of people whose rate the actor may not see. */
export async function workOrderCosts(rows: WorkOrderRow[], { visibleRates = false } = {}) {
  const ids = rows.map((w) => w.id);
  const [labors, extras, parts] = ids.length
    ? await Promise.all([
        db.select().from(labor).where(inArray(labor.workOrderId, ids)),
        db.select({ cost: additionalCost.cost }).from(additionalCost).where(inArray(additionalCost.workOrderId, ids)),
        db
          .select({ cost: part.cost, quantity: partQuantity.quantity })
          .from(partQuantity)
          .innerJoin(part, eq(part.id, partQuantity.partId))
          .where(inArray(partQuantity.workOrderId, ids)),
      ])
    : [[], [], []];
  const priced = visibleRates ? labors.filter(await rateVisibility(labors)) : labors;
  return {
    laborCost: sum(priced, laborCost),
    laborTime: sum(labors, (l) => l.duration),
    additionalCost: sum(extras, (c) => c.cost),
    partCost: sum(parts, (p) => p.cost * p.quantity),
  };
}

/** Members of the company who carry out work (not requesters or view-only accounts). */
export const workers = (companyId: number) =>
  db
    .select({ id: ownUser.id, firstName: ownUser.firstName, lastName: ownUser.lastName })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .where(and(eq(ownUser.companyId, companyId), workingRole()))
    .orderBy(ownUser.id);
