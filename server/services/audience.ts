/** Who is told about what: company roles for in-app notices, and the e-mail preferences on top of them for mail. */
import { and, eq, inArray, isNull, notInArray, or } from "drizzle-orm";
import { db, ownUser, role, roleViewPermissions, type Tx, userSettings } from "../db/index.ts";
import { PermissionEntity, RoleCode } from "../lib/enums.ts";

/** Roles that carry out work: all but requesters and view-only accounts. A role without a code is a custom one. */
export const workingRole = () => or(isNull(role.code), notInArray(role.code, [RoleCode.indexOf("REQUESTER"), RoleCode.indexOf("VIEW_ONLY")]));

/** For queries that do not join the role. */
export const workingRoleIds = () => db.select({ id: role.id }).from(role).where(workingRole());

const enabledIn = (companyId: number) => and(eq(ownUser.companyId, companyId), eq(ownUser.enabled, true));

/** Enabled people of the company who manage its settings. */
export async function settingsManagers(companyId: number, tx: Tx | typeof db = db): Promise<number[]> {
  const rows = await tx
    .select({ id: ownUser.id })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .innerJoin(roleViewPermissions, and(eq(roleViewPermissions.roleId, role.id), eq(roleViewPermissions.viewPermissions, PermissionEntity.indexOf("SETTINGS"))))
    .where(and(enabledIn(companyId), workingRole()))
    .orderBy(ownUser.id);
  return rows.map((r) => r.id);
}

/** Enabled limited administrators: they decide requests and purchase orders without managing the settings. */
export async function limitedAdmins(companyId: number): Promise<number[]> {
  const rows = await db
    .select({ id: ownUser.id })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .where(and(enabledIn(companyId), eq(role.code, RoleCode.indexOf("LIMITED_ADMIN"))))
    .orderBy(ownUser.id);
  return rows.map((r) => r.id);
}

const PREFERENCES = {
  workOrders: userSettings.emailUpdatesForWorkOrders,
  requests: userSettings.emailUpdatesForRequests,
  purchaseOrders: userSettings.emailUpdatesForPurchaseOrders,
};

/** Addresses of the enabled people among `userIds` who accept e-mail, and mail of this `kind`. */
export async function mailRecipients(userIds: number[], kind?: keyof typeof PREFERENCES): Promise<string[]> {
  if (!userIds.length) return [];
  const rows = await db
    .select({ email: ownUser.email })
    .from(ownUser)
    .innerJoin(userSettings, eq(userSettings.id, ownUser.userSettingsId))
    .where(
      and(inArray(ownUser.id, userIds), eq(ownUser.enabled, true), eq(userSettings.emailNotified, true), kind && eq(PREFERENCES[kind], true)),
    )
    .orderBy(ownUser.id);
  return rows.map((r) => r.email);
}
