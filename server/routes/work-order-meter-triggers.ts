import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import {
  asset,
  customer,
  db,
  file,
  location,
  ownUser,
  team,
  workOrderCategory,
  workOrderMeterTrigger,
  type Tx,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { Priority, WorkOrderMeterTriggerCondition } from "../lib/enums.ts";
import { badRequest, HttpError } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertAttachable, assertPickable, assertRefs, findOwned } from "../lib/tenant.ts";
import { zBool, zCustomValues, zDate, zLong, zRef, zRefs } from "../services/asset-schemas.ts";
import { setCustomFieldValues } from "../services/custom-fields.ts";
import { linked, type Link, setLinks } from "../services/links.ts";
import { accessibleMeter } from "../services/meters.ts";
import { triggerLinks, type TriggerRow, triggerShows } from "../services/triggers.ts";

export const router = Router();

const triggerBody = z.object({
  name: z.string().min(1).max(255),
  title: z.string().min(1).max(255),
  description: zLong,
  priority: z.enum(Priority).nullish().transform((v) => v ?? "NONE"),
  estimatedDuration: z.number().nullish().transform((v) => v ?? 0),
  estimatedStartDate: zDate,
  dueDate: zDate,
  requiredSignature: zBool,
  triggerCondition: z.enum(WorkOrderMeterTriggerCondition),
  value: z.number().int(),
  waitBefore: z.number().int().nullish().transform((v) => v ?? 0),
  recurrent: zBool,
  image: zRef,
  category: zRef,
  location: zRef,
  team: zRef,
  primaryUser: zRef,
  asset: zRef,
  assignedTo: zRefs,
  customers: zRefs,
  files: zRefs,
  customFields: zCustomValues,
});
const createBody = triggerBody.extend({ meter: zRef });
type TriggerInput = z.infer<typeof triggerBody>;

async function checkRefs(input: TriggerInput, current?: TriggerRow): Promise<void> {
  if (input.estimatedDuration < 0) throw new HttpError(406, "assets.durationNegative");
  await assertRefs(file, "image", input.image);
  await assertRefs(file, "files", input.files);
  await assertRefs(location, "location", input.location);
  await assertRefs(asset, "asset", input.asset);
  await assertRefs(team, "team", input.team);
  await assertRefs(ownUser, "primaryUser", input.primaryUser);
  await assertRefs(ownUser, "assignedTo", input.assignedTo);
  await assertRefs(customer, "customers", input.customers);
  const held = async (link: Link) => (current ? (await linked(link, [current.id])).get(current.id) : undefined);
  await assertPickable(customer, input.customers, await held(triggerLinks.customers));
  await assertAttachable([input.image, ...input.files], [current?.imageId, ...((await held(triggerLinks.files)) ?? [])]);
  if (input.category == null) return;
  const [found] = await db.select().from(workOrderCategory).where(eq(workOrderCategory.id, input.category));
  if (found?.companySettingsId !== actor().companySettings.id) {
    throw badRequest("errors.invalidReference", { field: "category" });
  }
}

const columns = (input: TriggerInput) => ({
  name: input.name,
  title: input.title,
  description: input.description,
  priority: Priority.indexOf(input.priority),
  estimatedDuration: input.estimatedDuration,
  estimatedStartDate: input.estimatedStartDate,
  dueDate: input.dueDate,
  requiredSignature: input.requiredSignature,
  triggerCondition: WorkOrderMeterTriggerCondition.indexOf(input.triggerCondition),
  value: input.value,
  waitBefore: input.waitBefore,
  recurrent: input.recurrent,
  imageId: input.image,
  categoryId: input.category,
  locationId: input.location,
  teamId: input.team,
  primaryUserId: input.primaryUser,
  assetId: input.asset,
});

async function saveRelations(id: number, input: TriggerInput, tx: Tx): Promise<void> {
  await setLinks(triggerLinks.assignedTo, id, input.assignedTo, tx);
  await setLinks(triggerLinks.customers, id, input.customers, tx);
  await setLinks(triggerLinks.files, id, input.files, tx);
  if (input.customFields.length) {
    await setCustomFieldValues("WORK_ORDER", "workOrderMeterTriggerId", id, input.customFields, tx);
  }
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
  const input = body(req, createBody);
  if (input.meter == null) throw badRequest("errors.invalidReference", { field: "meter" });
  const meter = await accessibleMeter(input.meter, "edit");
  await checkRefs(input);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(workOrderMeterTrigger)
      .values({ ...columns(input), meterId: meter.id, companyId: meter.companyId!, ...createdByActor() })
      .returning();
    await saveRelations(created!.id, input, tx);
    return created!;
  });
  res.json((await triggerShows([row]))[0]);
});

router.patch("/work-order-meter-triggers/:id", requireClient, async (req, res) => {
  const current = await load(intParam(req), "edit");
  const input = body(req, triggerBody);
  await checkRefs(input, current);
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
