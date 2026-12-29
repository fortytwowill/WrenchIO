/** Links between purchase orders and work orders. A link can change only while the order is pending. */
import { and, count, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { requireClient } from "../auth/require-actor.ts";
import { db, purchaseOrder, purchaseOrderWorkOrder, workOrder } from "../db/index.ts";
import { badRequest, conflict } from "../lib/errors.ts";
import { intParam, ok } from "../lib/http.ts";
import { can, canEdit } from "../lib/permissions.ts";
import { findOwned, inCompany } from "../lib/tenant.ts";
import { canView, must, ownScope } from "../services/inventory.ts";
import { isPending, lockPurchaseOrder } from "../services/purchase-orders.ts";
import { canEditWorkOrder, lockWorkOrder, viewableWhere, viewableWorkOrder } from "../services/work-order-access.ts";

export const router = Router();
const ENTITY = "PURCHASE_ORDERS";
/** Per record, so a list reply has an upper size. */
const LIMIT = 100;

router.get("/purchase-orders/:id/work-orders", requireClient, async (req, res) => {
  const order = await findOwned(purchaseOrder, intParam(req));
  must(canView(ENTITY, order.createdBy));
  const rows = await db
    .select({ wo: workOrder })
    .from(purchaseOrderWorkOrder)
    .innerJoin(workOrder, eq(workOrder.id, purchaseOrderWorkOrder.workOrderId))
    .where(and(eq(purchaseOrderWorkOrder.purchaseOrderId, order.id), inCompany(workOrder), viewableWhere()))
    .orderBy(workOrder.id);
  const editable = isPending(order) && canEdit(ENTITY, order.createdBy);
  res.json(
    await Promise.all(
      rows.map(async ({ wo }) => ({ id: wo.id, title: wo.title, canUnlink: editable && (await canEditWorkOrder(wo)) })),
    ),
  );
});

router.get("/work-orders/:id/purchase-orders", requireClient, async (req, res) => {
  const wo = await viewableWorkOrder(intParam(req));
  const visible = can("view", ENTITY) ? ownScope(ENTITY, purchaseOrder.createdBy) : sql`false`;
  const rows = await db
    .select({ order: purchaseOrder })
    .from(purchaseOrderWorkOrder)
    .innerJoin(purchaseOrder, eq(purchaseOrder.id, purchaseOrderWorkOrder.purchaseOrderId))
    .where(and(eq(purchaseOrderWorkOrder.workOrderId, wo.id), inCompany(purchaseOrder), visible))
    .orderBy(purchaseOrder.id);
  const woEditable = await canEditWorkOrder(wo);
  res.json(
    rows.map(({ order }) => ({
      id: order.id,
      name: order.name,
      canUnlink: woEditable && isPending(order) && canEdit(ENTITY, order.createdBy),
    })),
  );
});

router.put("/purchase-orders/:id/work-orders/:woId", requireClient, async (req, res) => {
  await changeLink(intParam(req), intParam(req, "woId"), true);
  res.json(ok());
});

router.delete("/purchase-orders/:id/work-orders/:woId", requireClient, async (req, res) => {
  await changeLink(intParam(req), intParam(req, "woId"), false);
  res.json(ok());
});

async function changeLink(orderId: number, woId: number, linked: boolean): Promise<void> {
  const order = await findOwned(purchaseOrder, orderId);
  const wo = await viewableWorkOrder(woId);
  must(canView(ENTITY, order.createdBy) && canEdit(ENTITY, order.createdBy));
  must(await canEditWorkOrder(wo));
  if (order.companyId !== wo.companyId) throw badRequest("errors.invalidReference", { field: "workOrder" });
  const pair = and(eq(purchaseOrderWorkOrder.purchaseOrderId, orderId), eq(purchaseOrderWorkOrder.workOrderId, woId));
  await db.transaction(async (tx) => {
    // Locks in the same order everywhere: the purchase order, then the work order.
    const locked = await lockPurchaseOrder(tx, orderId);
    await lockWorkOrder(woId, tx);
    if (!isPending(locked)) throw conflict("inventory.linksLocked");
    if (!linked) {
      await tx.delete(purchaseOrderWorkOrder).where(pair);
      return;
    }
    const [already] = await tx.select({ n: count() }).from(purchaseOrderWorkOrder).where(pair);
    // Linking twice changes nothing.
    if (already!.n > 0) return;
    const [{ orders }] = await tx.select({ orders: count() }).from(purchaseOrderWorkOrder).where(eq(purchaseOrderWorkOrder.purchaseOrderId, orderId));
    const [{ works }] = await tx.select({ works: count() }).from(purchaseOrderWorkOrder).where(eq(purchaseOrderWorkOrder.workOrderId, woId));
    if (orders >= LIMIT || works >= LIMIT) throw badRequest("inventory.linkLimit");
    await tx.insert(purchaseOrderWorkOrder).values({ purchaseOrderId: orderId, workOrderId: woId });
  });
}
