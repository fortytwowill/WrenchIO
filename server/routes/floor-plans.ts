import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { db, file, floorPlan, location } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { byIds, fileThumbnail } from "../lib/dto.ts";
import { badRequest, forbidden, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { assertAttachable, assertRefs, findOwned } from "../lib/tenant.ts";
import { locationEditable, locationViewable } from "../services/locations.ts";
import { cleanText } from "../services/sanitize.ts";
import { zRef, zName } from "../lib/inputs.ts";

export const router = Router();

const planBody = z.object({
  name: zName,
  image: zRef,
  area: z.number().int().nullish().transform((v) => v ?? 0),
});
const createBody = planBody.extend({ location: zRef });

async function shows(rows: (typeof floorPlan.$inferSelect)[]) {
  const files = await byIds(file, rows.map((r) => r.imageId));
  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    image: fileThumbnail(files.get(r.imageId ?? 0)),
    area: r.area,
  }));
}

/** Floor plans carry no company: access is that of their location, own company only. */
async function checkLocation(locationId: number, mode: "view" | "edit"): Promise<void> {
  const row = await findOwned(location, locationId);
  const allowed = mode === "view" ? await locationViewable(row) : await locationEditable(row);
  if (row.companyId !== actor().companyId || !allowed) throw forbidden();
}

async function load(id: number, mode: "view" | "edit") {
  const [row] = await db.select().from(floorPlan).where(eq(floorPlan.id, id));
  if (!row) throw notFound();
  await checkLocation(row.locationId, mode);
  return row;
}

router.get("/floor-plans/location/:id", async (req, res) => {
  const id = intParam(req);
  await checkLocation(id, "view");
  res.json(await shows(await db.select().from(floorPlan).where(eq(floorPlan.locationId, id)).orderBy(asc(floorPlan.id))));
});

router.get("/floor-plans/:id", async (req, res) => {
  res.json((await shows([await load(intParam(req), "view")]))[0]);
});

router.post("/floor-plans", requireClient, async (req, res) => {
  assertCan("create", "LOCATIONS");
  const input = body(req, createBody);
  if (input.location == null) throw badRequest("errors.invalidReference", { field: "location" });
  await assertRefs(location, "location", input.location);
  await checkLocation(input.location, "edit");
  await assertRefs(file, "image", input.image);
  await assertAttachable([input.image]);
  const [row] = await db
    .insert(floorPlan)
    .values({ name: cleanText(input.name), imageId: input.image, area: input.area, locationId: input.location })
    .returning();
  res.json((await shows([row!]))[0]);
});

router.patch("/floor-plans/:id", requireClient, async (req, res) => {
  const current = await load(intParam(req), "edit");
  const input = patchBody(req, planBody);
  await assertRefs(file, "image", input.image);
  await assertAttachable([input.image], [current.imageId]);
  const [row] = await db
    .update(floorPlan)
    .set({ name: cleanText(input.name ?? current.name), imageId: input.image, area: input.area })
    .where(eq(floorPlan.id, current.id))
    .returning();
  res.json((await shows([row!]))[0]);
});

router.delete("/floor-plans/:id", requireClient, async (req, res) => {
  const current = await load(intParam(req), "edit");
  await db.delete(floorPlan).where(eq(floorPlan.id, current.id));
  res.json(ok("Deleted successfully"));
});
