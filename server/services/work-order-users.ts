/** The full user object Java serialised inside labor and additional cost entries. */
import { inArray } from "drizzle-orm";
import {
  db,
  file,
  location,
  ownUser,
  role,
  roleCreatePermissions,
  roleDeleteOtherPermissions,
  roleEditOtherPermissions,
  roleViewOtherPermissions,
  roleViewPermissions,
  userSettings,
} from "../db/index.ts";
import { auditFields, byIds, fileMini, locationMini } from "../lib/dto.ts";
import { enumName, Language, PermissionEntity, RoleCode, RoleType } from "../lib/enums.ts";

async function rolesById(ids: number[]): Promise<Map<number, Record<string, unknown>>> {
  const roles = await byIds(role, ids);
  if (!roles.size) return new Map();
  const roleIds = [...roles.keys()];
  const [create, view, viewOther, editOther, deleteOther] = await Promise.all([
    db.select().from(roleCreatePermissions).where(inArray(roleCreatePermissions.roleId, roleIds)),
    db.select().from(roleViewPermissions).where(inArray(roleViewPermissions.roleId, roleIds)),
    db.select().from(roleViewOtherPermissions).where(inArray(roleViewOtherPermissions.roleId, roleIds)),
    db.select().from(roleEditOtherPermissions).where(inArray(roleEditOtherPermissions.roleId, roleIds)),
    db.select().from(roleDeleteOtherPermissions).where(inArray(roleDeleteOtherPermissions.roleId, roleIds)),
  ]);
  const names = <T extends { roleId: number | null }>(rows: T[], id: number, value: (row: T) => number | null) =>
    rows.filter((r) => r.roleId === id).map((r) => enumName(PermissionEntity, value(r)));
  return new Map(
    [...roles.values()].map((r) => [
      r.id,
      {
        id: r.id,
        roleType: enumName(RoleType, r.roleType),
        code: enumName(RoleCode, r.code),
        paid: r.paid,
        name: r.name,
        description: r.description,
        externalId: r.externalId,
        createPermissions: names(create, r.id, (p) => p.createPermissions),
        viewPermissions: names(view, r.id, (p) => p.viewPermissions),
        viewOtherPermissions: names(viewOther, r.id, (p) => p.viewOtherPermissions),
        editOtherPermissions: names(editOther, r.id, (p) => p.editOtherPermissions),
        deleteOtherPermissions: names(deleteOther, r.id, (p) => p.deleteOtherPermissions),
      },
    ]),
  );
}

export async function userEntities(ids: (number | null)[]): Promise<Map<number, Record<string, unknown>>> {
  const users = await byIds(ownUser, ids);
  const rows = [...users.values()];
  const [roles, images, settings, locations] = await Promise.all([
    rolesById(rows.map((u) => u.roleId)),
    byIds(file, rows.map((u) => u.imageId)),
    byIds(userSettings, rows.map((u) => u.userSettingsId)),
    byIds(location, rows.map((u) => u.locationId)),
  ]);
  return new Map(
    rows.map((u) => [
      u.id,
      {
        ...auditFields(u),
        firstName: u.firstName,
        lastName: u.lastName,
        rate: u.rate,
        image: fileMini(u.imageId ? images.get(u.imageId) : null),
        email: u.email,
        phone: u.phone,
        role: roles.get(u.roleId) ?? null,
        jobTitle: u.jobTitle,
        username: u.username,
        lastLogin: u.lastLogin,
        enabled: u.enabled,
        enabledInSubscription: u.enabledInSubscription,
        ownsCompany: u.ownsCompany,
        userSettings: u.userSettingsId ? (settings.get(u.userSettingsId) ?? null) : null,
        location: locationMini(u.locationId ? locations.get(u.locationId) : null),
        createdViaSso: u.createdViaSso,
        language: enumName(Language, u.language),
        fullName: `${u.firstName} ${u.lastName}`,
      },
    ]),
  );
}
