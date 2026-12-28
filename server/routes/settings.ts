import { zRef, zTimeZone, zShort, zBool, zName } from "../lib/inputs.ts";
import { asc, eq } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { requireClient, requireSuperAdmin } from "../auth/require-actor.ts";
import {
  currency,
  db,
  fieldConfiguration,
  generalPreferences,
  ownUser,
  uiConfiguration,
  userSettings,
  workOrderConfiguration,
  workOrderRequestConfiguration,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { BusinessType, DateFormat, FieldType, Language, ordinal } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok, patchBody } from "../lib/http.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { assertRefs } from "../lib/tenant.ts";
import { fieldShow, preferencesShow, uiShow } from "../services/company.ts";
import { MAX_REMINDER_DAYS } from "../services/recurrence.ts";

export const router = Router();

router.get("/general-preferences", async (_req, res) => {
  res.json([await preferencesShow(actor().preferences.id)]);
});

router.get("/general-preferences/:id", async (req, res) => {
  const id = intParam(req);
  if (id !== actor().preferences.id) {
    const [found] = await db.select({ id: generalPreferences.id }).from(generalPreferences).where(eq(generalPreferences.id, id));
    throw found ? forbidden() : notFound();
  }
  res.json(await preferencesShow(id));
});

/** A switch cannot be cleared, so null leaves it alone, like a missing key. */
const kept = z
  .boolean()
  .nullish()
  .transform((v) => v ?? undefined);
const preferencesBody = z.object({
  language: z.enum(Language).nullable(),
  currency: zRef,
  businessType: z.enum(BusinessType).nullable(),
  dateFormat: z.enum(DateFormat).nullable(),
  timeZone: zTimeZone,
  autoAssignWorkOrders: kept,
  autoAssignRequests: kept,
  disableClosedWorkOrdersNotif: kept,
  askFeedBackOnWOClosed: kept,
  laborCostInTotalCost: kept,
  woUpdateForRequesters: kept,
  daysBeforePrevMaintNotification: z
    .number()
    .int()
    .min(0)
    .max(MAX_REMINDER_DAYS)
    .nullish()
    .transform((v) => v ?? undefined),
  csvSeparator: zShort,
  autoGenerateAssetBarcode: z.boolean().nullable(),
  color: zShort,
});

const HEX_COLOR = /^#([A-Fa-f0-9]{3,4}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/;

router.patch("/general-preferences/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  if (id !== actor().preferences.id || !can("view", "SETTINGS")) throw new HttpError(406, "errors.forbidden");
  const { currency: currencyId, askFeedBackOnWOClosed, ...input } = patchBody(req, preferencesBody);
  if (input.color?.trim() && !HEX_COLOR.test(input.color)) throw badRequest("accounts.invalidColor");
  await assertRefs(currency, "currency", currencyId);
  const language = input.language && ordinal(Language, input.language);
  await db.transaction(async (tx) => {
    // Whoever changes the company's language switches to it too.
    if (language != null && language !== actor().preferences.language) {
      await tx.update(ownUser).set({ language }).where(eq(ownUser.id, actor().id));
    }
    await tx
      .update(generalPreferences)
      .set({
        // The id keeps the statement valid when the body names nothing.
        id,
        ...input,
        language,
        currencyId,
        businessType: input.businessType && ordinal(BusinessType, input.businessType),
        dateFormat: input.dateFormat && ordinal(DateFormat, input.dateFormat),
        askFeedBackOnwoclosed: askFeedBackOnWOClosed,
      })
      .where(eq(generalPreferences.id, id));
  });
  res.json(await preferencesShow(id));
});

/** `statsForAssignedWorkOrders` is a leftover of the old app that nothing reads. */
const settingsShow = ({ statsForAssignedWorkOrders: _, ...row }: typeof userSettings.$inferSelect) => row;

/** Only one's own settings row. */
async function ownSettings(id: number, status: number) {
  if (id !== actor().userSettingsId) throw new HttpError(status, "errors.forbidden");
  const [found] = await db.select().from(userSettings).where(eq(userSettings.id, id));
  if (!found) throw notFound();
  return settingsShow(found);
}

router.get("/user-settings/:id", async (req, res) => {
  res.json(await ownSettings(intParam(req), 403));
});

const userSettingsBody = z.object({
  emailNotified: kept,
  emailUpdatesForWorkOrders: kept,
  emailUpdatesForRequests: kept,
  emailUpdatesForPurchaseOrders: kept,
});

router.patch("/user-settings/:id", requireClient, async (req, res) => {
  const found = await ownSettings(intParam(req), 406);
  const [updated] = await db.update(userSettings).set({ id: found.id, ...patchBody(req, userSettingsBody) }).where(eq(userSettings.id, found.id)).returning();
  res.json(settingsShow(updated!));
});

router.patch("/field-configurations/:id", requireClient, async (req, res) => {
  const [found] = await db.select().from(fieldConfiguration).where(eq(fieldConfiguration.id, intParam(req)));
  if (!found) throw notFound();
  const [owner] = found.workOrderConfigurationId
    ? await db
        .select({ companySettingsId: workOrderConfiguration.companySettingsId })
        .from(workOrderConfiguration)
        .where(eq(workOrderConfiguration.id, found.workOrderConfigurationId))
    : await db
        .select({ companySettingsId: workOrderRequestConfiguration.companySettingsId })
        .from(workOrderRequestConfiguration)
        .where(eq(workOrderRequestConfiguration.id, found.workOrderRequestConfigurationId!));
  if (owner?.companySettingsId !== actor().companySettings.id) throw forbidden();
  assertCan("view", "SETTINGS");
  const { fieldType } = patchBody(req, z.object({ fieldType: z.enum(FieldType).nullable() }));
  const [updated] = await db
    .update(fieldConfiguration)
    .set({ id: found.id, fieldType: fieldType && ordinal(FieldType, fieldType) })
    .where(eq(fieldConfiguration.id, found.id))
    .returning();
  res.json(fieldShow(updated!));
});

router.patch("/ui-configurations", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = patchBody(req, z.object({ requests: zBool, locations: zBool, meters: zBool, vendorsAndCustomers: zBool }));
  const [updated] = await db
    .update(uiConfiguration)
    .set({ companySettingsId: actor().companySettings.id, ...input })
    .where(eq(uiConfiguration.companySettingsId, actor().companySettings.id))
    .returning();
  if (!updated) throw notFound();
  res.json(uiShow(updated));
});

router.get("/currencies", async (_req, res) => {
  res.json(await db.select().from(currency).orderBy(asc(currency.id)));
});

async function oneCurrency(id: number) {
  const [found] = await db.select().from(currency).where(eq(currency.id, id));
  if (!found) throw notFound();
  return found;
}

router.get("/currencies/:id", async (req, res) => {
  res.json(await oneCurrency(intParam(req)));
});

const currencyBody = z.object({ name: zName, code: zShort });

router.post("/currencies", requireSuperAdmin, async (req, res) => {
  const [made] = await db.insert(currency).values(body(req, currencyBody)).returning();
  res.json(made);
});

router.patch("/currencies/:id", requireSuperAdmin, async (req, res) => {
  const found = await oneCurrency(intParam(req));
  const [updated] = await db.update(currency).set({ id: found.id, ...patchBody(req, currencyBody) }).where(eq(currency.id, found.id)).returning();
  res.json(updated);
});

router.delete("/currencies/:id", requireSuperAdmin, async (req, res) => {
  const found = await oneCurrency(intParam(req));
  await db.delete(currency).where(eq(currency.id, found.id));
  res.json(ok("Deleted successfully"));
});
