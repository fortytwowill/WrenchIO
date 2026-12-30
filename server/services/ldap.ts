import { and, desc, eq, isNull, notInArray, or, sql } from "drizzle-orm";
import { Client, type Entry, InvalidCredentialsError } from "ldapts";
import { config } from "../config.ts";
import { account, db, ownUser, type Tx, user } from "../db/index.ts";
import { createSignIn, endSessions, LDAP_ENTRY } from "../auth/credentials.ts";
import { hashPassword } from "../auth/password.ts";
import { unitsOf } from "../lib/dn.ts";
import type { UserRow } from "../lib/dto.ts";
import { RoleCode } from "../lib/enums.ts";
import { HttpError } from "../lib/errors.ts";
import { orTooManyRequests, resetLogin, tryLogin } from "../lib/rate-limit.ts";
import { revokeApiKeys } from "./accounts.ts";
import { defaultRole } from "./roles.ts";
import { cleanText } from "./sanitize.ts";
import { insertPerson } from "./signup.ts";
import { logFailure } from "../lib/sentry.ts";

const USERNAME = config.LDAP_ATTR_USERNAME;
const OBJECT_CLASS = config.LDAP_OBJECT_CLASS;
/** The company LDAP people join is the one this address owns. */
const ORG_ADMIN = config.LDAP_ORG_ADMIN.trim().toLowerCase();

/** RFC 4515 escaping, so a sign-in name cannot change the search filter. */
const escapeFilter = (value: string) => value.replace(/[\\*()\0]/g, (c) => `\\${c.charCodeAt(0).toString(16).padStart(2, "0")}`);

const searchBases = () => {
  const bases = config.LDAP_USER_SEARCH_BASE.split("|").map((b) => b.trim());
  return bases.map((base) => [base, config.LDAP_BASE_DN].filter(Boolean).join(","));
};

async function withDirectory<T>(run: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ url: config.LDAP_URL!, timeout: 10_000, connectTimeout: 10_000 });
  try {
    if (config.LDAP_MANAGER_DN) await client.bind(config.LDAP_MANAGER_DN, config.LDAP_MANAGER_PASSWORD);
    return await run(client);
  } finally {
    await client.unbind();
  }
}

/** What names an entry for good, by directory product. A user name can be given to the next person. */
const ENTRY_IDS = ["entryUUID", "objectGUID", "nsUniqueId", "ipaUniqueID", "GUID"];

function entryId(entry: Entry): string | undefined {
  const [id] = ENTRY_IDS.flatMap((name) => entry[name] ?? []);
  return Buffer.isBuffer(id) ? id.toString("hex") : id;
}

const rememberEntry = (tx: Tx | typeof db, authUserId: string, id: string) =>
  tx.insert(account).values({ id: crypto.randomUUID(), userId: authUserId, providerId: LDAP_ENTRY, accountId: id });

async function search(client: Client, filter: string): Promise<Entry[]> {
  const found: Entry[] = [];
  for (const base of searchBases()) {
    const { searchEntries } = await client.search(base, {
      scope: "sub",
      filter,
      paged: true,
      // These have to be asked for by name.
      attributes: ["*", ...ENTRY_IDS],
      explicitBufferAttributes: ["objectGUID", "GUID"],
    });
    found.push(...searchEntries);
  }
  return found;
}

const attribute = (entry: Entry, name: string): string | undefined => {
  const value = [entry[name]].flat()[0];
  return value === undefined ? undefined : String(value).trim() || undefined;
};

const userFilter = (username: string) =>
  config.LDAP_USER_SEARCH_FILTER.replaceAll("{0}", username === "*" ? "*" : escapeFilter(username));

function details(username: string, entry: Entry) {
  return {
    email: (attribute(entry, config.LDAP_EMAIL_ATTRIBUTE) ?? (username.includes("@") ? username : `${username}@local`)).toLowerCase(),
    firstName: cleanText(attribute(entry, config.LDAP_FIRST_NAME_ATTRIBUTE) ?? username),
    lastName: cleanText(attribute(entry, config.LDAP_LAST_NAME_ATTRIBUTE) ?? ""),
    phone: cleanText(attribute(entry, config.LDAP_PHONE_ATTRIBUTE)) ?? null,
    jobTitle: cleanText(attribute(entry, config.LDAP_JOB_TITLE_ATTRIBUTE)) ?? null,
  };
}

/** `ou=ROLE_CODE|…`, matched against the organisational units of the person's DN. */
async function roleFor(dn: string): Promise<number> {
  const mappings = new Map(
    config.LDAP_GROUP_ROLE_MAPPINGS.split("|")
      .map((pair) => pair.split("="))
      .filter((kv) => kv.length === 2)
      .map(([ou, code]) => [ou!.trim().toLowerCase(), code!.trim().toUpperCase()]),
  );
  const mapped = unitsOf(dn)
    .map((unit) => mappings.get(unit.toLowerCase()))
    .find(Boolean);
  const code = RoleCode.find((c) => c === mapped) ?? RoleCode.find((c) => c === config.LDAP_DEFAULT_ROLE) ?? "LIMITED_TECHNICIAN";
  const found = await defaultRole(code);
  if (!found) throw new HttpError(500, "accounts.ldapNoRole");
  return found.id;
}

async function ldapCompanyId(): Promise<number | undefined> {
  if (!ORG_ADMIN) return undefined;
  const [owner] = await db
    .select({ companyId: ownUser.companyId })
    .from(ownUser)
    .where(and(eq(sql`lower(${ownUser.email})`, ORG_ADMIN), eq(ownUser.ownsCompany, true)));
  return owner?.companyId ?? undefined;
}

async function createLdapPerson(username: string, entry: Entry, companyId: number): Promise<number> {
  const found = details(username, entry);
  const passwordHash = await hashPassword(crypto.randomUUID());
  const roleId = await roleFor(entry.dn);
  return db.transaction(async (tx) => {
    const authUserId = await createSignIn(tx, {
      email: found.email,
      name: `${found.firstName} ${found.lastName}`.trim(),
      passwordHash,
      verified: true,
    });
    const entryKey = entryId(entry);
    if (entryKey) await rememberEntry(tx, authUserId, entryKey);
    return insertPerson(tx, {
      ...found,
      authUserId,
      companyId,
      roleId,
      ownsCompany: false,
      enabled: true,
      enabledInSubscription: true,
      createdViaSso: true,
      ssoProvider: "LDAP",
      ssoProviderId: username,
    });
  });
}

/** The account of an entry the directory calls `name`. */
async function personOf(entry: Entry, name: string): Promise<UserRow | undefined> {
  const id = entryId(entry);
  const remembered = db.select({ userId: account.userId }).from(account).where(eq(account.providerId, LDAP_ENTRY));
  if (id) {
    const [known] = await db
      .select({ person: ownUser })
      .from(ownUser)
      .innerJoin(account, eq(account.userId, ownUser.authUserId))
      .where(and(eq(account.providerId, LDAP_ENTRY), eq(account.accountId, id)));
    if (known) return known.person;
  }
  const [found] = await db
    .select()
    .from(ownUser)
    .where(
      and(
        eq(ownUser.ssoProvider, "LDAP"),
        eq(sql`lower(${ownUser.ssoProviderId})`, name.toLowerCase()),
        // An account that remembers another entry belongs to an earlier holder of the name.
        id ? or(isNull(ownUser.authUserId), notInArray(ownUser.authUserId, remembered)) : undefined,
      ),
    )
    .orderBy(desc(ownUser.id));
  // From before entries were remembered. A disabled one may be the account of someone who left.
  if (id && found?.enabled && found.authUserId) await rememberEntry(db, found.authUserId, id);
  return found;
}

/** Checks a directory password and returns the person to sign in, creating them the first time. */
export async function ldapAuthenticate(input: string, password: string, address: string): Promise<string> {
  if (!config.LDAP_URL) throw new HttpError(403, "accounts.ldapDisabled");
  if (!ORG_ADMIN) throw new HttpError(500, "accounts.ldapNoOrgAdmin");
  // An empty password is an anonymous bind, which directories accept for any DN.
  if (!password) throw new HttpError(403, "accounts.invalidCredentials");

  let byEmail: UserRow | undefined;
  if (input.includes("@")) {
    const [found] = await db.select().from(ownUser).where(eq(sql`lower(${ownUser.email})`, input.toLowerCase()));
    if (found?.ssoProvider === "LDAP") byEmail = found;
  }
  let searched = input;
  const entry = await withDirectory(async (client) => {
    let matches = await search(client, userFilter(input));
    if (!matches.length && byEmail?.ssoProviderId) {
      searched = byEmail.ssoProviderId;
      matches = await search(client, userFilter(searched));
    }
    if (matches.length !== 1) return null;
    // Counted on the entry found, not the typed text: a directory reads many spellings as one name.
    const attempts = `ldap:${matches[0]!.dn.toLowerCase()}`;
    await orTooManyRequests(tryLogin(attempts, address));
    try {
      await client.bind(matches[0]!.dn, password);
    } catch (error) {
      if (!(error instanceof InvalidCredentialsError)) throw error;
      return null;
    }
    await resetLogin(attempts, address);
    return matches[0]!;
  });
  if (!entry) throw new HttpError(403, "accounts.invalidCredentials");

  // The directory's own spelling, so every spelling typed is one person here too. The typed text only counts
  // where the entry has no name: the search may match it to something people edit themselves.
  const name = attribute(entry, USERNAME);
  const person = await personOf(entry, name ?? searched);
  let id: number;
  if (person) {
    id = person.id;
    await db.update(ownUser).set({ roleId: await roleFor(entry.dn), ssoProviderId: name }).where(eq(ownUser.id, id));
  } else {
    const companyId = await ldapCompanyId();
    if (!companyId) throw new HttpError(500, "accounts.ldapNoCompany");
    // With neither, two spellings of the typed text would open two accounts.
    if (!name && !attribute(entry, config.LDAP_EMAIL_ATTRIBUTE)) throw new HttpError(500, "accounts.ldapNoName");
    id = await createLdapPerson(name ?? input, entry, companyId);
  }
  const [signIn] = await db.select({ authUserId: ownUser.authUserId }).from(ownUser).where(eq(ownUser.id, id));
  if (!signIn?.authUserId) throw new HttpError(403, "errors.accountDisabled");
  return signIn.authUserId;
}

/** Java's scheduled syncLdapUsers(): brings the organisation admin's company in line with the directory. */
export async function syncLdapUsers(): Promise<void> {
  if (!config.LDAP_SYNC_ENABLED || !config.LDAP_URL) return;
  const companyId = await ldapCompanyId();
  if (!companyId) return;
  const create = config.LDAP_SYNC_CREATE;
  const update = config.LDAP_SYNC_UPDATE;
  const disable = config.LDAP_SYNC_DISABLE;

  // A directory error throws here, and an answer with no entries stops below: neither may disable everyone.
  const filter = config.LDAP_USER_SEARCH_FILTER ? userFilter("*") : `(objectClass=${escapeFilter(OBJECT_CLASS)})`;
  const entries = await withDirectory((client) => search(client, filter));
  if (!entries.length) return logFailure(new Error("LDAP sync skipped: no entry read from the directory"));
  const directory = new Map(entries.flatMap((entry) => {
    const name = attribute(entry, USERNAME);
    return name ? [[name, entry] as const] : [];
  }));
  const entryById = new Map(entries.flatMap((entry) => {
    const id = entryId(entry);
    return id ? [[id, entry] as const] : [];
  }));

  const members = await db.select().from(ownUser).where(and(eq(ownUser.companyId, companyId), eq(ownUser.ssoProvider, "LDAP")));
  const remembered = await db.select({ userId: account.userId, id: account.accountId }).from(account).where(eq(account.providerId, LDAP_ENTRY));
  const idOf = new Map(remembered.map((r) => [r.userId, r.id]));
  const taken = new Set(remembered.map((r) => entryById.get(r.id)));
  for (const member of members) {
    const name = member.ssoProviderId;
    if (!name) continue;
    try {
      // By name only for an account that remembers no entry, or while the directory gives no ids.
      const ownId = entryById.size ? idOf.get(member.authUserId ?? "") : undefined;
      const named = directory.get(name);
      const entry = ownId ? entryById.get(ownId) : named && !taken.has(named) ? named : undefined;
      if (entry && !ownId) {
        taken.add(entry);
        const id = entryId(entry);
        if (id && member.authUserId) {
          // It may be the account of someone who left, and the entry the next person's: an administrator decides.
          if (!member.enabled) continue;
          await rememberEntry(db, member.authUserId, id);
        }
      }
      if (!entry) {
        if (disable && member.enabled) {
          await db.transaction(async (tx) => {
            await tx.update(ownUser).set({ enabled: false }).where(eq(ownUser.id, member.id));
            await revokeApiKeys(member.id, tx);
            await endSessions(member, tx);
          });
        }
        continue;
      }
      if (update) {
        const email = attribute(entry, config.LDAP_EMAIL_ATTRIBUTE)?.toLowerCase();
        const firstName = cleanText(attribute(entry, config.LDAP_FIRST_NAME_ATTRIBUTE));
        const lastName = cleanText(attribute(entry, config.LDAP_LAST_NAME_ATTRIBUTE));
        const ssoProviderId = attribute(entry, USERNAME);
        const changes = {
          ...(ssoProviderId && ssoProviderId !== name ? { ssoProviderId } : {}),
          ...(email && email !== member.email ? { email } : {}),
          ...(firstName && firstName !== member.firstName ? { firstName } : {}),
          ...(lastName && lastName !== member.lastName ? { lastName } : {}),
        };
        if (Object.keys(changes).length) {
          await db.transaction(async (tx) => {
            await tx.update(ownUser).set(changes).where(eq(ownUser.id, member.id));
            if (changes.email && member.authUserId) await tx.update(user).set({ email: changes.email }).where(eq(user.id, member.authUserId));
          });
        }
      }
      // Disabling by an administrator clears both marks, and only an administrator undoes it.
      if (disable && !member.enabled && member.enabledInSubscription) await db.update(ownUser).set({ enabled: true }).where(eq(ownUser.id, member.id));
    } catch (error) {
      // One clash (an address already in use) must not keep the rest from being updated or disabled.
      logFailure(error, `LDAP sync: could not update ${name}`);
    }
  }
  if (create) {
    for (const [name, entry] of directory) {
      if (taken.has(entry)) continue;
      // One clash (an address already in use) must not stop the rest.
      await createLdapPerson(name, entry, companyId).catch((error: unknown) => logFailure(error, `LDAP sync: could not add ${name}`));
    }
  }
}
