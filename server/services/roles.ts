import { and, asc, eq, inArray, isNull, or } from "drizzle-orm";
import {
  db,
  role,
  roleCreatePermissions,
  roleDeleteOtherPermissions,
  roleEditOtherPermissions,
  roleViewOtherPermissions,
  roleViewPermissions,
  type Tx,
} from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { forbidden } from "../lib/errors.ts";
import { enumName, PermissionEntity, RoleCode, RoleType } from "../lib/enums.ts";

type Row = typeof role.$inferSelect;
export const PERMISSION_KINDS = [
  "createPermissions",
  "viewPermissions",
  "viewOtherPermissions",
  "editOtherPermissions",
  "deleteOtherPermissions",
] as const;
export type PermissionKind = (typeof PERMISSION_KINDS)[number];
export type PermissionLists = Record<PermissionKind, PermissionEntity[]>;

const emptyLists = (): PermissionLists => ({
  createPermissions: [],
  viewPermissions: [],
  viewOtherPermissions: [],
  editOtherPermissions: [],
  deleteOtherPermissions: [],
});

async function permissionLists(roleIds: number[]): Promise<Map<number, PermissionLists>> {
  const lists = new Map(roleIds.map((id) => [id, emptyLists()]));
  const add = (kind: PermissionKind, roleId: number, value: number | null) => {
    if (value != null) lists.get(roleId)![kind].push(PermissionEntity[value]!);
  };
  const [create, view, viewOther, editOther, deleteOther] = await Promise.all([
    db.select().from(roleCreatePermissions).where(inArray(roleCreatePermissions.roleId, roleIds)),
    db.select().from(roleViewPermissions).where(inArray(roleViewPermissions.roleId, roleIds)),
    db.select().from(roleViewOtherPermissions).where(inArray(roleViewOtherPermissions.roleId, roleIds)),
    db.select().from(roleEditOtherPermissions).where(inArray(roleEditOtherPermissions.roleId, roleIds)),
    db.select().from(roleDeleteOtherPermissions).where(inArray(roleDeleteOtherPermissions.roleId, roleIds)),
  ]);
  for (const r of create) add("createPermissions", r.roleId, r.createPermissions);
  for (const r of view) add("viewPermissions", r.roleId, r.viewPermissions);
  for (const r of viewOther) add("viewOtherPermissions", r.roleId, r.viewOtherPermissions);
  for (const r of editOther) add("editOtherPermissions", r.roleId, r.editOtherPermissions);
  for (const r of deleteOther) add("deleteOtherPermissions", r.roleId, r.deleteOtherPermissions);
  return lists;
}

/** Replaces all five permission lists of a role. */
export async function writePermissions(tx: Tx, roleId: number, lists: Partial<PermissionLists>): Promise<void> {
  const values = (kind: PermissionKind) => [...new Set(lists[kind] ?? [])].map((p) => PermissionEntity.indexOf(p));
  await tx.delete(roleCreatePermissions).where(eq(roleCreatePermissions.roleId, roleId));
  await tx.delete(roleViewPermissions).where(eq(roleViewPermissions.roleId, roleId));
  await tx.delete(roleViewOtherPermissions).where(eq(roleViewOtherPermissions.roleId, roleId));
  await tx.delete(roleEditOtherPermissions).where(eq(roleEditOtherPermissions.roleId, roleId));
  await tx.delete(roleDeleteOtherPermissions).where(eq(roleDeleteOtherPermissions.roleId, roleId));
  const create = values("createPermissions").map((v) => ({ roleId, createPermissions: v }));
  if (create.length) await tx.insert(roleCreatePermissions).values(create);
  const view = values("viewPermissions").map((v) => ({ roleId, viewPermissions: v }));
  if (view.length) await tx.insert(roleViewPermissions).values(view);
  const viewOther = values("viewOtherPermissions").map((v) => ({ roleId, viewOtherPermissions: v }));
  if (viewOther.length) await tx.insert(roleViewOtherPermissions).values(viewOther);
  const editOther = values("editOtherPermissions").map((v) => ({ roleId, editOtherPermissions: v }));
  if (editOther.length) await tx.insert(roleEditOtherPermissions).values(editOther);
  const deleteOther = values("deleteOtherPermissions").map((v) => ({ roleId, deleteOtherPermissions: v }));
  if (deleteOther.length) await tx.insert(roleDeleteOtherPermissions).values(deleteOther);
}

/** The Java `Role` entity as JSON, in the order of `rows`. */
export async function roleDtos(rows: Row[]) {
  const lists = await permissionLists(rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    roleType: enumName(RoleType, r.roleType),
    code: enumName(RoleCode, r.code),
    paid: r.paid,
    name: r.name,
    description: r.description,
    externalId: r.externalId,
    ...lists.get(r.id)!,
  }));
}

/** The shared roles plus the company's own; with no company, every role. */
export function findRoles(companySettingsId: number | null): Promise<Row[]> {
  const scope = companySettingsId === null ? undefined : or(isNull(role.companySettingsId), eq(role.companySettingsId, companySettingsId));
  return db.select().from(role).where(scope).orderBy(asc(role.id));
}

export async function defaultRole(code: RoleCode, tx: Tx | typeof db = db): Promise<Row | undefined> {
  const [found] = await tx
    .select()
    .from(role)
    .where(and(isNull(role.companySettingsId), eq(role.code, RoleCode.indexOf(code))));
  return found;
}

const all: PermissionEntity[] = [...PermissionEntity];
const without = (...excluded: PermissionEntity[]) => all.filter((p) => !excluded.includes(p));

interface DefaultRole extends Partial<PermissionLists> {
  code: RoleCode;
  name: string;
  paid: boolean;
}

/** Java's Helper.getDefaultRoles(). Names are data, stored as Java stored them. */
const DEFAULT_ROLES: DefaultRole[] = [
  {
    code: "ADMIN",
    name: "Administrator",
    paid: true,
    createPermissions: all,
    viewPermissions: all,
    viewOtherPermissions: all,
    editOtherPermissions: all,
    deleteOtherPermissions: all,
  },
  {
    code: "LIMITED_ADMIN",
    name: "Limited Administrator",
    paid: true,
    createPermissions: without("PEOPLE_AND_TEAMS", "REQUESTS"),
    viewPermissions: without("SETTINGS"),
    viewOtherPermissions: all,
    editOtherPermissions: without("PEOPLE_AND_TEAMS"),
  },
  {
    code: "TECHNICIAN",
    name: "Technician",
    paid: true,
    createPermissions: ["WORK_ORDERS", "ASSETS", "LOCATIONS", "FILES"],
    viewPermissions: ["WORK_ORDERS", "PARTS_AND_MULTIPARTS", "LOCATIONS", "ASSETS", "CATEGORIES", "PREVENTIVE_MAINTENANCES", "METERS"],
    viewOtherPermissions: ["WORK_ORDERS", "PARTS_AND_MULTIPARTS", "LOCATIONS", "ASSETS"],
  },
  {
    code: "LIMITED_TECHNICIAN",
    name: "Limited Technician",
    paid: true,
    createPermissions: ["FILES"],
    viewPermissions: ["WORK_ORDERS", "CATEGORIES", "PARTS_AND_MULTIPARTS", "LOCATIONS", "ASSETS", "PREVENTIVE_MAINTENANCES", "METERS"],
    viewOtherPermissions: ["ASSETS", "PARTS_AND_MULTIPARTS", "LOCATIONS"],
  },
  { code: "VIEW_ONLY", name: "View Only", paid: false, viewPermissions: without("SETTINGS"), viewOtherPermissions: all },
  { code: "REQUESTER", name: "Requester", paid: false, createPermissions: ["REQUESTS", "FILES"], viewPermissions: ["REQUESTS", "CATEGORIES"] },
];

const sameSet = (a: PermissionEntity[], b: PermissionEntity[] = []) => a.length === b.length && b.every((p) => a.includes(p));

/** Java's updateDefaultRoles(): adds missing shared roles and brings the others up to date. */
export async function syncDefaultRoles(): Promise<void> {
  const existing = await db.select().from(role).where(isNull(role.companySettingsId));
  const lists = await permissionLists(existing.map((r) => r.id));
  await db.transaction(async (tx) => {
    for (const wanted of DEFAULT_ROLES) {
      const code = RoleCode.indexOf(wanted.code);
      const found = existing.find((r) => r.code === code);
      if (!found) {
        const [made] = await tx
          .insert(role)
          .values({ name: wanted.name, code, roleType: RoleType.indexOf("ROLE_CLIENT"), paid: wanted.paid })
          .returning({ id: role.id });
        await writePermissions(tx, made!.id, wanted);
      } else if (found.paid !== wanted.paid || PERMISSION_KINDS.some((kind) => !sameSet(lists.get(found.id)![kind], wanted[kind]))) {
        await tx.update(role).set({ paid: wanted.paid }).where(eq(role.id, found.id));
        await writePermissions(tx, found.id, wanted);
      }
    }
  });
}

/** Nobody may hand out, or take over, a role that can do more than their own. */
export async function assertRoleWithinReach(roleId: number): Promise<void> {
  const who = actor();
  if (who.isSuperAdmin || who.role.code === "ADMIN") return;
  const wanted = (await permissionLists([roleId])).get(roleId)!;
  const held = {
    createPermissions: who.role.create,
    viewPermissions: who.role.view,
    viewOtherPermissions: who.role.viewOther,
    editOtherPermissions: who.role.editOther,
    deleteOtherPermissions: who.role.deleteOther,
  };
  if (PERMISSION_KINDS.some((kind) => wanted[kind].some((permission) => !held[kind].has(permission)))) throw forbidden();
}
