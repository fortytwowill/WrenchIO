import { and, eq, inArray } from "drizzle-orm";
import { account, db, ownUser, session, type Tx, user } from "../db/index.ts";

/** A person as far as signing in is concerned. */
export interface SignInOwner {
  id: number;
  authUserId: string | null;
}

/**
 * Creates the Better Auth identity for a new person and returns its id. `verified` says the address was
 * proven: an invitation token, a mailed link, or LDAP. A sign-up that proves nothing stays unverified.
 */
/** The operator vouches that the account belongs to its address, where no reset mail can prove it. */
export async function proveAddress(email: string): Promise<boolean> {
  const proven = await db
    .update(user)
    .set({ emailVerified: true })
    .where(eq(user.email, email.trim().toLowerCase()))
    .returning({ id: user.id });
  return proven.length > 0;
}

export async function createSignIn(tx: Tx, who: { email: string; name: string; passwordHash: string; verified: boolean }): Promise<string> {
  const id = crypto.randomUUID();
  await tx.insert(user).values({ id, name: who.name, email: who.email, emailVerified: who.verified });
  await tx.insert(account).values({ id: crypto.randomUUID(), accountId: id, providerId: "credential", userId: id, password: who.passwordHash });
  return id;
}

/** Signs the person out everywhere. */
export async function endSessions(person: SignInOwner, tx: Tx | typeof db = db): Promise<void> {
  await tx.update(ownUser).set({ sessionInvalidatedAt: new Date() }).where(eq(ownUser.id, person.id));
  if (person.authUserId) await tx.delete(session).where(eq(session.userId, person.authUserId));
}

/** Writes the hash to both places that hold it and ends the person's sessions. */
export async function setPassword(person: SignInOwner, passwordHash: string, tx: Tx | typeof db = db): Promise<void> {
  await tx.update(ownUser).set({ password: passwordHash }).where(eq(ownUser.id, person.id));
  if (person.authUserId) {
    const userId = person.authUserId;
    const updated = await tx
      .update(account)
      .set({ password: passwordHash })
      .where(and(eq(account.userId, userId), eq(account.providerId, "credential")))
      .returning({ id: account.id });
    if (!updated.length) {
      await tx.insert(account).values({ id: crypto.randomUUID(), accountId: userId, providerId: "credential", userId, password: passwordHash });
    }
  }
  await endSessions(person, tx);
}

/** Copies a password Better Auth just changed into `own_user`, and ends what it left signed in. */
export async function mirrorPassword(authUserId: string): Promise<void> {
  const [credential] = await db
    .select({ password: account.password })
    .from(account)
    .where(and(eq(account.userId, authUserId), eq(account.providerId, "credential")));
  if (!credential?.password) return;
  await db
    .update(ownUser)
    .set({ password: credential.password, sessionInvalidatedAt: new Date() })
    .where(eq(ownUser.authUserId, authUserId));
}

/** Removes identities with their accounts and sessions. */
export async function deleteSignIns(authUserIds: (string | null)[], tx: Tx | typeof db = db): Promise<void> {
  const ids = authUserIds.filter((id): id is string => id !== null);
  if (ids.length) await tx.delete(user).where(inArray(user.id, ids));
}
