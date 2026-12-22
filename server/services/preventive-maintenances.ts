/** Preventive maintenances: what they show, when they run next, and the work order they produce. */
import { and, asc, desc, eq, exists, inArray, or, type SQL, sql } from "drizzle-orm";
import {
  company,
  companySettings,
  customField,
  customFieldValue,
  db,
  generalPreferences,
  preventiveMaintenance,
  preventiveMaintenanceAssignedTo,
  preventiveMaintenanceCustomers,
  preventiveMaintenanceFiles,
  schedule,
  scheduleDaysOfWeek,
  tTeamUserAssociations,
  type Tx,
  workOrder,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { enumName, Priority, type RecurrenceType, StatusStatus } from "../lib/enums.ts";
import { forbidden } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { type FilterField, searchCriteria, type SearchFields, searchWhere } from "../lib/search.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";
import { workers } from "./planning-base.ts";
import { addDays, addPeriod, nextOccurrence, occurrences, type Rule } from "./recurrence.ts";
import { copyPmTasks } from "./tasks.ts";
import { grouped, workOrderBaseShows } from "./work-order-dto.ts";
import { createWorkOrder } from "./work-orders.ts";

export type PmRow = typeof preventiveMaintenance.$inferSelect;
export type ScheduleRow = typeof schedule.$inferSelect;
export type ScheduleWithDays = ScheduleRow & { daysOfWeek: number[] };

const pm = preventiveMaintenance;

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
  assignedTo: {
    column: preventiveMaintenanceAssignedTo.assignedToId,
    exists: (c) => exists(db.select({ x: sql`1` }).from(preventiveMaintenanceAssignedTo).where(and(eq(preventiveMaintenanceAssignedTo.preventiveMaintenanceId, pm.id), c))),
  },
  customers: {
    column: preventiveMaintenanceCustomers.customersId,
    exists: (c) => exists(db.select({ x: sql`1` }).from(preventiveMaintenanceCustomers).where(and(eq(preventiveMaintenanceCustomers.preventiveMaintenanceId, pm.id), c))),
  },
  files: {
    column: preventiveMaintenanceFiles.filesId,
    exists: (c) => exists(db.select({ x: sql`1` }).from(preventiveMaintenanceFiles).where(and(eq(preventiveMaintenanceFiles.preventiveMaintenanceId, pm.id), c))),
  },
};

/** The companies whose records a list shows: a super account sees its children instead of its own. */
export function listedCompanies(): number[] {
  const who = actor();
  return who.childCompanyIds.length ? who.childCompanyIds : [who.companyId];
}

/** Without "view other", a list shows what `canViewPm` allows: own, primary user, team, or assigned. */
export function pmListScope(): SQL | undefined {
  const who = actor();
  if (who.isSuperAdmin || can("viewOther", "PREVENTIVE_MAINTENANCES")) return undefined;
  return or(
    eq(preventiveMaintenance.createdBy, who.id),
    eq(preventiveMaintenance.primaryUserId, who.id),
    inArray(
      preventiveMaintenance.teamId,
      db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, who.id)),
    ),
    inArray(
      preventiveMaintenance.id,
      db
        .select({ id: preventiveMaintenanceAssignedTo.preventiveMaintenanceId })
        .from(preventiveMaintenanceAssignedTo)
        .where(eq(preventiveMaintenanceAssignedTo.assignedToId, who.id)),
    ),
  );
}

export async function assignedByPm(ids: number[], tx: Tx | typeof db = db): Promise<Map<number, number[]>> {
  if (!ids.length) return new Map();
  const t = preventiveMaintenanceAssignedTo;
  const rows = await tx.select().from(t).where(inArray(t.preventiveMaintenanceId, ids));
  return grouped(rows, (r) => r.preventiveMaintenanceId, (r) => r.assignedToId);
}

/** Java `PreventiveMaintenance.canBeViewedBy`. */
export async function canViewPm(row: PmRow): Promise<boolean> {
  const who = actor();
  if (!can("view", "PREVENTIVE_MAINTENANCES")) return false;
  if (can("viewOther", "PREVENTIVE_MAINTENANCES") || row.createdBy === who.id) return true;
  return (await workers(row, (await assignedByPm([row.id])).get(row.id) ?? [])).includes(who.id);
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
 * work order is completed. Null while that work order is open.
 */
export function completionDue(row: ScheduleWithDays, latest: LatestWorkOrder | undefined, timeZone: string): Date | null {
  if (!latest) return row.startsOn;
  if (latest.status !== StatusStatus.indexOf("COMPLETE") || !latest.completedOn) return null;
  return addPeriod(latest.completedOn, row.recurrenceType as RecurrenceType, Math.max(1, row.frequency), timeZone);
}

export async function timeZonesOf(companyIds: number[]): Promise<Map<number, string>> {
  if (!companyIds.length) return new Map();
  const rows = await db
    .select({ id: company.id, timeZone: generalPreferences.timeZone })
    .from(company)
    .innerJoin(companySettings, eq(companySettings.id, company.companySettingsId))
    .innerJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
    .where(inArray(company.id, companyIds));
  return new Map(rows.map((r) => [r.id, r.timeZone ?? "UTC"]));
}

/** `PreventiveMaintenanceShowDTO`, in the order of the rows. */
export async function pmShows(rows: PmRow[]): Promise<Record<string, unknown>[]> {
  const ids = rows.map((r) => r.id);
  if (!ids.length) return [];
  const [assignedTo, customers, files, customFieldValues, schedules, latest, zones] = await Promise.all([
    assignedByPm(ids),
    db.select().from(preventiveMaintenanceCustomers).where(inArray(preventiveMaintenanceCustomers.preventiveMaintenanceId, ids)),
    db.select().from(preventiveMaintenanceFiles).where(inArray(preventiveMaintenanceFiles.preventiveMaintenanceId, ids)),
    customFieldValuesByOwner("preventiveMaintenanceId", ids),
    db.select().from(schedule).where(inArray(schedule.id, rows.map((r) => r.scheduleId!).filter(Boolean))).then(withDays),
    latestWorkOrders(ids),
    timeZonesOf([...new Set(rows.map((r) => r.companyId))]),
  ]);
  const base = await workOrderBaseShows(rows, {
    assignedTo,
    customers: grouped(customers, (r) => r.preventiveMaintenanceId, (r) => r.customersId),
    files: grouped(files, (r) => r.preventiveMaintenanceId, (r) => r.filesId),
    customFieldValues,
  });
  const now = new Date();
  return rows.map((row, i) => {
    const plan = schedules.find((s) => s.id === row.scheduleId);
    let nextWorkOrderDate: Date | null = null;
    if (plan && !plan.disabled) {
      const timeZone = zones.get(row.companyId) ?? "UTC";
      nextWorkOrderDate =
        plan.recurrenceBasedOn === "COMPLETED_DATE"
          ? completionDue(plan, latest.get(row.id), timeZone)
          : nextOccurrence(ruleOf(plan, timeZone), now);
    }
    return { ...base[i], name: row.name, schedule: plan ? scheduleShow(plan) : null, customId: row.customId, nextWorkOrderDate };
  });
}

/**
 * The work order of one run, with the preventive maintenance's tasks. Runs inside the caller's
 * transaction; the caller calls `afterWorkOrderCreated` after commit.
 */
export async function createWorkOrderFromPm(row: PmRow, dueDateDelay: number | null, timeZone: string, tx: Tx, createdBy: number | null): Promise<number> {
  const [assignedTo, files, values] = await Promise.all([
    assignedByPm([row.id], tx),
    tx.select().from(preventiveMaintenanceFiles).where(eq(preventiveMaintenanceFiles.preventiveMaintenanceId, row.id)),
    tx
      .select({ id: customField.id, value: customFieldValue.value })
      .from(customFieldValue)
      .innerJoin(customField, eq(customField.id, customFieldValue.customFieldId))
      .where(and(eq(customFieldValue.preventiveMaintenanceId, row.id), eq(customField.copyOnRepeat, true)))
      .orderBy(asc(customFieldValue.id)),
  ]);
  const id = await createWorkOrder({
    companyId: row.companyId,
    createdBy,
    title: row.title,
    description: row.description,
    priority: enumName(Priority, row.priority) ?? "NONE",
    estimatedDuration: row.estimatedDuration,
    dueDate: dueDateDelay === null ? undefined : addDays(new Date(), dueDateDelay, timeZone),
    requiredSignature: row.requiredSignature,
    imageId: row.imageId,
    categoryId: row.categoryId,
    locationId: row.locationId,
    teamId: row.teamId,
    primaryUserId: row.primaryUserId,
    assetId: row.assetId,
    assignedToIds: assignedTo.get(row.id) ?? [],
    fileIds: files.map((f) => f.filesId),
    customFields: values.map((v) => ({ id: v.id, value: v.value ?? "" })),
    parentPreventiveMaintenanceId: row.id,
    tx,
  });
  await copyPmTasks(row.id, id, row.companyId, tx);
  return id;
}

/** Upcoming runs of the schedules that match, for the calendar. Java returned at most 1001 each. */
export async function pmCalendarEvents(filterFields: FilterField[], end: Date) {
  if (!can("view", "PREVENTIVE_MAINTENANCES")) return [];
  const names = new Set(Object.keys(pmSearchFields));
  const criteria = searchCriteria.parse({ filterFields: filterFields.filter((f) => names.has(f.field) && f.field !== "company") });
  const where: SQL | undefined = and(inArray(pm.companyId, listedCompanies()), sql`${pm.createdAt} <= ${end.toISOString()}`, searchWhere(criteria, pmSearchFields));
  const found = await db.select().from(pm).where(where);
  const rows: PmRow[] = [];
  for (const row of found) if (await canViewPm(row)) rows.push(row);
  if (!rows.length) return [];
  const schedules = await db
    .select()
    .from(schedule)
    .where(and(inArray(schedule.id, rows.map((r) => r.scheduleId!).filter(Boolean)), eq(schedule.disabled, false), eq(schedule.recurrenceBasedOn, "SCHEDULED_DATE")))
    .then(withDays);
  const zones = await timeZonesOf([...new Set(rows.map((r) => r.companyId))]);
  const now = new Date();
  return rows.flatMap((row) => {
    const plan = schedules.find((s) => s.id === row.scheduleId);
    if (!plan) return [];
    const rule = ruleOf(plan, zones.get(row.companyId) ?? "UTC");
    const duration = (row.estimatedDuration > 0 ? row.estimatedDuration : 1) * 3_600_000;
    const events = [];
    for (const at of occurrences(rule, now)) {
      if (at <= now) continue;
      const endDate = plan.dueDateDelay === null ? at : new Date(at.getTime() + plan.dueDateDelay * 86_400_000);
      const date = new Date(endDate.getTime() - duration);
      if (date > now) {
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
      }
      if (events.length > 1000) break;
    }
    return events;
  });
}
