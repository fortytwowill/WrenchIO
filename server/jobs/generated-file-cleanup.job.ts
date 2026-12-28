/** Hourly: removes CSV exports and report PDFs once no link to them works any more. */
import { deleteObjectsBefore, LINK_SECONDS } from "../lib/storage.ts";
import type { Job } from "./queue.ts";

/** Where server/routes/export.ts and server/services/work-order-report.ts put them. No record names these objects. */
const FOLDERS = ["exports_", "reports_"];

async function cleanUp(): Promise<void> {
  // An hour more than a link lives, so none breaks early.
  const before = new Date(Date.now() - (LINK_SECONDS + 3600) * 1000);
  for (const prefix of FOLDERS) await deleteObjectsBefore(prefix, before);
}

export default { name: "generated-file-cleanup", cron: "7 * * * *", handler: cleanUp } satisfies Job;
