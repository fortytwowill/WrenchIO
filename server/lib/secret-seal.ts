/** AES-256-GCM for secrets the server must read back, such as webhook signing keys. */
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { config } from "../config.ts";

const PREFIX = "v1:";
/** `webhook_endpoint.secret` is a varchar(255). */
const MAX_STORED = 255;

// shortcut: one root secret, rotating BETTER_AUTH_SECRET breaks stored webhook secrets; move to a dedicated key when rotation is needed
const key = Buffer.from(hkdfSync("sha256", config.BETTER_AUTH_SECRET, "", "wrenchio/webhook-secret/v1", 32));

export const isSealed = (stored: string) => stored.startsWith(PREFIX);

export function seal(plain: string, max = MAX_STORED): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const text = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const stored = PREFIX + Buffer.concat([iv, cipher.getAuthTag(), text]).toString("base64url");
  if (stored.length > max) throw new Error("The secret is too long to store sealed");
  return stored;
}

/** A value without the prefix was stored before sealing and is returned as it is. */
export function open(stored: string): string {
  if (!isSealed(stored)) return stored;
  const bytes = Buffer.from(stored.slice(PREFIX.length), "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key, bytes.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
}
