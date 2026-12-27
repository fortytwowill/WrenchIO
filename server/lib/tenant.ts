import { and, eq, getTableColumns, inArray, type SQL } from "drizzle-orm";
import type { PgColumn, PgTable } from "drizzle-orm/pg-core";
import { type customer, db, file, type Tx, type vendor } from "../db/index.ts";
import { actor } from "./context.ts";
import { badRequest, forbidden, notFound } from "./errors.ts";
import { can } from "./permissions.ts";

/** A table whose rows belong to one company. */
export type CompanyTable = PgTable & { id: PgColumn; companyId: PgColumn };

/** May the actor touch rows of this company? Own company, super-account children, or platform admin. */
export function canReach(companyId: unknown): boolean {
  const who = actor();
  return who.isSuperAdmin || companyId === who.companyId || who.childCompanyIds.includes(companyId as number);
}

/** WHERE clause for lists: the actor's own company. */
export const inCompany = (table: CompanyTable): SQL => eq(table.companyId, actor().companyId);

/** The companies whose records a list shows: a super account sees its children instead of its own. */
export function listedCompanies(): number[] {
  const who = actor();
  return who.childCompanyIds.length ? who.childCompanyIds : [who.companyId];
}

/** Loads one row by id. 404 when missing, 403 when it belongs to a company the actor cannot reach. */
export async function findOwned<T extends CompanyTable>(
  table: T,
  id: number,
  tx: Tx | typeof db = db,
): Promise<T["$inferSelect"]> {
  const rows = await tx
    .select()
    .from(table as CompanyTable)
    .where(eq(table.id, id));
  const row = rows[0] as (T["$inferSelect"] & { companyId: number }) | undefined;
  if (!row) throw notFound();
  if (!canReach(row.companyId)) throw forbidden();
  return row;
}

/** A reference in a request body: `{id}`, a bare id, or nothing. */
export type Ref = { id?: number | null } | number | null | undefined;

export const refId = (ref: Ref): number | null => (typeof ref === "number" ? ref : (ref?.id ?? null));

/**
 * Every id a request body points at must exist in the actor's company. Without this, a row could be
 * linked to another company's asset, user or file.
 */
export async function assertRefs(
  table: CompanyTable | (PgTable & { id: PgColumn }),
  field: string,
  refs: Ref | Ref[],
  tx: Tx | typeof db = db,
): Promise<void> {
  const ids = [...new Set((Array.isArray(refs) ? refs : [refs]).map(refId).filter((id) => id !== null))];
  if (!ids.length) return;
  const columns = getTableColumns(table);
  const where = [inArray(table.id, ids)];
  // A super account also edits its child companies, whose records name their own locations and people.
  if ("companyId" in columns) where.push(inArray(columns.companyId!, [actor().companyId, ...actor().childCompanyIds]));
  const found = await tx.select({ id: table.id }).from(table as PgTable & { id: PgColumn }).where(and(...where));
  if (found.length !== ids.length) throw badRequest("errors.invalidReference", { field });
}

/** `assertRefs` for lookups that belong to the company settings instead of the company: categories and checklists. */
export async function assertSettingsRefs(
  table: PgTable & { id: PgColumn; companySettingsId: PgColumn },
  field: string,
  refs: Ref | Ref[],
  tx: Tx | typeof db = db,
): Promise<void> {
  const ids = [...new Set((Array.isArray(refs) ? refs : [refs]).map(refId).filter((id) => id !== null))];
  if (!ids.length) return;
  const found = await tx
    .select({ id: table.id })
    .from(table as PgTable)
    .where(and(inArray(table.id, ids), eq(table.companySettingsId, actor().companySettings.id)));
  if (found.length !== ids.length) throw badRequest("errors.invalidReference", { field });
}

/**
 * The vendors or customers the actor may pick and name: all with both "view" and "view other", else
 * the ones they created. `undefined` means no restriction.
 */
export const pickScope = (createdBy: PgColumn): SQL | undefined =>
  actor().role.type !== "ROLE_CLIENT" || (can("view", "VENDORS_AND_CUSTOMERS") && can("viewOther", "VENDORS_AND_CUSTOMERS"))
    ? undefined
    : eq(createdBy, actor().id);

/**
 * A reply carries the name of every linked vendor and customer, so a newly linked one must be one the
 * actor may pick. Those already on the record (`current`) may stay. Call after `assertRefs`.
 */
export async function assertPickable(
  table: typeof vendor | typeof customer,
  refs: Ref | Ref[],
  current: (number | null)[] = [],
  tx: Tx | typeof db = db,
): Promise<void> {
  const mine = pickScope(table.createdBy);
  if (!mine) return;
  const kept = new Set(current);
  const added = [...new Set((Array.isArray(refs) ? refs : [refs]).map(refId).filter((id) => id !== null && !kept.has(id)))] as number[];
  if (!added.length) return;
  const found = await tx.select({ id: table.id }).from(table).where(and(inArray(table.id, added), mine));
  if (found.length !== added.length) throw forbidden("errors.notPickable");
}

/**
 * A reply carries the link of every attached file, so newly attached files must be one's own uploads
 * unless one may see other people's. `mustView` also asks for the permission to view files, for choosing from the
 * file library. Call after `assertRefs`.
 */
export async function assertAttachable(refs: Ref[], current: Ref[] = [], { mustView = false, tx = db as Tx | typeof db } = {}): Promise<void> {
  if (can("view", "FILES") && can("viewOther", "FILES")) return;
  if (mustView && !can("view", "FILES")) throw forbidden();
  const kept = new Set(current.map(refId));
  const added = [...new Set(refs.map(refId).filter((id) => id !== null && !kept.has(id)))] as number[];
  if (!added.length) return;
  const found = await tx.select({ createdBy: file.createdBy }).from(file).where(inArray(file.id, added));
  // Row-level security hides another company's file, so a missing row is refused too.
  if (found.length !== added.length || found.some((f) => f.createdBy !== actor().id)) throw forbidden();
}
