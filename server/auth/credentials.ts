import { and, eq, inArray, isNull, notInArray, or, sql } from "drizzle-orm";
import { addressProvingProviders, config, ssoProviderId, trustedSsoProviders } from "../config.ts";
import { account, apiKey, db, ownUser, session, systemDb, type Tx, user, verification, verificationToken } from "../db/index.ts";

/** The `account` row that keeps the id of a person's directory entry. Nobody signs in through it. */
export const LDAP_ENTRY = "ldap-entry";

/** A person as far as signing in is concerned. */
export interface SignInOwner {
  id: number;
  authUserId: string | null;
}

/** The sessions a person opened: their own, and those of accounts they switched to. */
const openedBy = (authUserId: string) => or(eq(session.userId, authUserId), eq(session.switchedFrom, authUserId));

/** True when a provider that owns its addresses signs this account in, which proves the address too. */
async function providerVouches(authUserId: string, tx: Tx | typeof db): Promise<boolean> {
  const [link] = await tx
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, authUserId), inArray(account.providerId, addressProvingProviders())))
    .limit(1);
  return !!link;
}

/**
 * Whether the directory or provider that created this account decides if its person may sign in, so a
 * password of its own would outlast being locked out there. Not once that way in is switched off, nor
 * while a provider that owns no addresses is all that vouches for an unproven one: a reset undoes that link.
 */
export async function managedElsewhere(authUserId: string): Promise<boolean> {
  const [person] = await db
    .select({ provider: ownUser.ssoProvider, verified: user.emailVerified })
    .from(ownUser)
    .innerJoin(user, eq(user.id, ownUser.authUserId))
    .where(and(eq(ownUser.authUserId, authUserId), eq(ownUser.createdViaSso, true)));
  if (!person?.provider) return false;
  if (person.provider === "LDAP") return !!config.LDAP_URL;
  const provider = person.provider.toLowerCase();
  return provider === ssoProviderId() && (person.verified || trustedSsoProviders().includes(provider));
}

/** Whether a disabled account is one whose sign-up was never confirmed, rather than one someone disabled. */
export async function awaitsConfirmation(personId: number): Promise<boolean> {
  const [link] = await db
    .select({ id: verificationToken.id })
    .from(verificationToken)
    .where(and(eq(verificationToken.userId, personId), eq(verificationToken.payload, "activate")))
    .limit(1);
  return !!link;
}

/** Whether a password reset will end API keys (see revokeKeys). */
export async function resetDeletesKeys(authUserId: string): Promise<boolean> {
  const [key] = await systemDb
    .select({ id: apiKey.id })
    .from(apiKey)
    .leftJoin(ownUser, eq(apiKey.userId, ownUser.id))
    .where(and(isNull(apiKey.revokedAt), or(eq(ownUser.authUserId, authUserId), eq(apiKey.switchedFrom, authUserId))))
    .limit(1);
  return !!key;
}

/**
 * The first proof of an address. Whatever was set up on the account before it may be a squatter's, so
 * provider links that prove nothing and sessions go, and API keys too when `deleteKeys` is set.
 */
export async function claimAccount(authUserId: string, { deleteKeys }: { deleteKeys: boolean }): Promise<void> {
  await db.transaction(async (tx) => {
    // Making an API key locks the same row, so none slips in behind the delete.
    await tx.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.authUserId, authUserId)).for("update");
    const claimed = await tx
      .update(user)
      .set({ emailVerified: true })
      .where(and(eq(user.id, authUserId), eq(user.emailVerified, false)))
      .returning({ id: user.id });
    if (!claimed.length) return;
    const vouched = await providerVouches(authUserId, tx);
    const unlinked = await tx
      .delete(account)
      .where(and(eq(account.userId, authUserId), notInArray(account.providerId, ["credential", LDAP_ENTRY, ...addressProvingProviders()])))
      .returning({ provider: account.providerId });
    if (unlinked.length) {
      await tx
        .update(ownUser)
        .set({ ssoProvider: null, ssoProviderId: null })
        .where(and(eq(ownUser.authUserId, authUserId), inArray(ownUser.ssoProvider, unlinked.map((l) => l.provider))));
    }
    await tx.delete(session).where(openedBy(authUserId));
    if (deleteKeys && !vouched) {
      const owners = tx.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.authUserId, authUserId));
      await tx.delete(apiKey).where(or(inArray(apiKey.userId, owners), eq(apiKey.switchedFrom, authUserId)));
    }
  });
}

/**
 * Before a sign-in whose provider verified the address: an account someone else opened with that address
 * through the provider, which nothing proved, becomes the owner's. One with a password is left alone, and
 * the sign-in is refused (see refuseUnprovenLink).
 */
export async function claimFromStranger(email: string, provider: string, subject: string): Promise<void> {
  const links = await db
    .select({ userId: user.id, provider: account.providerId, subject: account.accountId })
    .from(user)
    .innerJoin(account, eq(account.userId, user.id))
    .where(and(eq(user.email, email.toLowerCase()), eq(user.emailVerified, false)));
  if (!links.length || links.some((l) => l.provider === "credential" || (l.provider === provider && l.subject === subject))) return;
  await claimAccount(links[0]!.userId, { deleteKeys: true });
  // Also the keys being made in linked accounts at this moment, which the delete cannot see.
  const [person] = await db.select({ id: ownUser.id, authUserId: ownUser.authUserId }).from(ownUser).where(eq(ownUser.authUserId, links[0]!.userId));
  if (person) await revokeKeys(person);
}

/**
 * The operator vouches that the account belongs to its address, where no reset mail can prove it.
 * "provider-only" leaves an account alone whose one way in is the link that proving it would remove.
 */
export async function proveAddress(email: string): Promise<"proven" | "unknown" | "provider-only"> {
  const [found] = await db.select({ id: user.id, verified: user.emailVerified }).from(user).where(eq(user.email, email.trim().toLowerCase()));
  if (!found) return "unknown";
  const ways = await db.select({ provider: account.providerId }).from(account).where(eq(account.userId, found.id));
  const lasting = ["credential", ...addressProvingProviders()];
  if (!found.verified && ways.length && !ways.some((w) => lasting.includes(w.provider))) return "provider-only";
  await claimAccount(found.id, { deleteKeys: false });
  return "proven";
}

/** The hash sign-in checks a password against, locked until `tx` ends when `lock` is set. */
export async function credentialHash(authUserId: string, tx: Tx | typeof db = db, lock = false): Promise<string | undefined> {
  const found = tx
    .select({ password: account.password })
    .from(account)
    .where(and(eq(account.userId, authUserId), eq(account.providerId, "credential")));
  const [credential] = await (lock ? found.for("update") : found);
  return credential?.password ?? undefined;
}

/**
 * Creates the Better Auth identity for a new person and returns its id. `verified` says the address was
 * proven: a mailed invitation or LDAP. A sign-up that proves nothing stays unverified.
 */
export async function createSignIn(tx: Tx, who: { email: string; name: string; passwordHash: string; verified: boolean }): Promise<string> {
  const id = crypto.randomUUID();
  await tx.insert(user).values({ id, name: who.name, email: who.email, emailVerified: who.verified });
  await tx.insert(account).values({ id: crypto.randomUUID(), accountId: id, providerId: "credential", userId: id, password: who.passwordHash });
  return id;
}

/** The identity that switched to this account from a super account, if this session or key goes back to that. */
export async function switchedFrom(credential: { sessionId: string } | { apiKeyId: number }): Promise<string | undefined> {
  const [found] =
    "sessionId" in credential
      ? await db.select({ from: session.switchedFrom }).from(session).where(eq(session.id, credential.sessionId))
      : await db.select({ from: apiKey.switchedFrom }).from(apiKey).where(eq(apiKey.id, credential.apiKeyId));
  return found?.from ?? undefined;
}

/** Signs the person out everywhere. */
export async function endSessions(person: SignInOwner, tx: Tx | typeof db = db): Promise<void> {
  await tx.update(ownUser).set({ sessionInvalidatedAt: new Date() }).where(eq(ownUser.id, person.id));
  if (person.authUserId) await tx.delete(session).where(openedBy(person.authUserId));
}

/**
 * Ends the person's API keys, and those they made while switched to a linked account, which is in another
 * company. For recovering an account: a key made by whoever broke in would go on working. Call it after
 * their sessions ended, so none can make another.
 */
export async function revokeKeys(person: SignInOwner): Promise<void> {
  const from = person.authUserId;
  const made = eq(apiKey.userId, person.id);
  const theirs = from ? or(made, eq(apiKey.switchedFrom, from)) : made;
  await systemDb.transaction(async (tx) => {
    // Making or replacing a key locks its owner's row. Waiting for those under way, in every account the
    // person can switch to, lets the update below see their keys.
    await tx.execute(sql`
      with recursive reach as (
        select ${person.id}::bigint as id
        union
        select r.child_user_id from super_account_relation r join reach on r.super_user_id = reach.id
      )
      select id from own_user
      where id in (select id from reach) or id in (select user_id from api_key where revoked_at is null and switched_from = ${from})
      order by id for update`);
    await tx.update(apiKey).set({ revokedAt: new Date() }).where(and(isNull(apiKey.revokedAt), theirs));
  });
}

/**
 * Ends mailed reset links not used yet. Only their rows hold a bare user id; the token itself is stored hashed.
 * It runs as the system, which alone may touch this table: call it after a transaction, not inside.
 */
export const endResetLinks = (authUserId: string) => systemDb.delete(verification).where(eq(verification.value, authUserId));

/** Stores the hash on the person's credential account and ends their sessions. Reset links end with `endResetLinks`. */
export async function setPassword(person: SignInOwner, passwordHash: string, tx: Tx | typeof db = db): Promise<void> {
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

/** After Better Auth changed a password: ends what it left signed in, and the other reset links. */
export async function invalidateSessions(authUserId: string): Promise<void> {
  await db.update(ownUser).set({ sessionInvalidatedAt: new Date() }).where(eq(ownUser.authUserId, authUserId));
  await endResetLinks(authUserId);
  // Better Auth ends the person's own sessions itself, but knows nothing of these.
  await db.delete(session).where(eq(session.switchedFrom, authUserId));
}

/** Removes identities with their accounts and sessions. */
export async function deleteSignIns(authUserIds: (string | null)[], tx: Tx | typeof db = db): Promise<void> {
  const ids = authUserIds.filter((id): id is string => id !== null);
  if (ids.length) await tx.delete(user).where(inArray(user.id, ids));
}
