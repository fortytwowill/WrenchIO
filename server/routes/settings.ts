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
import { BusinessType, DateFormat, FieldType, Language } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { assertRefs, refId } from "../lib/tenant.ts";
import { fieldShow, preferencesShow, uiShow } from "../services/company.ts";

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

const preferencesBody = z.object({
  language: z.enum(Language).nullish(),
  currency: z.object({ id: z.number().int() }).nullish(),
  businessType: z.enum(BusinessType).nullish(),
  dateFormat: z.enum(DateFormat).nullish(),
  timeZone: z.string().min(1),
  autoAssignWorkOrders: z.boolean().nullish(),
  autoAssignRequests: z.boolean().nullish(),
  disableClosedWorkOrdersNotif: z.boolean().nullish(),
  askFeedBackOnWOClosed: z.boolean().nullish(),
  laborCostInTotalCost: z.boolean().nullish(),
  woUpdateForRequesters: z.boolean().nullish(),
  simplifiedWorkOrder: z.boolean().nullish(),
  daysBeforePrevMaintNotification: z.number().int().nullish(),
  csvSeparator: z.string().nullish(),
  autoGenerateAssetBarcode: z.boolean().nullish(),
  color: z.string().nullish(),
});

const HEX_COLOR = /^#([A-Fa-f0-9]{3,4}|[A-Fa-f0-9]{6}|[A-Fa-f0-9]{8})$/;

router.patch("/general-preferences/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  if (id !== actor().preferences.id || !can("view", "SETTINGS")) throw new HttpError(406, "errors.forbidden");
  const input = body(req, preferencesBody);
  if (input.color?.trim() && !HEX_COLOR.test(input.color)) throw badRequest("accounts.invalidColor");
  await assertRefs(currency, "currency", input.currency);
  const index = <T extends string>(values: readonly T[], name: T | null | undefined) => (name ? values.indexOf(name) : null);
  const language = index(Language, input.language);
  // An omitted switch keeps its value; the other values are replaced, as Java's mapper did.
  const keep = (value: boolean | null | undefined) => value ?? undefined;
  await db.transaction(async (tx) => {
    // Whoever changes the company's language switches to it too.
    if (language !== null && language !== actor().preferences.language) {
      await tx.update(ownUser).set({ language }).where(eq(ownUser.id, actor().id));
    }
    await tx
      .update(generalPreferences)
      .set({
        language,
        currencyId: refId(input.currency),
        businessType: index(BusinessType, input.businessType),
        dateFormat: index(DateFormat, input.dateFormat),
        timeZone: input.timeZone,
        autoAssignWorkOrders: keep(input.autoAssignWorkOrders),
        autoAssignRequests: keep(input.autoAssignRequests),
        disableClosedWorkOrdersNotif: keep(input.disableClosedWorkOrdersNotif),
        askFeedBackOnwoclosed: keep(input.askFeedBackOnWOClosed),
        laborCostInTotalCost: keep(input.laborCostInTotalCost),
        woUpdateForRequesters: keep(input.woUpdateForRequesters),
        simplifiedWorkOrder: keep(input.simplifiedWorkOrder),
        daysBeforePrevMaintNotification: input.daysBeforePrevMaintNotification ?? undefined,
        csvSeparator: input.csvSeparator ?? null,
        autoGenerateAssetBarcode: input.autoGenerateAssetBarcode ?? null,
        color: input.color ?? null,
      })
      .where(eq(generalPreferences.id, id));
  });
  res.json(await preferencesShow(id));
});

/** Only one's own settings row. */
async function ownSettings(id: number, status: number) {
  if (id !== actor().userSettingsId) throw new HttpError(status, "errors.forbidden");
  const [found] = await db.select().from(userSettings).where(eq(userSettings.id, id));
  if (!found) throw notFound();
  return found;
}

router.get("/user-settings/:id", async (req, res) => {
  res.json(await ownSettings(intParam(req), 403));
});

// Java's entity defaults every switch to true.
const settingsSwitch = z.boolean().default(true);
const userSettingsBody = z.object({
  emailNotified: settingsSwitch,
  emailUpdatesForWorkOrders: settingsSwitch,
  emailUpdatesForRequests: settingsSwitch,
  emailUpdatesForPurchaseOrders: settingsSwitch,
  statsForAssignedWorkOrders: settingsSwitch,
});

router.patch("/user-settings/:id", requireClient, async (req, res) => {
  const found = await ownSettings(intParam(req), 406);
  const [updated] = await db.update(userSettings).set(body(req, userSettingsBody)).where(eq(userSettings.id, found.id)).returning();
  res.json(updated);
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
  const { fieldType } = body(req, z.object({ fieldType: z.enum(FieldType).nullish() }));
  const [updated] = await db
    .update(fieldConfiguration)
    .set({ fieldType: fieldType ? FieldType.indexOf(fieldType) : null })
    .where(eq(fieldConfiguration.id, found.id))
    .returning();
  res.json(fieldShow(updated!));
});

const uiSwitch = z.boolean().default(false);
router.patch("/ui-configurations", requireClient, async (req, res) => {
  assertCan("view", "SETTINGS");
  const input = body(req, z.object({ requests: uiSwitch, locations: uiSwitch, meters: uiSwitch, vendorsAndCustomers: uiSwitch }));
  const [updated] = await db
    .update(uiConfiguration)
    .set(input)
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

const currencyBody = z.object({ name: z.string().trim().min(1), code: z.string().nullish() });

router.post("/currencies", requireSuperAdmin, async (req, res) => {
  const [made] = await db.insert(currency).values(body(req, currencyBody)).returning();
  res.json(made);
});

router.patch("/currencies/:id", requireSuperAdmin, async (req, res) => {
  const found = await oneCurrency(intParam(req));
  const input = body(req, currencyBody);
  const [updated] = await db.update(currency).set({ name: input.name, code: input.code ?? null }).where(eq(currency.id, found.id)).returning();
  res.json(updated);
});

router.delete("/currencies/:id", requireSuperAdmin, async (req, res) => {
  const found = await oneCurrency(intParam(req));
  await db.delete(currency).where(eq(currency.id, found.id));
  res.json(ok("Deleted successfully"));
});
