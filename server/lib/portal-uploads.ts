/** Files sent through a request portal: where they are stored, and how long they wait to be claimed. */
import { like, type SQL } from "drizzle-orm";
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
