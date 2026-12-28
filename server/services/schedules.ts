/**
 * Runs the preventive maintenance schedules (Java ScheduleService plus its two Quartz jobs).
 *
 * `schedule_state` holds, per schedule, the last run already handled. A run is claimed by moving that
 * mark forward in the same transaction as the work order, so two processes, a retry or a restart can
 * not create it twice. After downtime only the latest missed run is created, as Quartz did.
 */
import { z } from "zod";
import { type AfterCommit, afterCommit } from "../lib/after-commit.ts";
import { and, asc, eq, inArray, isNull, lt, or } from "drizzle-orm";
import {
  company,
  companySettings,
  db,
  generalPreferences,
  preventiveMaintenance,
  schedule,
  scheduleDaysOfWeek,
  customField,
  customFieldValue,
  scheduleState,
  type Tx,
  workOrder,
} from "../db/index.ts";
import { localeOfLanguage } from "../lib/recipients.ts";
import { appLinks } from "../lib/app-links.ts";
import { sendMail } from "../lib/emails.ts";
import { RecurrenceBasedOn, RecurrenceType } from "../lib/enums.ts";
import { logFailure } from "../lib/sentry.ts";
import { baseLinks, workOrderFrom } from "./planning-base.ts";
import { completionDue, inZone, pmWorkers, type LatestWorkOrder, latestWorkOrders, type PmRow, ruleOf, type ScheduleWithDays, withDays } from "./preventive-maintenances.ts";
import { addDays, latestOccurrence, MAX_REMINDER_DAYS } from "./recurrence.ts";
import { createWorkOrder } from "./work-orders.ts";
import { zDate } from "../lib/inputs.ts";
import { HttpError, notFound, badRequest } from "../lib/errors.ts";
import { type Link, setLinks, linked } from "./links.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { pickedDay } from "./days.ts";
import { copyPmTasks } from "./tasks.ts";
import { mailRecipients, settingsManagers } from "./audience.ts";

/** A schedule this young is armed by whoever is creating it; older ones without a mark are upgrades. */
const ARM_GRACE_MS = 5 * 60_000;

export const scheduleInput = z.object({
  startsOn: zDate,
  endsOn: zDate,
  frequency: z.number().int(),
  dueDateDelay: z.number().int().nullish(),
  recurrenceType: z.enum(RecurrenceType),
  recurrenceBasedOn: z.enum(RecurrenceBasedOn),
  daysOfWeek: z
    .array(z.number().int().min(0).max(6))
    .nullish()
    .transform((days) => [...new Set(days ?? [])]),
});
type ScheduleInput = z.infer<typeof scheduleInput>;

/** A weekly schedule that names no day would never run. */
export const needsDays = (plan: { recurrenceType: string; recurrenceBasedOn: string; daysOfWeek: number[] }): boolean =>
  plan.recurrenceType === "WEEKLY" && plan.recurrenceBasedOn === "SCHEDULED_DATE" && !plan.daysOfWeek.length;

function assertSchedule(plan: Parameters<typeof needsDays>[0] & { frequency: number; dueDateDelay?: number | null }): void {
  if (plan.frequency < 1) throw new HttpError(406, "planning.frequencyTooLow");
  if (plan.dueDateDelay != null && plan.dueDateDelay < 1) throw new HttpError(406, "planning.dueDateDelayTooLow");
  if (needsDays(plan)) throw badRequest("planning.daysOfWeekRequired");
}

const daysLink: Link = { table: scheduleDaysOfWeek, owner: "scheduleId", ref: "daysOfWeek" };

/** Gives a new maintenance its schedule. Call `rescheduleSchedule` after the commit. */
export async function createSchedule(tx: Tx, pmId: number, { daysOfWeek, ...input }: ScheduleInput): Promise<number> {
  assertSchedule({ ...input, daysOfWeek });
  const [plan] = await tx
    .insert(schedule)
    .values({ ...input, startsOn: input.startsOn ?? new Date(), preventiveMaintenanceId: pmId, disabled: false, isDemo: false, ...createdByActor() })
    .returning({ id: schedule.id });
  await setLinks(daysLink, plan!.id, daysOfWeek, tx);
  await tx.update(preventiveMaintenance).set({ scheduleId: plan!.id }).where(eq(preventiveMaintenance.id, pmId));
  await armSchedule(plan!.id, tx);
  return plan!.id;
}

/** Changes what the input names. Call `rescheduleSchedule` after the commit. */
export async function updateSchedule(tx: Tx, id: number, { daysOfWeek, ...input }: Partial<ScheduleInput>): Promise<void> {
  const [row] = await tx.select().from(schedule).where(eq(schedule.id, id)).for("update");
  if (!row) throw notFound();
  const held = (await linked(daysLink, [id], tx)).get(id) ?? [];
  assertSchedule({ ...row, ...input, daysOfWeek: daysOfWeek ?? held });
  await tx
    .update(schedule)
    .set({ ...input, startsOn: input.startsOn ?? undefined, ...updatedByActor() })
    .where(eq(schedule.id, id));
  await setLinks(daysLink, id, daysOfWeek, tx);
}

/** Marks a new schedule as never run, so a start date already reached runs once. */
export async function armSchedule(scheduleId: number, tx: Tx | typeof db = db): Promise<void> {
  await tx.insert(scheduleState).values({ scheduleId }).onConflictDoNothing();
}

/** Called after a schedule is created, edited or imported; runs whatever became due at once. */
export async function rescheduleSchedule(scheduleId: number): Promise<void> {
  const [ran] = await db
    .select({ id: workOrder.id })
    .from(workOrder)
    .innerJoin(schedule, eq(schedule.preventiveMaintenanceId, workOrder.parentPreventiveMaintenanceId))
    .where(eq(schedule.id, scheduleId))
    .limit(1);
  // Without a mark, a maintenance that already produced work orders must not repeat past runs.
  const mark = ran ? new Date() : null;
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
  /** With its days in the company's zone. */
  plan: ScheduleWithDays;
  /** How much later its start is now than when days were read as UTC. */
  shift: number;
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

const HOUR = 3_600_000;

/**
 * Whether the mark covers this run. Marks written while picked days were read as UTC stand `shift` before
 * the same run (an hour more or less across a clock change); without this, each plan would run once more.
 */
function handled({ shift, plan, timeZone }: Due, mark: Date | null, at: Date): boolean {
  if (!mark) return false;
  const old = at.getTime() - shift - mark.getTime();
  if (mark >= at || (shift !== 0 && Math.abs(old) <= HOUR && old % HOUR === 0)) return true;
  // West of UTC a start on the 1st was read as the month before, then stayed clamped to the 28th, so old
  // marks are days apart from new runs. Compare with the run the old reading gives for this period.
  if (shift <= 0 || (plan.recurrenceType !== "MONTHLY" && plan.recurrenceType !== "YEARLY")) return false;
  const rule = ruleOf(plan, timeZone);
  const before = latestOccurrence({ ...rule, startsOn: new Date(rule.startsOn.getTime() - shift) }, at);
  return before?.getTime() === mark.getTime();
}

/** When the reminder of the coming work order should have been sent, if it has to be. */
function dueReminder({ plan, pm, timeZone, daysBefore }: Due, latest: LatestWorkOrder | undefined, now: Date): Date | null {
  if (daysBefore <= 0) return null;
  const start = pm.estimatedStartDate && pickedDay(pm.estimatedStartDate, timeZone);
  let runAt: Date | null;
  if (plan.recurrenceBasedOn === "COMPLETED_DATE") {
    runAt = !latest && start ? start : completionDue(plan, latest, timeZone);
  } else {
    const rule = ruleOf(plan, timeZone);
    runAt = latestOccurrence({ ...rule, startsOn: start ?? rule.startsOn }, addDays(now, daysBefore, timeZone));
  }
  if (!runAt) return null;
  const at = addDays(runAt, -daysBefore, timeZone);
  return at <= now && !(plan.endsOn && at >= plan.endsOn) ? at : null;
}

/** The work order of one run, with the maintenance's tasks. */
export async function createWorkOrderFromPm(
  tx: Tx,
  row: PmRow,
  run: { dueDateDelay: number | null; timeZone: string; createdBy: number | null },
  effects: AfterCommit[],
): Promise<number> {
  const customFields = await tx
    .select({ id: customField.id, value: customFieldValue.value })
    .from(customFieldValue)
    .innerJoin(customField, eq(customField.id, customFieldValue.customFieldId))
    .where(and(eq(customFieldValue.preventiveMaintenanceId, row.id), eq(customField.copyOnRepeat, true)))
    .orderBy(asc(customFieldValue.id));
  const id = await createWorkOrder(
    tx,
    {
      ...(await workOrderFrom(row, baseLinks.preventiveMaintenance, tx)),
      createdBy: run.createdBy,
      dueDate: run.dueDateDelay === null ? null : addDays(new Date(), run.dueDateDelay, run.timeZone),
      customFields,
      parentPreventiveMaintenanceId: row.id,
    },
    effects,
  );
  await copyPmTasks(row.id, id, row.companyId, tx);
  return id;
}

async function createRun({ plan, pm, timeZone }: Due, at: Date): Promise<void> {
  const effects: AfterCommit[] = [];
  await db.transaction(async (tx) => {
    if (await claim(tx, plan.id, "firedUpTo", at)) await createWorkOrderFromPm(tx, pm, { dueDateDelay: plan.dueDateDelay, timeZone, createdBy: null }, effects);
  });
  await afterCommit(effects);
}

async function remind(item: Due, at: Date): Promise<void> {
  // Claimed before sending: a reminder is sent at most once.
  if (!(await claim(db, item.plan.id, "notifiedUpTo", at))) return;
  await sendMail({
    to: await mailRecipients([...(await pmWorkers(item.pm)), ...(await settingsManagers(item.pm.companyId))], "workOrders"),
    subjectKey: "email.comingWorkOrderSubject",
    template: "coming-work-order",
    params: { pmTitle: item.pm.title, pmLink: appLinks.preventiveMaintenance(item.pm.id) },
    locale: localeOfLanguage(item.language),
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
    const timeZone = row.timeZone ?? "UTC";
    const plan = inZone(plans[i]!, timeZone);
    const item: Due = { ...row, plan, shift: plan.startsOn.getTime() - row.plan.startsOn.getTime(), timeZone, daysBefore: Math.min(row.daysBefore ?? 0, MAX_REMINDER_DAYS) };
    try {
      const run = dueRun(item, latest.get(item.pm.id), now);
      if (run && !handled(item, item.firedUpTo, run)) await createRun(item, run);
      const reminder = dueReminder(item, latest.get(item.pm.id), now);
      if (reminder && !handled(item, item.notifiedUpTo, reminder)) await remind(item, reminder);
    } catch (error) {
      // One broken schedule must not hold back the others; the next run tries it again.
      logFailure(error, `schedule ${item.plan.id}`);
    }
  }
}
