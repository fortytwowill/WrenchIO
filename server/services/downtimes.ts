/** Asset downtime records (Java AssetDowntimeService). */
import { eq } from "drizzle-orm";
import { assetDowntime, db, type Tx } from "../db/index.ts";
import { auditFields } from "../lib/dto.ts";
import { HttpError } from "../lib/errors.ts";

type DowntimeRow = typeof assetDowntime.$inferSelect;

const endOf = (startsOn: Date, duration: number): Date => new Date(startsOn.getTime() + duration * 1000);

export const downtimeShow = (row: DowntimeRow) => ({
  ...auditFields(row),
  duration: row.duration,
  startsOn: row.startsOn,
  endsOn: row.startsOn ? endOf(row.startsOn, row.duration) : null,
});

/** 406 when the interval intersects another downtime of the asset. */
export async function assertNoOverlap(
  tx: Tx | typeof db,
  assetId: number,
  startsOn: Date,
  duration: number,
  ignoreId?: number,
): Promise<void> {
  const rows = await tx.select().from(assetDowntime).where(eq(assetDowntime.assetId, assetId));
  const end = endOf(startsOn, duration);
  const overlaps = rows.some(
    (row) => row.id !== ignoreId && row.startsOn && startsOn < endOf(row.startsOn, row.duration) && end > row.startsOn,
  );
  if (overlaps) throw new HttpError(406, "assets.downtimeOverlap");
}
