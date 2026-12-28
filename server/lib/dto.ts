/**
 * Response shapes shared by several areas (the Java `*MiniDTO` classes). Areas that need the full
 * object define their own mapper next to their route.
 */
import { inArray } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { db, file, ownUser, type asset, type location, type part, type team } from "../db/index.ts";
import { enumName, FileType } from "./enums.ts";
import { signedUrl } from "./storage.ts";

export type FileRow = typeof file.$inferSelect;
export type UserRow = typeof ownUser.$inferSelect;
export type AssetRow = typeof asset.$inferSelect;
export type LocationRow = typeof location.$inferSelect;
export type TeamRow = typeof team.$inferSelect;

/** Loads rows by id in one query, keyed by id. Null and duplicate ids are ignored. */
export async function byIds<T extends PgTable & { id: PgColumn }>(
  table: T,
  ids: (number | null | undefined)[],
): Promise<Map<number, T["$inferSelect"]>> {
  const wanted = [...new Set(ids.filter((id): id is number => id != null))];
  if (!wanted.length) return new Map();
  const rows = await db
    .select()
    .from(table as PgTable & { id: PgColumn })
    .where(inArray(table.id, wanted));
  return new Map(rows.map((row) => [row.id as number, row as T["$inferSelect"]]));
}

export const auditFields = (row: {
  id: number;
  createdBy: number | null;
  updatedBy: number | null;
  createdAt: Date;
  updatedAt: Date;
}) => ({
  id: row.id,
  createdBy: row.createdBy,
  updatedBy: row.updatedBy,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

export const fileMini = (f: FileRow | null | undefined) =>
  f ? { id: f.id, name: f.name, url: signedUrl(f.path!) } : null;

export const fileThumbnail = (f: FileRow | null | undefined) => {
  if (!f) return null;
  const url = signedUrl(f.path!);
  return { id: f.id, name: f.name, url, thumbnailUrl: url };
};

export const fileShow = (f: FileRow) => ({
  ...auditFields(f),
  name: f.name,
  url: signedUrl(f.path!),
  type: enumName(FileType, f.type) ?? "OTHER",
  hidden: f.hidden ?? false,
});

export interface UserMini {
  id: number;
  firstName: string;
  lastName: string;
  phone: string | null;
  image: { id: number; name: string | null; url: string } | null;
}

export const userMini = (u: UserRow | null | undefined, image?: FileRow | null): UserMini | null =>
  u ? { id: u.id, firstName: u.firstName, lastName: u.lastName, image: fileMini(image), phone: u.phone } : null;

export const assetMini = (a: AssetRow | null | undefined) =>
  a ? { id: a.id, name: a.name, customId: a.customId, parentId: a.parentAssetId, locationId: a.locationId } : null;

export const locationMini = (l: LocationRow | null | undefined) =>
  l ? { id: l.id, name: l.name, address: l.address, customId: l.customId, parentId: l.parentLocationId } : null;

export const teamMini = (t: TeamRow | null | undefined, users: (UserMini | null)[] = []) =>
  t ? { id: t.id, name: t.name, users } : null;

export const named = <T extends { id: number; name: string | null }>(row: T | null | undefined) =>
  row ? { id: row.id, name: row.name } : null;

export const vendorMini = (v: { id: number; companyName: string | null } | null | undefined) =>
  v ? { id: v.id, companyName: v.companyName } : null;

export const customerMini = (c: { id: number; name: string | null } | null | undefined) => named(c);

export const partMini = (p: Pick<typeof part.$inferSelect, "id" | "name" | "description" | "cost" | "unit" | "nonStock">) => ({
  id: p.id,
  name: p.name,
  description: p.description,
  cost: p.cost,
  unit: p.unit,
  nonStock: p.nonStock,
});

/** A category of any kind. */
export const categoryShow = (row: Parameters<typeof auditFields>[0] & { name: string; description: string | null; isDemo: boolean }) => ({
  ...auditFields(row),
  name: row.name,
  description: row.description,
  demo: row.isDemo,
});

export async function userMinis(ids: (number | null | undefined)[]): Promise<Map<number, UserMini>> {
  const users = await byIds(ownUser, ids);
  const images = await byIds(file, [...users.values()].map((u) => u.imageId));
  return new Map([...users].map(([id, u]) => [id, userMini(u, images.get(u.imageId ?? 0))!]));
}

export function groupBy<T, K>(rows: T[], key: (row: T) => K): Map<K, T[]> {
  const groups = new Map<K, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}
