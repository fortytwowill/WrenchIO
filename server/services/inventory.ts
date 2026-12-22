/** Rules and request shapes shared by the inventory routes. */
import { eq, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { PermissionEntity } from "../lib/enums.ts";
import { actor } from "../lib/context.ts";
import { forbidden } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";
import { requireClient } from "../auth/require-actor.ts";

export { requireClient };

/** Java `canBeViewedBy`: the view permission, then "everyone's" or own record. */
export const canView = (entity: PermissionEntity, createdBy: number | null) =>
  can("view", entity) && (can("viewOther", entity) || createdBy === actor().id);
export const canEdit = (entity: PermissionEntity, createdBy: number | null) =>
  can("editOther", entity) || createdBy === actor().id;
export const canDelete = (entity: PermissionEntity, createdBy: number | null) =>
  can("deleteOther", entity) || createdBy === actor().id;

/** The list rule of `canView`: a client without "view other" lists only what it created. */
export const ownScope = (entity: PermissionEntity, createdBy: PgColumn): SQL | undefined =>
  can("viewOther", entity) || actor().role.type !== "ROLE_CLIENT" ? undefined : eq(createdBy, actor().id);

export function must(allowed: boolean): void {
  if (!allowed) throw forbidden();
}

/** List endpoints demand the view permission of client users; platform admins pass. */
export const mustViewList = (entity: PermissionEntity) => must(actor().role.type !== "ROLE_CLIENT" || can("view", entity));

export const ref = z.object({ id: z.number().int() }).nullish();
export const refs = z.array(z.object({ id: z.number().int() })).nullish().transform((v) => v ?? []);
export const text = z.string().nullish().transform((v) => v ?? null);
export const number = z.number().nullish().transform((v) => v ?? 0);
export const date = z.coerce.date().nullish().transform((v) => v ?? null);
export const customFields = z.array(z.object({ id: z.number().int(), value: z.string().nullish() })).nullish().transform((v) => v ?? []);

export function groupBy<T>(rows: T[], key: (row: T) => number): Map<number, T[]> {
  const groups = new Map<number, T[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}
