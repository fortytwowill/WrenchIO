/** Part lines of work orders and purchase orders. */
import { eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, type Tx, part, partQuantity, purchaseOrder, workOrder } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { assertRefs, findOwned } from "../lib/tenant.ts";
import { canEdit, canView, must, ref, requireClient } from "../services/inventory.ts";
import { type AfterCommit, afterCommit, consumePart, partQuantitiesShow, type PartQuantityRow } from "../services/parts.ts";
import { emitPurchaseOrderWebhook, lockUnapproved } from "../services/purchase-orders.ts";
import { canEditWorkOrder, canViewWorkOrder } from "../services/work-order-access.ts";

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
    if (!order.firstTimeToReact)
      await tx.update(workOrder).set({ firstTimeToReact: new Date() }).where(eq(workOrder.id, order.id));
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
  const wanted = body(req, z.array(z.object({ quantity, part: z.object({ id: z.number().int() }) })));
  const order = await editablePurchaseOrder(intParam(req));
  await assertRefs(part, "part", wanted.map((w) => w.part));
  const changed = await db.transaction(async (tx) => {
    await lockUnapproved(tx, order.id);
    const lines = await linesOf(partQuantity.purchaseOrderId, order.id, tx);
    for (const item of wanted) {
      const existing = lines.find((l) => l.partId === item.part.id);
      if (existing)
        await tx
          .update(partQuantity)
          .set({ quantity: item.quantity, ...updatedByActor() })
          .where(eq(partQuantity.id, existing.id));
      else
        await tx.insert(partQuantity).values({
          companyId: order.companyId,
          partId: item.part.id,
          purchaseOrderId: order.id,
          quantity: item.quantity,
          isDemo: false,
          ...createdByActor(),
        });
    }
    const removed = lines.filter((l) => !wanted.some((w) => w.part.id === l.partId)).map((l) => l.id);
    if (removed.length) await tx.delete(partQuantity).where(inArray(partQuantity.id, removed));
    return removed.length > 0 || wanted.some((w) => lines.find((l) => l.partId === w.part.id)?.quantity !== w.quantity);
  });
  if (changed) await afterCommit([() => emitPurchaseOrderWebhook("PURCHASE_ORDER_CHANGE", order.id)]);
  res.json(await partQuantitiesShow(await linesOf(partQuantity.purchaseOrderId, order.id)));
});

router.get("/part-quantities/:id", async (req, res) => {
  const row = await line(intParam(req), "view");
  res.json((await partQuantitiesShow([row]))[0]);
});

router.post("/part-quantities", requireClient, async (req, res) => {
  const input = body(req, z.object({ quantity, part: z.object({ id: z.number().int() }), workOrder: ref, purchaseOrder: ref }));
  const order = input.purchaseOrder ? await editablePurchaseOrder(input.purchaseOrder.id) : undefined;
  const work = input.workOrder ? await editableWorkOrder(input.workOrder.id) : undefined;
  await assertRefs(part, "part", input.part);
  const { row, effect } = await db.transaction(async (tx) => {
    if (order) await lockUnapproved(tx, order.id);
    const after = work ? await consumePart(tx, { partId: input.part.id, quantity: input.quantity, workOrder: work }) : async () => {};
    const [row] = await tx
      .insert(partQuantity)
      .values({
        // A super account may be editing a child company's order.
        companyId: work?.companyId ?? order?.companyId ?? actor().companyId,
        partId: input.part.id,
        workOrderId: input.workOrder?.id ?? null,
        purchaseOrderId: input.purchaseOrder?.id ?? null,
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
