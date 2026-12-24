/** `/request-portals` (Java RequestPortalController): the public forms people send requests through. */
import { asc, eq, inArray } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { limitAnonymous, requireClient } from "../auth/require-actor.ts";
import { asset, company, companySettings, db, systemDb, file, generalPreferences, location, requestPortal, requestPortalField, type Tx } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { assetMini, auditFields, byIds, locationMini } from "../lib/dto.ts";
import { enumName, Language, PortalFieldType } from "../lib/enums.ts";
import { notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchPage } from "../lib/search.ts";
import { signedUrl } from "../lib/storage.ts";
import { assertRefs, findOwned, inCompany, refId } from "../lib/tenant.ts";
import { ref } from "../services/planning-base.ts";
import { cleanText } from "../services/sanitize.ts";
import { asCompanies } from "../db/scope.ts";

export const router = Router();
export const publicRouter = Router();

type PortalRow = typeof requestPortal.$inferSelect;

const portalInput = z.object({
  title: z.string().max(255).refine((t) => t.trim() !== ""),
  welcomeMessage: z.string().max(10_000).nullish(),
  fields: z.array(z.object({ type: z.enum(PortalFieldType), location: ref, asset: ref, required: z.boolean().nullish() })).max(20).nullish(),
});

const searchFields: SearchFields = {
  id: requestPortal.id,
  title: requestPortal.title,
  welcomeMessage: requestPortal.welcomeMessage,
  uuid: requestPortal.uuid,
  company: requestPortal.companyId,
  createdBy: requestPortal.createdBy,
  createdAt: requestPortal.createdAt,
  updatedAt: requestPortal.updatedAt,
};

/** Portals with their fields, in the order of the rows. */
async function shows(rows: PortalRow[]) {
  if (!rows.length) return [];
  const fields = await db
    .select()
    .from(requestPortalField)
    .where(inArray(requestPortalField.requestPortalId, rows.map((r) => r.id!)))
    .orderBy(asc(requestPortalField.id));
  const [assets, locations] = await Promise.all([
    byIds(asset, fields.map((f) => f.assetId)),
    byIds(location, fields.map((f) => f.locationId)),
  ]);
  return rows.map((row) => ({
    ...auditFields({ ...row, id: row.id! }),
    title: row.title,
    welcomeMessage: row.welcomeMessage,
    uuid: row.uuid,
    fields: fields
      .filter((f) => f.requestPortalId === row.id)
      .map((f) => ({
        id: f.id,
        type: f.type,
        location: locationMini(locations.get(f.locationId!)),
        asset: assetMini(assets.get(f.assetId!)),
        required: f.required,
      })),
  }));
}

async function writeFields(tx: Tx, portalId: number, companyId: number, fields: z.infer<typeof portalInput>["fields"]): Promise<void> {
  await tx.delete(requestPortalField).where(eq(requestPortalField.requestPortalId, portalId));
  if (!fields?.length) return;
  await tx.insert(requestPortalField).values(
    fields.map((f) => ({
      companyId,
      requestPortalId: portalId,
      type: f.type,
      locationId: refId(f.location),
      assetId: refId(f.asset),
      required: f.required ?? false,
      ...createdByActor(),
    })),
  );
}

async function assertFieldRefs(fields: z.infer<typeof portalInput>["fields"]): Promise<void> {
  await assertRefs(asset, "asset", (fields ?? []).map((f) => f.asset));
  await assertRefs(location, "location", (fields ?? []).map((f) => f.location));
}

const byId = async (id: number) => (await shows(await db.select().from(requestPortal).where(eq(requestPortal.id, id))))[0];

router.post("/request-portals/search", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const found = await searchPage(requestPortal, searchFields, body(req, searchCriteria), inCompany(requestPortal));
  const rows = found.content.length ? await db.select().from(requestPortal).where(inArray(requestPortal.id, found.content)) : [];
  res.json({ ...found, content: await shows(found.content.map((id) => rows.find((r) => r.id === id)!)) });
});

router.post("/request-portals", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = body(req, portalInput);
  await assertFieldRefs(input.fields);
  const companyId = actor().companyId;
  const id = await db.transaction(async (tx) => {
    const [row] = await tx
      .insert(requestPortal)
      .values({ companyId, title: cleanText(input.title), welcomeMessage: cleanText(input.welcomeMessage ?? null), uuid: crypto.randomUUID(), ...createdByActor() })
      .returning({ id: requestPortal.id });
    await writeFields(tx, row!.id!, companyId, input.fields);
    return row!.id!;
  });
  res.json(await byId(id));
});

router.get("/request-portals/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(requestPortal, intParam(req));
  res.json((await shows([row]))[0]);
});

router.patch("/request-portals/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(requestPortal, intParam(req));
  const input = body(req, portalInput);
  await assertFieldRefs(input.fields);
  await db.transaction(async (tx) => {
    await tx
      .update(requestPortal)
      .set({ title: cleanText(input.title), welcomeMessage: cleanText(input.welcomeMessage ?? null), ...updatedByActor() })
      .where(eq(requestPortal.id, row.id!));
    await writeFields(tx, row.id!, row.companyId, input.fields);
  });
  res.json(await byId(row.id!));
});

router.delete("/request-portals/:id", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const row = await findOwned(requestPortal, intParam(req));
  await db.transaction(async (tx) => {
    await writeFields(tx, row.id!, row.companyId, []);
    await tx.delete(requestPortal).where(eq(requestPortal.id, row.id!));
  });
  res.json(ok("Deleted successfully"));
});

publicRouter.get("/request-portals/public/:uuid", limitAnonymous, async (req, res) => {
  const [portal] = await systemDb.select().from(requestPortal).where(eq(requestPortal.uuid, String(req.params.uuid)));
  if (!portal) throw notFound("planning.portalNotFound");
  // Anonymous: from here on, the portal company's rows only.
  await asCompanies([portal.companyId], async () => {
    const [owner] = await db
      .select({ name: company.name, logoId: company.logoId, language: generalPreferences.language })
      .from(company)
      .innerJoin(companySettings, eq(companySettings.id, company.companySettingsId))
      .innerJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
      .where(eq(company.id, portal.companyId));
    const [logo] = owner!.logoId ? await db.select().from(file).where(eq(file.id, owner!.logoId)) : [];
    res.json({
      ...(await shows([portal]))[0],
      companyId: portal.companyId,
      companyName: owner!.name,
      companyLogo: logo ? signedUrl(logo.path) : null,
      companyLanguage: enumName(Language, owner!.language),
    });
  });
});
