import { eq, inArray, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import Papa from "papaparse";
import {
  additionalCost,
  asset,
  assetCategory,
  assetDowntime,
  costCategory,
  customer,
  db,
  labor,
  location,
  meter,
  meterCategory,
  ownUser,
  part,
  partCategory,
  partTransaction,
  preventiveMaintenance,
  schedule,
  team,
  timeCategory,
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
  vendor,
  workOrder,
  workOrderAssignedTo,
  workOrderCategory,
  workOrderCustomers,
} from "../db/index.ts";
import { t } from "../i18n/index.ts";
import { actor } from "../lib/context.ts";
import { FORMULA_CELL } from "../lib/csv.ts";
import { groupBy } from "../lib/dto.ts";
import { AssetStatus, Priority, StatusStatus } from "../lib/enums.ts";

type Cell = string | number | null | undefined;

export const EXPORT_ENTITIES = [
  "work-orders",
  "assets",
  "locations",
  "parts",
  "meters",
  "preventive-maintenances",
  "part-transactions",
  "costs-times",
] as const;
export type ExportEntity = (typeof EXPORT_ENTITIES)[number];

/** `java.sql.Timestamp.toString()` in UTC. */
const stamp = (date: Date | null | undefined): string | null =>
  date ? date.toISOString().replace("T", " ").replace("Z", "").replace(/(\.\d*?)0{1,2}$/, "$1").replace(/\.$/, ".0") : null;

/** Java's `Double.toString`. */
function double(value: number | null | undefined): string | null {
  if (value == null) return null;
  const size = Math.abs(value);
  if (size !== 0 && (size >= 1e7 || size < 1e-3)) {
    const [mantissa, exponent] = value.toExponential().split("e");
    return `${mantissa!.includes(".") ? mantissa : `${mantissa}.0`}E${Number(exponent)}`;
  }
  return Number.isInteger(value) ? `${value}.0` : String(value);
}

const word = (key: string): string => t(actor().locale, `data.${key}`);
const yesNo = (value: boolean): string => word(value ? "Yes" : "No");
const enumWord = (values: readonly string[], index: number | null): string | null =>
  index == null ? null : word(values[index]!);

type Named = { id: number; name: string | null };

async function lookup<T extends { id: number }>(
  table: PgTable & { id: PgColumn },
  ids: (number | null)[],
): Promise<Map<number, T>> {
  const wanted = [...new Set(ids.filter((id) => id != null))];
  if (!wanted.length) return new Map();
  const rows = (await db.select().from(table).where(inArray(table.id, wanted))) as T[];
  return new Map(rows.map((r) => [r.id, r]));
}

/** Comma-joined values of a many-to-many relation, per owner id. */
async function joined(
  owners: number[],
  join: PgTable,
  ownerColumn: PgColumn,
  otherColumn: PgColumn,
  target: PgTable & { id: PgColumn },
  label: PgColumn,
): Promise<Map<number, string>> {
  const result = new Map<number, string>();
  if (!owners.length) return result;
  const rows = await db
    .select({ owner: ownerColumn, label })
    .from(join)
    .innerJoin(target, eq(target.id, otherColumn))
    .where(inArray(ownerColumn, owners))
    .orderBy(target.id);
  for (const row of rows) {
    const owner = row.owner as number;
    const previous = result.get(owner);
    result.set(owner, previous === undefined ? String(row.label) : `${previous},${String(row.label)}`);
  }
  return result;
}

type User = { id: number; email: string; rate: number | null };
const users = (ids: (number | null)[]) => lookup<User>(ownUser, ids);
const named = (table: PgTable & { id: PgColumn }, ids: (number | null)[]) => lookup<Named>(table, ids);
const get = <T>(map: Map<number, T>, id: number | null) => (id == null ? undefined : map.get(id));

interface Sheet {
  fileName: string;
  headers: string[];
  rows: Cell[][];
}

async function workOrderSheet(companyId: number): Promise<Sheet> {
  const rows = await db.select().from(workOrder).where(eq(workOrder.companyId, companyId)).orderBy(workOrder.id);
  const ids = rows.map((r) => r.id);
  const [category, place, teams, people, assets, assignees, customers] = await Promise.all([
    named(workOrderCategory, rows.map((r) => r.categoryId)),
    named(location, rows.map((r) => r.locationId)),
    named(team, rows.map((r) => r.teamId)),
    users(rows.flatMap((r) => [r.primaryUserId, r.completedById])),
    named(asset, rows.map((r) => r.assetId)),
    joined(ids, workOrderAssignedTo, workOrderAssignedTo.workOrderId, workOrderAssignedTo.assignedToId, ownUser, ownUser.email),
    joined(ids, workOrderCustomers, workOrderCustomers.workOrderId, workOrderCustomers.customersId, customer, customer.name),
  ]);
  return {
    fileName: "Work Orders.csv",
    headers: ["ID", "Title", "Status", "Priority", "Description", "Due_Date", "Estimated_Duration", "Requires_Signature", "Category", "Location_Name", "Team_Name", "Primary_User_Email", "Assigned_To_Emails", "Asset_Name", "Completed_By_Email", "Completed_On", "Archived", "Feedback", "Customers", "Created_At"],
    rows: rows.map((w) => [
      w.id,
      w.title,
      enumWord(StatusStatus, w.status),
      enumWord(Priority, w.priority),
      w.description,
      stamp(w.dueDate),
      double(w.estimatedDuration),
      yesNo(w.requiredSignature),
      get(category, w.categoryId)?.name,
      get(place, w.locationId)?.name,
      get(teams, w.teamId)?.name,
      get(people, w.primaryUserId)?.email,
      assignees.get(w.id),
      get(assets, w.assetId)?.name,
      get(people, w.completedById)?.email,
      stamp(w.completedOn),
      yesNo(w.archived),
      w.feedback,
      customers.get(w.id),
      stamp(w.createdAt),
    ]),
  };
}

async function assetSheet(companyId: number): Promise<Sheet> {
  const rows = await db.select().from(asset).where(eq(asset.companyId, companyId)).orderBy(asset.id);
  const ids = rows.map((r) => r.id);
  const [place, parents, category, people, assignees, teams, parts, vendors, customers, downtimes] = await Promise.all([
    named(location, rows.map((r) => r.locationId)),
    named(asset, rows.map((r) => r.parentAssetId)),
    named(assetCategory, rows.map((r) => r.categoryId)),
    users(rows.map((r) => r.primaryUserId)),
    joined(ids, tAssetUserAssociations, tAssetUserAssociations.idAsset, tAssetUserAssociations.idUser, ownUser, ownUser.email),
    joined(ids, tAssetTeamAssociations, tAssetTeamAssociations.idAsset, tAssetTeamAssociations.idTeam, team, team.name),
    joined(ids, tAssetPartAssociations, tAssetPartAssociations.idAsset, tAssetPartAssociations.idPart, part, part.name),
    joined(ids, tAssetVendorAssociations, tAssetVendorAssociations.idAsset, tAssetVendorAssociations.idVendor, vendor, vendor.companyName),
    joined(ids, tAssetCustomerAssociations, tAssetCustomerAssociations.idAsset, tAssetCustomerAssociations.idCustomer, customer, customer.name),
    db.select({ assetId: assetDowntime.assetId, duration: assetDowntime.duration }).from(assetDowntime).where(eq(assetDowntime.companyId, companyId)),
  ]);
  const down = new Map<number, number>();
  for (const d of downtimes) down.set(d.assetId, (down.get(d.assetId) ?? 0) + d.duration);
  return {
    fileName: "Assets.csv",
    headers: ["ID", "Name", "Description", "Status", "Archived", "Location_Name", "Parent_Asset", "Area", "Barcode", "Category", "Primary_User_Email", "Warranty_Expiration_Date", "Additional_Information", "Serial_Number", "Assigned_To_Emails", "Teams_Names", "Parts", "Vendors", "Customers", "Downtime_Duration"],
    rows: rows.map((a) => [
      a.id,
      a.name,
      a.description,
      enumWord(AssetStatus, a.status ?? 0),
      yesNo(a.archived),
      get(place, a.locationId)?.name,
      get(parents, a.parentAssetId)?.name,
      a.area,
      a.barCode,
      get(category, a.categoryId)?.name,
      get(people, a.primaryUserId)?.email,
      stamp(a.warrantyExpirationDate),
      a.additionalInfos,
      a.serialNumber,
      assignees.get(a.id),
      teams.get(a.id),
      parts.get(a.id),
      vendors.get(a.id),
      customers.get(a.id),
      down.get(a.id) ?? 0,
    ]),
  };
}

async function locationSheet(companyId: number): Promise<Sheet> {
  const rows = await db.select().from(location).where(eq(location.companyId, companyId)).orderBy(location.id);
  const ids = rows.map((r) => r.id);
  const [parents, workers, teams, vendors, customers] = await Promise.all([
    named(location, rows.map((r) => r.parentLocationId)),
    joined(ids, tLocationUserAssociations, tLocationUserAssociations.idLocation, tLocationUserAssociations.idUser, ownUser, ownUser.email),
    joined(ids, tLocationTeamAssociations, tLocationTeamAssociations.idLocation, tLocationTeamAssociations.idTeam, team, team.name),
    joined(ids, tLocationVendorAssociations, tLocationVendorAssociations.idLocation, tLocationVendorAssociations.idVendor, vendor, vendor.companyName),
    joined(ids, tLocationCustomerAssociations, tLocationCustomerAssociations.idLocation, tLocationCustomerAssociations.idCustomer, customer, customer.name),
  ]);
  return {
    fileName: "Locations.csv",
    headers: ["ID", "Name", "Address", "Parent_Location", "Workers", "Teams_Names", "Vendors", "Customers"],
    rows: rows.map((l) => [
      l.id,
      l.name,
      l.address,
      get(parents, l.parentLocationId)?.name,
      workers.get(l.id),
      teams.get(l.id),
      vendors.get(l.id),
      customers.get(l.id),
    ]),
  };
}

async function partSheet(companyId: number): Promise<Sheet> {
  const rows = await db.select().from(part).where(eq(part.companyId, companyId)).orderBy(part.id);
  const ids = rows.map((r) => r.id);
  const [category, assignees, customers, vendors, teams] = await Promise.all([
    named(partCategory, rows.map((r) => r.categoryId)),
    joined(ids, tPartUserAssociations, tPartUserAssociations.idPart, tPartUserAssociations.idUser, ownUser, ownUser.email),
    joined(ids, tPartCustomerAssociations, tPartCustomerAssociations.idPart, tPartCustomerAssociations.idCustomer, customer, customer.name),
    joined(ids, tPartVendorAssociations, tPartVendorAssociations.idPart, tPartVendorAssociations.idVendor, vendor, vendor.companyName),
    joined(ids, tPartTeamAssociations, tPartTeamAssociations.idPart, tPartTeamAssociations.idTeam, team, team.name),
  ]);
  return {
    fileName: "Parts.csv",
    headers: ["ID", "Name", "Cost", "Category", "Non_Stock", "Barcode", "Description", "Quantity", "Additional_Information", "Area", "Minimum_Quantity", "Assigned_To_Emails", "Customers", "Vendors", "Teams_Names"],
    rows: rows.map((p) => [
      p.id,
      p.name,
      double(p.cost),
      get(category, p.categoryId)?.name,
      yesNo(p.nonStock),
      p.barcode,
      p.description,
      double(p.quantity),
      p.additionalInfos,
      p.area,
      double(p.minQuantity),
      assignees.get(p.id),
      customers.get(p.id),
      vendors.get(p.id),
      teams.get(p.id),
    ]),
  };
}

async function meterSheet(companyId: number): Promise<Sheet> {
  const rows = await db.select().from(meter).where(eq(meter.companyId, companyId)).orderBy(meter.id);
  const [category, assets, place, people] = await Promise.all([
    named(meterCategory, rows.map((r) => r.meterCategoryId)),
    named(asset, rows.map((r) => r.assetId)),
    named(location, rows.map((r) => r.locationId)),
    joined(rows.map((r) => r.id), tMeterUserAssociations, tMeterUserAssociations.idMeter, tMeterUserAssociations.idUser, ownUser, ownUser.email),
  ]);
  return {
    fileName: "Meters.csv",
    headers: ["ID", "Name", "Unit", "Update_Frequency", "Category", "Asset_Name", "Location_Name", "Assigned_To_Emails"],
    rows: rows.map((m) => [
      m.id,
      m.name,
      m.unit,
      m.updateFrequency,
      get(category, m.meterCategoryId)?.name,
      get(assets, m.assetId)?.name,
      get(place, m.locationId)?.name,
      people.get(m.id),
    ]),
  };
}

async function preventiveMaintenanceSheet(companyId: number): Promise<Sheet> {
  const rows = await db
    .select()
    .from(preventiveMaintenance)
    .where(eq(preventiveMaintenance.companyId, companyId))
    .orderBy(preventiveMaintenance.id);
  const [schedules, category, place, teams, people, assets] = await Promise.all([
    lookup<typeof schedule.$inferSelect>(schedule, rows.map((r) => r.scheduleId)),
    named(workOrderCategory, rows.map((r) => r.categoryId)),
    named(location, rows.map((r) => r.locationId)),
    named(team, rows.map((r) => r.teamId)),
    users(rows.map((r) => r.primaryUserId)),
    named(asset, rows.map((r) => r.assetId)),
  ]);
  return {
    fileName: "Preventive Maintenances.csv",
    headers: ["ID", "Title", "Starts_On", "Priority", "Description", "Estimated_Duration", "Requires_Signature", "Category", "Location_Name", "Team_Name", "Primary_User_Email", "Asset_Name", "Frequency", "Recurrence_Type"],
    rows: rows.map((pm) => {
      const plan = get(schedules, pm.scheduleId);
      return [
        pm.id,
        pm.title,
        stamp(plan?.startsOn),
        enumWord(Priority, pm.priority),
        pm.description,
        double(pm.estimatedDuration),
        yesNo(pm.requiredSignature),
        get(category, pm.categoryId)?.name,
        get(place, pm.locationId)?.name,
        get(teams, pm.teamId)?.name,
        get(people, pm.primaryUserId)?.email,
        get(assets, pm.assetId)?.name,
        plan?.frequency,
        plan ? word(plan.recurrenceType) : null,
      ];
    }),
  };
}

async function partTransactionSheet(companyId: number): Promise<Sheet> {
  const rows = await db
    .select({ tx: partTransaction, partName: part.name, price: part.cost, workOrderTitle: workOrder.title })
    .from(partTransaction)
    .innerJoin(part, eq(part.id, partTransaction.partId))
    .leftJoin(workOrder, eq(workOrder.id, partTransaction.workOrderId))
    .where(eq(partTransaction.companyId, companyId))
    .orderBy(partTransaction.id);
  return {
    fileName: "Part Transactions.csv",
    headers: ["ID", "Part_ID", "Part", "Quantity", "Cost", "Work_Order_ID", "Work_Order_Title", "Description", "Created_At"],
    rows: rows.map(({ tx, partName, price, workOrderTitle }) => [
      tx.id,
      tx.partId,
      partName,
      double(-tx.quantity),
      double(-(price * tx.quantity)),
      tx.workOrderId,
      workOrderTitle,
      tx.description,
      stamp(tx.createdAt),
    ]),
  };
}

async function costsAndTimesSheet(companyId: number): Promise<Sheet> {
  const inCompany: SQL = eq(workOrder.companyId, companyId);
  const orders = await db
    .select({ id: workOrder.id, title: workOrder.title })
    .from(workOrder)
    .where(inCompany)
    .orderBy(workOrder.id);
  const own = db.select({ id: workOrder.id }).from(workOrder).where(inCompany);
  const [costs, labors] = await Promise.all([
    db.select().from(additionalCost).where(inArray(additionalCost.workOrderId, own)).orderBy(additionalCost.id),
    db.select().from(labor).where(inArray(labor.workOrderId, own)).orderBy(labor.id),
  ]);
  const [people, costCategories, timeCategories] = await Promise.all([
    users([...costs, ...labors].flatMap((r) => [r.assignedToId, r.createdBy])),
    named(costCategory, costs.map((c) => c.categoryId)),
    named(timeCategory, labors.map((l) => l.timeCategoryId)),
  ]);
  const costsOf = groupBy(costs, (c) => c.workOrderId);
  const laborsOf = groupBy(labors, (l) => l.workOrderId);
  const rows: Cell[][] = [];
  for (const order of orders) {
    for (const c of costsOf.get(order.id) ?? []) {
      const assignee = get(people, c.assignedToId);
      rows.push([c.id, order.title, order.id, assignee?.email, get(people, c.createdBy)?.email, stamp(c.createdAt), "Cost", double(c.cost), get(costCategories, c.categoryId)?.name, null, c.description, null, assignee?.rate]);
    }
    for (const l of laborsOf.get(order.id) ?? []) {
      const hours = l.duration / 3600;
      rows.push([l.id, order.title, order.id, get(people, l.assignedToId)?.email, get(people, l.createdBy)?.email, stamp(l.createdAt), "Time", double(l.hourlyRate * hours), null, get(timeCategories, l.timeCategoryId)?.name, null, double(hours), l.hourlyRate]);
    }
  }
  return {
    fileName: "Costs and Times.csv",
    headers: ["ID", "Work_Order_Title", "Work_Order_ID", "User", "Creator", "Created_At", "Type", "Cost", "Cost_Category", "Time_Category", "Description", "Time_Hours", "Hourly_Rate"],
    rows,
  };
}

const SHEETS: Record<ExportEntity, (companyId: number) => Promise<Sheet>> = {
  "work-orders": workOrderSheet,
  assets: assetSheet,
  locations: locationSheet,
  parts: partSheet,
  meters: meterSheet,
  "preventive-maintenances": preventiveMaintenanceSheet,
  "part-transactions": partTransactionSheet,
  "costs-times": costsAndTimesSheet,
};

/** The CSV of one entity for the actor's company: BOM, their separator, formulas neutralised. */
export async function exportCsv(entity: ExportEntity): Promise<{ fileName: string; content: string }> {
  const { fileName, headers, rows } = await SHEETS[entity](actor().companyId);
  const csv = Papa.unparse([headers.map(word), ...rows], {
    delimiter: actor().preferences.csvSeparator?.charAt(0) || ",",
    escapeFormulae: FORMULA_CELL,
  });
  return { fileName, content: `\uFEFF${csv}\r\n` };
}
