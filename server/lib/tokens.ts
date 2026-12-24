import { createHash } from "node:crypto";

/** What the database keeps of the secret in an e-mailed link: enough to recognise it, not to use it. */
export const hashToken = (token: string): string => createHash("sha256").update(token, "utf8").digest("hex");
