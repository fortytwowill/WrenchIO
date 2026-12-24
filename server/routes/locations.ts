import { and, count, eq, inArray, isNull, type SQL } from "drizzle-orm";
import { Router } from "express";
import { requireClient } from "../auth/require-actor.ts";
import { db, location } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { locationMini } from "../lib/dto.ts";
import { forbidden } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { page } from "../lib/page.ts";
import { assertCanPick, can } from "../lib/permissions.ts";
import { searchCriteria, searchPage, type SearchFields } from "../lib/search.ts";
import { findOwned, inCompany } from "../lib/tenant.ts";
import { joined } from "../services/links.ts";
import {
  createLocation,
  deleteLocation,
  listLocations,
  locationInput,
  locationLinks,
  locationShow,
  locationShows,
  locationViewable,
  patchLocation,
  visibleLocations,
} from "../services/locations.ts";
import { pageable } from "../services/pageable.ts";
import { portalCompany } from "../services/public-mini.ts";
import { asCompanies } from "../db/scope.ts";

export const router = Router();
export const publicRouter = Router();

const fields: SearchFields = {
  id: location.id,
  name: location.name,
  customId: location.customId,
  address: location.address,
  longitude: location.longitude,
  latitude: location.latitude,
  parentLocation: location.parentLocationId,
  createdBy: location.createdBy,
  createdAt: location.createdAt,
  updatedAt: location.updatedAt,
  workers: joined(locationLinks.workers, location.id),
  teams: joined(locationLinks.teams, location.id),
  vendors: joined(locationLinks.vendors, location.id),
  customers: joined(locationLinks.customers, location.id),
};

const sortable = { id: location.id, name: location.name, customId: location.customId, createdAt: location.createdAt };

router.post("/locations/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  const who = actor();
  let scope: SQL = inCompany(location);
  if (who.role.type === "ROLE_CLIENT") {
    if (!can("view", "LOCATIONS")) throw forbidden();
    if (!can("viewOther", "LOCATIONS")) scope = and(scope, eq(location.createdBy, who.id))!;
  }
  const found = await searchPage(location, fields, criteria, scope);
  const rows = found.content.length ? await db.select().from(location).where(inArray(location.id, found.content)) : [];
  const byId = new Map(rows.map((r) => [r.id, r]));
  res.json({ ...found, content: await locationShows(found.content.map((id) => byId.get(id)!)) });
});

/** Roots when `id` is 0, else the children of a location the actor can reach. */
async function childrenScope(id: number): Promise<SQL> {
  const visible = visibleLocations();
  if (id === 0) return and(inCompany(location), isNull(location.parentLocationId), visible)!;
  const parent = await findOwned(location, id);
  return and(eq(location.parentLocationId, id), eq(location.companyId, parent.companyId), visible)!;
}

router.get("/locations/children/:id/paginated", async (req, res) => {
  const where = await childrenScope(intParam(req));
  const at = pageable(req, sortable, location.id);
  const [rows, [total]] = await Promise.all([
    db
      .select()
      .from(location)
      .where(where)
      .orderBy(...at.order)
      .limit(at.pageSize)
      .offset(at.pageNum * at.pageSize),
    db.select({ n: count() }).from(location).where(where),
  ]);
  res.json(page(await locationShows(rows), total!.n, at));
});

router.get("/locations/children/:id", async (req, res) => {
  res.json(await locationShows(await listLocations(await childrenScope(intParam(req)))));
});

router.get("/locations/mini", requireClient, async (_req, res) => {
  assertCanPick("LOCATIONS");
  res.json((await listLocations(inCompany(location))).map(locationMini));
});

publicRouter.get("/locations/public/mini/:portalUUID", async (req, res) => {
  const companyId = await portalCompany(req.params.portalUUID, req.ip ?? "", "LOCATION", "assets.portalHidesLocations");
  await asCompanies([companyId], async () => {
    res.json((await listLocations(eq(location.companyId, companyId))).map(locationMini));
  });
});

router.get("/locations/:id", async (req, res) => {
  const row = await findOwned(location, intParam(req));
  if (!(await locationViewable(row))) throw forbidden();
  res.json(await locationShow(row));
});

router.post("/locations", requireClient, async (req, res) => {
  res.json(await createLocation(body(req, locationInput)));
});

router.patch("/locations/:id", requireClient, async (req, res) => {
  res.json(await patchLocation(intParam(req), body(req, locationInput)));
});

router.delete("/locations/:id", requireClient, async (req, res) => {
  await deleteLocation(intParam(req));
  res.json(ok("Deleted successfully"));
});
