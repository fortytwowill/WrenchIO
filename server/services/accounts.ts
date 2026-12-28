import { and, eq, isNull, sql } from "drizzle-orm";
import { apiKey, db, ownUser, type Tx, verificationToken } from "../db/index.ts";
import { deleteSignIns } from "../auth/credentials.ts";
import { hashToken } from "../lib/tokens.ts";
import { deleteCompany } from "./company.ts";

export async function revokeApiKeys(userId: number, tx: Tx | typeof db = db): Promise<void> {
  await tx.update(apiKey).set({ revokedAt: new Date() }).where(and(eq(apiKey.userId, userId), isNull(apiKey.revokedAt)));
}

/** An owner takes the whole company with them; anyone else only their own record. */
export async function deleteAccount(person: typeof ownUser.$inferSelect): Promise<void> {
  if (person.ownsCompany && person.companyId !== null) return deleteCompany(person.companyId);
  await db.transaction(async (tx) => {
    // The person before their keys, the order key rotation locks them in.
    await tx.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.id, person.id)).for("update");
    await revokeApiKeys(person.id, tx);
    await tx.delete(ownUser).where(eq(ownUser.id, person.id));
    await deleteSignIns([person.authUserId], tx);
  });
}

/** What an account e-mail link does. A link only works for the action it was sent for. */
export type MailLinkKind = "activate" | "delete";

/** The unexpired token behind a link from an account e-mail, with its owner. */
export async function mailTokenOwner(token: string, kind: MailLinkKind) {
  const [found] = await db
    .select({ person: ownUser, expiryDate: verificationToken.expiryDate })
    .from(verificationToken)
    .innerJoin(ownUser, eq(ownUser.id, verificationToken.userId))
    .where(and(eq(verificationToken.token, hashToken(token)), eq(verificationToken.payload, kind)));
  if (!found?.expiryDate || found.expiryDate <= new Date()) return undefined;
  // Whoever was disabled after asking may no longer delete anything. Activating is for the disabled.
  return kind === "delete" && !found.person.enabled ? undefined : found.person;
}

export async function findByEmail(email: string) {
  const [found] = await db.select().from(ownUser).where(eq(sql`lower(${ownUser.email})`, email.trim().toLowerCase()));
  return found;
}
