/** Downtime transitions that follow an asset's status, inside the caller's transaction. */
import { and, asc, eq, inArray } from "drizzle-orm";
import { asset, assetDowntime, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import type { AssetRow } from "../lib/dto.ts";
import { AssetStatus } from "../lib/enums.ts";
import { findOwned } from "../lib/tenant.ts";
import { assertNoOverlap } from "./downtimes.ts";

/** What to announce once the transaction has committed. */
export type Effect =
  | { kind: "status"; asset: AssetRow; previous: AssetStatus }
  | { kind: "notice"; asset: AssetRow; key: "asset_down" | "asset_operational" };

export const statusOf = (value: number | null): AssetStatus => AssetStatus[value ?? 0]!;
export const isReallyDown = (status: AssetStatus): boolean => status === "DOWN" || status === "EMERGENCY_SHUTDOWN";

async function setStatus(tx: Tx, row: AssetRow, status: AssetStatus, effects: Effect[]): Promise<AssetRow> {
  const [updated] = await tx
    .update(asset)
    .set({ status: AssetStatus.indexOf(status), ...updatedByActor() })
    .where(eq(asset.id, row.id))
    .returning();
  if (statusOf(row.status) !== status) {
    effects.push({ kind: "status", asset: updated!, previous: statusOf(row.status) });
  }
  return updated!;
}

async function openDowntime(tx: Tx, row: AssetRow, startsOn: Date): Promise<void> {
  await assertNoOverlap(tx, row.id, startsOn, 0);
  await tx
    .insert(assetDowntime)
    .values({ assetId: row.id, companyId: row.companyId, startsOn, duration: 0, ...createdByActor() });
}

/** Opens a downtime on the asset and every parent; parents that are up take the same status. */
export async function triggerDownTimeIn(tx: Tx, id: number, status: AssetStatus, effects: Effect[]): Promise<void> {
  const now = new Date();
  const row = await findOwned(asset, id, tx);
  await openDowntime(tx, row, now);
  let parentId = row.parentAssetId;
  while (parentId != null) {
    const parent = await findOwned(asset, parentId, tx);
    await openDowntime(tx, parent, now);
    const current = statusOf(parent.status);
    if (!isReallyDown(current)) await setStatus(tx, parent, status, effects);
    parentId = parent.parentAssetId;
  }
  const updated = await setStatus(tx, row, status, effects);
  effects.push({ kind: "notice", asset: updated, key: "asset_down" });
}

async function stopOne(tx: Tx, row: AssetRow, effects: Effect[]): Promise<AssetRow> {
  const [running] = await tx
    .select()
    .from(assetDowntime)
    .where(and(eq(assetDowntime.assetId, row.id), eq(assetDowntime.duration, 0)))
    .orderBy(asc(assetDowntime.id))
    .limit(1);
  if (running) {
    const started = running.startsOn?.getTime() ?? Date.now();
    await tx
      .update(assetDowntime)
      .set({ duration: Math.trunc((Date.now() - started) / 1000), ...updatedByActor() })
      .where(eq(assetDowntime.id, running.id));
  }
  return setStatus(tx, row, "OPERATIONAL", effects);
}

/** Closes the running downtime of an asset and all its descendants and marks them operational. */
export async function stopDownTimeIn(tx: Tx, id: number, effects: Effect[]): Promise<void> {
  const row = await stopOne(tx, await findOwned(asset, id, tx), effects);
  let level = [id];
  while (level.length) {
    const children = await tx.select().from(asset).where(inArray(asset.parentAssetId, level));
    for (const child of children) await stopOne(tx, child, effects);
    level = children.map((c) => c.id);
  }
  effects.push({ kind: "notice", asset: row, key: "asset_operational" });
}

/** Gives an asset a status, opening or closing its downtime when that changes whether it is down. */
export async function changeStatusIn(tx: Tx, id: number, status: AssetStatus, effects: Effect[]): Promise<void> {
  const wasDown = isReallyDown(statusOf((await findOwned(asset, id, tx)).status));
  if (!wasDown && isReallyDown(status)) return triggerDownTimeIn(tx, id, status, effects);
  if (wasDown && !isReallyDown(status)) await stopDownTimeIn(tx, id, effects);
  const current = await findOwned(asset, id, tx);
  if (statusOf(current.status) !== status) await setStatus(tx, current, status, effects);
}
