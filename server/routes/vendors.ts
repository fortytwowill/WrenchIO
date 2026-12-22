/** Vendors and customers: the directory of outside companies. */
import { and, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { db, currency, customer, vendor } from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { auditFields, byIds } from "../lib/dto.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { can } from "../lib/permissions.ts";
import { searchCriteria, type SearchFields, searchPage } from "../lib/search.ts";
import { assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { customFieldValuesByOwner, setCustomFieldValues } from "../services/custom-fields.ts";
import { canDelete, canEdit, canView, customFields, must, mustViewList, number, ownScope, ref, requireClient, text } from "../services/inventory.ts";
import { afterCommit } from "../services/parts.ts";
import { cleanText } from "../services/sanitize.ts";

export const router = Router();
const ENTITY = "VENDORS_AND_CUSTOMERS";

/** The columns both kinds share (Java `BasicInfos`). */
const contact = {
  name: z.string(),
  address: text,
  phone: text,
  website: text,
  email: text,
  description: text,
  rate: number,
  customFields,
};
type Contact = z.infer<z.ZodObject<typeof contact>>;

const contactColumns = (input: Contact) => ({
  name: cleanText(input.name),
  address: cleanText(input.address),
  phone: cleanText(input.phone),
  website: cleanText(input.website),
  email: input.email,
  description: cleanText(input.description),
  rate: Math.trunc(input.rate),
});

const contactShow = (r: typeof vendor.$inferSelect | typeof customer.$inferSelect) => ({
  ...auditFields(r),
  description: r.description,
  rate: r.rate,
  name: r.name,
  address: r.address,
  phone: r.phone,
  website: r.website,
  email: r.email,
  demo: r.isDemo,
});

const searchable = (table: typeof vendor | typeof customer): SearchFields => ({
  id: table.id,
  name: table.name,
  address: table.address,
  phone: table.phone,
  website: table.website,
  email: table.email,
  description: table.description,
  rate: table.rate,
  createdBy: table.createdBy,
  createdAt: table.createdAt,
  updatedAt: table.updatedAt,
});

// Vendors

const vendorBody = z.object({ ...contact, companyName: z.string(), vendorType: text });
const vendorColumns = (input: z.infer<typeof vendorBody>) => ({
  ...contactColumns(input),
  companyName: cleanText(input.companyName),
  vendorType: cleanText(input.vendorType),
});

async function vendorsShow(rows: (typeof vendor.$inferSelect)[]) {
  const values = rows.length ? await customFieldValuesByOwner("vendorId", rows.map((r) => r.id)) : new Map();
  return rows.map((r) => ({
    ...contactShow(r),
    vendorType: r.vendorType,
    companyName: r.companyName,
    customFieldValues: values.get(r.id) ?? [],
  }));
}

router.post("/vendors/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  mustViewList(ENTITY);
  const found = await searchPage(
    vendor,
    { ...searchable(vendor), companyName: vendor.companyName, vendorType: vendor.vendorType },
    criteria,
    and(inCompany(vendor), ownScope(ENTITY, vendor.createdBy)),
  );
  const byId = await byIds(vendor, found.content);
  res.json({ ...found, content: await vendorsShow(found.content.map((id) => byId.get(id)!)) });
});

router.get("/vendors/mini", requireClient, async (_req, res) => {
  res.json(
    await db
      .select({ id: vendor.id, companyName: vendor.companyName })
      .from(vendor)
      .where(and(inCompany(vendor), ownScope(ENTITY, vendor.createdBy)))
      .orderBy(vendor.id),
  );
});

router.get("/vendors/:id", async (req, res) => {
  const row = await findOwned(vendor, intParam(req));
  must(canView(ENTITY, row.createdBy));
  res.json((await vendorsShow([row]))[0]);
});

router.post("/vendors", requireClient, async (req, res) => {
  const input = body(req, vendorBody);
  must(can("create", ENTITY));
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(vendor)
      .values({ ...vendorColumns(input), companyId: actor().companyId, isDemo: false, ...createdByActor() })
      .returning();
    if (input.customFields.length)
      await setCustomFieldValues("VENDOR", "vendorId", created!.id, input.customFields, tx);
    return created!;
  });
  const shown = (await vendorsShow([row]))[0]!;
  await afterCommit([() => emitWebhook(row.companyId, "NEW_VENDOR", { vendorId: row.id }, { serialize: shown })]);
  res.json(shown);
});

router.patch("/vendors/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const input = body(req, vendorBody);
  const existing = await findOwned(vendor, id);
  must(canEdit(ENTITY, existing.createdBy));
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(vendor)
      .set({ ...vendorColumns(input), ...updatedByActor() })
      .where(eq(vendor.id, id))
      .returning();
    if (input.customFields.length) await setCustomFieldValues("VENDOR", "vendorId", id, input.customFields, tx);
    return updated!;
  });
  res.json((await vendorsShow([row]))[0]);
});

router.delete("/vendors/:id", requireClient, async (req, res) => {
  const row = await findOwned(vendor, intParam(req));
  must(canDelete(ENTITY, row.createdBy));
  await db.delete(vendor).where(eq(vendor.id, row.id));
  res.json(ok("Deleted successfully"));
});

// Customers

const customerFields = {
  ...contact,
  billingName: text,
  billingAddress: text,
  billingAddress2: text,
  billingCurrency: ref,
};
const customerPatch = z.object(customerFields);
const customerPost = z.object({ ...customerFields, customerType: text });

const customerColumns = (input: z.infer<typeof customerPatch>) => ({
  ...contactColumns(input),
  billingName: cleanText(input.billingName),
  billingAddress: cleanText(input.billingAddress),
  billingAddress2: cleanText(input.billingAddress2),
  billingCurrencyId: input.billingCurrency?.id ?? null,
});

async function customersShow(rows: (typeof customer.$inferSelect)[]) {
  const values = rows.length ? await customFieldValuesByOwner("customerId", rows.map((r) => r.id)) : new Map();
  return rows.map((r) => ({
    ...contactShow(r),
    customerType: r.customerType,
    billingName: r.billingName,
    billingAddress: r.billingAddress,
    billingAddress2: r.billingAddress2,
    customFieldValues: values.get(r.id) ?? [],
  }));
}

router.post("/customers/search", async (req, res) => {
  const criteria = body(req, searchCriteria);
  mustViewList(ENTITY);
  const found = await searchPage(
    customer,
    { ...searchable(customer), customerType: customer.customerType, billingName: customer.billingName },
    criteria,
    and(inCompany(customer), ownScope(ENTITY, customer.createdBy)),
  );
  const byId = await byIds(customer, found.content);
  res.json({ ...found, content: await customersShow(found.content.map((id) => byId.get(id)!)) });
});

router.get("/customers/mini", requireClient, async (_req, res) => {
  res.json(
    await db
      .select({ id: customer.id, name: customer.name })
      .from(customer)
      .where(and(inCompany(customer), ownScope(ENTITY, customer.createdBy)))
      .orderBy(customer.id),
  );
});

router.get("/customers/:id", async (req, res) => {
  const row = await findOwned(customer, intParam(req));
  must(canView(ENTITY, row.createdBy));
  res.json((await customersShow([row]))[0]);
});

router.post("/customers", requireClient, async (req, res) => {
  const input = body(req, customerPost);
  must(can("create", ENTITY));
  await assertRefs(currency, "billingCurrency", input.billingCurrency);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(customer)
      .values({
        ...customerColumns(input),
        customerType: cleanText(input.customerType),
        companyId: actor().companyId,
        isDemo: false,
        ...createdByActor(),
      })
      .returning();
    if (input.customFields.length)
      await setCustomFieldValues("CUSTOMER", "customerId", created!.id, input.customFields, tx);
    return created!;
  });
  res.json((await customersShow([row]))[0]);
});

router.patch("/customers/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const input = body(req, customerPatch);
  const existing = await findOwned(customer, id);
  must(canEdit(ENTITY, existing.createdBy));
  await assertRefs(currency, "billingCurrency", input.billingCurrency);
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(customer)
      .set({ ...customerColumns(input), ...updatedByActor() })
      .where(eq(customer.id, id))
      .returning();
    if (input.customFields.length) await setCustomFieldValues("CUSTOMER", "customerId", id, input.customFields, tx);
    return updated!;
  });
  res.json((await customersShow([row]))[0]);
});

router.delete("/customers/:id", requireClient, async (req, res) => {
  const row = await findOwned(customer, intParam(req));
  must(canDelete(ENTITY, row.createdBy));
  await db.delete(customer).where(eq(customer.id, row.id));
  res.json(ok("Deleted successfully"));
});
