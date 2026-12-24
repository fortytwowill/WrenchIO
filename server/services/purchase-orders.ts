/** What approval means for a purchase order. Call these inside a transaction, on the locked order. */
import { eq } from "drizzle-orm";
import { partQuantity, purchaseOrder, type Tx } from "../db/index.ts";
import { updatedByActor } from "../lib/audit.ts";
import { ApprovalStatus } from "../lib/enums.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { type AfterCommit, lockPart, quantityChanged, setStock } from "./parts.ts";

type Row = typeof purchaseOrder.$inferSelect;
const APPROVED = ApprovalStatus.indexOf("APPROVED");

export const isApproved = (order: Row): boolean => order.status === APPROVED;

/** The lock keeps approval and edits of an order, its lines included, one after the other. */
export async function lockPurchaseOrder(tx: Tx, id: number): Promise<Row> {
  const [order] = await tx.select().from(purchaseOrder).where(eq(purchaseOrder.id, id)).for("update");
  if (!order) throw notFound();
  return order;
}

/** Locks an order whose lines are about to change. Approval put them in stock, so after it they stay. */
export async function lockUnapproved(tx: Tx, id: number): Promise<Row> {
  const order = await lockPurchaseOrder(tx, id);
  if (isApproved(order)) throw new HttpError(406, "inventory.approvedOrderLocked");
  return order;
}

/** Approves or rejects a locked order that is not approved yet; approval adds its lines to stock. */
export async function decidePurchaseOrder(tx: Tx, order: Row, approved: boolean): Promise<AfterCommit[]> {
  const after: AfterCommit[] = [];
  if (approved) {
    const lines = await tx.select().from(partQuantity).where(eq(partQuantity.purchaseOrderId, order.id)).orderBy(partQuantity.partId);
    for (const line of lines) {
      const before = await lockPart(tx, line.partId);
      const updated = await setStock(tx, before, before.quantity + line.quantity);
      after.push(
        quantityChanged(updated, before.quantity, {
          changedAmount: line.quantity,
          purchaseOrderId: order.id,
          purchaseOrderName: order.name,
          partQuantityId: line.id,
        }),
      );
    }
  }
  await tx
    .update(purchaseOrder)
    .set({ status: ApprovalStatus.indexOf(approved ? "APPROVED" : "REJECTED"), ...updatedByActor() })
    .where(eq(purchaseOrder.id, order.id));
  return after;
}
