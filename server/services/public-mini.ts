/** The anonymous request portal lists: portal lookup and the shared per-IP limit (`publicMini`). */
import { eq } from "drizzle-orm";
import { requestPortal, requestPortalField, systemDb } from "../db/index.ts";
import type { PortalFieldType } from "../lib/enums.ts";
import { HttpError, notFound } from "../lib/errors.ts";
import { addressKey } from "../lib/client-ip.ts";
import { tryConsume } from "../lib/rate-limit.ts";

/**
 * The company behind a portal UUID. Refused unless the portal has a `type` field left open for the
 * submitter: without one it has no reason to list the company's records, and a pinned one needs none.
 */
export async function portalCompany(uuid: string, ip: string, type: PortalFieldType, refused: string): Promise<number> {
  if (!(await tryConsume("publicMini", addressKey(ip)))) throw new HttpError(429, "errors.tooManyRequests");
  const [portal] = await systemDb.select().from(requestPortal).where(eq(requestPortal.uuid, uuid));
  if (!portal) throw notFound();
  const fields = await systemDb.select().from(requestPortalField).where(eq(requestPortalField.requestPortalId, portal.id));
  const column = type === "ASSET" ? "assetId" : "locationId";
  const field = fields.find((f) => f.type === type);
  if (!field || field[column] != null) throw new HttpError(403, refused);
  return portal.companyId;
}
