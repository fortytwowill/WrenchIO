import { actor } from "./context.ts";
import type { PermissionEntity } from "./enums.ts";
import { forbidden } from "./errors.ts";

type Kind = "view" | "create" | "viewOther" | "editOther" | "deleteOther";

export const can = (kind: Kind, entity: PermissionEntity): boolean => actor().role[kind].has(entity);

export function assertCan(kind: Kind, entity: PermissionEntity): void {
  if (!can(kind, entity)) throw forbidden();
}

/** Edit: allowed on own records, or on anyone's with the editOther permission. */
export function assertCanEdit(entity: PermissionEntity, createdBy: number | null | undefined): void {
  if (createdBy !== actor().id && !can("editOther", entity)) throw forbidden();
}

export function assertCanDelete(entity: PermissionEntity, createdBy: number | null | undefined): void {
  if (createdBy !== actor().id && !can("deleteOther", entity)) throw forbidden();
}
