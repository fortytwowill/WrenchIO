import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, workOrderMeterTrigger, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { WorkOrderMeterTriggerCondition } from "../lib/enums.ts";
import { badRequest } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { accessibleMeter } from "../services/meters.ts";
import { triggerLinks, triggerShows } from "../services/triggers.ts";
import { zRef, zName, complete } from "../lib/inputs.ts";
import { baseShape, baseColumns, writeBaseLinks, assertBaseRefs } from "../services/planning-base.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

const triggerBody = z.object({
  ...baseShape,
  name: zName,
  triggerCondition: z.enum(WorkOrderMeterTriggerCondition),
  value: z.number().int(),
});
const createBody = triggerBody.extend({ meter: zRef });
type TriggerInput = z.infer<typeof triggerBody>;

const columns = (input: Partial<TriggerInput>) => ({
  ...baseColumns(input),
  name: cleanText(input.name),
  triggerCondition: input.triggerCondition && WorkOrderMeterTriggerCondition.indexOf(input.triggerCondition),
  value: input.value,
});

async function saveRelations(id: number, input: Partial<TriggerInput>, tx: Tx): Promise<void> {
  await writeBaseLinks(tx, triggerLinks, id, input);
  await setCustomFieldValues("WORK_ORDER", "workOrderMeterTriggerId", id, input.customFields, tx);
}

async function load(id: number, mode: "view" | "edit") {
  const row = await findOwned(workOrderMeterTrigger, id);
  await accessibleMeter(row.meterId, mode);
  return row;
}

router.get("/work-order-meter-triggers/meter/:id", async (req, res) => {
  const meter = await accessibleMeter(intParam(req), "view");
  const rows = await db
    .select()
    .from(workOrderMeterTrigger)
    .where(eq(workOrderMeterTrigger.meterId, meter.id))
    .orderBy(asc(workOrderMeterTrigger.id));
  res.json(await triggerShows(rows));
});

router.get("/work-order-meter-triggers/:id", async (req, res) => {
  res.json((await triggerShows([await load(intParam(req), "view")]))[0]);
});

router.post("/work-order-meter-triggers", requireClient, async (req, res) => {
  // A trigger writes the work orders it opens.
  assertCan("create", "WORK_ORDERS");
  const input = body(req, createBody);
  if (input.meter == null) throw badRequest("errors.invalidReference", { field: "meter" });
  const meter = await accessibleMeter(input.meter, "edit");
  await assertBaseRefs(input);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workOrderMeterTrigger)
      .values({
        ...complete(columns(input)),
        // Kept in the table from the old app, which never used them either.
        recurrent: false,
        waitBefore: 0,
        meterId: meter.id, companyId: meter.companyId!, ...createdByActor() })
      .returning();
    await saveRelations(created!.id, input, tx);
    return created!;
  });
  res.json((await triggerShows([row]))[0]);
});

router.patch("/work-order-meter-triggers/:id", requireClient, async (req, res) => {
  assertCan("create", "WORK_ORDERS");
  const current = await load(intParam(req), "edit");
  const input = patchBody(req, triggerBody);
  await assertBaseRefs(input, { links: triggerLinks, row: current });
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(workOrderMeterTrigger)
      .set({ ...columns(input), ...updatedByActor() })
      .where(eq(workOrderMeterTrigger.id, current.id))
      .returning();
    await saveRelations(current.id, input, tx);
    return updated!;
  });
  res.json((await triggerShows([row]))[0]);
});

router.delete("/work-order-meter-triggers/:id", requireClient, async (req, res) => {
  const current = await load(intParam(req), "edit");
  await db.delete(workOrderMeterTrigger).where(eq(workOrderMeterTrigger.id, current.id));
  res.json(ok("Deleted successfully"));
});
