import { and, eq, sql } from "drizzle-orm";
import { Client, type Entry, InvalidCredentialsError } from "ldapts";
import { config } from "../config.ts";
import { db, ownUser, user } from "../db/index.ts";
import { createSignIn, endSessions } from "../auth/credentials.ts";
import { hashPassword } from "../auth/password.ts";
import type { UserRow } from "../lib/dto.ts";
import { RoleCode } from "../lib/enums.ts";
import { HttpError } from "../lib/errors.ts";
import { orTooManyRequests, resetLogin, tryLogin } from "../lib/rate-limit.ts";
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

async function search(client: Client, filter: string): Promise<Entry[]> {
  const found: Entry[] = [];
  for (const base of searchBases()) {
    const { searchEntries } = await client.search(base, { scope: "sub", filter, paged: true });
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
  const mapped = dn
    .split(",")
    .filter((part) => part.toLowerCase().startsWith("ou="))
    .map((part) => mappings.get(part.slice(3).trim().toLowerCase()))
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

const byLdapName = async (username: string): Promise<UserRow | undefined> => {
  const [found] = await db
    .select()
    .from(ownUser)
    .where(and(eq(ownUser.ssoProvider, "LDAP"), eq(sql`lower(${ownUser.ssoProviderId})`, username.toLowerCase())));
  return found;
};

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
  // Set when the typed address finds nothing and the name kept for its owner does.
  let person: UserRow | undefined;
  const entry = await withDirectory(async (client) => {
    let matches = await search(client, userFilter(input));
    if (!matches.length && byEmail?.ssoProviderId) {
      person = byEmail;
      matches = await search(client, userFilter(byEmail.ssoProviderId));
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

  // The directory's own spelling, so every spelling typed is one person here too.
  const name = attribute(entry, USERNAME);
  person ??= (name ? await byLdapName(name) : undefined) ?? (await byLdapName(input));
  let id: number;
  if (person) {
    id = person.id;
    await db.update(ownUser).set({ roleId: await roleFor(entry.dn) }).where(eq(ownUser.id, id));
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

  // A directory error throws here: an empty answer must never disable everyone.
  const filter = config.LDAP_USER_SEARCH_FILTER ? userFilter("*") : `(objectClass=${escapeFilter(OBJECT_CLASS)})`;
  const entries = await withDirectory((client) => search(client, filter));
  const directory = new Map(entries.flatMap((entry) => {
    const name = attribute(entry, USERNAME);
    return name ? [[name, entry] as const] : [];
  }));

  const members = await db.select().from(ownUser).where(and(eq(ownUser.companyId, companyId), eq(ownUser.ssoProvider, "LDAP")));
  const known = new Map(members.filter((m) => m.ssoProviderId).map((m) => [m.ssoProviderId!, m]));
  for (const [name, member] of known) {
    try {
      const entry = directory.get(name);
      if (!entry) {
        if (disable && member.enabled) {
          await db.update(ownUser).set({ enabled: false }).where(eq(ownUser.id, member.id));
          await endSessions(member);
        }
        continue;
      }
      if (update) {
        const email = attribute(entry, config.LDAP_EMAIL_ATTRIBUTE)?.toLowerCase();
        const firstName = cleanText(attribute(entry, config.LDAP_FIRST_NAME_ATTRIBUTE));
        const lastName = cleanText(attribute(entry, config.LDAP_LAST_NAME_ATTRIBUTE));
        const changes = {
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
      if (disable && !member.enabled) await db.update(ownUser).set({ enabled: true }).where(eq(ownUser.id, member.id));
    } catch (error) {
      // One clash (an address already in use) must not keep the rest from being updated or disabled.
      logFailure(error, `LDAP sync: could not update ${name}`);
    }
  }
  if (create) {
    for (const [name, entry] of directory) {
      if (known.has(name)) continue;
      // One clash (an address already in use) must not stop the rest.
      await createLdapPerson(name, entry, companyId).catch((error: unknown) => logFailure(error, `LDAP sync: could not add ${name}`));
    }
  }
}
