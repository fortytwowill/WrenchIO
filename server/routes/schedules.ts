/** `/schedules/:id` (Java ScheduleController). */
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, preventiveMaintenance, schedule, scheduleDaysOfWeek } from "../db/index.ts";
import { updatedByActor } from "../lib/audit.ts";
import { RecurrenceBasedOn, RecurrenceType } from "../lib/enums.ts";
import { badRequest, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCanEdit } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { date } from "../services/planning-base.ts";
import { assertViewPm, type PmRow, type ScheduleRow, scheduleShow, withDays } from "../services/preventive-maintenances.ts";
import { rescheduleSchedule } from "../services/schedules.ts";

export const router = Router();

const patchSchema = z.object({
  startsOn: date,
  frequency: z.number().int(),
  endsOn: date,
  dueDateDelay: z.number().int().nullish(),
  recurrenceType: z.enum(RecurrenceType),
  recurrenceBasedOn: z.enum(RecurrenceBasedOn),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).nullish(),
});

/** A schedule belongs to the company of its preventive maintenance. */
async function load(id: number): Promise<{ row: ScheduleRow; pm: PmRow }> {
  const [found] = await db
    .select({ row: schedule, pmId: preventiveMaintenance.id })
    .from(schedule)
    .innerJoin(preventiveMaintenance, eq(preventiveMaintenance.id, schedule.preventiveMaintenanceId))
    .where(eq(schedule.id, id));
  if (!found) throw notFound();
  return { row: found.row, pm: await findOwned(preventiveMaintenance, found.pmId) };
}

router.get("/schedules/:id", async (req, res) => {
  const { row, pm } = await load(intParam(req));
  await assertViewPm(pm);
  res.json(scheduleShow((await withDays([row]))[0]!));
});

router.patch("/schedules/:id", requireClient, async (req, res) => {
  const { row, pm } = await load(intParam(req));
  assertCanEdit("PREVENTIVE_MAINTENANCES", pm.createdBy);
  const input = body(req, patchSchema);
  if (input.frequency < 1) throw new HttpError(406, "planning.frequencyTooLow");
  if (input.dueDateDelay != null && input.dueDateDelay < 1) throw new HttpError(406, "planning.dueDateDelayTooLow");
  const days = [...new Set(input.daysOfWeek ?? [])];
  if (input.recurrenceType === "WEEKLY" && input.recurrenceBasedOn === "SCHEDULED_DATE" && !days.length) {
    throw badRequest("planning.daysOfWeekRequired");
  }
  await db.transaction(async (tx) => {
    await tx
      .update(schedule)
      .set({
        startsOn: input.startsOn ?? row.startsOn,
        endsOn: input.endsOn ?? null,
        frequency: input.frequency,
        dueDateDelay: input.dueDateDelay ?? null,
        recurrenceType: input.recurrenceType,
        recurrenceBasedOn: input.recurrenceBasedOn,
        ...updatedByActor(),
      })
      .where(eq(schedule.id, row.id));
    await tx.delete(scheduleDaysOfWeek).where(eq(scheduleDaysOfWeek.scheduleId, row.id));
    if (days.length) await tx.insert(scheduleDaysOfWeek).values(days.map((daysOfWeek) => ({ scheduleId: row.id, daysOfWeek })));
  });
  await rescheduleSchedule(row.id, { pauseIfStale: false });
  const [saved] = await db.select().from(schedule).where(eq(schedule.id, row.id));
  res.json(scheduleShow((await withDays([saved!]))[0]!));
});

router.delete("/schedules/:id", requireClient, async (req, res) => {
  const { row, pm } = await load(intParam(req));
  assertCanEdit("PREVENTIVE_MAINTENANCES", pm.createdBy);
  await db.delete(schedule).where(eq(schedule.id, row.id));
  res.json(ok("Deleted successfully"));
});
