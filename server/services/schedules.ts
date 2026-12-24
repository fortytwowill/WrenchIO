/**
 * Runs the preventive maintenance schedules (Java ScheduleService plus its two Quartz jobs).
 *
 * `schedule_state` holds, per schedule, the last run already handled. A run is claimed by moving that
 * mark forward in the same transaction as the work order, so two processes, a retry or a restart can
 * not create it twice. After downtime only the latest missed run is created, as Quartz did.
 */
import { and, desc, eq, inArray, isNull, lt, notInArray, or } from "drizzle-orm";
import {
  company,
  companySettings,
  db,
  generalPreferences,
  ownUser,
  preventiveMaintenance,
  role,
  roleViewPermissions,
  schedule,
  scheduleState,
  type Tx,
  userSettings,
  workOrder,
} from "../db/index.ts";
import { localeFromTag } from "../../src/i18n/locales.ts";
import { config } from "../config.ts";
import { sendMail } from "../lib/emails.ts";
import { Language, PermissionEntity, RoleCode } from "../lib/enums.ts";
import { reportError, withoutQueryValues } from "../lib/sentry.ts";
import { workers } from "./planning-base.ts";
import { assignedByPm, completionDue, createWorkOrderFromPm, type LatestWorkOrder, latestWorkOrders, type PmRow, ruleOf, type ScheduleWithDays, withDays } from "./preventive-maintenances.ts";
import { addDays, latestOccurrence } from "./recurrence.ts";
import { afterWorkOrderCreated } from "./work-orders.ts";

/** A schedule this young is armed by whoever is creating it; older ones without a mark are upgrades. */
const ARM_GRACE_MS = 5 * 60_000;

/** Marks a new schedule as never run, so a start date already reached runs once. */
export async function armSchedule(scheduleId: number, tx: Tx | typeof db = db): Promise<void> {
  await tx.insert(scheduleState).values({ scheduleId }).onConflictDoNothing();
}

/**
 * Called after a schedule is created, edited or imported; runs whatever became due at once.
 * `pauseIfStale` disables a schedule whose last five work orders were never touched; pass false when a
 * person edits it, because editing is how a paused one is reactivated.
 */
export async function rescheduleSchedule(scheduleId: number, { pauseIfStale = true } = {}): Promise<void> {
  const [row] = await db.select().from(schedule).where(eq(schedule.id, scheduleId));
  if (!row) return;
  const recent = await db
    .select({ reacted: workOrder.firstTimeToReact })
    .from(workOrder)
    .where(eq(workOrder.parentPreventiveMaintenanceId, row.preventiveMaintenanceId!))
    .orderBy(desc(workOrder.createdAt))
    .limit(5);
  if (pauseIfStale && recent.length === 5 && recent.every((w) => !w.reacted)) {
    await db.update(schedule).set({ disabled: true }).where(eq(schedule.id, scheduleId));
    return;
  }
  // Without a mark, a maintenance that already produced work orders must not repeat past runs.
  const mark = recent.length ? new Date() : null;
  await db.insert(scheduleState).values({ scheduleId, firedUpTo: mark, notifiedUpTo: mark }).onConflictDoNothing();
  await runSchedules([scheduleId]);
}

/** Upgraded schedules start from now: nothing Java already ran is created again. */
async function markUpgraded(now: Date, only: number[] | undefined): Promise<void> {
  const missing = await db
    .select({ id: schedule.id })
    .from(schedule)
    .leftJoin(scheduleState, eq(scheduleState.scheduleId, schedule.id))
    .where(and(isNull(scheduleState.scheduleId), lt(schedule.createdAt, new Date(now.getTime() - ARM_GRACE_MS)), only && inArray(schedule.id, only)));
  if (!missing.length) return;
  await db
    .insert(scheduleState)
    .values(missing.map((m) => ({ scheduleId: m.id, firedUpTo: now, notifiedUpTo: now })))
    .onConflictDoNothing();
}

/** Moves a mark forward. False when this run, or a later one, is already handled. */
async function claim(tx: Tx | typeof db, scheduleId: number, mark: "firedUpTo" | "notifiedUpTo", at: Date): Promise<boolean> {
  const moved = await tx
    .update(scheduleState)
    .set({ [mark]: at })
    .where(and(eq(scheduleState.scheduleId, scheduleId), or(isNull(scheduleState[mark]), lt(scheduleState[mark], at))))
    .returning({ id: scheduleState.scheduleId });
  return moved.length > 0;
}

interface Due {
  plan: ScheduleWithDays;
  pm: PmRow;
  timeZone: string;
  daysBefore: number;
  language: number | null;
  firedUpTo: Date | null;
  notifiedUpTo: Date | null;
}

/** The run that should have happened by now, if any. */
function dueRun({ plan, timeZone }: Due, latest: LatestWorkOrder | undefined, now: Date): Date | null {
  if (plan.endsOn && plan.endsOn < now) return null;
  if (plan.recurrenceBasedOn !== "COMPLETED_DATE") {
    return plan.endsOn && plan.endsOn <= plan.startsOn ? null : latestOccurrence(ruleOf(plan, timeZone), now);
  }
  const due = completionDue(plan, latest, timeZone);
  return due && due <= now && !(plan.endsOn && due > plan.endsOn) ? due : null;
}

/** When the reminder of the coming work order should have been sent, if it has to be. */
function dueReminder({ plan, pm, timeZone, daysBefore }: Due, latest: LatestWorkOrder | undefined, now: Date): Date | null {
  if (daysBefore <= 0) return null;
  let runAt: Date | null;
  if (plan.recurrenceBasedOn === "COMPLETED_DATE") {
    runAt = !latest && pm.estimatedStartDate ? pm.estimatedStartDate : completionDue(plan, latest, timeZone);
  } else {
    const rule = ruleOf(plan, timeZone);
    runAt = latestOccurrence({ ...rule, startsOn: pm.estimatedStartDate ?? rule.startsOn }, addDays(now, daysBefore, timeZone));
  }
  if (!runAt) return null;
  const at = addDays(runAt, -daysBefore, timeZone);
  return at <= now && !(plan.endsOn && at >= plan.endsOn) ? at : null;
}

async function createRun(item: Due, at: Date): Promise<void> {
  const id = await db.transaction(async (tx) => {
    if (!(await claim(tx, item.plan.id, "firedUpTo", at))) return null;
    return createWorkOrderFromPm(item.pm, item.plan.dueDateDelay, item.timeZone, tx, null);
  });
  if (id !== null) await afterWorkOrderCreated(id);
}

/** People on the maintenance plus those who manage settings, if they want work order e-mails. */
async function reminderRecipients(pm: PmRow): Promise<string[]> {
  const assigned = (await assignedByPm([pm.id])).get(pm.id) ?? [];
  const onIt = await workers(pm, assigned);
  const admins = await db
    .select({ id: ownUser.id })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .innerJoin(roleViewPermissions, and(eq(roleViewPermissions.roleId, role.id), eq(roleViewPermissions.viewPermissions, PermissionEntity.indexOf("SETTINGS"))))
    .where(and(eq(ownUser.companyId, pm.companyId), or(isNull(role.code), notInArray(role.code, [RoleCode.indexOf("REQUESTER"), RoleCode.indexOf("VIEW_ONLY")]))));
  const ids = [...new Set([...onIt, ...admins.map((a) => a.id)])];
  if (!ids.length) return [];
  const rows = await db
    .select({ email: ownUser.email })
    .from(ownUser)
    .innerJoin(userSettings, eq(userSettings.id, ownUser.userSettingsId))
    .where(and(inArray(ownUser.id, ids), eq(ownUser.enabled, true), eq(userSettings.emailNotified, true), eq(userSettings.emailUpdatesForWorkOrders, true)));
  return rows.map((r) => r.email);
}

async function remind(item: Due, at: Date): Promise<void> {
  // Claimed before sending: a reminder is sent at most once.
  if (!(await claim(db, item.plan.id, "notifiedUpTo", at))) return;
  const to = await reminderRecipients(item.pm);
  if (!to.length) return;
  await sendMail({
    to,
    subjectKey: "email.comingWorkOrderSubject",
    template: "coming-work-order",
    params: { pmTitle: item.pm.title, pmLink: `${config.APP_URL}/preventive-maintenances/${item.pm.id}` },
    locale: localeFromTag(item.language == null ? null : Language[item.language]),
  });
}

/** Creates the work orders and sends the reminders that are due. Safe to run at any time, anywhere. */
export async function runSchedules(only?: number[], now = new Date()): Promise<void> {
  await markUpgraded(now, only);
  const rows = await db
    .select({
      plan: schedule,
      pm: preventiveMaintenance,
      timeZone: generalPreferences.timeZone,
      daysBefore: generalPreferences.daysBeforePrevMaintNotification,
      language: generalPreferences.language,
      firedUpTo: scheduleState.firedUpTo,
      notifiedUpTo: scheduleState.notifiedUpTo,
    })
    .from(schedule)
    .innerJoin(scheduleState, eq(scheduleState.scheduleId, schedule.id))
    .innerJoin(preventiveMaintenance, eq(preventiveMaintenance.id, schedule.preventiveMaintenanceId))
    .innerJoin(company, eq(company.id, preventiveMaintenance.companyId))
    .innerJoin(companySettings, eq(companySettings.id, company.companySettingsId))
    .innerJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
    .where(and(eq(schedule.disabled, false), only && inArray(schedule.id, only)));
  if (!rows.length) return;
  const plans = await withDays(rows.map((r) => r.plan));
  const latest = await latestWorkOrders(rows.filter((r) => r.plan.recurrenceBasedOn === "COMPLETED_DATE").map((r) => r.pm.id));

  for (const [i, row] of rows.entries()) {
    const item: Due = { ...row, plan: plans[i]!, timeZone: row.timeZone ?? "UTC", daysBefore: row.daysBefore ?? 0 };
    try {
      const run = dueRun(item, latest.get(item.pm.id), now);
      if (run && (!item.firedUpTo || run > item.firedUpTo)) await createRun(item, run);
      const reminder = dueReminder(item, latest.get(item.pm.id), now);
      if (reminder && (!item.notifiedUpTo || reminder > item.notifiedUpTo)) await remind(item, reminder);
    } catch (error) {
      // One broken schedule must not hold back the others; the next run tries it again.
      console.error(`schedule ${item.plan.id}`, withoutQueryValues(error));
      reportError(error);
    }
  }
}
