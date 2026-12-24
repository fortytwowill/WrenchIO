import { and, count, eq, exists, inArray, type SQL, sql } from "drizzle-orm";
import { Router } from "express";
import { requireClient } from "../auth/require-actor.ts";
import { asset, db, location, part, tAssetPartAssociations, tPartTeamAssociations, tPartUserAssociations } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { assetMini } from "../lib/dto.ts";
import { AssetStatus } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { page } from "../lib/page.ts";
import { assertCanPick, can } from "../lib/permissions.ts";
import { searchCriteria, searchPage, type SearchFields } from "../lib/search.ts";
import { findOwned, inCompany } from "../lib/tenant.ts";
import {
  assetInput,
  assetLinks,
  assetShow,
  assetShows,
  childrenScope,
  createAsset,
  deleteAsset,
  findByCode,
  listAssets,
  patchAsset,
  viewableAsset,
  visibleAssets,
} from "../services/assets.ts";
import { joined, linked, teamUsers } from "../services/links.ts";
import { pageable } from "../services/pageable.ts";
import { portalCompany } from "../services/public-mini.ts";
import { locationViewable } from "../services/locations.ts";
import { asCompanies } from "../db/scope.ts";

export const router = Router();
export const publicRouter = Router();

const fields: SearchFields = {
  id: asset.id,
  name: asset.name,
  customId: asset.customId,
  description: asset.description,
  model: asset.model,
  manufacturer: asset.manufacturer,
  power: asset.power,
  serialNumber: asset.serialNumber,
  additionalInfos: asset.additionalInfos,
  area: asset.area,
  barCode: asset.barCode,
  nfcId: asset.nfcId,
  status: { column: asset.status, enum: AssetStatus },
  archived: asset.archived,
  acquisitionCost: asset.acquisitionCost,
  location: asset.locationId,
  category: asset.categoryId,
  parentAsset: asset.parentAssetId,
  primaryUser: asset.primaryUserId,
  createdBy: asset.createdBy,
  createdAt: asset.createdAt,
  updatedAt: asset.updatedAt,
  inServiceDate: asset.inServiceDate,
  warrantyExpirationDate: asset.warrantyExpirationDate,
  assignedTo: joined(assetLinks.assignedTo, asset.id),
  teams: joined(assetLinks.teams, asset.id),
  vendors: joined(assetLinks.vendors, asset.id),
  customers: joined(assetLinks.customers, asset.id),
  parts: joined(assetLinks.parts, asset.id),
};

const sortable = { id: asset.id, name: asset.name, customId: asset.customId, createdAt: asset.createdAt };

router.post("/assets/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  const who = actor();
  let scope: SQL = inCompany(asset);
  if (who.role.type === "ROLE_CLIENT") {
    if (!can("view", "ASSETS")) throw forbidden();
    if (!can("viewOther", "ASSETS")) scope = and(scope, eq(asset.createdBy, who.id))!;
  }
  const found = await searchPage(asset, fields, criteria, scope);
  const rows = found.content.length ? await db.select().from(asset).where(inArray(asset.id, found.content)) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  res.json({ ...found, content: await assetShows(found.content.map((id) => byId.get(id)!)) });
});

/** Java `Part.canBeViewedBy`: assignees and their teams count as well. */
async function partViewable(id: number, createdBy: number | null): Promise<boolean> {
  if (!can("view", "PARTS_AND_MULTIPARTS")) return false;
  const me = actor().id;
  if (can("viewOther", "PARTS_AND_MULTIPARTS") || createdBy === me) return true;
  const [assigned, teamIds] = await Promise.all([
    linked({ table: tPartUserAssociations, owner: "idPart", ref: "idUser" }, [id]),
    linked({ table: tPartTeamAssociations, owner: "idPart", ref: "idTeam" }, [id]),
  ]);
  if (assigned.get(id)?.includes(me)) return true;
  const members = await linked(teamUsers, teamIds.get(id) ?? []);
  return [...members.values()].some((users) => users.includes(me));
}

async function byCode(column: "nfcId" | "barCode", value: unknown) {
  assertCanPick("ASSETS");
  const row = typeof value === "string" ? await findByCode(column, value) : undefined;
  if (!row) throw notFound();
  return assetMini(row);
}

router.get("/assets/nfc", async (req, res) => {
  res.json(await byCode("nfcId", req.query.nfcId));
});

router.get("/assets/barcode", async (req, res) => {
  res.json(await byCode("barCode", req.query.data));
});

router.get("/assets/mini", requireClient, async (req, res) => {
  assertCanPick("ASSETS");
  const where = req.query.locationId
    ? and(inCompany(asset), eq(asset.locationId, intParam(req, "locationId")))!
    : inCompany(asset);
  res.json((await listAssets(where)).map(assetMini));
});

publicRouter.get("/assets/public/mini/:portalUUID", async (req, res) => {
  const companyId = await portalCompany(req.params.portalUUID, req.ip ?? "", "ASSET", "assets.portalHidesAssets");
  const where = req.query.locationId
    ? and(eq(asset.companyId, companyId), eq(asset.locationId, intParam(req, "locationId")))!
    : eq(asset.companyId, companyId);
  await asCompanies([companyId], async () => {
    res.json((await listAssets(where)).map(assetMini));
  });
});

router.get("/assets/location/:id", async (req, res) => {
  const id = intParam(req);
  if (!(await locationViewable(await findOwned(location, id)))) throw forbidden();
  res.json(await assetShows(await listAssets(and(inCompany(asset), eq(asset.locationId, id), visibleAssets())!)));
});

router.get("/assets/part/:id", async (req, res) => {
  const row = await findOwned(part, intParam(req));
  if (!(await partViewable(row.id, row.createdBy))) throw forbidden();
  const visible = visibleAssets();
  const owners = await linked({ table: tAssetPartAssociations, owner: "idPart", ref: "idAsset" }, [row.id]);
  const ids = owners.get(row.id) ?? [];
  res.json(ids.length ? await assetShows(await listAssets(and(inCompany(asset), inArray(asset.id, ids), visible)!)) : []);
});

router.get("/assets/children/:id/paginated", async (req, res) => {
  const where = await childrenScope(intParam(req));
  const at = pageable(req, sortable, asset.id);
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(asset)
      .where(where)
      .orderBy(...at.order)
      .limit(at.pageSize)
      .offset(at.pageNum * at.pageSize),
    db.select({ n: count() }).from(asset).where(where),
  ]);
  res.json(page(await assetShows(rows), total!.n, at));
});

router.get("/assets/children/:id", async (req, res) => {
  res.json(await assetShows(await listAssets(await childrenScope(intParam(req)))));
});

router.get("/assets/:id", async (req, res) => {
  res.json(await assetShow(await viewableAsset(intParam(req))));
});

router.post("/assets", requireClient, async (req, res) => {
  res.json(await createAsset(body(req, assetInput)));
});

router.patch("/assets/:id", requireClient, async (req, res) => {
  res.json(await patchAsset(intParam(req), body(req, assetInput)));
});

router.delete("/assets/:id", requireClient, async (req, res) => {
  await deleteAsset(intParam(req));
  res.json(ok("Deleted successfully"));
});
