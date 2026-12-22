/** The anonymous request portal lists: portal lookup and the shared per-IP limit (10/min, 60/h). */
import { eq } from "drizzle-orm";
import { db, requestPortal, requestPortalField } from "../db/index.ts";
import type { PortalFieldType } from "../lib/enums.ts";
import { HttpError, notFound } from "../lib/errors.ts";

const hits = new Map<string, number[]>();
const MINUTE = 60_000;
const HOUR = 3_600_000;

// shortcut: in-memory sliding window, per process; move to the database when more than one instance serves.
function take(ip: string): void {
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= 60 || recent.filter((t) => now - t < MINUTE).length >= 10) {
    throw new HttpError(429, "errors.tooManyRequests");
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 10_000) {
    for (const [key, times] of hits) if (now - times.at(-1)! >= HOUR) hits.delete(key);
  }
}

/**
 * The company behind a portal UUID. Refused unless the portal has a `type` field left open for the
 * submitter: without one it has no reason to list the company's records, and a pinned one needs none.
 */
export async function portalCompany(uuid: string, ip: string, type: PortalFieldType, refused: string): Promise<number> {
  take(ip);
  const [portal] = await db.select().from(requestPortal).where(eq(requestPortal.uuid, uuid));
  if (!portal) throw notFound();
  const fields = await db.select().from(requestPortalField).where(eq(requestPortalField.requestPortalId, portal.id));
  const column = type === "ASSET" ? "assetId" : "locationId";
  const field = fields.find((f) => f.type === type);
  if (!field || field[column] != null) throw new HttpError(403, refused);
  return portal.companyId;
}
