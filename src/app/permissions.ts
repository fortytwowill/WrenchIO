import { PermissionEntity as ENTITIES, type PermissionEntity as ServerEntity, type RoleCode } from "../../server/lib/enums";

/** CATEGORIES_WEB is only in rows of the old app; no screen reads it. */
export type PermissionEntity = Exclude<ServerEntity, "CATEGORIES_WEB">;
export const PermissionEntity = Object.fromEntries(ENTITIES.filter((e) => e !== "CATEGORIES_WEB").map((e) => [e, e])) as {
  [K in PermissionEntity]: K;
};

export type PermissionRoot =
  | "createPermissions"
  | "viewPermissions"
  | "viewOtherPermissions"
  | "editOtherPermissions"
  | "deleteOtherPermissions";

export type Role = Record<PermissionRoot, PermissionEntity[]> & {
  id: number;
  name: string;
  users: number;
  externalId?: string;
  description?: string;
  paid: boolean;
  code: RoleCode;
};

/** The records with a CSV import and export, and the permission each needs. */
export const CSV_PERMISSION = {
  "work-orders": PermissionEntity.WORK_ORDERS,
  assets: PermissionEntity.ASSETS,
  locations: PermissionEntity.LOCATIONS,
  parts: PermissionEntity.PARTS_AND_MULTIPARTS,
  meters: PermissionEntity.METERS,
  "preventive-maintenances": PermissionEntity.PREVENTIVE_MAINTENANCES,
} as const;
export type CsvEntity = keyof typeof CSV_PERMISSION;
