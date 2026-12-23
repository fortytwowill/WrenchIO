/** Hourly: forgets rate-limit buckets idle for a day, which are full again. */
import { sql } from "drizzle-orm";
import { db, rateLimitBucket } from "../db/index.ts";
import type { Job } from "./queue.ts";

async function prune(): Promise<void> {
  await db.delete(rateLimitBucket).where(sql`${rateLimitBucket.at} < now() - interval '1 day'`);
}

export default { name: "rate-limit-prune", cron: "17 * * * *", handler: prune } satisfies Job;
