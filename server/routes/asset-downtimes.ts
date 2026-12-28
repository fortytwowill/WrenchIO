import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { asset, assetDowntime, db } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { badRequest, forbidden, HttpError } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { findOwned } from "../lib/tenant.ts";
import { canEditAsset, canViewAsset, viewableAsset } from "../services/assets.ts";
import { assertNoOverlap, downtimeShow } from "../services/downtimes.ts";
import { zRef, zDate } from "../lib/inputs.ts";

export const router = Router();

const duration = z.number().int().min(0).max(2_000_000_000).nullish().transform((v) => v ?? 0);
const createBody = z.object({ asset: zRef, startsOn: zDate, duration });
const downtimePatch = z.object({ startsOn: zDate, duration });

async function withAsset(id: number) {
  const row = await findOwned(assetDowntime, id);
  return { row, owner: await findOwned(asset, row.assetId) };
}

router.get("/asset-downtimes/asset/:id", async (req, res) => {
  const owner = await viewableAsset(intParam(req));
  const rows = await db.select().from(assetDowntime).where(eq(assetDowntime.assetId, owner.id)).orderBy(asc(assetDowntime.id));
  res.json(rows.map(downtimeShow));
});

router.get("/asset-downtimes/:id", async (req, res) => {
  if (!can("view", "ASSETS")) throw forbidden();
  const { row, owner } = await withAsset(intParam(req));
  if (!(await canViewAsset(owner))) throw forbidden();
  res.json(downtimeShow(row));
});

router.post("/asset-downtimes", requireClient, async (req, res) => {
  const input = body(req, createBody);
  if (input.asset == null) throw badRequest("errors.invalidReference", { field: "asset" });
  if (!input.startsOn) throw badRequest("errors.invalidField", { field: "startsOn" });
  const owner = await findOwned(asset, input.asset);
  // First: the date check below would tell when an asset one may not see went into service.
  if (!(await canEditAsset(owner))) throw forbidden();
  if ((owner.inServiceDate ?? owner.createdAt) > input.startsOn) {
    throw new HttpError(406, "assets.downtimeBeforeService");
  }
  await assertNoOverlap(db, owner.id, input.startsOn, input.duration);
  const [row] = await db
    .insert(assetDowntime)
    .values({
      assetId: owner.id,
      companyId: owner.companyId,
      startsOn: input.startsOn,
      duration: input.duration,
      ...createdByActor(),
    })
    .returning();
  res.json(downtimeShow(row!));
});

router.patch("/asset-downtimes/:id", requireClient, async (req, res) => {
  const { row, owner } = await withAsset(intParam(req));
  if (!(await canEditAsset(owner))) throw new HttpError(406, "errors.forbidden");
  const input = patchBody(req, downtimePatch);
  if (input.startsOn === null) throw badRequest("errors.invalidField", { field: "startsOn" });
  const startsOn = input.startsOn ?? row.startsOn;
  if (startsOn) await assertNoOverlap(db, owner.id, startsOn, input.duration ?? row.duration, row.id);
  const [updated] = await db
    .update(assetDowntime)
    .set({ startsOn: input.startsOn, duration: input.duration, ...updatedByActor() })
    .where(eq(assetDowntime.id, row.id))
    .returning();
  res.json(downtimeShow(updated!));
});

router.delete("/asset-downtimes/:id", requireClient, async (req, res) => {
  const { row, owner } = await withAsset(intParam(req));
  if (!(await canEditAsset(owner))) throw forbidden();
  await db.delete(assetDowntime).where(eq(assetDowntime.id, row.id));
  res.json(ok("Deleted successfully"));
});
