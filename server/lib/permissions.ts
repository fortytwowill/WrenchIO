import { actor } from "./context.ts";
import type { PermissionEntity } from "./enums.ts";
import { forbidden } from "./errors.ts";

type Kind = "view" | "create" | "viewOther" | "editOther" | "deleteOther";

export const can = (kind: Kind, entity: PermissionEntity): boolean => actor().role[kind].has(entity);

export function assertCan(kind: Kind, entity: PermissionEntity): void {
  if (!can(kind, entity)) throw forbidden();
}

/** Names of assets and locations fill the request and work order forms, so whoever may create those reads them too. */
export function assertCanPick(entity: "ASSETS" | "LOCATIONS"): void {
  if (!can("view", entity) && !can("create", "REQUESTS") && !can("create", "WORK_ORDERS")) throw forbidden();
}

/** Edit: allowed on own records, or on anyone's with the editOther permission. */
export const canEdit = (entity: PermissionEntity, createdBy: number | null | undefined): boolean =>
  createdBy === actor().id || can("editOther", entity);

export function assertCanEdit(entity: PermissionEntity, createdBy: number | null | undefined): void {
  if (!canEdit(entity, createdBy)) throw forbidden();
}

export function assertCanDelete(entity: PermissionEntity, createdBy: number | null | undefined): void {
  if (createdBy !== actor().id && !can("deleteOther", entity)) throw forbidden();
}
