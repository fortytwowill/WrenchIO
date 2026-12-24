/** `/preventive-maintenances` (Java PreventiveMaintenanceController). */
import { and, desc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
  db,
  preventiveMaintenance,
  preventiveMaintenanceAssignedTo,
  preventiveMaintenanceCustomers,
  preventiveMaintenanceFiles,
  schedule,
  scheduleDaysOfWeek,
  type Tx,
  workOrder,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { RecurrenceBasedOn, RecurrenceType } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan, assertCanDelete, assertCanEdit, can } from "../lib/permissions.ts";
import { searchCriteria, searchPage } from "../lib/search.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { assertAttachable, findOwned } from "../lib/tenant.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { linked, type Link } from "../services/links.ts";
import { assertBaseRefs, baseColumns, type BaseInput, baseShape, date, idsOf } from "../services/planning-base.ts";
import { assertViewPm, createWorkOrderFromPm, listedCompanies, pmListScope, pmSearchFields, pmShows, timeZonesOf } from "../services/preventive-maintenances.ts";
import { armSchedule, rescheduleSchedule } from "../services/schedules.ts";
import { viewableWhere } from "../services/work-order-access.ts";
import { miniOf } from "../services/work-order-dto.ts";
import { afterWorkOrderCreated } from "../services/work-orders.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();
const pm = preventiveMaintenance;

const patchSchema = z.object({ ...baseShape, name: z.string().max(255).nullish() });
const postSchema = z.object({
  ...baseShape,
  name: z.string().max(255),
  startsOn: date,
  endsOn: date,
  frequency: z.number().int(),
  dueDateDelay: z.number().int().nullish(),
  recurrenceType: z.enum(RecurrenceType),
  recurrenceBasedOn: z.enum(RecurrenceBasedOn),
  daysOfWeek: z.array(z.number().int().min(0).max(6)).nullish(),
});

async function writeLinks(tx: Tx, id: number, input: BaseInput): Promise<void> {
  await tx.delete(preventiveMaintenanceAssignedTo).where(eq(preventiveMaintenanceAssignedTo.preventiveMaintenanceId, id));
  await tx.delete(preventiveMaintenanceCustomers).where(eq(preventiveMaintenanceCustomers.preventiveMaintenanceId, id));
  await tx.delete(preventiveMaintenanceFiles).where(eq(preventiveMaintenanceFiles.preventiveMaintenanceId, id));
  const assigned = idsOf(input.assignedTo);
  const customers = idsOf(input.customers);
  const files = idsOf(input.files);
  if (assigned.length) await tx.insert(preventiveMaintenanceAssignedTo).values(assigned.map((assignedToId) => ({ preventiveMaintenanceId: id, assignedToId })));
  if (customers.length) await tx.insert(preventiveMaintenanceCustomers).values(customers.map((customersId) => ({ preventiveMaintenanceId: id, customersId })));
  if (files.length) await tx.insert(preventiveMaintenanceFiles).values(files.map((filesId) => ({ preventiveMaintenanceId: id, filesId })));
}

async function show(id: number) {
  const rows = await db.select().from(pm).where(eq(pm.id, id));
  return (await pmShows(rows))[0];
}

router.post("/preventive-maintenances/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  const who = actor();
  if (!who.isSuperAdmin) assertCan("view", "PREVENTIVE_MAINTENANCES");
  const found = await searchPage(pm, pmSearchFields, criteria, and(who.isSuperAdmin ? undefined : inArray(pm.companyId, listedCompanies()), pmListScope()));
  const rows = found.content.length ? await db.select().from(pm).where(inArray(pm.id, found.content)) : [];
  const ordered = found.content.map((id) => rows.find((r) => r.id === id)!);
  res.json({ ...found, content: await pmShows(ordered) });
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
  const zone = (await timeZonesOf([row.companyId])).get(row.companyId) ?? "UTC";
  const id = await db.transaction((tx) => createWorkOrderFromPm(row, plan?.delay ?? null, zone, tx, actor().id));
  await afterWorkOrderCreated(id);
  const [created] = await db.select().from(workOrder).where(eq(workOrder.id, id));
  res.json(miniOf(created!));
});

router.post("/preventive-maintenances", requireClient, async (req, res) => {
  assertCan("create", "PREVENTIVE_MAINTENANCES");
  const input = body(req, postSchema);
  if (input.frequency < 1) throw new HttpError(406, "planning.frequencyTooLow");
  if (input.dueDateDelay != null && input.dueDateDelay < 1) throw new HttpError(406, "planning.dueDateDelayTooLow");
  const days = [...new Set(input.daysOfWeek ?? [])];
  if (input.recurrenceType === "WEEKLY" && input.recurrenceBasedOn === "SCHEDULED_DATE" && !days.length) {
    throw badRequest("planning.daysOfWeekRequired");
  }
  await assertBaseRefs(input);
  await assertAttachable([input.image, ...(input.files ?? [])]);
  const companyId = actor().companyId;

  const { id, scheduleId } = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(pm)
      .values({
        ...baseColumns(input),
        title: baseColumns(input).title!,
        name: cleanText(input.name),
        companyId,
        customId: await nextCustomId("preventiveMaintenance", companyId, tx),
        isDemo: false,
        ...createdByActor(),
      })
      .returning({ id: pm.id });
    const [plan] = await tx
      .insert(schedule)
      .values({
        preventiveMaintenanceId: row!.id,
        disabled: false,
        startsOn: input.startsOn ?? new Date(),
        endsOn: input.endsOn ?? null,
        frequency: input.frequency,
        dueDateDelay: input.dueDateDelay ?? null,
        recurrenceType: input.recurrenceType,
        recurrenceBasedOn: input.recurrenceBasedOn,
        isDemo: false,
        ...createdByActor(),
      })
      .returning({ id: schedule.id });
    if (days.length) await tx.insert(scheduleDaysOfWeek).values(days.map((daysOfWeek) => ({ scheduleId: plan!.id, daysOfWeek })));
    await tx.update(pm).set({ scheduleId: plan!.id }).where(eq(pm.id, row!.id));
    await writeLinks(tx, row!.id, input);
    if (input.customFields?.length) await setCustomFieldValues("WORK_ORDER", "preventiveMaintenanceId", row!.id, input.customFields, tx);
    await armSchedule(plan!.id, tx);
    return { id: row!.id, scheduleId: plan!.id };
  });
  await rescheduleSchedule(scheduleId);
  res.json(await show(id));
});

router.patch("/preventive-maintenances/:id", requireClient, async (req, res) => {
  const row = await findOwned(pm, intParam(req));
  assertCanEdit("PREVENTIVE_MAINTENANCES", row.createdBy);
  const input = body(req, patchSchema);
  const held = async (link: Omit<Link, "owner">) => (await linked({ ...link, owner: "preventiveMaintenanceId" }, [row.id])).get(row.id) ?? [];
  await assertBaseRefs(input, await held({ table: preventiveMaintenanceCustomers, ref: "customersId" }));
  await assertAttachable([input.image, ...(input.files ?? [])], [row.imageId, ...(await held({ table: preventiveMaintenanceFiles, ref: "filesId" }))]);
  await db.transaction(async (tx) => {
    const columns = baseColumns(input);
    await tx.update(pm).set({ ...columns, title: columns.title!, name: cleanText(input.name ?? null), ...updatedByActor() }).where(eq(pm.id, row.id));
    await writeLinks(tx, row.id, input);
    if (input.customFields?.length) await setCustomFieldValues("WORK_ORDER", "preventiveMaintenanceId", row.id, input.customFields, tx);
    // Editing is how a paused maintenance is reactivated.
    if (row.scheduleId) await tx.update(schedule).set({ disabled: false }).where(eq(schedule.id, row.scheduleId));
  });
  res.json(await show(row.id));
});

router.delete("/preventive-maintenances/:id", requireClient, async (req, res) => {
  const [row] = await db.select().from(pm).where(and(eq(pm.id, intParam(req))));
  if (!row) throw notFound();
  await findOwned(pm, row.id);
  assertCanDelete("PREVENTIVE_MAINTENANCES", row.createdBy);
  await db.transaction(async (tx) => {
    await writeLinks(tx, row.id, { title: "", priority: null });
    await tx.delete(pm).where(eq(pm.id, row.id));
    if (row.scheduleId) await tx.delete(schedule).where(eq(schedule.id, row.scheduleId));
  });
  res.json(ok("Deleted successfully"));
});
