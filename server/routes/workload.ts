/** `/workload` (Java WorkloadController): resource planning by company-local day. */
import { and, asc, between, eq, exists, inArray, isNull, ne, notExists, notInArray, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
  db,
  ownUser,
  role,
  shiftConfiguration,
  shiftConfigurationDays,
  shiftConfigurationExceptions,
  tTeamUserAssociations,
  workOrder,
  workOrderAssignedTo,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { enumName, RoleCode, StatusStatus } from "../lib/enums.ts";
import { forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { addDays, fromWall, toWall } from "../services/recurrence.ts";
import { canEditWorkOrder } from "../services/work-order-access.ts";
import { recordWorkOrderRevision } from "../services/work-order-audit.ts";

export const router = Router();

type WorkOrderRow = typeof workOrder.$inferSelect;

function assertAccess(): void {
  if (!can("viewOther", "WORK_ORDERS") || !can("editOther", "PEOPLE_AND_TEAMS")) throw forbidden();
}

/** `YYYY-MM-DD` of an instant in the company's zone. */
function localDate(at: Date, zone: string): string {
  const wall = toWall(at, zone);
  return new Date(Date.UTC(wall.year, wall.month - 1, wall.day)).toISOString().slice(0, 10);
}

const atHour = (date: string, hour: number, zone: string): Date => {
  const [year, month, day] = date.split("-").map(Number);
  return fromWall({ year: year!, month: month!, day: day!, hour, minute: 0, second: 0 }, zone);
};

const workloadShow = (row: WorkOrderRow) => ({
  id: row.id,
  customId: row.customId,
  title: row.title,
  status: enumName(StatusStatus, row.status) ?? "OPEN",
  estimatedDuration: row.estimatedDuration,
  estimatedStartDate: row.estimatedStartDate,
  dueDate: row.dueDate,
});

/** Work orders a person works on (primary, assignee or team) starting within the range. */
async function workOrdersOf(userId: number, from: Date, to: Date): Promise<WorkOrderRow[]> {
  const assigned = db.select({ x: sql`1` }).from(workOrderAssignedTo).where(and(eq(workOrderAssignedTo.workOrderId, workOrder.id), eq(workOrderAssignedTo.assignedToId, userId)));
  const inTeam = db.select({ x: sql`1` }).from(tTeamUserAssociations).where(and(eq(tTeamUserAssociations.idTeam, workOrder.teamId), eq(tTeamUserAssociations.idUser, userId)));
  return db
    .select()
    .from(workOrder)
    .where(and(eq(workOrder.companyId, actor().companyId), or(eq(workOrder.primaryUserId, userId), exists(assigned), exists(inTeam)), between(workOrder.estimatedStartDate, from, to)))
    .orderBy(asc(workOrder.estimatedStartDate), asc(workOrder.id));
}

/** Minutes each person can work on a date, from their shift configuration and its exceptions. */
async function capacities(shiftIds: (number | null)[]) {
  const ids = shiftIds.filter((id) => id !== null);
  const [configs, days, exceptions] = ids.length
    ? await Promise.all([
        db.select().from(shiftConfiguration).where(inArray(shiftConfiguration.id, ids)),
        db.select().from(shiftConfigurationDays).where(inArray(shiftConfigurationDays.shiftConfigurationId, ids)),
        db.select().from(shiftConfigurationExceptions).where(inArray(shiftConfigurationExceptions.shiftConfigurationId, ids)),
      ])
    : [[], [], []];
  const weekdays = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
  return (shiftId: number | null, date: string): number => {
    if (!configs.some((c) => c.id === shiftId && c.enabled)) return 0;
    const exception = exceptions.find((e) => e.shiftConfigurationId === shiftId && new Date(e.exceptionDate).toISOString().slice(0, 10) === date);
    if (exception) return exception.enabled ? exception.availabilityMinutes : 0;
    const weekday = weekdays[new Date(`${date}T00:00:00Z`).getUTCDay()];
    return days.find((d) => d.shiftConfigurationId === shiftId && d.dayOfWeek === weekday && d.enabled)?.availabilityMinutes ?? 0;
  };
}

const list = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (v === undefined ? [] : [v].flat().flatMap((s) => s.split(",")).filter(Boolean)));
const overviewQuery = z.object({
  startDate: z.iso.date(),
  endDate: z.iso.date(),
  userIds: list.transform((ids) => ids.map(Number)).pipe(z.array(z.number().int())),
});

router.get("/workload/overview", requireClient, async (req, res) => {
  assertAccess();
  const query = overviewQuery.parse(req.query);
  const zone = actor().preferences.timeZone ?? "UTC";
  const start = new Date(`${query.startDate}T00:00:00Z`);
  const length = (new Date(`${query.endDate}T00:00:00Z`).getTime() - start.getTime()) / 86_400_000 + 1;
  if (length > 366) throw new HttpError(400, "errors.invalidField", { field: "endDate" });

  const people = await db
    .select({ id: ownUser.id, firstName: ownUser.firstName, lastName: ownUser.lastName, shiftId: ownUser.shiftConfigurationId })
    .from(ownUser)
    .leftJoin(role, eq(role.id, ownUser.roleId))
    .where(
      and(
        eq(ownUser.companyId, actor().companyId),
        query.userIds.length
          ? inArray(ownUser.id, query.userIds)
          : or(isNull(role.code), notInArray(role.code, [RoleCode.indexOf("REQUESTER"), RoleCode.indexOf("VIEW_ONLY")])),
      ),
    )
    .orderBy(asc(ownUser.id));
  const capacity = await capacities(people.map((p) => p.shiftId));
  const from = atHour(query.startDate, 0, zone);
  const to = addDays(atHour(query.endDate, 0, zone), 1, zone);
  const orders = new Map(await Promise.all(people.map(async (p) => [p.id, await workOrdersOf(p.id, from, to)] as const)));

  const days = [];
  const weekdays = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];
  for (let i = 0; i < length; i++) {
    const day = new Date(start.getTime() + i * 86_400_000);
    const date = day.toISOString().slice(0, 10);
    const users = people.map((p) => {
      const mine = orders.get(p.id)!.filter((w) => localDate(w.estimatedStartDate!, zone) === date);
      return {
        userId: p.id,
        fullName: `${p.firstName} ${p.lastName}`,
        capacityMinutes: capacity(p.shiftId, date),
        allocatedMinutes: mine.reduce((sum, w) => sum + w.estimatedDuration * 60, 0),
        workOrders: mine.map(workloadShow),
      };
    });
    days.push({
      date,
      dayOfWeek: weekdays[day.getUTCDay()],
      teamCapacityMinutes: users.reduce((sum, u) => sum + u.capacityMinutes, 0),
      teamAllocatedMinutes: users.reduce((sum, u) => sum + u.allocatedMinutes, 0),
      users,
    });
  }
  res.json({
    startDate: query.startDate,
    endDate: query.endDate,
    teamCapacityMinutes: days.reduce((sum, d) => sum + d.teamCapacityMinutes, 0),
    teamAllocatedMinutes: days.reduce((sum, d) => sum + d.teamAllocatedMinutes, 0),
    days,
  });
});

router.get("/workload/unscheduled", requireClient, async (req, res) => {
  assertAccess();
  const statuses = list.pipe(z.array(z.enum(StatusStatus))).parse(req.query.statuses);
  const complete = StatusStatus.indexOf("COMPLETE");
  const assigned = db.select({ x: sql`1` }).from(workOrderAssignedTo).where(eq(workOrderAssignedTo.workOrderId, workOrder.id));
  const rows = (
    await db
      .select()
      .from(workOrder)
      .where(
        and(
          eq(workOrder.companyId, actor().companyId),
          ne(workOrder.status, complete),
          or(isNull(workOrder.estimatedStartDate), eq(workOrder.estimatedDuration, 0), and(isNull(workOrder.primaryUserId), notExists(assigned), isNull(workOrder.teamId))),
        ),
      )
      .orderBy(asc(workOrder.id))
  ).filter((w) => !statuses.length || statuses.includes(StatusStatus[w.status!]!));

  const statusCounts: Record<string, number> = {};
  for (const w of rows) {
    const name = StatusStatus[w.status!]!;
    statusCounts[name] = (statusCounts[name] ?? 0) + 1;
  }
  const now = Date.now();
  const soon = now + 2 * 86_400_000;
  res.json({
    statusCounts,
    overdueCount: rows.filter((w) => w.dueDate && w.dueDate.getTime() < now).length,
    dueSoonCount: rows.filter((w) => w.dueDate && w.dueDate.getTime() >= now && w.dueDate.getTime() < soon).length,
    workOrders: rows.map(workloadShow),
  });
});

const scheduleBody = z.object({
  localDate: z.iso.date().nullish(),
  primaryUserId: z.number().int().nullish(),
  estimatedDuration: z.number().min(0).nullish(),
});

router.patch("/workload/work-orders/:id/schedule", requireClient, async (req, res) => {
  assertAccess();
  const input = body(req, scheduleBody);
  const row = await findOwned(workOrder, intParam(req));
  if (!(await canEditWorkOrder(row))) throw forbidden();
  const assigning = input.localDate != null;
  if (assigning && row.estimatedDuration <= 0 && input.estimatedDuration == null) throw new HttpError(400, "planning.durationRequired");
  if (assigning && input.primaryUserId == null) throw new HttpError(400, "planning.userRequired");

  let person: { id: number; firstName: string; lastName: string; shiftId: number | null } | null = null;
  if (input.primaryUserId != null) {
    const [found] = await db
      .select({ id: ownUser.id, firstName: ownUser.firstName, lastName: ownUser.lastName, shiftId: ownUser.shiftConfigurationId })
      .from(ownUser)
      .where(and(eq(ownUser.id, input.primaryUserId), eq(ownUser.companyId, actor().companyId)));
    if (!found) throw notFound("planning.userNotFound");
    person = found;
  }

  const duration = assigning && input.estimatedDuration != null ? input.estimatedDuration : row.estimatedDuration;
  let start: Date | null = null;
  if (assigning) {
    const zone = actor().preferences.timeZone ?? "UTC";
    const date = input.localDate!;
    const capacity = (await capacities([person!.shiftId]))(person!.shiftId, date);
    const dayStart = atHour(date, 0, zone);
    const others = (await workOrdersOf(person!.id, dayStart, addDays(dayStart, 1, zone))).filter((w) => w.id !== row.id);
    const required = duration * 60;
    const allocated = others.reduce((sum, w) => sum + w.estimatedDuration * 60, 0);
    if (allocated + required > capacity) {
      throw new HttpError(400, "planning.capacityExceeded", { date, required: Math.round(required), available: Math.round(Math.max(0, capacity - allocated)) });
    }
    // The first gap of the shift, which begins at 08:00.
    const shiftStart = atHour(date, 8, zone).getTime();
    const needed = duration * 3_600_000;
    let cursor = shiftStart;
    for (const other of others) {
      const otherStart = other.estimatedStartDate!.getTime();
      const otherEnd = otherStart + other.estimatedDuration * 3_600_000;
      if (otherEnd <= cursor) continue;
      if (cursor + needed <= otherStart) break;
      cursor = otherEnd;
    }
    if (others.length && cursor + needed > shiftStart + capacity * 60_000) {
      throw new HttpError(400, "planning.userUnavailable", { date });
    }
    start = new Date(cursor);
  }

  await db.transaction(async (tx) => {
    const [after] = await tx
      .update(workOrder)
      .set({ primaryUserId: person?.id ?? null, estimatedDuration: duration, estimatedStartDate: start, updatedBy: actor().id })
      .where(eq(workOrder.id, row.id))
      .returning();
    await recordWorkOrderRevision(row, after!, tx);
  });
  res.json({
    userId: person?.id ?? null,
    userFirstName: person?.firstName ?? null,
    userLastName: person?.lastName ?? null,
    estimatedStartDate: start,
  });
});
