/** Assets: show DTOs, lookups and writes (Java AssetService + AssetMapper). */
import { and, asc, eq, inArray, isNull, or, type SQL } from "drizzle-orm";
import { z } from "zod";
import {
  asset,
  assetCategory,
  customer,
  db,
  deprecation,
  file,
  location,
  ownUser,
  part,
  tAssetCustomerAssociations,
  tAssetFileAssociations,
  tAssetPartAssociations,
  tAssetTeamAssociations,
  tAssetUserAssociations,
  tAssetVendorAssociations,
  team,
  tTeamUserAssociations,
  vendor,
  type Tx,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { assetMini, auditFields, byIds, fileMini, fileThumbnail, locationMini, named, type AssetRow } from "../lib/dto.ts";
import { AssetStatus } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { assertAttachable, assertPickable, assertRefs, findOwned, inCompany } from "../lib/tenant.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { zBool, zCustomValues, zDate, zLong, zNumber, zRef, zRefs, zShort } from "./asset-schemas.ts";
import { isReallyDown, statusOf, stopDownTimeIn, triggerDownTimeIn, type Effect } from "./asset-status.ts";
import { customFieldValuesByOwner, setCustomFieldValues } from "./custom-fields.ts";
import { linked, pick, setLinks, teamMinis, teamUsers, userMinis, type Link } from "./links.ts";
import { cleanText } from "./sanitize.ts";
import { refuseCycle } from "./hierarchy.ts";
import { lockUnusedAsset } from "./history.ts";

export const assetLinks = {
  assignedTo: { table: tAssetUserAssociations, owner: "idAsset", ref: "idUser" },
  teams: { table: tAssetTeamAssociations, owner: "idAsset", ref: "idTeam" },
  vendors: { table: tAssetVendorAssociations, owner: "idAsset", ref: "idVendor" },
  customers: { table: tAssetCustomerAssociations, owner: "idAsset", ref: "idCustomer" },
  parts: { table: tAssetPartAssociations, owner: "idAsset", ref: "idPart" },
  files: { table: tAssetFileAssociations, owner: "idAsset", ref: "idFile" },
} satisfies Record<string, Link>;

/** `AssetShowDTO` for many rows at once. */
export async function assetShows(rows: AssetRow[]) {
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
      ? db.selectDistinct({ id: asset.parentAssetId }).from(asset).where(inArray(asset.parentAssetId, ids))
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
      vendors: pick(vendors, vendorIds.get(row.id)).map((v) => ({ id: v.id, companyName: v.companyName })),
      customers: pick(customers, customerIds.get(row.id)).map((c) => ({ id: c.id, name: c.name })),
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
      parts: pick(parts, partIds.get(row.id)).map((p) => ({
        id: p.id,
        name: p.name,
        description: p.description,
        cost: p.cost,
        unit: p.unit,
        nonStock: p.nonStock,
      })),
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

async function isAssigned(row: AssetRow): Promise<boolean> {
  return (await assetUserIds([row])).get(row.id)!.includes(actor().id);
}

export async function canViewAsset(row: AssetRow): Promise<boolean> {
  if (!can("view", "ASSETS")) return false;
  return can("viewOther", "ASSETS") || row.createdBy === actor().id || isAssigned(row);
}

export async function canEditAsset(row: AssetRow): Promise<boolean> {
  return can("editOther", "ASSETS") || row.createdBy === actor().id || isAssigned(row);
}

/** For a status given along with another record, such as a new work order. */
export async function assertCanEditAsset(id: number): Promise<void> {
  if (!(await canEditAsset(await findOwned(asset, id)))) throw forbidden();
}

export async function viewableAsset(id: number): Promise<AssetRow> {
  const row = await findOwned(asset, id);
  if (!(await canViewAsset(row))) throw forbidden();
  return row;
}

export async function findByCode(column: "nfcId" | "barCode", value: string): Promise<AssetRow | undefined> {
  const [row] = await db
    .select()
    .from(asset)
    .where(and(eq(asset[column], value), inCompany(asset)));
  return row;
}

/** `canViewAsset` for lists: own, primary user, assigned user, or a member of an assigned team. */
export function visibleAssets(): SQL | undefined {
  if (!can("view", "ASSETS")) throw forbidden();
  if (can("viewOther", "ASSETS")) return undefined;
  const me = actor().id;
  return or(
    eq(asset.createdBy, me),
    eq(asset.primaryUserId, me),
    inArray(asset.id, db.select({ id: tAssetUserAssociations.idAsset }).from(tAssetUserAssociations).where(eq(tAssetUserAssociations.idUser, me))),
    inArray(
      asset.id,
      db
        .select({ id: tAssetTeamAssociations.idAsset })
        .from(tAssetTeamAssociations)
        .where(inArray(tAssetTeamAssociations.idTeam, db.select({ id: tTeamUserAssociations.idTeam }).from(tTeamUserAssociations).where(eq(tTeamUserAssociations.idUser, me)))),
    ),
  );
}

/** Roots when `id` is 0, else the children of an asset the actor can reach. */
export async function childrenScope(id: number): Promise<SQL> {
  const visible = visibleAssets();
  if (id === 0) return and(inCompany(asset), isNull(asset.parentAssetId), visible)!;
  const parent = await findOwned(asset, id);
  return and(eq(asset.parentAssetId, id), eq(asset.companyId, parent.companyId), visible)!;
}

export const listAssets = (where: SQL) => db.select().from(asset).where(where).orderBy(asc(asset.id));

const assetBody = z.object({
  archived: zBool,
  image: zRef,
  location: zRef,
  parentAsset: zRef,
  area: zShort,
  barCode: zShort,
  nfcId: zShort,
  category: zRef,
  name: z.string().min(1).max(255),
  primaryUser: zRef,
  deprecation: zRef,
  warrantyExpirationDate: zDate,
  additionalInfos: zLong,
  serialNumber: zShort,
  assignedTo: zRefs,
  customers: zRefs,
  vendors: zRefs,
  teams: zRefs,
  files: zRefs,
  parts: zRefs,
  status: z.enum(AssetStatus).nullish(),
  acquisitionCost: zNumber,
  power: zShort,
  manufacturer: zShort,
  model: zShort,
  description: zLong,
  inServiceDate: zDate,
  customFields: zCustomValues,
  customId: zShort,
  demo: zBool,
});
export const assetInput = assetBody;
export type AssetInput = z.infer<typeof assetBody>;

async function checkRefs(input: AssetInput, current?: AssetRow): Promise<void> {
  await assertRefs(file, "image", input.image);
  await assertRefs(file, "files", input.files);
  await assertRefs(location, "location", input.location);
  await assertRefs(asset, "parentAsset", input.parentAsset);
  await assertRefs(ownUser, "primaryUser", input.primaryUser);
  await assertRefs(ownUser, "assignedTo", input.assignedTo);
  await assertRefs(team, "teams", input.teams);
  await assertRefs(vendor, "vendors", input.vendors);
  await assertRefs(customer, "customers", input.customers);
  const held = async (link: Link) => (current ? (await linked(link, [current.id])).get(current.id) : undefined);
  await assertAttachable([input.image, ...input.files], [current?.imageId, ...((await held(assetLinks.files)) ?? [])]);
  await assertPickable(vendor, input.vendors, await held(assetLinks.vendors));
  await assertPickable(customer, input.customers, await held(assetLinks.customers));
  await assertRefs(part, "parts", input.parts);
  await assertRefs(deprecation, "deprecation", input.deprecation);
  if (input.category != null) {
    const [found] = await db
      .select({ id: assetCategory.id })
      .from(assetCategory)
      .where(
        and(eq(assetCategory.id, input.category), eq(assetCategory.companySettingsId, actor().companySettings.id)),
      );
    if (!found) throw badRequest("errors.invalidReference", { field: "category" });
  }
}

/** Columns both create and patch write. PATCH overwrites every one, as the Java mapper did. */
function columns(input: AssetInput) {
  return {
    archived: input.archived,
    imageId: input.image,
    locationId: input.location,
    parentAssetId: input.parentAsset,
    area: cleanText(input.area),
    barCode: input.barCode,
    nfcId: input.nfcId,
    categoryId: input.category,
    name: cleanText(input.name),
    primaryUserId: input.primaryUser,
    deprecationId: input.deprecation,
    warrantyExpirationDate: input.warrantyExpirationDate,
    additionalInfos: cleanText(input.additionalInfos),
    serialNumber: cleanText(input.serialNumber),
    acquisitionCost: input.acquisitionCost,
    power: cleanText(input.power),
    manufacturer: cleanText(input.manufacturer),
    model: cleanText(input.model),
    description: cleanText(input.description),
    inServiceDate: input.inServiceDate,
  };
}

async function saveRelations(id: number, input: AssetInput, tx: Tx): Promise<void> {
  await setLinks(assetLinks.assignedTo, id, input.assignedTo, tx);
  await setLinks(assetLinks.teams, id, input.teams, tx);
  await setLinks(assetLinks.vendors, id, input.vendors, tx);
  await setLinks(assetLinks.customers, id, input.customers, tx);
  await setLinks(assetLinks.parts, id, input.parts, tx);
  await setLinks(assetLinks.files, id, input.files, tx);
  if (input.customFields.length) await setCustomFieldValues("ASSET", "assetId", id, input.customFields, tx);
}

async function notifyAssigned(userIds: number[], row: AssetRow): Promise<void> {
  if (!userIds.length) return;
  await notify({
    userIds,
    type: "ASSET",
    resourceId: row.id,
    messageKey: "asset_assigned",
    params: { name: row.name },
  });
}

export async function createAsset(input: AssetInput) {
  if (!can("create", "ASSETS")) throw forbidden();
  if (input.barCode != null && (await findByCode("barCode", input.barCode))) {
    throw new HttpError(406, "assets.sameBarcode");
  }
  if (input.nfcId != null && (await findByCode("nfcId", input.nfcId))) throw new HttpError(406, "assets.sameNfc");
  await checkRefs(input);
  const who = actor();

  const row = await db.transaction(async (tx) => {
    const values = columns(input);
    if (!values.barCode?.trim() && who.preferences.autoGenerateAssetBarcode) values.barCode = crypto.randomUUID();
    if (values.parentAssetId != null && values.locationId == null) {
      values.locationId = (await findOwned(asset, values.parentAssetId, tx)).locationId;
    }
    const [created] = await tx
      .insert(asset)
      .values({
        ...values,
        status: AssetStatus.indexOf(input.status ?? "OPERATIONAL"),
        customId: await nextCustomId("asset", who.companyId, tx),
        companyId: who.companyId,
        isDemo: input.demo,
        ...createdByActor(),
      })
      .returning();
    await saveRelations(created!.id, input, tx);
    return created!;
  });

  const shown = await assetShow(row);
  await emitWebhook(who.companyId, "NEW_ASSET", { assetId: row.id }, { serialize: shown });
  await notifyAssigned((await assetUserIds([row])).get(row.id)!, row);
  return shown;
}

export async function patchAsset(id: number, input: AssetInput) {
  const before = await findOwned(asset, id);
  if (!(await canEditAsset(before))) throw forbidden();
  if (!input.status) throw badRequest("assets.statusRequired");
  const status = input.status;
  const usersBefore = (await assetUserIds([before])).get(id)!;
  if (input.parentAsset === id) throw new HttpError(406, "assets.parentSameAsset");
  const sameBarcode = input.barCode == null ? undefined : await findByCode("barCode", input.barCode);
  if (sameBarcode && sameBarcode.id !== id) throw new HttpError(406, "assets.sameBarcode");
  const sameNfc = input.nfcId == null ? undefined : await findByCode("nfcId", input.nfcId);
  if (sameNfc && sameNfc.id !== id) throw new HttpError(406, "assets.sameNfc");
  await checkRefs(input, before);

  const wasDown = isReallyDown(statusOf(before.status));
  const effects: Effect[] = [];
  const row = await db.transaction(async (tx) => {
    if (wasDown && !isReallyDown(status)) await stopDownTimeIn(tx, id, effects);
    else if (!wasDown && isReallyDown(status)) await triggerDownTimeIn(tx, id, status, effects);
    const current = await findOwned(asset, id, tx);
    const [updated] = await tx
      .update(asset)
      .set({ ...columns(input), status: AssetStatus.indexOf(status), customId: input.customId, ...updatedByActor() })
      .where(eq(asset.id, id))
      .returning();
    await saveRelations(id, input, tx);
    // The downtime handlers already announced their own status change.
    if (current.status !== updated!.status) {
      effects.push({ kind: "status", asset: updated!, previous: statusOf(current.status) });
    }
    return updated!;
  }).catch(refuseCycle);

  await runEffects(effects);
  const usersAfter = (await assetUserIds([row])).get(id)!;
  await notifyAssigned(usersAfter.filter((u) => !usersBefore.includes(u)), row);
  return assetShow(row);
}

/** Webhooks and notices collected during a downtime change; run after the commit. */
export async function runEffects(effects: Effect[]): Promise<void> {
  for (const effect of effects) {
    const row = effect.asset;
    if (effect.kind === "status") {
      await emitWebhook(
        row.companyId,
        "ASSET_STATUS_CHANGE",
        {
          assetId: row.id,
          assetName: row.name,
          previousStatus: effect.previous,
          newStatus: statusOf(row.status),
        },
        { serialize: await assetShow(row) },
      );
    } else {
      const userIds = (await assetUserIds([row])).get(row.id)!;
      if (userIds.length) {
        await notify({ userIds, type: "ASSET", resourceId: row.id, messageKey: effect.key, params: { name: row.name } });
      }
    }
  }
}

/** For other areas (work order completion): ends the running downtime of an asset and its children. */
export async function stopDownTime(id: number): Promise<void> {
  const effects: Effect[] = [];
  await db.transaction((tx) => stopDownTimeIn(tx, id, effects));
  await runEffects(effects);
}

/** For other areas: marks an asset and its parents down and opens their downtimes. */
export async function triggerDownTime(id: number, status: AssetStatus): Promise<void> {
  const effects: Effect[] = [];
  await db.transaction((tx) => triggerDownTimeIn(tx, id, status, effects));
  await runEffects(effects);
}

export async function deleteAsset(id: number): Promise<void> {
  const row = await findOwned(asset, id);
  if (!can("deleteOther", "ASSETS") && row.createdBy !== actor().id) throw forbidden();
  await db.transaction(async (tx) => {
    await lockUnusedAsset(tx, id);
    await tx.delete(asset).where(eq(asset.id, id));
  });
}
