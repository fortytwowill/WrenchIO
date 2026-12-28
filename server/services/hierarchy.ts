import { sql } from "drizzle-orm";
import type { Tx } from "../db/index.ts";
import { HttpError, pgCode } from "../lib/errors.ts";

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

