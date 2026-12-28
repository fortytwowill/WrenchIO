import { and, asc, eq, isNull, or } from "drizzle-orm";
import { db, role, type Tx } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { listName, PERMISSION_KINDS, permissionLists, type PermissionLists, writePermissions } from "../lib/role-permissions.ts";
import { forbidden } from "../lib/errors.ts";
import { enumName, PermissionEntity, RoleCode, RoleType } from "../lib/enums.ts";

type Row = typeof role.$inferSelect;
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
    ...Object.fromEntries(PERMISSION_KINDS.map((kind) => [listName(kind), lists.get(r.id)![kind]])),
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
    create: all,
    view: all,
    viewOther: all,
    editOther: all,
    deleteOther: all,
  },
  {
    code: "LIMITED_ADMIN",
    name: "Limited Administrator",
    paid: true,
    create: without("PEOPLE_AND_TEAMS", "REQUESTS"),
    view: without("SETTINGS"),
    viewOther: all,
    editOther: without("PEOPLE_AND_TEAMS"),
  },
  {
    code: "TECHNICIAN",
    name: "Technician",
    paid: true,
    create: ["WORK_ORDERS", "ASSETS", "LOCATIONS", "FILES"],
    view: ["WORK_ORDERS", "PARTS_AND_MULTIPARTS", "LOCATIONS", "ASSETS", "CATEGORIES", "PREVENTIVE_MAINTENANCES", "METERS"],
    viewOther: ["WORK_ORDERS", "PARTS_AND_MULTIPARTS", "LOCATIONS", "ASSETS"],
  },
  {
    code: "LIMITED_TECHNICIAN",
    name: "Limited Technician",
    paid: true,
    create: ["FILES"],
    view: ["WORK_ORDERS", "CATEGORIES", "PARTS_AND_MULTIPARTS", "LOCATIONS", "ASSETS", "PREVENTIVE_MAINTENANCES", "METERS"],
    viewOther: ["ASSETS", "PARTS_AND_MULTIPARTS", "LOCATIONS"],
  },
  { code: "VIEW_ONLY", name: "View Only", paid: false, view: without("SETTINGS"), viewOther: all },
  { code: "REQUESTER", name: "Requester", paid: false, create: ["REQUESTS", "FILES"], view: ["REQUESTS", "CATEGORIES"] },
];

/** A list the role does not mention is empty. */
const listsOf = (wanted: DefaultRole) => Object.fromEntries(PERMISSION_KINDS.map((kind) => [kind, wanted[kind] ?? []]));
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
        await writePermissions(tx, made!.id, listsOf(wanted));
      } else if (found.paid !== wanted.paid || PERMISSION_KINDS.some((kind) => !sameSet(lists.get(found.id)![kind], wanted[kind]))) {
        await tx.update(role).set({ paid: wanted.paid }).where(eq(role.id, found.id));
        await writePermissions(tx, found.id, listsOf(wanted));
      }
    }
  });
}

type Holds = (kind: (typeof PERMISSION_KINDS)[number], permission: PermissionEntity) => boolean;

/** Whether someone with these rights can do everything the role `roleId` can. */
async function covers(code: string | null, has: Holds, roleId: number): Promise<boolean> {
  const [wanted] = await db.select({ code: role.code }).from(role).where(eq(role.id, roleId));
  // Its code alone lets a limited administrator decide on requests; anyone else needs to view the settings for that.
  if (enumName(RoleCode, wanted?.code ?? null) === "LIMITED_ADMIN" && code !== "LIMITED_ADMIN" && !has("view", "SETTINGS")) return false;
  const lists = (await permissionLists([roleId])).get(roleId)!;
  return PERMISSION_KINDS.every((kind) => lists[kind].every((permission) => has(kind, permission)));
}

/** Nobody may hand out, or take over, a role that can do more than their own. */
export async function assertRoleWithinReach(roleId: number): Promise<void> {
  const who = actor();
  if (who.isSuperAdmin || who.role.code === "ADMIN") return;
  if (!(await covers(who.role.code, (kind, permission) => who.role[kind].has(permission), roleId))) throw forbidden();
}

/** Whether whoever holds `holder` may invite people into the role `roleId`: the rules of `POST /users/invite`, for a sender who is not here. */
export async function mayInviteInto(holder: Pick<Row, "id" | "code" | "roleType">, roleId: number): Promise<boolean> {
  if (holder.roleType === RoleType.indexOf("ROLE_SUPER_ADMIN") || holder.code === RoleCode.indexOf("ADMIN")) return true;
  const held = (await permissionLists([holder.id])).get(holder.id)!;
  return held.create.includes("PEOPLE_AND_TEAMS") && covers(enumName(RoleCode, holder.code), (kind, permission) => held[kind].includes(permission), roleId);
}
