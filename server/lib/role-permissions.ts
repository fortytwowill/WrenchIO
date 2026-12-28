/** The five permission lists of a role, each in a table of its own. */
import { eq, getTableColumns, inArray } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import {
  db,
  roleCreatePermissions,
  roleDeleteOtherPermissions,
  roleEditOtherPermissions,
  roleViewOtherPermissions,
  roleViewPermissions,
  type Tx,
} from "../db/index.ts";
import { PermissionEntity } from "./enums.ts";

const TABLES = {
  create: roleCreatePermissions,
  view: roleViewPermissions,
  viewOther: roleViewOtherPermissions,
  editOther: roleEditOtherPermissions,
  deleteOther: roleDeleteOtherPermissions,
};
export type PermissionKind = keyof typeof TABLES;
export const PERMISSION_KINDS = Object.keys(TABLES) as PermissionKind[];
export type PermissionLists = Record<PermissionKind, PermissionEntity[]>;

/** The list's name in the API, and its column. */
export const listName = <K extends PermissionKind>(kind: K) => `${kind}Permissions` as const;
const tableOf = (kind: PermissionKind) => TABLES[kind] as PgTable & { roleId: PgColumn };

export async function permissionLists(roleIds: number[]): Promise<Map<number, PermissionLists>> {
  const lists = new Map(roleIds.map((id) => [id, { create: [], view: [], viewOther: [], editOther: [], deleteOther: [] } as PermissionLists]));
  if (!roleIds.length) return lists;
  await Promise.all(
    PERMISSION_KINDS.map(async (kind) => {
      const table = tableOf(kind);
      const rows = await db
        .select({ roleId: table.roleId, value: getTableColumns(table)[listName(kind)]! })
        .from(table)
        .where(inArray(table.roleId, roleIds));
      for (const row of rows) if (row.value !== null) lists.get(row.roleId as number)![kind].push(PermissionEntity[row.value as number]!);
    }),
  );
  return lists;
}

/** Replaces the lists given; the others stay. */
export async function writePermissions(tx: Tx, roleId: number, lists: Partial<PermissionLists>): Promise<void> {
  for (const kind of PERMISSION_KINDS) {
    const wanted = lists[kind];
    if (!wanted) continue;
    const table = tableOf(kind);
    await tx.delete(table).where(eq(table.roleId, roleId));
    const values = [...new Set(wanted)].map((entity) => ({ roleId, [listName(kind)]: PermissionEntity.indexOf(entity) }));
    if (values.length) await tx.insert(table).values(values);
  }
}
