import { and, count, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { requireClient } from "../auth/require-actor.ts";
import { asset, db, location } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { assetMini } from "../lib/dto.ts";
import { AssetStatus } from "../lib/enums.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { page } from "../lib/page.ts";
import { assertCanPick } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchRows } from "../lib/search.ts";
import { findOwned, inCompany } from "../lib/tenant.ts";
import {
  assetInput,
  assetReplies,
  assetReply,
  childrenScope,
  createAsset,
  deleteAsset,
  findByCode,
  listAssets,
  patchAsset,
  viewableAsset,
  visibleAssets,
} from "../services/assets.ts";
import { joined, linked } from "../services/links.ts";
import { pageable } from "../services/pageable.ts";
import { portalCompany } from "../services/public-mini.ts";
import { locationViewable } from "../services/locations.ts";
import { asCompanies } from "../db/scope.ts";
import { assetLinks } from "../services/asset-dto.ts";
import { viewablePart } from "../services/parts.ts";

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
  // A platform administrator lists every asset of the company.
  const visible = actor().role.type === "ROLE_CLIENT" ? visibleAssets() : undefined;
  res.json(await searchRows(asset, fields, body(req, searchCriteria), and(inCompany(asset), visible), assetReplies));
});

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
  res.json(await assetReplies(await listAssets(and(inCompany(asset), eq(asset.locationId, id), visibleAssets())!)));
});

router.get("/assets/part/:id", async (req, res) => {
  const row = await viewablePart(intParam(req));
  const visible = visibleAssets();
  const owners = await linked({ ...assetLinks.parts, owner: "idPart", ref: "idAsset" }, [row.id]);
  const ids = owners.get(row.id) ?? [];
  res.json(ids.length ? await assetReplies(await listAssets(and(inCompany(asset), inArray(asset.id, ids), visible)!)) : []);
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
  res.json(page(await assetReplies(rows), total!.n, at));
});

router.get("/assets/children/:id", async (req, res) => {
  res.json(await assetReplies(await listAssets(await childrenScope(intParam(req)))));
});

router.get("/assets/:id", async (req, res) => {
  res.json(await assetReply(await viewableAsset(intParam(req))));
});

router.post("/assets", requireClient, async (req, res) => {
  res.json(await createAsset(body(req, assetInput)));
});

router.patch("/assets/:id", requireClient, async (req, res) => {
  res.json(await patchAsset(intParam(req), patchBody(req, assetInput)));
});

router.delete("/assets/:id", requireClient, async (req, res) => {
  await deleteAsset(intParam(req));
  res.json(ok("Deleted successfully"));
});
