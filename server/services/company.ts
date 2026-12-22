import { asc, eq } from "drizzle-orm";
import {
  company,
  companySettings,
  currency,
  db,
  fieldConfiguration,
  file,
  generalPreferences,
  ownUser,
  type Tx,
  uiConfiguration,
  workOrderConfiguration,
  workOrderRequestConfiguration,
} from "../db/index.ts";
import { deleteSignIns } from "../auth/credentials.ts";
import { auditFields, fileShow } from "../lib/dto.ts";
import { BusinessType, DateFormat, enumName, FieldType, Language } from "../lib/enums.ts";
import { notFound } from "../lib/errors.ts";

const WORK_ORDER_FIELDS = [
  "description", "asset", "priority", "images", "primaryUser", "assignedTo", "team", "location", "dueDate",
  "category", "purchaseOrder", "files", "signature", "completeFiles", "completeTasks", "completeTime",
  "completeParts", "completeCost",
];
const REQUEST_FIELDS = ["asset", "location", "primaryUser", "dueDate", "category", "team"];

export interface NewCompany {
  name: string | null;
  employeesCount: number;
  currencyId?: number | null;
  language?: Language | null;
  timeZone?: string | null;
}

/** A company with its settings, preferences, field and UI configurations, as Java's cascade built them. */
export async function createCompany(tx: Tx, input: NewCompany) {
  const [made] = await tx
    .insert(company)
    .values({ name: input.name, employeesCount: input.employeesCount })
    .returning({ id: company.id });
  const [settings] = await tx.insert(companySettings).values({ companyId: made!.id }).returning({ id: companySettings.id });
  const companySettingsId = settings!.id;
  const [preferences] = await tx
    .insert(generalPreferences)
    .values({
      companySettingsId,
      currencyId: input.currencyId ?? null,
      language: Language.indexOf(input.language ?? "EN"),
      dateFormat: DateFormat.indexOf("MMDDYY"),
      businessType: BusinessType.indexOf("GENERAL_ASSET_MANAGEMENT"),
      timeZone: input.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone,
      autoAssignWorkOrders: false,
      autoAssignRequests: false,
      disableClosedWorkOrdersNotif: false,
      askFeedBackOnwoclosed: true,
      laborCostInTotalCost: true,
      woUpdateForRequesters: true,
      simplifiedWorkOrder: false,
      daysBeforePrevMaintNotification: 1,
      csvSeparator: ",",
    })
    .returning({ id: generalPreferences.id });
  const [workOrders] = await tx.insert(workOrderConfiguration).values({ companySettingsId }).returning({ id: workOrderConfiguration.id });
  const [requests] = await tx
    .insert(workOrderRequestConfiguration)
    .values({ companySettingsId })
    .returning({ id: workOrderRequestConfiguration.id });
  const [ui] = await tx.insert(uiConfiguration).values({ companySettingsId }).returning({ id: uiConfiguration.id });
  const optional = FieldType.indexOf("OPTIONAL");
  await tx.insert(fieldConfiguration).values([
    ...WORK_ORDER_FIELDS.map((fieldName) => ({ fieldName, fieldType: optional, workOrderConfigurationId: workOrders!.id })),
    ...REQUEST_FIELDS.map((fieldName) => ({ fieldName, fieldType: optional, workOrderRequestConfigurationId: requests!.id })),
  ]);
  await tx
    .update(companySettings)
    .set({
      generalPreferencesId: preferences!.id,
      workOrderConfigurationId: workOrders!.id,
      workOrderRequestConfigurationId: requests!.id,
      uiConfigurationId: ui!.id,
    })
    .where(eq(companySettings.id, companySettingsId));
  await tx.update(company).set({ companySettingsId }).where(eq(company.id, made!.id));
  return { companyId: made!.id, companySettingsId };
}

export async function preferencesShow(preferencesId: number) {
  const [found] = await db
    .select()
    .from(generalPreferences)
    .leftJoin(currency, eq(currency.id, generalPreferences.currencyId))
    .where(eq(generalPreferences.id, preferencesId));
  if (!found) throw notFound();
  const p = found.general_preferences;
  return {
    id: p.id,
    language: enumName(Language, p.language),
    dateFormat: enumName(DateFormat, p.dateFormat),
    currency: found.currency,
    businessType: enumName(BusinessType, p.businessType),
    timeZone: p.timeZone,
    autoAssignWorkOrders: p.autoAssignWorkOrders,
    autoAssignRequests: p.autoAssignRequests,
    disableClosedWorkOrdersNotif: p.disableClosedWorkOrdersNotif,
    askFeedBackOnWOClosed: p.askFeedBackOnwoclosed,
    laborCostInTotalCost: p.laborCostInTotalCost,
    woUpdateForRequesters: p.woUpdateForRequesters,
    simplifiedWorkOrder: p.simplifiedWorkOrder,
    daysBeforePrevMaintNotification: p.daysBeforePrevMaintNotification,
    autoGenerateAssetBarcode: p.autoGenerateAssetBarcode,
    csvSeparator: p.csvSeparator,
    color: p.color,
  };
}

export const fieldShow = (row: typeof fieldConfiguration.$inferSelect) => ({
  id: row.id,
  fieldName: row.fieldName,
  fieldType: enumName(FieldType, row.fieldType),
});

export const uiShow = (row: typeof uiConfiguration.$inferSelect) => ({
  id: row.id,
  requests: row.requests,
  locations: row.locations,
  meters: row.meters,
  vendorsAndCustomers: row.vendorsAndCustomers,
});

export async function companySettingsShow(companySettingsId: number) {
  const [settings] = await db.select().from(companySettings).where(eq(companySettings.id, companySettingsId));
  if (!settings) throw notFound();
  const [preferences, ui, workOrderFields, requestFields] = await Promise.all([
    preferencesShow(settings.generalPreferencesId!),
    db.select().from(uiConfiguration).where(eq(uiConfiguration.companySettingsId, companySettingsId)),
    db
      .select()
      .from(fieldConfiguration)
      .where(eq(fieldConfiguration.workOrderConfigurationId, settings.workOrderConfigurationId!))
      .orderBy(asc(fieldConfiguration.id)),
    db
      .select()
      .from(fieldConfiguration)
      .where(eq(fieldConfiguration.workOrderRequestConfigurationId, settings.workOrderRequestConfigurationId!))
      .orderBy(asc(fieldConfiguration.id)),
  ]);
  return {
    id: settings.id,
    generalPreferences: preferences,
    workOrderConfiguration: { id: settings.workOrderConfigurationId, workOrderFieldConfigurations: workOrderFields.map(fieldShow) },
    uiConfiguration: ui[0] ? uiShow(ui[0]) : null,
    workOrderRequestConfiguration: { id: settings.workOrderRequestConfigurationId, fieldConfigurations: requestFields.map(fieldShow) },
  };
}

export async function companyShow(companyId: number) {
  const [found] = await db.select().from(company).leftJoin(file, eq(file.id, company.logoId)).where(eq(company.id, companyId));
  if (!found) throw notFound();
  const c = found.company;
  return {
    ...auditFields(c),
    name: c.name,
    address: c.address,
    phone: c.phone,
    website: c.website,
    email: c.email,
    employeesCount: c.employeesCount,
    logo: found.file ? fileShow(found.file) : null,
    city: c.city,
    state: c.state,
    zipCode: c.zipCode,
    // Plans and billing were dropped.
    subscription: null,
    companySettings: await companySettingsShow(c.companySettingsId!),
    demo: c.demo ?? false,
  };
}

/** Removes a company with everything in it, including its people's sign-ins. */
export async function deleteCompany(companyId: number): Promise<void> {
  await db.transaction(async (tx) => {
    const people = await tx.select({ authUserId: ownUser.authUserId }).from(ownUser).where(eq(ownUser.companyId, companyId));
    const [found] = await tx.select({ settingsId: company.companySettingsId }).from(company).where(eq(company.id, companyId));
    await tx.delete(company).where(eq(company.id, companyId));
    if (found?.settingsId) await tx.delete(companySettings).where(eq(companySettings.id, found.settingsId));
    await deleteSignIns(people.map((p) => p.authUserId), tx);
  });
}
