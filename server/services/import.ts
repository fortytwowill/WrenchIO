/** Java `ImportService`: rows with a known id update that record, all others create one. One transaction. */
import { eq, inArray } from "drizzle-orm";
import {
  asset,
  assetCategory,
  db,
  location,
  meter,
  meterCategory,
  part,
  partCategory,
  preventiveMaintenance,
  tAssetCustomerAssociations,
  tAssetPartAssociations,
  tAssetTeamAssociations,
  tAssetUserAssociations,
  tAssetVendorAssociations,
  tLocationCustomerAssociations,
  tLocationTeamAssociations,
  tLocationUserAssociations,
  tLocationVendorAssociations,
  tMeterUserAssociations,
  tPartCustomerAssociations,
  tPartTeamAssociations,
  tPartUserAssociations,
  tPartVendorAssociations,
  workOrder,
  type Tx,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { AssetStatus, type ImportEntity } from "../lib/enums.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { assetByName, category, customersByName, existingById, link, locationByName, mergeCustomFields, partsByName, teamsByName, usersByEmail, vendorsByName } from "./import-lookups.ts";
import { importPreventiveMaintenances, importWorkOrders } from "./import-work-orders.ts";
import { customFieldDefinitions, forUpdate, ImportFailure, issue, rowFailure, typedRows, validateCustomFields, type CustomFieldDef, type RawRow, type Row } from "./import-rows.ts";
import { enumFrom, isTrue } from "./import-values.ts";
import { cleanText } from "./sanitize.ts";

export interface ImportResult {
  created: number;
  updated: number;
}

export interface Context {
  tx: Tx;
  rows: Row[];
  custom: Map<Row, Map<number, string>>;
}

/** Parents before children, for rows that name each other. */
function parentsFirst(rows: Row[], parentKey: string): Row[] {
  const names = new Set(rows.map((r) => r.text("name")));
  const byParent = new Map<string, Row[]>();
  const roots: Row[] = [];
  for (const row of rows) {
    const parent = row.text(parentKey);
    if (parent === null || !names.has(parent)) roots.push(row);
    else byParent.set(parent, [...(byParent.get(parent) ?? []), row]);
  }
  const ordered = new Set<Row>();
  const visit = (row: Row) => {
    if (ordered.has(row)) return;
    ordered.add(row);
    for (const child of byParent.get(row.text("name") ?? "") ?? []) visit(child);
  };
  roots.forEach(visit);
  // Rows that only point at each other in a circle still get imported.
  rows.forEach(visit);
  return [...ordered];
}

function assertUniqueCells(rows: Row[], key: string): void {
  const seen = new Map<string, number[]>();
  for (const row of rows) {
    const value = row.text(key);
    if (value !== null) seen.set(value, [...(seen.get(value) ?? []), row.number]);
  }
  const issues = [...seen.values()]
    .filter((numbers) => numbers.length > 1)
    .flatMap((numbers) =>
      numbers.map((number, i) =>
        issue(number, key, "duplicateBarcode", { relatedRow: numbers[i === 0 ? 1 : 0] }, { column: "Barcode", code: "duplicate_barcode" }),
      ),
    )
    .sort((a, b) => a.row! - b.row!);
  if (issues.length) throw new ImportFailure(issues);
}

async function importAssets({ tx, rows, custom }: Context): Promise<ImportResult> {
  const { companyId } = actor();
  const existing = await existingById<typeof asset.$inferSelect>(tx, asset, rows.flatMap((r) => r.id ?? []), "ASSETS");
  const imported = new Map<string, number>();
  const result = { created: 0, updated: 0 };
  for (const row of parentsFirst(rows, "parentAssetName")) {
    const current = row.id === null ? undefined : existing.get(row.id);
    const barCode = row.text("barCode");
    if (barCode?.trim()) {
      const clash = await tx.query.asset.findFirst({
        where: (a, { and }) => and(eq(a.companyId, companyId), eq(a.barCode, barCode)),
        columns: { id: true },
      });
      if (clash && clash.id !== row.id) throw rowFailure(row.number, "barCode", "assetBarcodeExists", { barcode: barCode });
    }
    const parentName = row.text("parentAssetName");
    const categoryId = await category(tx, assetCategory, row.text("category"));
    const values = {
      companyId,
      name: cleanText(row.text("name")!),
      description: cleanText(row.text("description")),
      area: cleanText(row.text("area")),
      model: cleanText(row.text("model")),
      manufacturer: cleanText(row.text("manufacturer")),
      power: cleanText(row.text("power")),
      additionalInfos: cleanText(row.text("additionalInfos")),
      serialNumber: cleanText(row.text("serialNumber")),
      archived: isTrue(row.text("archived")),
      status: AssetStatus.indexOf(enumFrom(AssetStatus, row.text("status")) ?? "OPERATIONAL"),
      acquisitionCost: row.num("acquisitionCost"),
      warrantyExpirationDate: row.date("warrantyExpirationDate"),
      parentAssetId: parentName === null ? null : (imported.get(parentName) ?? (await assetByName(tx, parentName))),
      ...(barCode?.trim() ? { barCode } : {}),
      ...(categoryId ? { categoryId } : {}),
    };
    const locationId = await locationByName(tx, row.text("locationName"));
    const [primaryUserId] = await usersByEmail(tx, row.list("primaryUserEmail"));
    const found = { ...(locationId ? { locationId } : {}), ...(primaryUserId ? { primaryUserId } : {}) };
    const id = current
      ? current.id
      : (await tx.insert(asset).values({ isDemo: false, ...values, ...found, customId: await nextCustomId("asset", companyId, tx), ...createdByActor() }).returning({ id: asset.id }))[0]!.id;
    if (current) await tx.update(asset).set({ ...forUpdate(row, values), ...found, ...updatedByActor() }).where(eq(asset.id, id));
    result[current ? "updated" : "created"]++;
    imported.set(values.name, id);
    if (row.has("assignedToEmails")) await link(tx, tAssetUserAssociations, tAssetUserAssociations.idAsset, id, await usersByEmail(tx, row.list("assignedToEmails")), (idUser) => ({ idAsset: id, idUser }));
    if (row.has("teamsNames")) await link(tx, tAssetTeamAssociations, tAssetTeamAssociations.idAsset, id, await teamsByName(tx, row.list("teamsNames")), (idTeam) => ({ idAsset: id, idTeam }));
    if (row.has("customersNames")) await link(tx, tAssetCustomerAssociations, tAssetCustomerAssociations.idAsset, id, await customersByName(tx, row.list("customersNames"), [tAssetCustomerAssociations.idAsset, tAssetCustomerAssociations.idCustomer, id]), (idCustomer) => ({ idAsset: id, idCustomer }));
    if (row.has("vendorsNames")) await link(tx, tAssetVendorAssociations, tAssetVendorAssociations.idAsset, id, await vendorsByName(tx, row.list("vendorsNames"), [tAssetVendorAssociations.idAsset, tAssetVendorAssociations.idVendor, id]), (idVendor) => ({ idAsset: id, idVendor }));
    if (row.has("partsNames")) await link(tx, tAssetPartAssociations, tAssetPartAssociations.idAsset, id, await partsByName(tx, row.list("partsNames")), (idPart) => ({ idAsset: id, idPart }));
    await mergeCustomFields(tx, "ASSET", "assetId", id, custom.get(row)!, !!current);
  }
  return result;
}

async function importLocations({ tx, rows, custom }: Context): Promise<ImportResult> {
  const { companyId } = actor();
  const existing = await existingById<typeof location.$inferSelect>(tx, location, rows.flatMap((r) => r.id ?? []), "LOCATIONS");
  const imported = new Map<string, number>();
  const result = { created: 0, updated: 0 };
  for (const row of parentsFirst(rows, "parentLocationName")) {
    const current = row.id === null ? undefined : existing.get(row.id);
    const parentName = row.text("parentLocationName");
    const parentId = parentName === null ? null : (imported.get(parentName) ?? (await locationByName(tx, parentName)));
    const values = {
      companyId,
      name: cleanText(row.text("name")!),
      address: cleanText(row.text("address")),
      longitude: row.num("longitude"),
      latitude: row.num("latitude"),
      // Java left the parent as it was when the row named none.
      ...(parentName === null ? {} : { parentLocationId: parentId }),
    };
    const id = current
      ? current.id
      : (await tx.insert(location).values({ isDemo: false, ...values, customId: await nextCustomId("location", companyId, tx), ...createdByActor() }).returning({ id: location.id }))[0]!.id;
    if (current) await tx.update(location).set({ ...forUpdate(row, values), ...updatedByActor() }).where(eq(location.id, id));
    result[current ? "updated" : "created"]++;
    imported.set(values.name, id);
    if (row.has("workersEmails")) await link(tx, tLocationUserAssociations, tLocationUserAssociations.idLocation, id, await usersByEmail(tx, row.list("workersEmails")), (idUser) => ({ idLocation: id, idUser }));
    if (row.has("teamsNames")) await link(tx, tLocationTeamAssociations, tLocationTeamAssociations.idLocation, id, await teamsByName(tx, row.list("teamsNames")), (idTeam) => ({ idLocation: id, idTeam }));
    if (row.has("customersNames")) await link(tx, tLocationCustomerAssociations, tLocationCustomerAssociations.idLocation, id, await customersByName(tx, row.list("customersNames"), [tLocationCustomerAssociations.idLocation, tLocationCustomerAssociations.idCustomer, id]), (idCustomer) => ({ idLocation: id, idCustomer }));
    if (row.has("vendorsNames")) await link(tx, tLocationVendorAssociations, tLocationVendorAssociations.idLocation, id, await vendorsByName(tx, row.list("vendorsNames"), [tLocationVendorAssociations.idLocation, tLocationVendorAssociations.idVendor, id]), (idVendor) => ({ idLocation: id, idVendor }));
    await mergeCustomFields(tx, "LOCATION", "locationId", id, custom.get(row)!, !!current);
  }
  return result;
}

async function importMeters({ tx, rows, custom }: Context): Promise<ImportResult> {
  const { companyId } = actor();
  const existing = await existingById<typeof meter.$inferSelect>(tx, meter, rows.flatMap((r) => r.id ?? []), "METERS");
  const result = { created: 0, updated: 0 };
  for (const row of rows) {
    const current = row.id === null ? undefined : existing.get(row.id);
    const assetId = (await assetByName(tx, row.text("assetName"))) ?? current?.assetId;
    if (!assetId) throw rowFailure(row.number, "assetName", "assetNotFound");
    const locationId = await locationByName(tx, row.text("locationName"));
    const meterCategoryId = await category(tx, meterCategory, row.text("meterCategory"));
    const values = {
      companyId,
      assetId,
      name: cleanText(row.text("name")!),
      unit: cleanText(row.text("unit")),
      updateFrequency: Math.trunc(row.num("updateFrequency") ?? 0),
      ...(locationId ? { locationId } : {}),
      ...(meterCategoryId ? { meterCategoryId } : {}),
    };
    const id = current
      ? current.id
      : (await tx.insert(meter).values({ isDemo: false, ...values, ...createdByActor() }).returning({ id: meter.id }))[0]!.id;
    if (current) await tx.update(meter).set({ ...forUpdate(row, values), ...updatedByActor() }).where(eq(meter.id, id));
    result[current ? "updated" : "created"]++;
    if (row.has("usersEmails")) await link(tx, tMeterUserAssociations, tMeterUserAssociations.idMeter, id, await usersByEmail(tx, row.list("usersEmails")), (idUser) => ({ idMeter: id, idUser }));
    await mergeCustomFields(tx, "METER", "meterId", id, custom.get(row)!, !!current);
  }
  return result;
}

async function importParts({ tx, rows, custom }: Context): Promise<ImportResult> {
  const { companyId } = actor();
  const existing = await existingById<typeof part.$inferSelect>(tx, part, rows.flatMap((r) => r.id ?? []), "PARTS_AND_MULTIPARTS");
  const result = { created: 0, updated: 0 };
  for (const row of rows) {
    const current = row.id === null ? undefined : existing.get(row.id);
    const barcode = row.text("barcode");
    if (barcode?.trim()) {
      const clash = await tx.query.part.findFirst({
        where: (p, { and }) => and(eq(p.companyId, companyId), eq(p.barcode, barcode)),
        columns: { id: true },
      });
      if (clash && clash.id !== row.id) throw rowFailure(row.number, "barcode", "partBarcodeExists", { barcode });
    }
    const categoryId = await category(tx, partCategory, row.text("category"));
    const values = {
      companyId,
      name: cleanText(row.text("name")!),
      cost: row.num("cost") ?? 0,
      // Java read the category cell here, which lost the flag on every import.
      nonStock: isTrue(row.text("nonStock")),
      description: cleanText(row.text("description")),
      quantity: row.num("quantity") ?? 0,
      additionalInfos: cleanText(row.text("additionalInfos")),
      area: cleanText(row.text("area")),
      minQuantity: row.num("minQuantity") ?? 0,
      ...(barcode?.trim() ? { barcode } : {}),
      ...(categoryId ? { categoryId } : {}),
    };
    const id = current
      ? current.id
      : (await tx.insert(part).values({ isDemo: false, version: 0, ...values, ...createdByActor() }).returning({ id: part.id }))[0]!.id;
    if (current) await tx.update(part).set({ ...forUpdate(row, values), version: current.version + 1, ...updatedByActor() }).where(eq(part.id, id));
    result[current ? "updated" : "created"]++;
    if (row.has("assignedToEmails")) await link(tx, tPartUserAssociations, tPartUserAssociations.idPart, id, await usersByEmail(tx, row.list("assignedToEmails")), (idUser) => ({ idPart: id, idUser }));
    if (row.has("teamsNames")) await link(tx, tPartTeamAssociations, tPartTeamAssociations.idPart, id, await teamsByName(tx, row.list("teamsNames")), (idTeam) => ({ idPart: id, idTeam }));
    if (row.has("customersNames")) await link(tx, tPartCustomerAssociations, tPartCustomerAssociations.idPart, id, await customersByName(tx, row.list("customersNames"), [tPartCustomerAssociations.idPart, tPartCustomerAssociations.idCustomer, id]), (idCustomer) => ({ idPart: id, idCustomer }));
    if (row.has("vendorsNames")) await link(tx, tPartVendorAssociations, tPartVendorAssociations.idPart, id, await vendorsByName(tx, row.list("vendorsNames"), [tPartVendorAssociations.idPart, tPartVendorAssociations.idVendor, id]), (idVendor) => ({ idPart: id, idVendor }));
    await mergeCustomFields(tx, "PART", "partId", id, custom.get(row)!, !!current);
  }
  return result;
}

const ENTITY_TABLE = {
  ASSET: asset,
  LOCATION: location,
  PART: part,
  METER: meter,
  WORK_ORDER: workOrder,
  PREVENTIVE_MAINTENANCE: preventiveMaintenance,
} as const;

async function knownIds(entity: ImportEntity, ids: number[], fields: CustomFieldDef[]): Promise<Set<number>> {
  if (!ids.length || !fields.some((f) => f.required)) return new Set();
  const table = ENTITY_TABLE[entity];
  const rows = await db.select({ id: table.id, companyId: table.companyId }).from(table).where(inArray(table.id, ids));
  return new Set(rows.filter((r) => r.companyId === actor().companyId).map((r) => r.id));
}

export async function importRows(entity: ImportEntity, raw: RawRow[], fields?: CustomFieldDef[]): Promise<ImportResult> {
  const rows = typedRows(entity, raw);
  if (entity === "ASSET") assertUniqueCells(rows, "barCode");
  if (entity === "PART") assertUniqueCells(rows, "barcode");
  const definitions = fields ?? (await customFieldDefinitions(entity));
  const custom = validateCustomFields(rows, definitions, await knownIds(entity, rows.flatMap((r) => r.id ?? []), definitions));
  if (entity === "PREVENTIVE_MAINTENANCE") return importPreventiveMaintenances(rows, custom);
  if (entity === "WORK_ORDER") return importWorkOrders(rows, custom);
  const run = { ASSET: importAssets, LOCATION: importLocations, PART: importParts, METER: importMeters }[entity];
  return db.transaction((tx) => run({ tx, rows, custom }));
}
