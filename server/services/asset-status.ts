/** Downtime transitions that follow an asset's status, inside the caller's transaction. */
import { and, asc, eq, inArray } from "drizzle-orm";
import { asset, assetDowntime, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import type { AssetRow } from "../lib/dto.ts";
import { AssetStatus } from "../lib/enums.ts";
import { findOwned } from "../lib/tenant.ts";
import { assertNoOverlap } from "./downtimes.ts";
import { HttpError } from "../lib/errors.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { assetShow, assetUserIds, statusOf } from "./asset-dto.ts";
import { notify } from "../lib/notifications.ts";
import type { AfterCommit } from "../lib/after-commit.ts";

const isReallyDown = (status: AssetStatus): boolean => status === "DOWN" || status === "EMERGENCY_SHUTDOWN";

const statusChanged = (row: AssetRow, previous: AssetStatus): AfterCommit => async () =>
  emitWebhook(
    row.companyId,
    "ASSET_STATUS_CHANGE",
    { assetId: row.id, assetName: row.name, previousStatus: previous, newStatus: statusOf(row.status) },
    { serialize: await assetShow(row) },
  );

const tellPeople = (row: AssetRow, messageKey: "asset_down" | "asset_operational"): AfterCommit => async () =>
  notify({ userIds: (await assetUserIds([row])).get(row.id)!, type: "ASSET", resourceId: row.id, messageKey, params: { name: row.name } });

async function setStatus(tx: Tx, row: AssetRow, status: AssetStatus, effects: AfterCommit[]): Promise<AssetRow> {
  const [updated] = await tx
    .update(asset)
    .set({ status: AssetStatus.indexOf(status), ...updatedByActor() })
    .where(eq(asset.id, row.id))
    .returning();
  if (statusOf(row.status) !== status) effects.push(statusChanged(updated!, statusOf(row.status)));
  return updated!;
}

/** `keepExisting`: a downtime that already covers `startsOn` is left to stand instead of being refused. */
async function openDowntime(tx: Tx, row: AssetRow, startsOn: Date, keepExisting: boolean): Promise<void> {
  try {
    await assertNoOverlap(tx, row.id, startsOn, 0);
  } catch (error) {
    if (keepExisting && error instanceof HttpError) return;
    throw error;
  }
  await tx
    .insert(assetDowntime)
    .values({ assetId: row.id, companyId: row.companyId, startsOn, duration: 0, ...createdByActor() });
}

/** Opens a downtime on the asset and every parent; parents that are up take the same status. */
async function triggerDownTimeIn(tx: Tx, id: number, status: AssetStatus, effects: AfterCommit[], keepExisting: boolean): Promise<void> {
  const now = new Date();
  const row = await findOwned(asset, id, tx);
  await openDowntime(tx, row, now, keepExisting);
  // Stops at an asset seen before: a parent loop stored before the database refused them.
  const seen = new Set([id]);
  let parentId = row.parentAssetId;
  while (parentId != null && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = await findOwned(asset, parentId, tx);
    await openDowntime(tx, parent, now, keepExisting);
    const current = statusOf(parent.status);
    if (!isReallyDown(current)) await setStatus(tx, parent, status, effects);
    parentId = parent.parentAssetId;
  }
  const updated = await setStatus(tx, row, status, effects);
  effects.push(tellPeople(updated, "asset_down"));
}

async function stopOne(tx: Tx, row: AssetRow, effects: AfterCommit[]): Promise<AssetRow> {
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
export async function stopDownTimeIn(tx: Tx, id: number, effects: AfterCommit[]): Promise<void> {
  const row = await stopOne(tx, await findOwned(asset, id, tx), effects);
  const seen = new Set([id]);
  let level = [id];
  while (level.length) {
    const children = (await tx.select().from(asset).where(inArray(asset.parentAssetId, level))).filter((child) => !seen.has(child.id));
    for (const child of children) seen.add(child.id);
    for (const child of children) await stopOne(tx, child, effects);
    level = children.map((c) => c.id);
  }
  effects.push(tellPeople(row, "asset_operational"));
}

/** Gives an asset a status, opening or closing its downtime when that changes whether it is down. */
export async function changeStatusIn(
  tx: Tx,
  id: number,
  status: AssetStatus,
  effects: AfterCommit[],
  { keepExisting = false } = {},
): Promise<void> {
  const wasDown = isReallyDown(statusOf((await findOwned(asset, id, tx)).status));
  if (!wasDown && isReallyDown(status)) return triggerDownTimeIn(tx, id, status, effects, keepExisting);
  if (wasDown && !isReallyDown(status)) await stopDownTimeIn(tx, id, effects);
  const current = await findOwned(asset, id, tx);
  if (statusOf(current.status) !== status) await setStatus(tx, current, status, effects);
}
