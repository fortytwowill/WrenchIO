/** Hourly: removes request portal uploads that nothing points at a day after they arrived. */
import { and, eq, inArray, is, isNull, like, lt, notExists, sql } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { db, file } from "../db/index.ts";
import * as schema from "../db/schema.ts";
import { deleteObject } from "../lib/storage.ts";
import type { Job } from "./queue.ts";

const HOUR = 60 * 60_000;
const KEEP_MS = 24 * HOUR;
/** A request may claim an upload only this long, so none is claimed while it is being removed. */
export const CLAIM_MS = 23 * HOUR;

/** Every column that points at a file, read from the schema so a new one is covered by itself. */
const references = (Object.values(schema) as unknown[])
  .filter((value): value is PgTable => is(value, PgTable))
  .flatMap((table) => getTableConfig(table).foreignKeys.map((key) => key.reference()))
  .filter((reference) => reference.foreignTable === file)
  .map((reference) => reference.columns[0]!);

async function cleanUp(): Promise<void> {
  const unclaimed = and(
    isNull(file.createdBy),
    eq(file.hidden, true),
    // The upload folder `company N/request-portal/<uuid>` as storage keys flatten it.
    like(file.path, "company_%_request-portal_%/%"),
    lt(file.createdAt, new Date(Date.now() - KEEP_MS)),
    ...references.map((column) => notExists(db.select({ x: sql`1` }).from(column.table).where(eq(column, file.id)))),
  );
  for (;;) {
    const rows = await db.select({ id: file.id, path: file.path, thumbnail: file.thumbnailPath }).from(file).where(unclaimed).limit(200);
    if (!rows.length) return;
    // Objects first: if this stops half-way, the rows are still there and the next run finishes.
    await Promise.all(rows.flatMap((row) => [row.path, row.thumbnail].filter((key) => key !== null)).map(deleteObject));
    await db.delete(file).where(inArray(file.id, rows.map((row) => row.id)));
  }
}

export default { name: "portal-upload-cleanup", cron: "47 * * * *", handler: cleanUp } satisfies Job;
