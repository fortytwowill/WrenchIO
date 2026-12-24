import { AsyncLocalStorage } from "node:async_hooks";
import { eq } from "drizzle-orm";
import {
  company,
  companySettings,
  db,
  generalPreferences,
  ownUser,
  role,
  roleCreatePermissions,
  roleDeleteOtherPermissions,
  roleEditOtherPermissions,
  roleViewOtherPermissions,
  roleViewPermissions,
  superAccountRelation,
} from "../db/index.ts";
import { companyScope, systemScope, withScope } from "../db/scope.ts";
import type { Locale } from "../../src/i18n/locales.ts";
import { localeFromTag } from "../../src/i18n/locales.ts";
import { Language, PermissionEntity, RoleCode, RoleType } from "./enums.ts";

export type Permissions = ReadonlySet<PermissionEntity>;

/** The person a request acts for, loaded once per request. */
export interface Actor {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  ownsCompany: boolean;
  enabled: boolean;
  companyId: number;
  userSettingsId: number | null;
  user: typeof ownUser.$inferSelect;
  company: typeof company.$inferSelect;
  companySettings: typeof companySettings.$inferSelect;
  preferences: typeof generalPreferences.$inferSelect;
  role: {
    id: number;
    name: string;
    code: RoleCode;
    type: RoleType;
    view: Permissions;
    create: Permissions;
    viewOther: Permissions;
    editOther: Permissions;
    deleteOther: Permissions;
  };
  isSuperAdmin: boolean;
  /** Companies this person may also read and write through a super account. */
  childCompanyIds: number[];
  locale: Locale;
}

const storage = new AsyncLocalStorage<Actor>();

export function actorOrNull(): Actor | undefined {
  return storage.getStore();
}

/** The signed-in person. Only call inside an authenticated request or `runAs`. */
export function actor(): Actor {
  const current = storage.getStore();
  if (!current) throw new Error("No actor in context");
  return current;
}

export function runAs<T>(who: Actor, fn: () => T): T {
  // The database shows this person their company and its child companies; platform admins see all.
  const scope = who.isSuperAdmin ? systemScope : companyScope([who.companyId, ...who.childCompanyIds]);
  return storage.run(who, () => withScope(scope, fn));
}

async function permissionSet(
  table: typeof roleViewPermissions | typeof roleCreatePermissions | typeof roleViewOtherPermissions | typeof roleEditOtherPermissions | typeof roleDeleteOtherPermissions,
  key: "viewPermissions" | "createPermissions" | "viewOtherPermissions" | "editOtherPermissions" | "deleteOtherPermissions",
  roleId: number,
): Promise<Permissions> {
  const rows: Record<string, number | null>[] = await db.select().from(table).where(eq(table.roleId, roleId));
  return new Set(rows.map((r) => PermissionEntity[r[key]!]!));
}

export async function loadActor(userId: number): Promise<Actor | null> {
  const [found] = await db
    .select({ user: ownUser, role, company, companySettings, preferences: generalPreferences })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .innerJoin(company, eq(company.id, ownUser.companyId))
    .innerJoin(companySettings, eq(companySettings.id, company.companySettingsId))
    .innerJoin(generalPreferences, eq(generalPreferences.id, companySettings.generalPreferencesId))
    .where(eq(ownUser.id, userId));
  if (!found) return null;

  const [view, create, viewOther, editOther, deleteOther, children] = await Promise.all([
    permissionSet(roleViewPermissions, "viewPermissions", found.role.id),
    permissionSet(roleCreatePermissions, "createPermissions", found.role.id),
    permissionSet(roleViewOtherPermissions, "viewOtherPermissions", found.role.id),
    permissionSet(roleEditOtherPermissions, "editOtherPermissions", found.role.id),
    permissionSet(roleDeleteOtherPermissions, "deleteOtherPermissions", found.role.id),
    db
      .select({ companyId: ownUser.companyId })
      .from(superAccountRelation)
      .innerJoin(ownUser, eq(ownUser.id, superAccountRelation.childUserId))
      .where(eq(superAccountRelation.superUserId, userId)),
  ]);
  const type = RoleType[found.role.roleType ?? 1]!;
  const language = found.user.language ?? found.preferences.language;

  return {
    id: found.user.id,
    email: found.user.email,
    firstName: found.user.firstName,
    lastName: found.user.lastName,
    ownsCompany: found.user.ownsCompany,
    enabled: found.user.enabled,
    companyId: found.company.id,
    userSettingsId: found.user.userSettingsId,
    user: found.user,
    company: found.company,
    companySettings: found.companySettings,
    preferences: found.preferences,
    role: {
      id: found.role.id,
      name: found.role.name,
      code: RoleCode[found.role.code ?? RoleCode.indexOf("USER_CREATED")]!,
      type,
      view,
      create,
      viewOther,
      editOther,
      deleteOther,
    },
    isSuperAdmin: type === "ROLE_SUPER_ADMIN",
    childCompanyIds: children.map((c) => c.companyId!).filter((id) => id !== found.company.id),
    locale: localeFromTag(language == null ? null : Language[language]),
  };
}
