import { eq, sql } from "drizzle-orm";
import { customSequence, db, type Tx } from "../db/index.ts";

const COLUMNS = {
  workOrder: ["workOrderSequence", "WO"],
  asset: ["assetSequence", "A"],
  preventiveMaintenance: ["preventiveMaintenanceSequence", "PM"],
  location: ["locationSequence", "L"],
  request: ["requestSequence", "R"],
} as const;

/** Next human-readable id of a company, e.g. `WO000042`. Safe under concurrency. */
export async function nextCustomId(
  kind: keyof typeof COLUMNS,
  companyId: number,
  tx: Tx | typeof db = db,
): Promise<string> {
  const [column, prefix] = COLUMNS[kind];
  // Serialise per company, so the first use cannot create two counter rows.
  return tx.transaction(async (t) => {
    await t.execute(sql`select pg_advisory_xact_lock(hashtext('custom_sequence'), ${companyId})`);
    let [row] = await t.select().from(customSequence).where(eq(customSequence.companyId, companyId));
    row ??= (
      await t
        .insert(customSequence)
        .values({ companyId, workOrderSequence: 1, assetSequence: 1, preventiveMaintenanceSequence: 1, locationSequence: 1, requestSequence: 1 })
        .returning()
    )[0]!;
    const value = row[column] ?? 1;
    await t.update(customSequence).set({ [column]: value + 1 }).where(eq(customSequence.id, row.id));
    return prefix + String(value).padStart(6, "0");
  });
}
