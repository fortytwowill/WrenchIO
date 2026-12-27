/** `/preventive-maintenances` (Java PreventiveMaintenanceController). */
import { and, desc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, preventiveMaintenance, schedule, workOrder } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { forbidden } from "../lib/errors.ts";
import { body, intParam, ok, parsePatch, patchBody } from "../lib/http.ts";
import { assertCan, assertCanDelete, assertCanEdit, can } from "../lib/permissions.ts";
import { searchCriteria, searchRows } from "../lib/search.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { findOwned } from "../lib/tenant.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { assertBaseRefs, baseColumns, baseLinks, baseShape, writeBaseLinks } from "../services/planning-base.ts";
import { assertViewPm, pmListScope, pmSearchFields, pmShows } from "../services/preventive-maintenances.ts";
import { createSchedule, createWorkOrderFromPm, rescheduleSchedule, scheduleInput, updateSchedule } from "../services/schedules.ts";
import { viewableWhere } from "../services/work-order-access.ts";
import { miniOf } from "../services/work-order-dto.ts";
import { afterCommit, type AfterCommit } from "../lib/after-commit.ts";
import { timeZoneOf } from "../services/days.ts";
import { assertTaskBaseRefs, replaceTasks, taskBaseInput } from "../services/tasks.ts";
import { cleanText } from "../services/sanitize.ts";
import { zName, complete } from "../lib/inputs.ts";

export const router = Router();
const pm = preventiveMaintenance;

const patchSchema = z.object({ ...baseShape, name: zName });
const postSchema = z.object({ ...patchSchema.shape, ...scheduleInput.shape, tasks: z.array(taskBaseInput).optional() });

async function show(id: number) {
  const rows = await db.select().from(pm).where(eq(pm.id, id));
  return (await pmShows(rows))[0];
}

router.post("/preventive-maintenances/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  if (!actor().isSuperAdmin) assertCan("view", "PREVENTIVE_MAINTENANCES");
  res.json(await searchRows(pm, pmSearchFields, criteria, pmListScope(), pmShows));
});

router.get("/preventive-maintenances/:id", async (req, res) => {
  const row = await findOwned(pm, intParam(req));
  await assertViewPm(row);
  res.json((await pmShows([row]))[0]);
});

router.get("/preventive-maintenances/:id/recent-work-orders", async (req, res) => {
  const row = await findOwned(pm, intParam(req));
  await assertViewPm(row);
  const rows = await db.select().from(workOrder).where(and(eq(workOrder.parentPreventiveMaintenanceId, row.id), viewableWhere())).orderBy(desc(workOrder.createdAt)).limit(10);
  res.json(rows.map(miniOf));
});

router.post("/preventive-maintenances/:id/trigger-work-order", requireClient, async (req, res) => {
  if (!can("create", "WORK_ORDERS")) throw forbidden();
  const row = await findOwned(pm, intParam(req));
  await assertViewPm(row);
  const [plan] = await db.select({ delay: schedule.dueDateDelay }).from(schedule).where(eq(schedule.id, row.scheduleId!));
  const run = { dueDateDelay: plan?.delay ?? null, timeZone: await timeZoneOf(row.companyId), createdBy: actor().id };
  const effects: AfterCommit[] = [];
  const id = await db.transaction((tx) => createWorkOrderFromPm(tx, row, run, effects));
  await afterCommit(effects);
  const [created] = await db.select().from(workOrder).where(eq(workOrder.id, id));
  res.json(miniOf(created!));
});

router.post("/preventive-maintenances", requireClient, async (req, res) => {
  assertCan("create", "PREVENTIVE_MAINTENANCES");
  const input = body(req, postSchema);
  await assertBaseRefs(input);
  await assertTaskBaseRefs(input.tasks ?? []);
  const companyId = actor().companyId;

  const { id, scheduleId } = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(pm)
      .values({
        ...complete(baseColumns(input)),
        name: cleanText(input.name),
        companyId,
        customId: await nextCustomId("preventiveMaintenance", companyId, tx),
        isDemo: false,
        ...createdByActor(),
      })
      .returning({ id: pm.id });
    const id = row!.id;
    await writeBaseLinks(tx, baseLinks.preventiveMaintenance, id, input);
    await setCustomFieldValues("WORK_ORDER", "preventiveMaintenanceId", id, input.customFields, tx);
    if (input.tasks?.length) await replaceTasks(tx, { preventiveMaintenanceId: id }, input.tasks, companyId);
    return { id, scheduleId: await createSchedule(tx, id, input) };
  });
  await rescheduleSchedule(scheduleId);
  res.json(await show(id));
});

router.patch("/preventive-maintenances/:id", requireClient, async (req, res) => {
  const row = await findOwned(pm, intParam(req));
  assertCanEdit("PREVENTIVE_MAINTENANCES", row.createdBy);
  const input = patchBody(req, patchSchema);
  const plan = req.body?.schedule === undefined ? null : parsePatch(scheduleInput, req.body.schedule);
  await assertBaseRefs(input, { links: baseLinks.preventiveMaintenance, row });
  await db.transaction(async (tx) => {
    await tx
      .update(pm)
      .set({ ...baseColumns(input), name: cleanText(input.name), ...updatedByActor() })
      .where(eq(pm.id, row.id));
    await writeBaseLinks(tx, baseLinks.preventiveMaintenance, row.id, input);
    await setCustomFieldValues("WORK_ORDER", "preventiveMaintenanceId", row.id, input.customFields, tx);
    if (!row.scheduleId) return;
    // Editing is how a paused maintenance is reactivated.
    await tx.update(schedule).set({ disabled: false }).where(eq(schedule.id, row.scheduleId));
    if (plan) await updateSchedule(tx, row.scheduleId, plan);
  });
  if (plan && row.scheduleId) await rescheduleSchedule(row.scheduleId);
  res.json(await show(row.id));
});

router.delete("/preventive-maintenances/:id", requireClient, async (req, res) => {
  const row = await findOwned(pm, intParam(req));
  assertCanDelete("PREVENTIVE_MAINTENANCES", row.createdBy);
  await db.delete(pm).where(eq(pm.id, row.id));
  res.json(ok("Deleted successfully"));
});
