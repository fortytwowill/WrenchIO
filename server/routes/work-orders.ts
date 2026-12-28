import { Router } from "express";
import { and, asc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, location, partQuantity, workOrder } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { fileShow } from "../lib/dto.ts";
import { forbidden } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { searchCriteria, searchPage } from "../lib/search.ts";
import { findOwned } from "../lib/tenant.ts";
import { viewableAsset } from "../services/assets.ts";
import { locationViewable } from "../services/locations.ts";
import { viewablePart } from "../services/parts.ts";
import { viewableWhere, viewableWorkOrder } from "../services/work-order-access.ts";
import { baseMiniOf, orderedWorkOrders, workOrderShow, workOrderShows } from "../services/work-order-dto.ts";
import { changeStatusBody, workOrderPatch, workOrderPost } from "../services/work-order-input.ts";
import { calendarEvents, countUrgent, workOrderFields, workOrderSearch } from "../services/work-order-search.ts";
import { changeStatus } from "../services/work-order-status.ts";
import {
  addWorkOrderFiles,
  createWorkOrderByUser,
  deleteWorkOrder,
  patchWorkOrder,
  removeWorkOrderFile,
} from "../services/work-orders.ts";
import { zRequiredRef } from "../lib/inputs.ts";

export const router = Router();

router.post("/work-orders/search", async (req, res) => {
  const { criteria, scope } = await workOrderSearch(body(req, searchCriteria));
  const found = await searchPage(workOrder, workOrderFields, criteria, scope);
  res.json({ ...found, content: await workOrderShows(found.content) });
});

router.post("/work-orders/search/mini", async (req, res) => {
  const { criteria, scope } = await workOrderSearch(body(req, searchCriteria));
  const found = await searchPage(workOrder, workOrderFields, criteria, scope);
  res.json({ ...found, content: (await orderedWorkOrders(found.content)).map(baseMiniOf) });
});

const dateRange = z.object({
  start: z.coerce.date(),
  end: z.coerce.date(),
  filterFields: searchCriteria.shape.filterFields.nullish(),
});

router.post("/work-orders/events", requireClient, async (req, res) => {
  const companyId = req.query.companyId === undefined ? null : intParam(req, "companyId");
  const { events, truncated } = await calendarEvents(body(req, dateRange), companyId);
  if (truncated) res.set("X-Events-Truncated", "true");
  res.json(events);
});

router.get("/work-orders/urgent", async (_req, res) => {
  if (actor().role.type !== "ROLE_CLIENT" || !can("view", "REQUESTS")) throw forbidden();
  res.json(ok(String(await countUrgent())));
});

const showWhere = async (ids: { id: number }[]) => workOrderShows(ids.map((r) => r.id));

router.get("/work-orders/asset/:id", async (req, res) => {
  const found = await viewableAsset(intParam(req));
  res.json(
    await showWhere(
      await db.select({ id: workOrder.id }).from(workOrder).where(and(eq(workOrder.assetId, found.id), viewableWhere())),
    ),
  );
});

router.get("/work-orders/location/:id", async (req, res) => {
  const found = await findOwned(location, intParam(req));
  if (!(await locationViewable(found))) throw forbidden();
  res.json(
    await showWhere(
      await db.select({ id: workOrder.id }).from(workOrder).where(and(eq(workOrder.locationId, found.id), viewableWhere())),
    ),
  );
});

/** Each work order says how many of the part it uses. */
router.get("/work-orders/part/:id", async (req, res) => {
  const id = intParam(req);
  await viewablePart(id);
  const rows = await db
    .select({ id: workOrder.id, quantity: sql<number>`sum(${partQuantity.quantity})::float8` })
    .from(partQuantity)
    .innerJoin(workOrder, eq(workOrder.id, partQuantity.workOrderId))
    .where(and(eq(partQuantity.partId, id), viewableWhere()))
    .groupBy(workOrder.id)
    .orderBy(asc(workOrder.id));
  const shown = await workOrderShows(rows.map((r) => r.id));
  res.json(shown.map((row, i) => ({ ...row, quantity: rows[i]!.quantity })));
});

router.get("/work-orders/:id", async (req, res) => {
  const row = await viewableWorkOrder(intParam(req));
  res.json(await workOrderShow(row.id));
});

router.post("/work-orders", requireClient, async (req, res) => {
  const id = await createWorkOrderByUser(body(req, workOrderPost));
  res.json(await workOrderShow(id));
});

router.patch("/work-orders/files/:id/add", requireClient, async (req, res) => {
  const files = body(req, z.array(zRequiredRef));
  const rows = await addWorkOrderFiles(intParam(req), files);
  res.json(rows.map(fileShow));
});

router.delete("/work-orders/files/:id/:fileId/remove", requireClient, async (req, res) => {
  const rows = await removeWorkOrderFile(intParam(req), intParam(req, "fileId"));
  res.json(rows.map(fileShow));
});

router.patch("/work-orders/:id/change-status", requireClient, async (req, res) => {
  const id = intParam(req);
  await changeStatus(id, body(req, changeStatusBody));
  res.json(await workOrderShow(id));
});

router.patch("/work-orders/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  await patchWorkOrder(id, patchBody(req, workOrderPatch), req.query.attachmentsOnly === "true");
  res.json(await workOrderShow(id));
});

router.delete("/work-orders/:id", requireClient, async (req, res) => {
  await deleteWorkOrder(intParam(req));
  res.json(ok("Deleted successfully"));
});
