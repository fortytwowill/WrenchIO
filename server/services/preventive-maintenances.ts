/** Preventive maintenances: what they show, when they run next, and the work order they produce. */
import { and, desc, eq, inArray, or, type SQL, sql } from "drizzle-orm";
import {
  db,
  preventiveMaintenance,
  preventiveMaintenanceAssignedTo,
  schedule,
  scheduleDaysOfWeek,
  tTeamUserAssociations,
  workOrder,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { enumName, Priority, type RecurrenceType, StatusStatus } from "../lib/enums.ts";
import { forbidden } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { type FilterField, searchCriteria, type SearchFields, searchWhere } from "../lib/search.ts";
import { baseLinks, workers } from "./planning-base.ts";
import { addDays, addPeriod, LAST_DATE, nextOccurrence, occurrences, type Rule } from "./recurrence.ts";
import { workOrderBaseShows } from "./work-order-dto.ts";
import { joined, linked } from "./links.ts";
import { listedCompanies } from "../lib/tenant.ts";
import { pickedDay, timeZonesOf } from "./days.ts";

export type PmRow = typeof preventiveMaintenance.$inferSelect;
export type ScheduleRow = typeof schedule.$inferSelect;
export type ScheduleWithDays = ScheduleRow & { daysOfWeek: number[] };

const pm = preventiveMaintenance;
const links = baseLinks.preventiveMaintenance;

export const pmSearchFields: SearchFields = {
  id: pm.id,
  name: pm.name,
  title: pm.title,
  customId: pm.customId,
  description: pm.description,
  priority: { column: pm.priority, enum: Priority },
  estimatedDuration: pm.estimatedDuration,
  dueDate: pm.dueDate,
  estimatedStartDate: pm.estimatedStartDate,
  requiredSignature: pm.requiredSignature,
  image: pm.imageId,
  category: pm.categoryId,
  location: pm.locationId,
  team: pm.teamId,
  primaryUser: pm.primaryUserId,
  asset: pm.assetId,
  company: pm.companyId,
  createdBy: pm.createdBy,
  createdAt: pm.createdAt,
  updatedAt: pm.updatedAt,
  assignedTo: joined(links.assignedTo, pm.id),
  customers: joined(links.customers, pm.id),
  files: joined(links.files, pm.id),
};

/** The maintenances a list shows: what `canViewPm` allows, in the companies the actor looks at. */
export function pmListScope(): SQL | undefined {
  const who = actor();
  if (who.isSuperAdmin) return undefined;
  const mine = or(
    eq(pm.createdBy, who.id),
    eq(pm.primaryUserId, who.id),
    inArray(pm.teamId, db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, who.id))),
    joined(links.assignedTo, pm.id).exists(eq(preventiveMaintenanceAssignedTo.assignedToId, who.id)),
  );
  return and(inArray(pm.companyId, listedCompanies()), can("viewOther", "PREVENTIVE_MAINTENANCES") ? undefined : mine);
}

/** Primary user, team members and assignees. */
export const pmWorkers = async (row: PmRow) => workers(row, (await linked(links.assignedTo, [row.id])).get(row.id) ?? []);

/** Java `PreventiveMaintenance.canBeViewedBy`. `pmListScope` says the same in SQL. */
export async function canViewPm(row: PmRow): Promise<boolean> {
  const who = actor();
  if (!can("view", "PREVENTIVE_MAINTENANCES")) return false;
  return can("viewOther", "PREVENTIVE_MAINTENANCES") || row.createdBy === who.id || (await pmWorkers(row)).includes(who.id);
}

export async function assertViewPm(row: PmRow): Promise<void> {
  if (!(await canViewPm(row))) throw forbidden();
}

export async function withDays(rows: ScheduleRow[]): Promise<ScheduleWithDays[]> {
  const days = rows.length
    ? await db.select().from(scheduleDaysOfWeek).where(inArray(scheduleDaysOfWeek.scheduleId, rows.map((r) => r.id)))
    : [];
  return rows.map((row) => ({ ...row, daysOfWeek: days.filter((d) => d.scheduleId === row.id).map((d) => d.daysOfWeek!) }));
}

export const scheduleShow = (row: ScheduleWithDays) => ({
  id: row.id,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
  disabled: row.disabled,
  startsOn: row.startsOn,
  frequency: row.frequency,
  endsOn: row.endsOn,
  dueDateDelay: row.dueDateDelay,
  demo: row.isDemo,
  recurrenceType: row.recurrenceType,
  recurrenceBasedOn: row.recurrenceBasedOn,
  daysOfWeek: row.daysOfWeek,
});

/** The plan with its picked days as the instants they begin in the company's zone. Runs are computed from this. */
export const inZone = (row: ScheduleWithDays, timeZone: string): ScheduleWithDays => ({
  ...row,
  startsOn: pickedDay(row.startsOn, timeZone),
  endsOn: row.endsOn && pickedDay(row.endsOn, timeZone),
});

export const ruleOf = (row: ScheduleWithDays, timeZone: string): Rule => ({
  startsOn: row.startsOn,
  endsOn: row.endsOn,
  frequency: row.frequency,
  type: row.recurrenceType as RecurrenceType,
  daysOfWeek: row.daysOfWeek,
  timeZone,
});

export interface LatestWorkOrder {
  status: number | null;
  completedOn: Date | null;
}

/** The newest work order of each preventive maintenance: it drives completion-based schedules. */
export async function latestWorkOrders(pmIds: number[]): Promise<Map<number, LatestWorkOrder>> {
  if (!pmIds.length) return new Map();
  const id = workOrder.parentPreventiveMaintenanceId;
  const rows = await db
    .selectDistinctOn([id], { pmId: id, status: workOrder.status, completedOn: workOrder.completedOn })
    .from(workOrder)
    .where(inArray(id, pmIds))
    .orderBy(id, desc(workOrder.createdAt), desc(workOrder.id));
  return new Map(rows.map((r) => [r.pmId!, r]));
}

/**
 * When a completion-based schedule runs: on its start date, then `frequency` periods after the last
 * work order is completed. Null while that work order is open, or when that is past `LAST_DATE`.
 */
export function completionDue(row: ScheduleWithDays, latest: LatestWorkOrder | undefined, timeZone: string): Date | null {
  if (!latest) return row.startsOn;
  if (latest.status !== StatusStatus.indexOf("COMPLETE") || !latest.completedOn) return null;
  return addPeriod(latest.completedOn, row.recurrenceType as RecurrenceType, Math.max(1, row.frequency), timeZone);
}

/** `PreventiveMaintenanceShowDTO`, in the order of the rows. */
export async function pmShows(rows: PmRow[]): Promise<Record<string, unknown>[]> {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const [base, schedules, latest, zones] = await Promise.all([
    workOrderBaseShows(rows, links),
    db.select().from(schedule).where(inArray(schedule.id, rows.map((r) => r.scheduleId!).filter(Boolean))).then(withDays),
    latestWorkOrders(ids),
    timeZonesOf([...new Set(rows.map((r) => r.companyId))]),
  ]);
  const now = new Date();
  return rows.map((row, i) => {
    const plan = schedules.find((s) => s.id === row.scheduleId);
    let nextWorkOrderDate: Date | null = null;
    if (plan && !plan.disabled) {
      const timeZone = zones.get(row.companyId) ?? "UTC";
      const zoned = inZone(plan, timeZone);
      nextWorkOrderDate =
        plan.recurrenceBasedOn === "COMPLETED_DATE"
          ? completionDue(zoned, latest.get(row.id), timeZone)
          : nextOccurrence(ruleOf(zoned, timeZone), now);
    }
    return { ...base[i], name: row.name, schedule: plan ? scheduleShow(plan) : null, customId: row.customId, nextWorkOrderDate };
  });
}

const DAY = 86_400_000;
/** Runs one calendar request returns, over all its schedules, and work orders it returns next to them. */
export const MAX_EVENTS = 20_000;

/**
 * Upcoming runs of the schedules that match, for the days the calendar shows. Java returned at most 1001 each.
 * `truncated`: a limit left runs out.
 */
export async function pmCalendarEvents(filterFields: FilterField[], { start, end }: { start: Date; end: Date }) {
  if (!can("view", "PREVENTIVE_MAINTENANCES")) return { events: [], truncated: false };
  const names = new Set(Object.keys(pmSearchFields));
  const criteria = searchCriteria.parse({ filterFields: filterFields.filter((f) => names.has(f.field) && f.field !== "company") });
  const rows = await db
    .select()
    .from(pm)
    .where(and(pmListScope(), sql`${pm.createdAt} <= ${end.toISOString()}`, searchWhere(criteria, pmSearchFields)));
  if (!rows.length) return { events: [], truncated: false };
  const schedules = await db
    .select()
    .from(schedule)
    .where(and(inArray(schedule.id, rows.map((r) => r.scheduleId!).filter(Boolean)), eq(schedule.disabled, false), eq(schedule.recurrenceBasedOn, "SCHEDULED_DATE")))
    .then(withDays);
  const zones = await timeZonesOf([...new Set(rows.map((r) => r.companyId))]);
  const planOf = new Map(schedules.map((s) => [s.id, s]));
  const now = new Date();
  const until = Math.min(end.getTime(), LAST_DATE);
  let left = MAX_EVENTS;
  let truncated = false;
  const found = rows.flatMap((row) => {
    const plan = planOf.get(row.scheduleId!);
    if (!plan || (truncated && left <= 0)) return [];
    const timeZone = zones.get(row.companyId) ?? "UTC";
    const rule = ruleOf(inZone(plan, timeZone), timeZone);
    const duration = (row.estimatedDuration > 0 ? row.estimatedDuration : 1) * 3_600_000;
    // A run shows from `delay - duration` after it fires until `delay` after. Go straight to the first that
    // can show, a day early for clock changes, instead of walking there.
    const delay = (plan.dueDateDelay ?? 0) * DAY;
    const first = Math.max(now.getTime(), now.getTime() + duration - delay - DAY, start.getTime() - delay - DAY);
    // Runs due after the last date are not shown.
    if (first > LAST_DATE || first + delay > LAST_DATE || first + delay - duration > until + DAY) return [];
    const events: { type: string; event: object; date: Date; endDate: Date }[] = [];
    for (const at of occurrences(rule, new Date(first))) {
      if (at <= now || at.getTime() < first) continue;
      const endDate = plan.dueDateDelay === null ? at : addDays(at, plan.dueDateDelay, timeZone);
      const date = new Date(endDate.getTime() - duration);
      if (date.getTime() > until) break;
      if (date > now && endDate >= start) {
        if (events.length > 1000 || left <= 0) {
          truncated = true;
          break;
        }
        const event = {
          id: row.id,
          title: row.title,
          dueDate: row.dueDate,
          createdAt: row.createdAt,
          priority: enumName(Priority, row.priority) ?? "NONE",
          status: null,
          customId: row.customId,
        };
        events.push({ type: "PREVENTIVE_MAINTENANCE", event, date, endDate });
        left--;
      }
    }
    return events;
  });
  return { events: found, truncated };
}
