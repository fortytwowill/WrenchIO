/** Meters: show DTOs, access rule and writes (Java MeterService + MeterMapper). */
import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
  asset,
  db,
  file,
  location,
  meter,
  meterCategory,
  ownUser,
  reading,
  tMeterUserAssociations,
  type Tx,
} from "../db/index.ts";
import { createdByActor, updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { assetMini, auditFields, byIds, fileThumbnail, locationMini, named, userMinis } from "../lib/dto.ts";
import { badRequest, forbidden, HttpError } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { assertAttachable, assertRefs, findOwned, assertSettingsRefs } from "../lib/tenant.ts";
import { customFieldValuesByOwner, setCustomFieldValues } from "./custom-fields.ts";
import { dayOf, startOfDay } from "./days.ts";
import { lockUnreadMeter } from "./history.ts";
import { linked, pick, setLinks, type Link } from "./links.ts";
import { cleanText } from "./sanitize.ts";
import { MAX_UPDATE_FREQUENCY } from "./import-columns.ts";
import { zShort, zRef, zRefs, zCustomValues, zName, complete } from "../lib/inputs.ts";

export type MeterRow = typeof meter.$inferSelect;

export const meterUsers: Link = { table: tMeterUserAssociations, owner: "idMeter", ref: "idUser" };

export async function lastReadings(meterIds: number[], tx: Tx | typeof db = db): Promise<Map<number, Date>> {
  if (!meterIds.length) return new Map();
  const rows = await tx
    .selectDistinctOn([reading.meterId], { meterId: reading.meterId, at: reading.createdAt })
    .from(reading)
    .where(inArray(reading.meterId, meterIds))
    .orderBy(reading.meterId, desc(reading.createdAt));
  return new Map(rows.map((r) => [r.meterId, r.at]));
}

/** The first day, in the company's zone, on which a meter takes its next reading. */
export const nextReadingDay = (last: Date, frequency: number, zone: string): number => dayOf(last, zone) + frequency;

/** `MeterShowDTO` for many rows at once. */
export async function meterShows(rows: MeterRow[]) {
  const ids = rows.map((r) => r.id);
  const [userIds, last, custom] = await Promise.all([
    linked(meterUsers, ids),
    lastReadings(ids),
    customFieldValuesByOwner("meterId", ids),
  ]);
  const [users, categories, files, locations, assets] = await Promise.all([
    userMinis([...userIds.values()].flat()),
    byIds(meterCategory, rows.map((r) => r.meterCategoryId)),
    byIds(file, rows.map((r) => r.imageId)),
    byIds(location, rows.map((r) => r.locationId)),
    byIds(asset, rows.map((r) => r.assetId)),
  ]);
  const zone = actor().preferences.timeZone;

  return rows.map((row) => {
    const lastReading = last.get(row.id) ?? null;
    return {
      ...auditFields(row),
      name: row.name,
      unit: row.unit,
      updateFrequency: row.updateFrequency,
      meterCategory: named(categories.get(row.meterCategoryId ?? 0)),
      image: fileThumbnail(files.get(row.imageId ?? 0)),
      users: pick(users, userIds.get(row.id)),
      location: locationMini(locations.get(row.locationId ?? 0)),
      asset: assetMini(assets.get(row.assetId)),
      lastReading,
      nextReading: lastReading ? startOfDay(nextReadingDay(lastReading, row.updateFrequency, zone), zone) : null,
      customFieldValues: custom.get(row.id) ?? [],
    };
  });
}

export const meterShow = async (row: MeterRow) => (await meterShows([row]))[0]!;

export async function meterUserIds(id: number): Promise<number[]> {
  return (await linked(meterUsers, [id])).get(id) ?? [];
}

export async function meterViewable(row: MeterRow): Promise<boolean> {
  if (!can("view", "METERS")) return false;
  if (can("viewOther", "METERS") || row.createdBy === actor().id) return true;
  return (await meterUserIds(row.id)).includes(actor().id);
}

export async function meterEditable(row: MeterRow): Promise<boolean> {
  if (can("editOther", "METERS")) return true;
  if (!can("view", "METERS")) return false;
  if (row.createdBy === actor().id) return true;
  return (await meterUserIds(row.id)).includes(actor().id);
}

/** 404 missing, 403 not reachable or not allowed. */
export async function accessibleMeter(id: number, mode: "view" | "edit"): Promise<MeterRow> {
  const row = await findOwned(meter, id);
  const allowed = mode === "view" ? await meterViewable(row) : await meterEditable(row);
  if (!allowed) throw forbidden();
  return row;
}

export const meterPatch = z.object({
  name: zName,
  unit: zShort,
  updateFrequency: z.number().int().max(MAX_UPDATE_FREQUENCY).nullish().transform((v) => v ?? 0),
  meterCategory: zRef,
  image: zRef,
  location: zRef,
  users: zRefs,
  customFields: zCustomValues,
});
export const meterPost = meterPatch.extend({ asset: zRef });
type MeterInput = z.infer<typeof meterPatch>;

async function checkRefs(input: Partial<MeterInput>, currentImage: number | null = null): Promise<void> {
  if (input.updateFrequency !== undefined && input.updateFrequency < 1) throw new HttpError(406, "assets.frequencyTooLow");
  await assertRefs(file, "image", input.image);
  await assertAttachable([input.image], [currentImage]);
  await assertRefs(location, "location", input.location);
  await assertRefs(ownUser, "users", input.users ?? []);
  await assertSettingsRefs(meterCategory, "meterCategory", input.meterCategory);
}

const columns = (input: Partial<MeterInput>) => ({
  name: cleanText(input.name),
  unit: cleanText(input.unit),
  updateFrequency: input.updateFrequency,
  meterCategoryId: input.meterCategory,
  imageId: input.image,
  locationId: input.location,
});

async function saveRelations(id: number, input: Partial<MeterInput>, tx: Tx): Promise<void> {
  await setLinks(meterUsers, id, input.users, tx);
  await setCustomFieldValues("METER", "meterId", id, input.customFields, tx);
}

export async function createMeter(input: z.infer<typeof meterPost>) {
  if (!can("create", "METERS")) throw forbidden();
  await checkRefs(input);
  if (input.asset == null) throw badRequest("errors.invalidReference", { field: "asset" });
  const assetId = input.asset;
  await assertRefs(asset, "asset", assetId);
  const row = await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(meter)
      .values({ ...complete(columns(input)), assetId, companyId: actor().companyId, isDemo: false, ...createdByActor() })
      .returning();
    await saveRelations(created!.id, input, tx);
    return created!;
  });
  return meterShow(row);
}

export async function patchMeter(id: number, input: Partial<MeterInput>) {
  const before = await accessibleMeter(id, "edit");
  await checkRefs(input, before.imageId);
  const row = await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(meter)
      .set({ ...columns(input), ...updatedByActor() })
      .where(eq(meter.id, id))
      .returning();
    await saveRelations(id, input, tx);
    return updated!;
  });
  return meterShow(row);
}

export async function deleteMeter(id: number): Promise<void> {
  const row = await findOwned(meter, id);
  if (!can("deleteOther", "METERS") && row.createdBy !== actor().id) throw forbidden();
  await db.transaction(async (tx) => {
    await lockUnreadMeter(tx, id);
    await tx.delete(meter).where(eq(meter.id, id));
  });
}
