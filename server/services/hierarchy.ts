import { eq, inArray, type SQL, sql } from "drizzle-orm";
import { asset, location, type Tx } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { forbidden, HttpError, notFound, pgCode } from "../lib/errors.ts";
import { can } from "../lib/permissions.ts";

/** The database triggers raise (P0001) when a parent would close a loop: the input is refused, not a server fault. */
export function refuseCycle(error: unknown): never {
  if (pgCode(error) === "P0001") throw new HttpError(406, "assets.cycle");
  throw error;
}

/** One company's parent lock, held until the transaction ends. Call it before any row lock of a move.
 * The cycle triggers must ask for this same key: a transaction that holds the lock and then reaches a trigger
 * waits for the same key the trigger already holds, and the reverse is the deadlock. */
export async function companyLock(tx: Tx, companyId: number): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(${companyId}, ${companyId})`);
}

const TREES = {
  ASSETS: { table: asset, parent: asset.parentAssetId },
  LOCATIONS: { table: location, parent: location.parentLocationId },
};

/**
 * Locks an asset or location that is about to be deleted, with every one below it: they are deleted too, so
 * the actor needs the right to delete each. Returns their ids.
 */
export async function lockTreeToDelete(tx: Tx, entity: keyof typeof TREES, id: number): Promise<number[]> {
  const { table, parent } = TREES[entity];
  const select = (where: SQL) => tx.select({ id: table.id, createdBy: table.createdBy }).from(table).where(where).orderBy(table.id).for("update");
  const tree = new Set<number>();
  // Parents first: once a parent is locked, nothing can be moved or added under it.
  let level = await select(eq(table.id, id));
  if (!level.length) throw notFound();
  while (level.length) {
    if (!can("deleteOther", entity) && level.some((r) => r.createdBy !== actor().id)) throw forbidden();
    for (const row of level) tree.add(row.id);
    const children = await select(inArray(parent, level.map((r) => r.id)));
    // One seen before is a parent loop stored before the database refused them.
    level = children.filter((r) => !tree.has(r.id));
  }
  return [...tree];
}
