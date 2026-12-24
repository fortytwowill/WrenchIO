import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { company, companySettings, db, file } from "../db/index.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { body, intParam } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { assertAttachable, assertRefs, refId } from "../lib/tenant.ts";
import { companySettingsShow, companyShow } from "../services/company.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();

/** 404 for an id that does not exist, 403 for another company's. */
async function assertOwn(table: typeof company | typeof companySettings, id: number, ownId: number): Promise<void> {
  if (id === ownId) return;
  const [found] = await db.select({ id: table.id }).from(table).where(eq(table.id, id));
  throw found ? forbidden() : notFound();
}

router.get("/companies/:id", async (req, res) => {
  const id = intParam(req);
  await assertOwn(company, id, actor().companyId);
  res.json(await companyShow(id));
});

const text = z.string().nullish();
const companyBody = z.object({
  name: text,
  address: text,
  phone: text,
  website: text,
  email: text,
  city: text,
  state: text,
  zipCode: text,
  logo: z.object({ id: z.number().int() }).nullish(),
});

router.patch("/companies/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  await assertOwn(company, id, actor().companyId);
  assertCan("view", "SETTINGS");
  const input = body(req, companyBody);
  await assertRefs(file, "logo", input.logo);
  await assertAttachable([input.logo], [actor().company.logoId]);
  // PATCH replaces these values, as Java's mapper did.
  await db
    .update(company)
    .set({
      ...updatedByActor(),
      name: cleanText(input.name) ?? null,
      address: cleanText(input.address) ?? null,
      phone: cleanText(input.phone) ?? null,
      website: cleanText(input.website) ?? null,
      email: input.email ?? null,
      city: cleanText(input.city) ?? null,
      state: cleanText(input.state) ?? null,
      zipCode: cleanText(input.zipCode) ?? null,
      logoId: refId(input.logo),
    })
    .where(eq(company.id, id));
  res.json(await companyShow(id));
});

router.get("/company-settings/:id", async (req, res) => {
  const id = intParam(req);
  await assertOwn(companySettings, id, actor().companySettings.id);
  res.json(await companySettingsShow(id));
});
