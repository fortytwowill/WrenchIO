/**
 * Deleting a record cascades to what hangs from it, so a record that holds maintenance history is
 * refused with 409 instead. Each check locks what the history points at first: writing history takes a
 * share of that lock (its foreign key), so nothing can be added between the check and the delete.
 */
import { and, eq, inArray, isNotNull, or, type SQL } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import {
  additionalCost,
  asset,
  assetDowntime,
  labor,
  meter,
  part,
  partCategory,
  partQuantity,
  partTransaction,
  reading,
  type Tx,
} from "../db/index.ts";
import { conflict, notFound } from "../lib/errors.ts";
import { lockPart } from "./parts.ts";

const has = async (tx: Tx, table: PgTable, where: SQL | undefined) => (await tx.select().from(table).where(where).limit(1)).length > 0;

/** A stock movement, or a line on a work order or purchase order. */
const partsUsed = async (tx: Tx, ids: number[]) =>
  (await has(tx, partTransaction, inArray(partTransaction.partId, ids))) ||
  has(tx, partQuantity, and(inArray(partQuantity.partId, ids), or(isNotNull(partQuantity.workOrderId), isNotNull(partQuantity.purchaseOrderId))));

export async function lockUnusedPart(tx: Tx, id: number): Promise<void> {
  await lockPart(tx, id);
  if (await partsUsed(tx, [id])) throw conflict("inventory.partHasHistory");
}

/** Deleting a part category deletes the parts in it. */
export async function lockUnusedPartCategory(tx: Tx, id: number): Promise<void> {
  const [found] = await tx.select({ id: partCategory.id }).from(partCategory).where(eq(partCategory.id, id)).for("update");
  if (!found) throw notFound();
  const parts = await tx.select({ id: part.id }).from(part).where(eq(part.categoryId, id)).orderBy(part.id).for("update");
  if (parts.length && (await partsUsed(tx, parts.map((p) => p.id)))) throw conflict("inventory.categoryHasHistory");
}

export async function lockUnreadMeter(tx: Tx, id: number): Promise<void> {
  const [found] = await tx.select({ id: meter.id }).from(meter).where(eq(meter.id, id)).for("update");
  if (!found) throw notFound();
  if (await has(tx, reading, eq(reading.meterId, id))) throw conflict("assets.meterHasReadings");
}

/** Deleting an asset deletes every asset below it, with their meters and downtime. */
export async function lockUnusedAsset(tx: Tx, id: number): Promise<void> {
  const tree = new Set<number>();
  // Parents first: once a parent is locked, nothing can be moved or added under it.
  let level = await tx.select({ id: asset.id }).from(asset).where(eq(asset.id, id)).for("update");
  if (!level.length) throw notFound();
  while (level.length) {
    const ids = level.map((a) => a.id);
    for (const seen of ids) tree.add(seen);
    const children = await tx.select({ id: asset.id }).from(asset).where(inArray(asset.parentAssetId, ids)).orderBy(asset.id).for("update");
    // An asset seen before is a parent loop stored before the database refused them.
    level = children.filter((a) => !tree.has(a.id));
  }
  const meters = await tx.select({ id: meter.id }).from(meter).where(inArray(meter.assetId, [...tree])).orderBy(meter.id).for("update");
  const used =
    (await has(tx, assetDowntime, inArray(assetDowntime.assetId, [...tree]))) ||
    (meters.length > 0 && (await has(tx, reading, inArray(reading.meterId, meters.map((m) => m.id)))));
  if (used) throw conflict("assets.assetHasHistory");
}

/** Time, costs and parts. The caller holds the work order's row lock. */
export async function assertUnusedWorkOrder(tx: Tx, id: number): Promise<void> {
  const used =
    (await has(tx, labor, eq(labor.workOrderId, id))) ||
    (await has(tx, additionalCost, eq(additionalCost.workOrderId, id))) ||
    (await has(tx, partTransaction, eq(partTransaction.workOrderId, id))) ||
    (await has(tx, partQuantity, eq(partQuantity.workOrderId, id)));
  if (used) throw conflict("workOrders.workOrderHasHistory");
}
