import { AsyncLocalStorage } from "node:async_hooks";
import { and, eq } from "drizzle-orm";
import { company, companySettings, db, generalPreferences, ownUser, role, superAccountRelation } from "../db/index.ts";
import { companyScope, systemScope, withScope } from "../db/scope.ts";
import type { Locale } from "../i18n/locales.ts";
import { PermissionEntity, RoleCode, RoleType } from "./enums.ts";
import { permissionLists } from "./role-permissions.ts";
import { localeOfLanguage } from "./recipients.ts";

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

  const [lists, children] = await Promise.all([
    permissionLists([found.role.id]),
    db
      .select({ companyId: ownUser.companyId })
      .from(superAccountRelation)
      .innerJoin(ownUser, eq(ownUser.id, superAccountRelation.childUserId))
      // Disabling the linked person is how a child company ends the link.
      .where(and(eq(superAccountRelation.superUserId, userId), eq(ownUser.enabled, true))),
  ]);
  const held = lists.get(found.role.id)!;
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
      view: new Set(held.view),
      create: new Set(held.create),
      viewOther: new Set(held.viewOther),
      editOther: new Set(held.editOther),
      deleteOther: new Set(held.deleteOther),
    },
    isSuperAdmin: type === "ROLE_SUPER_ADMIN",
    childCompanyIds: children.map((c) => c.companyId!).filter((id) => id !== found.company.id),
    locale: localeOfLanguage(language),
  };
}
