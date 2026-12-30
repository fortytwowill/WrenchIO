/** What assets show, and the people on them. */
import { AssetStatus } from "../lib/enums.ts";
import { and, inArray, type SQL } from "drizzle-orm";
import {
  asset,
  assetCategory,
  customer,
  db,
  deprecation,
  file,
  location,
  part,
  tAssetCustomerAssociations,
  tAssetFileAssociations,
  tAssetPartAssociations,
  tAssetTeamAssociations,
  tAssetUserAssociations,
  tAssetVendorAssociations,
  type Tx,
  vendor,
} from "../db/index.ts";
import { assetMini, type AssetRow, auditFields, byIds, customerMini, fileMini, fileThumbnail, locationMini, named, partMini, userMinis, vendorMini } from "../lib/dto.ts";
import { customFieldValuesByOwner } from "./custom-fields.ts";
import { linked, type Link, pick, teamMinis, teamUsers } from "./links.ts";

export const statusOf = (value: number | null): AssetStatus => AssetStatus[value ?? 0]!;

export const assetLinks = {
  assignedTo: { table: tAssetUserAssociations, owner: "idAsset", ref: "idUser" },
  teams: { table: tAssetTeamAssociations, owner: "idAsset", ref: "idTeam" },
  vendors: { table: tAssetVendorAssociations, owner: "idAsset", ref: "idVendor" },
  customers: { table: tAssetCustomerAssociations, owner: "idAsset", ref: "idCustomer" },
  parts: { table: tAssetPartAssociations, owner: "idAsset", ref: "idPart" },
  files: { table: tAssetFileAssociations, owner: "idAsset", ref: "idFile" },
} satisfies Record<string, Link>;

/** `AssetShowDTO` for many rows at once. `childFilter` limits which sub-assets set `hasChildren`. */
export async function assetShows(rows: AssetRow[], childFilter?: SQL) {
  const ids = rows.map((r) => r.id);
  const [assigned, teamIds, vendorIds, customerIds, partIds, fileIds, custom, children] = await Promise.all([
    linked(assetLinks.assignedTo, ids),
    linked(assetLinks.teams, ids),
    linked(assetLinks.vendors, ids),
    linked(assetLinks.customers, ids),
    linked(assetLinks.parts, ids),
    linked(assetLinks.files, ids),
    customFieldValuesByOwner("assetId", ids),
    ids.length
      ? db.selectDistinct({ id: asset.parentAssetId }).from(asset).where(and(inArray(asset.parentAssetId, ids), childFilter))
      : [],
  ]);
  const all = (map: Map<number, number[]>) => [...map.values()].flat();
  const [users, teams, vendors, customers, parts, files, locations, parents, categories, deprecations] =
    await Promise.all([
      userMinis([...all(assigned), ...rows.map((r) => r.primaryUserId)]),
      teamMinis(all(teamIds)),
      byIds(vendor, all(vendorIds)),
      byIds(customer, all(customerIds)),
      byIds(part, all(partIds)),
      byIds(file, [...all(fileIds), ...rows.map((r) => r.imageId)]),
      byIds(location, rows.map((r) => r.locationId)),
      byIds(asset, rows.map((r) => r.parentAssetId)),
      byIds(assetCategory, rows.map((r) => r.categoryId)),
      byIds(deprecation, rows.map((r) => r.deprecationId)),
    ]);
  const withChildren = new Set(children.map((c) => c.id));

  return rows.map((row) => {
    const dep = deprecations.get(row.deprecationId ?? 0);
    return {
      ...auditFields(row),
      archived: row.archived,
      hasChildren: withChildren.has(row.id),
      description: row.description,
      image: fileThumbnail(files.get(row.imageId ?? 0)),
      location: locationMini(locations.get(row.locationId ?? 0)),
      parentAsset: assetMini(parents.get(row.parentAssetId ?? 0)),
      area: row.area,
      barCode: row.barCode,
      nfcId: row.nfcId,
      category: named(categories.get(row.categoryId ?? 0)),
      name: row.name,
      primaryUser: users.get(row.primaryUserId ?? 0) ?? null,
      assignedTo: pick(users, assigned.get(row.id)),
      teams: pick(teams, teamIds.get(row.id)),
      vendors: pick(vendors, vendorIds.get(row.id)).map(vendorMini),
      customers: pick(customers, customerIds.get(row.id)).map(customerMini),
      deprecation: dep
        ? {
            ...auditFields(dep),
            purchasePrice: dep.purchasePrice,
            purchaseDate: dep.purchaseDate,
            residualValue: dep.residualValue,
            usefulLIfe: dep.usefullife,
            rate: dep.rate,
            currentValue: dep.currentValue,
          }
        : null,
      warrantyExpirationDate: row.warrantyExpirationDate,
      inServiceDate: row.inServiceDate,
      additionalInfos: row.additionalInfos,
      serialNumber: row.serialNumber,
      model: row.model,
      status: statusOf(row.status),
      acquisitionCost: row.acquisitionCost,
      files: pick(files, fileIds.get(row.id)).map((f) => fileMini(f)!),
      parts: pick(parts, partIds.get(row.id)).map(partMini),
      power: row.power,
      manufacturer: row.manufacturer,
      customId: row.customId,
      customFieldValues: custom.get(row.id) ?? [],
    };
  });
}

export const assetShow = async (row: AssetRow) => (await assetShows([row]))[0]!;

/** Primary user, team members and assignees of each asset (Java `Asset.getUsers`). */
export async function assetUserIds(rows: AssetRow[], tx: Tx | typeof db = db): Promise<Map<number, number[]>> {
  const ids = rows.map((r) => r.id);
  const [assigned, teamIds] = await Promise.all([
    linked(assetLinks.assignedTo, ids, tx),
    linked(assetLinks.teams, ids, tx),
  ]);
  const members = await linked(teamUsers, [...teamIds.values()].flat(), tx);
  return new Map(
    rows.map((row) => [
      row.id,
      [
        ...new Set([
          ...(row.primaryUserId ? [row.primaryUserId] : []),
          ...(teamIds.get(row.id) ?? []).flatMap((t) => members.get(t) ?? []),
          ...(assigned.get(row.id) ?? []),
        ]),
      ],
    ]),
  );
}
