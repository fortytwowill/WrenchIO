/** `/schedules/:id` (Java ScheduleController). */
import { eq } from "drizzle-orm";
import { Router } from "express";
import { requireClient } from "../auth/require-actor.ts";
import { db, preventiveMaintenance, schedule } from "../db/index.ts";
import { notFound } from "../lib/errors.ts";
import { assertCanEdit } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { assertViewPm, type PmRow, type ScheduleRow, scheduleShow, withDays } from "../services/preventive-maintenances.ts";
import { rescheduleSchedule, scheduleInput, updateSchedule } from "../services/schedules.ts";
import { intParam, patchBody, ok } from "../lib/http.ts";

export const router = Router();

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
  const input = patchBody(req, scheduleInput);
  await db.transaction((tx) => updateSchedule(tx, row.id, input));
  await rescheduleSchedule(row.id);
  const [saved] = await db.select().from(schedule).where(eq(schedule.id, row.id));
  res.json(scheduleShow((await withDays([saved!]))[0]!));
});

router.delete("/schedules/:id", requireClient, async (req, res) => {
  const { row, pm } = await load(intParam(req));
  assertCanEdit("PREVENTIVE_MAINTENANCES", pm.createdBy);
  await db.delete(schedule).where(eq(schedule.id, row.id));
  res.json(ok("Deleted successfully"));
});
