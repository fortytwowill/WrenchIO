/** Files sent through a request portal: where they are stored, and how long they wait to be claimed. */
import { createHmac, timingSafeEqual } from "node:crypto";
import { like, type SQL } from "drizzle-orm";
import { z } from "zod";
import { config } from "../config.ts";
import { file } from "../db/index.ts";

const HOUR = 60 * 60_000;
/** An upload no request claimed is removed after this. */
export const PORTAL_KEEP_MS = 24 * HOUR;
/** A request may claim an upload only this long, so none is claimed while it is being removed. */
export const PORTAL_CLAIM_MS = 23 * HOUR;

export const portalFolder = (companyId: number, uuid: string): string => `company ${companyId}/request-portal/${uuid}`;

// `objectKey` flattens the folder into one segment, with "_" for "/" and spaces.
export const uploadedThrough = (uuid: string): SQL => like(file.path, `%request-portal_${uuid}/%`);
export const uploadedThroughAnyPortal = (): SQL => like(file.path, "company_%_request-portal_%/%");

/** Proves who uploaded a file: only the reply to the upload has it, while file ids can be guessed. */
export const portalClaim = (fileId: number): string =>
  createHmac("sha256", config.BETTER_AUTH_SECRET).update(`portal-upload:${fileId}`).digest("base64url");

function isClaimOf(fileId: number, claim: string): boolean {
  const [sent, right] = [Buffer.from(claim), Buffer.from(portalClaim(fileId))];
  return sent.length === right.length && timingSafeEqual(sent, right);
}

/** `{id, claim}` of a portal upload, as the id. */
export const zPortalUpload = z.object({ id: z.coerce.number().int(), claim: z.string() }).transform(({ id, claim }, ctx) => {
  if (isClaimOf(id, claim)) return id;
  ctx.addIssue({ code: "custom", message: "invalid claim" });
  return z.NEVER;
});
