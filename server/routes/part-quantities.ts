/** Part lines of work orders and purchase orders. */
import { zRequiredRef, zRef } from "../lib/inputs.ts";
import { markReacted } from "../services/work-order-audit.ts";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, type Tx, part, partQuantity, purchaseOrder, workOrder } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { badRequest, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { can, canEdit } from "../lib/permissions.ts";
import { assertRefs, findOwned } from "../lib/tenant.ts";
import { canView, must } from "../services/inventory.ts";
import { consumePart, partQuantitiesShow, type PartQuantityRow } from "../services/parts.ts";
import { emitPurchaseOrderWebhook, lockUnapproved, orderLines, saveOrderLines } from "../services/purchase-orders.ts";
import { canEditWorkOrder, canViewWorkOrder } from "../services/work-order-access.ts";
import { type AfterCommit, afterCommit } from "../lib/after-commit.ts";
import { requireClient } from "../auth/require-actor.ts";

export const router = Router();
const PO = "PURCHASE_ORDERS";
const quantity = z.number().min(0);

const linesOf = (column: typeof partQuantity.workOrderId | typeof partQuantity.purchaseOrderId, id: number, tx: Tx | typeof db = db) =>
  tx.select().from(partQuantity).where(eq(column, id)).orderBy(partQuantity.id);

async function editableWorkOrder(id: number) {
  const row = await findOwned(workOrder, id);
  must(await canEditWorkOrder(row));
  return row;
}

async function editablePurchaseOrder(id: number) {
  const row = await findOwned(purchaseOrder, id);
  must(canEdit(PO, row.createdBy));
  return row;
}

/** A purchase order's lines are part of it. */
const orderChanged = ({ purchaseOrderId }: PartQuantityRow): AfterCommit[] =>
  purchaseOrderId ? [() => emitPurchaseOrderWebhook("PURCHASE_ORDER_CHANGE", purchaseOrderId)] : [];

/** Loads a line of the actor's company and checks the right on the order that holds it. */
async function line(id: number, mode: "view" | "edit"): Promise<PartQuantityRow> {
  const row = await findOwned(partQuantity, id);
  // No order to hold a right on. Only an earlier version stored such lines.
  must(row.purchaseOrderId !== null || row.workOrderId !== null);
  if (row.purchaseOrderId) {
    const order = await findOwned(purchaseOrder, row.purchaseOrderId);
    must((mode === "view" ? canView : canEdit)(PO, order.createdBy));
  }
  if (row.workOrderId) {
    const order = await findOwned(workOrder, row.workOrderId);
    must(await (mode === "view" ? canViewWorkOrder : canEditWorkOrder)(order));
  }
  return row;
}

router.get("/part-quantities/work-order/:id", async (req, res) => {
  const order = await findOwned(workOrder, intParam(req));
  must(await canViewWorkOrder(order));
  res.json(await partQuantitiesShow(await linesOf(partQuantity.workOrderId, order.id)));
});

router.get("/part-quantities/purchase-order/:id", async (req, res) => {
  must(can("view", PO));
  const order = await findOwned(purchaseOrder, intParam(req));
  must(canView(PO, order.createdBy));
  res.json(await partQuantitiesShow(await linesOf(partQuantity.purchaseOrderId, order.id)));
});

router.patch("/part-quantities/work-order/:id", requireClient, async (req, res) => {
  const wanted = [...new Set(body(req, z.array(z.number().int())))].sort((a, b) => a - b);
  const order = await editableWorkOrder(intParam(req));
  await assertRefs(part, "parts", wanted);
  const effects = await db.transaction(async (tx) => {
    // Serialises concurrent edits of this work order's parts.
    await tx.select({ id: workOrder.id }).from(workOrder).where(eq(workOrder.id, order.id)).for("update");
    await markReacted(tx, order);
    // Locked, so a concurrent change or delete of one line cannot make stock come back wrong or twice.
    await tx.select({ id: partQuantity.id }).from(partQuantity).where(eq(partQuantity.workOrderId, order.id)).for("update");
    const lines = await linesOf(partQuantity.workOrderId, order.id, tx);
    const after: AfterCommit[] = [];
    for (const partId of wanted) {
      if (lines.some((l) => l.partId === partId)) continue;
      after.push(await consumePart(tx, { partId, quantity: 1, workOrder: order }));
      await tx
        .insert(partQuantity)
        .values({ companyId: order.companyId, partId, workOrderId: order.id, quantity: 1, isDemo: false, ...createdByActor() });
    }
    for (const line of lines.filter((l) => !wanted.includes(l.partId))) {
      after.push(await consumePart(tx, { partId: line.partId, quantity: -line.quantity, workOrder: order, deleteConsumption: true }));
      await tx.delete(partQuantity).where(eq(partQuantity.id, line.id));
    }
    return after;
  });
  await afterCommit(effects);
  res.json(await partQuantitiesShow(await linesOf(partQuantity.workOrderId, order.id)));
});

router.patch("/part-quantities/purchase-order/:id", requireClient, async (req, res) => {
  const wanted = body(req, orderLines);
  const order = await editablePurchaseOrder(intParam(req));
  await assertRefs(part, "part", wanted.map((w) => w.part));
  const changed = await db.transaction(async (tx) => saveOrderLines(tx, await lockUnapproved(tx, order.id), wanted));
  if (changed) await afterCommit([() => emitPurchaseOrderWebhook("PURCHASE_ORDER_CHANGE", order.id)]);
  res.json(await partQuantitiesShow(await linesOf(partQuantity.purchaseOrderId, order.id)));
});

router.get("/part-quantities/:id", async (req, res) => {
  const row = await line(intParam(req), "view");
  res.json((await partQuantitiesShow([row]))[0]);
});

router.post("/part-quantities", requireClient, async (req, res) => {
  const input = body(req, z.object({ quantity, part: zRequiredRef, workOrder: zRef, purchaseOrder: zRef }));
  // One order, never both: whoever edits one would change the other, and its stock, along with it.
  if (!input.purchaseOrder === !input.workOrder) throw badRequest("errors.invalidField", { field: "workOrder" });
  const order = input.purchaseOrder ? await editablePurchaseOrder(input.purchaseOrder) : undefined;
  const work = input.workOrder ? await editableWorkOrder(input.workOrder) : undefined;
  await assertRefs(part, "part", input.part);
  const { row, effect } = await db.transaction(async (tx) => {
    if (order) await lockUnapproved(tx, order.id);
    const after = work ? await consumePart(tx, { partId: input.part, quantity: input.quantity, workOrder: work }) : async () => {};
    const [row] = await tx
      .insert(partQuantity)
      .values({
        // A super account may be editing a child company's order.
        companyId: work?.companyId ?? order?.companyId ?? actor().companyId,
        partId: input.part,
        workOrderId: input.workOrder,
        purchaseOrderId: input.purchaseOrder,
        quantity: input.quantity,
        isDemo: false,
        ...createdByActor(),
      })
      .returning();
    return { row: row!, effect: after };
  });
  await afterCommit([effect, ...orderChanged(row)]);
  res.json((await partQuantitiesShow([row]))[0]);
});

/** Locks the line so two edits cannot both move the same stock. Its purchase order comes first, as in the list update. */
async function lockLine(tx: Tx, found: PartQuantityRow): Promise<PartQuantityRow> {
  if (found.purchaseOrderId) await lockUnapproved(tx, found.purchaseOrderId);
  const [row] = await tx.select().from(partQuantity).where(eq(partQuantity.id, found.id)).for("update");
  if (!row) throw notFound();
  return row;
}

router.patch("/part-quantities/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const input = body(req, z.object({ quantity }));
  const found = await line(id, "edit");
  const [{ unit }] = await db.select({ unit: part.unit }).from(part).where(eq(part.id, found.partId));
  // Parts without a unit are counted in whole numbers.
  const next = unit === null ? Math.trunc(input.quantity) : input.quantity;
  const { row, effect } = await db.transaction(async (tx) => {
    const current = await lockLine(tx, found);
    let effect: AfterCommit = async () => {};
    if (current.workOrderId) {
      const order = await findOwned(workOrder, current.workOrderId, tx);
      effect = await consumePart(tx, { partId: current.partId, quantity: next - current.quantity, workOrder: order });
    }
    const [row] = await tx
      .update(partQuantity)
      .set({ quantity: next, ...updatedByActor() })
      .where(eq(partQuantity.id, id))
      .returning();
    return { row: row!, effect };
  });
  await afterCommit([effect, ...(row.quantity === found.quantity ? [] : orderChanged(row))]);
  res.json((await partQuantitiesShow([row]))[0]);
});

router.delete("/part-quantities/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const found = await line(id, "edit");
  const effect = await db.transaction(async (tx) => {
    const current = await lockLine(tx, found);
    let after: AfterCommit = async () => {};
    if (current.workOrderId) {
      const order = await findOwned(workOrder, current.workOrderId, tx);
      after = await consumePart(tx, { partId: current.partId, quantity: -current.quantity, workOrder: order, deleteConsumption: true });
    }
    await tx.delete(partQuantity).where(eq(partQuantity.id, id));
    return after;
  });
  await afterCommit([effect, ...orderChanged(found)]);
  res.json(ok("Deleted successfully"));
});
