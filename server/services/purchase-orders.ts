/** What approval means for a purchase order. Call these inside a transaction, on the locked order. */
import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { zRequiredRef } from "../lib/inputs.ts";
import { db, partQuantity, purchaseOrder, purchaseOrderCategory, type Tx, vendor } from "../db/index.ts";
import { customFieldValuesByOwner, type CustomFieldValueShow } from "./custom-fields.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { auditFields, byIds, groupBy, named, vendorMini } from "../lib/dto.ts";
import { ApprovalStatus, enumName, type WebhookEvent } from "../lib/enums.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { lockPart, partQuantitiesShow, quantityChanged, setStock } from "./parts.ts";
import type { AfterCommit } from "../lib/after-commit.ts";

type Row = typeof purchaseOrder.$inferSelect;
const APPROVED = ApprovalStatus.indexOf("APPROVED");

export const strings = [
  "shippingAdditionalDetail",
  "shippingShipToName",
  "shippingCompanyName",
  "shippingAddress",
  "shippingCity",
  "shippingState",
  "shippingZipCode",
  "shippingPhone",
  "shippingFax",
  "additionalInfoRequisitionedName",
  "additionalInfoShippingOrderCategory",
  "additionalInfoTerm",
  "additionalInfoNotes",
] as const;
export type StringField = (typeof strings)[number];

type Line = Pick<typeof partQuantity.$inferSelect, "partId" | "quantity">;

/** Names the terms, custom values and lines of an order, so an approval can say which ones it is for. */
export function orderRevision(order: Row, lines: Line[], custom: CustomFieldValueShow[]): string {
  const terms = [order.name, order.categoryId, order.vendorId, order.shippingDueDate, order.additionalInfoDate, ...strings.map((s) => order[s])];
  const values = custom.map((v) => [v.customField.id as number, v.value]).sort((a, b) => (a[0] as number) - (b[0] as number));
  return createHash("sha256")
    .update(JSON.stringify([terms, values, lines.map((l) => [l.partId, l.quantity])]))
    .digest("base64url");
}

export async function showPurchaseOrders(rows: Row[]) {
  if (!rows.length) return [];
  const [categories, vendors, lines, custom] = await Promise.all([
    byIds(purchaseOrderCategory, rows.map((r) => r.categoryId)),
    byIds(vendor, rows.map((r) => r.vendorId)),
    db
      .select()
      .from(partQuantity)
      .where(inArray(partQuantity.purchaseOrderId, rows.map((r) => r.id)))
      .orderBy(partQuantity.id),
    customFieldValuesByOwner("purchaseOrderId", rows.map((r) => r.id)),
  ]);
  const shown = await partQuantitiesShow(lines);
  const linesOf = groupBy(lines.map((line, i) => ({ line, shown: shown[i]! })), ({ line }) => line.purchaseOrderId);
  return rows.map((r) => {
    const own = linesOf.get(r.id) ?? [];
    return {
      ...auditFields(r),
      status: enumName(ApprovalStatus, r.status),
      name: r.name,
      category: r.categoryId ? named(categories.get(r.categoryId)) : null,
      shippingDueDate: r.shippingDueDate,
      ...(Object.fromEntries(strings.map((s) => [s, r[s]])) as Record<StringField, string | null>),
      additionalInfoDate: r.additionalInfoDate,
      vendor: r.vendorId ? vendorMini(vendors.get(r.vendorId)) : null,
      customFieldValues: custom.get(r.id) ?? [],
      partQuantities: own.map((l) => l.shown),
      revision: orderRevision(r, own.map((l) => l.line), custom.get(r.id) ?? []),
    };
  });
}

/** Call after commit. The record goes along as the REST API returns it. */
export async function emitPurchaseOrderWebhook(
  event: Extract<WebhookEvent, `${string}PURCHASE_ORDER${string}`>,
  id: number,
  extra?: { newStatus: string },
): Promise<void> {
  const [row] = await db.select().from(purchaseOrder).where(eq(purchaseOrder.id, id));
  if (!row) return;
  const [shown] = await showPurchaseOrders([row]);
  await emitWebhook(row.companyId, event, { purchaseOrderId: id, purchaseOrderName: row.name, ...extra }, { serialize: shown });
}

/** Not decided yet. Orders stored before the status existed have none. */
export const isPending = (order: Row): boolean => (enumName(ApprovalStatus, order.status) ?? "PENDING") === "PENDING";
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

export const orderLines = z.array(z.object({ quantity: z.number().min(0), part: zRequiredRef })).max(1000);

/** Makes the lines of a locked order equal `wanted`, one line for each part. Returns whether that changed any. */
export async function saveOrderLines(tx: Tx, order: Row, wanted: z.infer<typeof orderLines>): Promise<boolean> {
  const lines = await tx.select().from(partQuantity).where(eq(partQuantity.purchaseOrderId, order.id)).orderBy(partQuantity.id);
  const quantities = new Map<number, number>();
  for (const { part, quantity } of wanted) quantities.set(part, (quantities.get(part) ?? 0) + quantity);
  const held = new Map<number, (typeof lines)[number]>();
  const removed: typeof lines = [];
  for (const line of lines) {
    if (quantities.has(line.partId) && !held.has(line.partId)) held.set(line.partId, line);
    else removed.push(line);
  }
  const lineOf = [...quantities].map(([part, quantity]) => ({ part, quantity, line: held.get(part) }));
  const added = lineOf.filter((l) => !l.line);
  const changed = lineOf.filter((l) => l.line && l.line.quantity !== l.quantity);
  if (!added.length && !changed.length && !removed.length) return false;
  if (isApproved(order)) throw new HttpError(406, "inventory.approvedOrderLocked");
  for (const { line, quantity } of changed)
    await tx.update(partQuantity).set({ quantity, ...updatedByActor() }).where(eq(partQuantity.id, line!.id));
  if (removed.length) await tx.delete(partQuantity).where(inArray(partQuantity.id, removed.map((line) => line.id)));
  if (added.length)
    await tx.insert(partQuantity).values(
      added.map(({ part, quantity }) => ({ companyId: order.companyId, partId: part, purchaseOrderId: order.id, quantity, isDemo: false, ...createdByActor() })),
    );
  return true;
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
  const newStatus = approved ? "APPROVED" : "REJECTED";
  const status = ApprovalStatus.indexOf(newStatus);
  await tx
    .update(purchaseOrder)
    .set({ status, ...updatedByActor() })
    .where(eq(purchaseOrder.id, order.id));
  // Rejecting a rejected order again changes nothing.
  if (order.status !== status)
    after.push(
      () => emitPurchaseOrderWebhook("PURCHASE_ORDER_CHANGE", order.id),
      () => emitPurchaseOrderWebhook("PURCHASE_ORDER_STATUS_CHANGE", order.id, { newStatus }),
    );
  return after;
}
