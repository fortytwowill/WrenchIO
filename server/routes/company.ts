import { zShort, zRef } from "../lib/inputs.ts";
import { eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient } from "../auth/require-actor.ts";
import { company, companySettings, db, file } from "../db/index.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { forbidden, notFound } from "../lib/errors.ts";
import { patchBody, intParam } from "../lib/http.ts";
import { assertCan } from "../lib/permissions.ts";
import { assertAttachable, assertRefs } from "../lib/tenant.ts";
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

const companyBody = z.object({
  name: zShort,
  address: zShort,
  phone: zShort,
  website: zShort,
  email: zShort,
  city: zShort,
  state: zShort,
  zipCode: zShort,
  logo: zRef,
});

router.patch("/companies/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  await assertOwn(company, id, actor().companyId);
  assertCan("view", "SETTINGS");
  const input = patchBody(req, companyBody);
  await assertRefs(file, "logo", input.logo);
  await assertAttachable([input.logo], [actor().company.logoId]);
  await db
    .update(company)
    .set({
      ...updatedByActor(),
      name: cleanText(input.name),
      address: cleanText(input.address),
      phone: cleanText(input.phone),
      website: cleanText(input.website),
      email: input.email,
      city: cleanText(input.city),
      state: cleanText(input.state),
      zipCode: cleanText(input.zipCode),
      logoId: input.logo,
    })
    .where(eq(company.id, id));
  res.json(await companyShow(id));
});

router.get("/company-settings/:id", async (req, res) => {
  const id = intParam(req);
  await assertOwn(companySettings, id, actor().companySettings.id);
  res.json(await companySettingsShow(id));
});
