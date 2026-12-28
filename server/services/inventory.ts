/** View rules of records that belong to whoever created them. */
import { eq, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { PermissionEntity } from "../lib/enums.ts";
import { actor } from "../lib/context.ts";
import { forbidden } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";

/** Java `canBeViewedBy`: the view permission, then "everyone's" or own record. */
export const canView = (entity: PermissionEntity, createdBy: number | null) =>
  can("view", entity) && (can("viewOther", entity) || createdBy === actor().id);
/** The list rule of `canView`: a client without "view other" lists only what it created. */
export const ownScope = (entity: PermissionEntity, createdBy: PgColumn): SQL | undefined =>
  can("viewOther", entity) || actor().role.type !== "ROLE_CLIENT" ? undefined : eq(createdBy, actor().id);

export function must(allowed: boolean): void {
  if (!allowed) throw forbidden();
}

/** List endpoints demand the view permission of client users; platform admins pass. */
export const mustViewList = (entity: PermissionEntity) => must(actor().role.type !== "ROLE_CLIENT" || can("view", entity));
