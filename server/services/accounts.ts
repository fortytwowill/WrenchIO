import { and, eq, isNull, sql } from "drizzle-orm";
import { apiKey, db, ownUser, type Tx, verificationToken } from "../db/index.ts";
import { deleteSignIns } from "../auth/credentials.ts";
import { deleteCompany } from "./company.ts";

export async function revokeApiKeys(userId: number, tx: Tx | typeof db = db): Promise<void> {
  await tx.update(apiKey).set({ revokedAt: new Date() }).where(and(eq(apiKey.userId, userId), isNull(apiKey.revokedAt)));
}

/** An owner takes the whole company with them; anyone else only their own record. */
export async function deleteAccount(person: typeof ownUser.$inferSelect): Promise<void> {
  if (person.ownsCompany && person.companyId !== null) return deleteCompany(person.companyId);
  await db.transaction(async (tx) => {
    await revokeApiKeys(person.id, tx);
    await tx.delete(ownUser).where(eq(ownUser.id, person.id));
    await deleteSignIns([person.authUserId], tx);
  });
}

/** The unexpired token behind a link from an account e-mail, with its owner. */
export async function mailTokenOwner(token: string) {
  const [found] = await db
    .select({ person: ownUser, expiryDate: verificationToken.expiryDate })
    .from(verificationToken)
    .innerJoin(ownUser, eq(ownUser.id, verificationToken.userId))
    .where(eq(verificationToken.token, token));
  return found?.expiryDate && found.expiryDate > new Date() ? found.person : undefined;
}

export async function findByEmail(email: string) {
  const [found] = await db.select().from(ownUser).where(eq(sql`lower(${ownUser.email})`, email.trim().toLowerCase()));
  return found;
}
