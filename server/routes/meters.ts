import { and, asc, eq, inArray, or, type SQL } from "drizzle-orm";
import { Router } from "express";
import { requireClient } from "../auth/require-actor.ts";
import { db, meter } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { named } from "../lib/dto.ts";
import { forbidden } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { searchCriteria, searchPage, type SearchFields } from "../lib/search.ts";
import { inCompany } from "../lib/tenant.ts";
import { viewableAsset } from "../services/assets.ts";
import { joined } from "../services/links.ts";
import {
  accessibleMeter,
  createMeter,
  deleteMeter,
  meterPatch,
  meterPost,
  meterShow,
  meterShows,
  meterUsers,
  patchMeter,
} from "../services/meters.ts";

export const router = Router();

const users = joined(meterUsers, meter.id);

const fields: SearchFields = {
  id: meter.id,
  name: meter.name,
  unit: meter.unit,
  updateFrequency: meter.updateFrequency,
  asset: meter.assetId,
  location: meter.locationId,
  meterCategory: meter.meterCategoryId,
  createdBy: meter.createdBy,
  createdAt: meter.createdAt,
  updatedAt: meter.updatedAt,
  users,
};

/** The rule of `meterViewable` for lists: a client without "view other" sees what they created or are assigned to. */
function visibleMeters(): SQL | undefined {
  const who = actor();
  if (who.role.type !== "ROLE_CLIENT") return undefined;
  if (!can("view", "METERS")) throw forbidden();
  if (can("viewOther", "METERS")) return undefined;
  return or(eq(meter.createdBy, who.id), users.exists(eq(users.column, who.id)));
}

router.post("/meters/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  const found = await searchPage(meter, fields, criteria, and(inCompany(meter), visibleMeters())!);
  const rows = found.content.length ? await db.select().from(meter).where(inArray(meter.id, found.content)) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  res.json({ ...found, content: await meterShows(found.content.map((id) => byId.get(id)!)) });
});

router.get("/meters/mini", requireClient, async (_req, res) => {
  assertCan("view", "METERS");
  const rows = await db.select().from(meter).where(inCompany(meter)).orderBy(asc(meter.id));
  res.json(rows.map(named));
});

router.get("/meters/asset/:id", async (req, res) => {
  const owner = await viewableAsset(intParam(req));
  const rows = await db
    .select()
    .from(meter)
    .where(and(eq(meter.assetId, owner.id), eq(meter.companyId, owner.companyId), visibleMeters()))
    .orderBy(asc(meter.id));
  res.json(await meterShows(rows));
});

router.get("/meters/:id", async (req, res) => {
  res.json(await meterShow(await accessibleMeter(intParam(req), "view")));
});

router.post("/meters", requireClient, async (req, res) => {
  res.json(await createMeter(body(req, meterPost)));
});

router.patch("/meters/:id", requireClient, async (req, res) => {
  res.json(await patchMeter(intParam(req), body(req, meterPatch)));
});

router.delete("/meters/:id", requireClient, async (req, res) => {
  await deleteMeter(intParam(req));
  res.json(ok("Deleted successfully"));
});
