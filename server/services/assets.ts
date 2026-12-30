/** Assets: who may see them, lookups and writes (Java AssetService + AssetMapper). */
import { and, asc, eq, inArray, isNull, or, sql, type SQL } from "drizzle-orm";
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
  tAssetTeamAssociations,
  tAssetUserAssociations,
  team,
  tTeamUserAssociations,
  vendor,
  type Tx,
} from "../db/index.ts";
import { companyLock, lockTreeToDelete } from "./hierarchy.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { type AssetRow } from "../lib/dto.ts";
import { AssetStatus } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError } from "../lib/errors.ts";
import { notify } from "../lib/notifications.ts";
import { can } from "../lib/permissions.ts";
import { nextCustomId } from "../lib/sequence.ts";
import { assertAttachable, assertPickable, assertRefs, findOwned, inCompany, assertSettingsRefs } from "../lib/tenant.ts";
import { emitWebhook } from "../lib/webhooks.ts";
import { changeStatusIn, stopDownTimeIn } from "./asset-status.ts";
import { setCustomFieldValues } from "./custom-fields.ts";
import { linked, setLinks, type Link } from "./links.ts";
import { cleanText } from "./sanitize.ts";
import { refuseCycle } from "./hierarchy.ts";
import { assertUnusedAssets } from "./history.ts";
import { zBool, zRef, zShort, zDate, zLong, zRefs, zNumber, zCustomValues, zName, complete } from "../lib/inputs.ts";
import { assetUserIds, assetLinks, assetShow, assetShows } from "./asset-dto.ts";
import { readableParts } from "./parts.ts";
import { type AfterCommit, afterCommit } from "../lib/after-commit.ts";

/** Sub-assets the actor may view: only these set `hasChildren`. Platform administrators see all. */
function visibleChildAssets(): SQL | undefined {
  if (actor().role.type !== "ROLE_CLIENT") return undefined;
  return can("view", "ASSETS") ? visibleAssets() : sql`false`;
}

/** Assets as the actor may read them. Webhooks get `assetShow`, the same for everyone. */
export async function assetReplies(rows: AssetRow[]) {
  const shown = await assetShows(rows, visibleChildAssets());
  const parts = await readableParts([...new Map(shown.flatMap((a) => a.parts).map((p) => [p.id, p])).values()]);
  const byId = new Map(parts.map((p) => [p.id, p]));
  return shown.map((a) => ({ ...a, parts: a.parts.map((p) => byId.get(p.id)!) }));
}

export const assetReply = async (row: AssetRow) => (await assetReplies([row]))[0]!;

async function isAssigned(row: AssetRow): Promise<boolean> {
  return (await assetUserIds([row])).get(row.id)!.includes(actor().id);
}

export async function canViewAsset(row: AssetRow): Promise<boolean> {
  if (!can("view", "ASSETS")) return false;
  return can("viewOther", "ASSETS") || row.createdBy === actor().id || isAssigned(row);
}

export async function canEditAsset(row: AssetRow): Promise<boolean> {
  if (can("editOther", "ASSETS")) return true;
  return can("view", "ASSETS") && (row.createdBy === actor().id || isAssigned(row));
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

export const assetInput = z.object({
  archived: zBool,
  image: zRef,
  location: zRef,
  parentAsset: zRef,
  area: zShort,
  barCode: zShort,
  nfcId: zShort,
  category: zRef,
  name: zName,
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
export type AssetInput = z.infer<typeof assetInput>;

async function checkRefs(input: Partial<AssetInput>, current?: AssetRow): Promise<void> {
  await assertRefs(file, "image", input.image);
  await assertRefs(file, "files", input.files ?? []);
  await assertRefs(location, "location", input.location);
  await assertRefs(asset, "parentAsset", input.parentAsset);
  await assertRefs(ownUser, "primaryUser", input.primaryUser);
  await assertRefs(ownUser, "assignedTo", input.assignedTo ?? []);
  await assertRefs(team, "teams", input.teams ?? []);
  await assertRefs(vendor, "vendors", input.vendors ?? []);
  await assertRefs(customer, "customers", input.customers ?? []);
  const held = async (link: Link) => (current ? (await linked(link, [current.id])).get(current.id) : undefined);
  await assertAttachable([input.image, ...(input.files ?? [])], [current?.imageId, ...((await held(assetLinks.files)) ?? [])]);
  await assertPickable(vendor, input.vendors ?? [], await held(assetLinks.vendors));
  await assertPickable(customer, input.customers ?? [], await held(assetLinks.customers));
  await assertRefs(part, "parts", input.parts ?? []);
  await assertRefs(deprecation, "deprecation", input.deprecation);
  await assertSettingsRefs(assetCategory, "category", input.category);
}

/** Columns both create and patch write; what the input leaves out is undefined and stays as it is. */
function columns(input: Partial<AssetInput>) {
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

async function saveRelations(id: number, input: Partial<AssetInput>, tx: Tx): Promise<void> {
  await setLinks(assetLinks.assignedTo, id, input.assignedTo, tx);
  await setLinks(assetLinks.teams, id, input.teams, tx);
  await setLinks(assetLinks.vendors, id, input.vendors, tx);
  await setLinks(assetLinks.customers, id, input.customers, tx);
  await setLinks(assetLinks.parts, id, input.parts, tx);
  await setLinks(assetLinks.files, id, input.files, tx);
  await setCustomFieldValues("ASSET", "assetId", id, input.customFields, tx);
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
        ...complete(values),
        status: AssetStatus.indexOf(input.status ?? "OPERATIONAL"),
        customId: await nextCustomId("asset", who.companyId, tx),
        companyId: who.companyId,
        isDemo: input.demo ?? false,
        ...createdByActor(),
      })
      .returning();
    await saveRelations(created!.id, input, tx);
    return created!;
  });

  const shown = await assetShow(row);
  await emitWebhook(who.companyId, "NEW_ASSET", { assetId: row.id }, { serialize: shown });
  await notifyAssigned((await assetUserIds([row])).get(row.id)!, row);
  return assetReply(row);
}

export async function patchAsset(id: number, input: Partial<AssetInput>) {
  const before = await findOwned(asset, id);
  if (!(await canEditAsset(before))) throw forbidden();
  if (input.status === null) throw badRequest("assets.statusRequired");
  const status = input.status;
  const usersBefore = (await assetUserIds([before])).get(id)!;
  if (input.parentAsset === id) throw new HttpError(406, "assets.parentSameAsset");
  const sameBarcode = input.barCode == null ? undefined : await findByCode("barCode", input.barCode);
  if (sameBarcode && sameBarcode.id !== id) throw new HttpError(406, "assets.sameBarcode");
  const sameNfc = input.nfcId == null ? undefined : await findByCode("nfcId", input.nfcId);
  if (sameNfc && sameNfc.id !== id) throw new HttpError(406, "assets.sameNfc");
  await checkRefs(input, before);

  const effects: AfterCommit[] = [];
  const row = await db.transaction(async (tx) => {
    await companyLock(tx, before.companyId);
    if (status) await changeStatusIn(tx, id, status, effects);
    const [updated] = await tx
      .update(asset)
      .set({ ...columns(input), customId: input.customId, ...updatedByActor() })
      .where(eq(asset.id, id))
      .returning();
    await saveRelations(id, input, tx);
    return updated!;
  }).catch(refuseCycle);

  await afterCommit(effects);
  const usersAfter = (await assetUserIds([row])).get(id)!;
  await notifyAssigned(usersAfter.filter((u) => !usersBefore.includes(u)), row);
  return assetReply(row);
}

/** For other areas (work order completion): ends the running downtime of an asset and its children. */
export async function stopDownTime(id: number): Promise<void> {
  const effects: AfterCommit[] = [];
  await db.transaction((tx) => stopDownTimeIn(tx, id, effects));
  await afterCommit(effects);
}

export async function deleteAsset(id: number): Promise<void> {
  await findOwned(asset, id);
  await db.transaction(async (tx) => {
    await assertUnusedAssets(tx, await lockTreeToDelete(tx, "ASSETS", id));
    await tx.delete(asset).where(eq(asset.id, id));
  });
}
