import { randomUUID } from "node:crypto";
import { Router } from "express";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, labor, ownUser, timeCategory, workOrder } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { ordinal, TimeStatus } from "../lib/enums.ts";
import { badRequest, forbidden } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertRefs, findOwned } from "../lib/tenant.ts";
import {
  checkVersion,
  controlTimer,
  laborShow,
  laborShows,
  laborsOfWorkOrder,
  rateFor,
  rateVisibility,
} from "../services/labors.ts";
import { canEditWorkOrder, lockWorkOrder, viewableWorkOrder } from "../services/work-order-access.ts";
import { idRef } from "../services/work-order-input.ts";
import { assertCompanyCategory } from "../services/work-order-settings.ts";

export const router = Router();

const count = z
  .number()
  .int()
  .nonnegative()
  .nullish()
  .transform((v) => v ?? 0);

const laborFields = {
  assignedTo: idRef.nullish(),
  hourlyRate: count,
  duration: count,
  timeCategory: idRef.nullish(),
  startedAt: z.coerce.date().nullish(),
};

const createBody = z.object({
  ...laborFields,
  workOrder: idRef,
  includeToTotalTime: z.boolean().default(true),
  logged: z.boolean().default(false),
  status: z.enum(TimeStatus).default("STOPPED"),
});

/** Java overwrites every field, so an omitted one is cleared. */
const patchBody = z.object({
  ...laborFields,
  includeToTotalTime: z.boolean().default(false),
  version: z.number().int().nullish(),
});

router.get("/labors/work-order/:id", async (req, res) => {
  const wo = await viewableWorkOrder(intParam(req));
  res.json(await laborShows(await laborsOfWorkOrder(wo.id)));
});

router.post("/labors/work-order/:id", async (req, res) => {
  const request = z
    .object({
      start: z.enum(["true", "false"]).default("true"),
      laborId: z.coerce.number().int().nullable().default(null),
      timerRunId: z.string().nullable().default(null),
      version: z.coerce.number().int().nullable().default(null),
    })
    .parse(req.query);
  const row = await controlTimer(intParam(req), { ...request, start: request.start === "true" });
  res.json(await laborShow(row));
});

router.get("/labors/:id", async (req, res) => {
  const row = await findOwned(labor, intParam(req));
  await viewableWorkOrder(row.workOrderId);
  res.json(await laborShow(row));
});

router.post("/labors", requireClient, async (req, res) => {
  const input = body(req, createBody);
  if (!input.startedAt) throw badRequest("errors.invalidField", { field: "startedAt" });
  await assertRefs(ownUser, "assignedTo", input.assignedTo);
  await assertCompanyCategory(timeCategory, "timeCategory", input.timeCategory);
  const me = actor();
  const row = await db.transaction(async (tx) => {
    const wo = await lockWorkOrder(input.workOrder.id, tx);
    if (wo.companyId !== me.companyId || !(await canEditWorkOrder(wo))) throw forbidden();
    if (!wo.firstTimeToReact)
      await tx.update(workOrder).set({ firstTimeToReact: new Date() }).where(eq(workOrder.id, wo.id));
    const [created] = await tx
      .insert(labor)
      .values({
        companyId: me.companyId,
        workOrderId: wo.id,
        assignedToId: input.assignedTo?.id ?? null,
        hourlyRate: await rateFor(input.hourlyRate, input.assignedTo?.id ?? null, tx),
        duration: input.duration,
        startedAt: input.startedAt!,
        includeToTotalTime: input.includeToTotalTime,
        logged: input.logged,
        status: ordinal(TimeStatus, input.status),
        timeCategoryId: input.timeCategory?.id ?? null,
        timerRunId: input.logged && input.status === "RUNNING" ? randomUUID() : null,
        isDemo: false,
        version: 0,
        ...createdByActor(),
      })
      .returning();
    return created!;
  });
  res.json(await laborShow(row));
});

router.patch("/labors/:id", requireClient, async (req, res) => {
  const input = body(req, patchBody);
  const found = await findOwned(labor, intParam(req));
  await assertRefs(ownUser, "assignedTo", input.assignedTo);
  await assertCompanyCategory(timeCategory, "timeCategory", input.timeCategory);
  const row = await db.transaction(async (tx) => {
    const wo = await lockWorkOrder(found.workOrderId, tx);
    if (!(await canEditWorkOrder(wo))) throw forbidden();
    const [current] = await tx.select().from(labor).where(eq(labor.id, found.id));
    if (input.version != null) checkVersion(current!, input.version);
    const assignedToId = input.assignedTo?.id ?? null;
    // Someone who was not shown the rate cannot send it back: it stays while the assignee does.
    const keepsRate = !input.hourlyRate && assignedToId === current!.assignedToId && !(await rateVisibility([current!]))(current!);
    const [updated] = await tx
      .update(labor)
      .set({
        assignedToId,
        includeToTotalTime: input.includeToTotalTime,
        hourlyRate: keepsRate ? current!.hourlyRate : await rateFor(input.hourlyRate, assignedToId, tx),
        duration: input.duration,
        startedAt: input.startedAt ?? null,
        timeCategoryId: input.timeCategory?.id ?? null,
        version: current!.version + 1,
        ...updatedByActor(),
      })
      .where(eq(labor.id, found.id))
      .returning();
    return updated!;
  });
  res.json(await laborShow(row));
});

router.delete("/labors/:id", requireClient, async (req, res) => {
  const version = req.query.version === undefined ? null : intParam(req, "version");
  const found = await findOwned(labor, intParam(req));
  if (found.companyId !== actor().companyId) throw forbidden();
  await db.transaction(async (tx) => {
    const wo = await lockWorkOrder(found.workOrderId, tx);
    if (!(await canEditWorkOrder(wo))) throw forbidden();
    const [current] = await tx.select().from(labor).where(eq(labor.id, found.id));
    if (version !== null) checkVersion(current!, version);
    await tx.delete(labor).where(eq(labor.id, found.id));
  });
  res.json(ok("Deleted successfully"));
});
