import { randomBytes } from "node:crypto";
import { and, eq, exists, gt, inArray, isNull, ne, notExists, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { company, db, systemDb, ownUser, role, type Tx, userAppStats, userInvitation, userSettings, verificationToken } from "../db/index.ts";
import { createSignIn } from "../auth/credentials.ts";
import { assertValidPassword, hashPassword } from "../auth/password.ts";
import { config, ssoProviderId } from "../config.ts";
import { appLinks } from "../lib/app-links.ts";
import { actorOrNull } from "../lib/context.ts";
import { createdByActor } from "../lib/audit.ts";
import { sendMail } from "../lib/emails.ts";
import { Language, RoleType } from "../lib/enums.ts";
import { HttpError } from "../lib/errors.ts";
import { tryConsume } from "../lib/rate-limit.ts";
import { logFailure } from "../lib/sentry.ts";
import { hashToken } from "../lib/tokens.ts";
import type { Locale } from "../i18n/locales.ts";
import { createCompany, deleteCompany } from "./company.ts";
import type { MailLinkKind } from "./accounts.ts";
import { defaultRole, mayInviteInto } from "./roles.ts";
import { cleanText } from "./sanitize.ts";

const INVITATION_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
/** Java's Helper.generateStringId(). */
export const randomId = (): string =>
  Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"[n % 36]).join("");

/** An address is unique across companies, so the default handle sees all of them. */
export async function emailTaken(email: string, tx: Tx | typeof db = systemDb): Promise<boolean> {
  const [found] = await tx.select({ id: ownUser.id }).from(ownUser).where(eq(sql`lower(${ownUser.email})`, email.toLowerCase())).limit(1);
  return !!found;
}

/**
 * Deletes the company opened by a sign-up with this address that nobody confirmed while its link worked:
 * whoever typed the address must not keep it from its owner. Never one that was used or has other people.
 */
export async function dropLapsedSignUp(email: string, tx: Tx | typeof db = systemDb): Promise<void> {
  const links = (when?: SQL) =>
    tx
      .select({ x: sql`1` })
      .from(verificationToken)
      .where(and(eq(verificationToken.userId, ownUser.id), eq(verificationToken.payload, "activate"), when));
  const others = alias(ownUser, "others");
  const [lapsed] = await tx
    .select({ companyId: ownUser.companyId })
    .from(ownUser)
    .where(
      and(
        eq(sql`lower(${ownUser.email})`, email.toLowerCase()),
        eq(ownUser.ownsCompany, true),
        eq(ownUser.enabled, false),
        isNull(ownUser.lastLogin),
        exists(links()),
        notExists(links(gt(verificationToken.expiryDate, new Date()))),
        notExists(tx.select({ x: sql`1` }).from(others).where(and(eq(others.companyId, ownUser.companyId), ne(others.id, ownUser.id)))),
      ),
    );
  if (lapsed?.companyId) await deleteCompany(lapsed.companyId, tx);
}

/** Saves an invitation and returns the secret for its link. Only the hash is kept. */
export async function issueInvitation(email: string, roleId: number, tx: Tx | typeof db = db, mailed = false): Promise<string> {
  const token = randomBytes(32).toString("base64url");
  await tx.insert(userInvitation).values({
    ...createdByActor(),
    email,
    roleId,
    tokenHash: hashToken(token),
    expiresAt: new Date(Date.now() + INVITATION_LIFETIME_MS),
    mailed,
  });
  return token;
}

/** Ends every earlier link this company gave to the address. */
export async function revokeInvitations(email: string, companyId: number, tx: Tx | typeof db = db): Promise<void> {
  const members = tx.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.companyId, companyId));
  await tx.delete(userInvitation).where(and(eq(sql`lower(${userInvitation.email})`, email.toLowerCase()), inArray(userInvitation.createdBy, members)));
}

async function usableInvitation(tx: Tx, roleId: number, email: string, token: string | null | undefined) {
  if (!token?.trim()) return undefined;
  const hash = hashToken(token);
  const rows = await tx
    .select()
    .from(userInvitation)
    .where(and(eq(userInvitation.roleId, roleId), eq(sql`lower(${userInvitation.email})`, email)))
    // One link makes one account.
    .for("update");
  return rows.find((r) => r.tokenHash === hash && r.expiresAt && r.expiresAt > new Date());
}

type NewPerson = Omit<typeof ownUser.$inferInsert, "userSettingsId" | "appStatsId" | "username" | "rate">;

/** Inserts a person with the settings and statistics rows Java created alongside. */
export async function insertPerson(tx: Tx, values: NewPerson): Promise<number> {
  const [settings] = await tx
    .insert(userSettings)
    .values({
      emailNotified: true,
      emailUpdatesForWorkOrders: true,
      emailUpdatesForRequests: true,
      emailUpdatesForPurchaseOrders: true,
      statsForAssignedWorkOrders: true,
    })
    .returning({ id: userSettings.id });
  const [stats] = await tx.insert(userAppStats).values({}).returning({ id: userAppStats.id });
  const actorId = actorOrNull()?.id ?? null;
  const [person] = await tx
    .insert(ownUser)
    .values({ createdBy: actorId, updatedBy: actorId, ...values, username: randomId(), rate: 0, userSettingsId: settings!.id, appStatsId: stats!.id })
    .returning({ id: ownUser.id });
  return person!.id;
}

export interface SignupInput {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  phone: string;
  role?: { id: number } | null;
  invitationToken?: string | null;
  companyName?: string | null;
  employeesCount?: number;
  language?: Language | null;
  timeZone?: string | null;
  utmParams?: Partial<Record<"utm_source" | "utm_medium" | "utm_campaign" | "utm_term" | "utm_content" | "gclid" | "fbclid" | "referrer", string | null>> | null;
}

/**
 * Not enabled: the address first has to be confirmed by e-mail. It says no more, because the answer must
 * be the same when the address already has an account.
 */
export type SignupResult = { enabled: true; userId: number; authUserId: string } | { enabled: false };

const invalidInvitation = () => new HttpError(406, "accounts.invalidInvitation");
const isLocalhost = (url: string) => ["localhost", "127.0.0.1", "[::1]"].includes(new URL(url).hostname);
export const allowedAdmins = () =>
  config.ALLOWED_ORGANIZATION_ADMINS.split(",").map((a) => a.trim().toLowerCase()).filter(Boolean);

/** Java's UserService.signup: joins a company through an invitation, or creates one. */
export async function signUp(input: SignupInput, locale: Locale, options: { skipPasswordPolicy?: boolean } = {}): Promise<SignupResult> {
  if (!options.skipPasswordPolicy) assertValidPassword(input.password);
  const email = input.email.trim().toLowerCase();
  const firstName = cleanText(input.firstName);
  const lastName = cleanText(input.lastName);
  const passwordHash = await hashPassword(input.password);
  const roleId = input.role?.id;
  const utm = input.utmParams;
  const person = {
    email,
    firstName,
    lastName,
    phone: cleanText(input.phone),
    enabledInSubscription: true,
    language: input.language ? Language.indexOf(input.language) : null,
    utmSource: utm?.utm_source,
    utmMedium: utm?.utm_medium,
    utmCampaign: utm?.utm_campaign,
    utmTerm: utm?.utm_term,
    utmContent: utm?.utm_content,
    gclid: utm?.gclid,
    fbclid: utm?.fbclid,
    referrer: utm?.referrer,
  };

  const admins = allowedAdmins();
  const confirmByMail = roleId == null && config.INVITATION_VIA_EMAIL && !isLocalhost(config.APP_URL);
  // Single sign-on joins accounts by address, so beside it companies are only opened through the provider:
  // a password set by whoever typed the address first must not be waiting for its owner.
  const closed = ssoProviderId() !== undefined || (admins.length > 0 && !admins.includes(email));
  if (roleId == null && closed) throw new HttpError(406, "accounts.signupByInvitationOnly");
  if (confirmByMail && !config.EMAIL_NOTIFICATIONS) throw new HttpError(406, "accounts.mailDisabled");
  const mailToken = confirmByMail ? crypto.randomUUID() : null;

  const made = await db.transaction(async (tx) => {
    // Two sign-ups for one address wait for each other.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`signup:${email}`}))`);
    await dropLapsedSignUp(email, tx);
    const taken = await emailTaken(email, tx);
    // Where a new account is signed in at once the two cannot look the same, so the person is told.
    if (taken && confirmByMail) return null;
    const refuseTaken = () => {
      if (taken) throw new HttpError(422, "accounts.emailInUse");
    };

    let companyId: number;
    let newRoleId: number;
    let invitationId: number | null = null;
    let addressProven = false;
    if (roleId != null) {
      const [joined] = await tx.select().from(role).where(eq(role.id, roleId));
      if (!joined) throw new HttpError(406, "accounts.roleNotFound");
      // Role ids are small numbers anyone can guess, so joining takes the secret from an unexpired link.
      const invitation = await usableInvitation(tx, joined.id, email, input.invitationToken);
      if (!invitation) throw invalidInvitation();
      // A link lasts as long as its sender could send it: not once they are disabled or may no longer give the role. Bootstrap links have no sender.
      const sender =
        invitation.createdBy == null
          ? undefined
          : (
              await tx
                .select({ id: ownUser.companyId, enabled: ownUser.enabled, active: ownUser.enabledInSubscription, role: { id: role.id, code: role.code, roleType: role.roleType } })
                .from(ownUser)
                .innerJoin(role, eq(role.id, ownUser.roleId))
                .where(eq(ownUser.id, invitation.createdBy))
            )[0];
      if (invitation.createdBy != null && !(sender?.enabled && sender.active && (await mayInviteInto(sender.role, joined.id)))) throw invalidInvitation();
      const [target] =
        joined.companySettingsId === null && sender
          ? [{ id: sender.id }]
          : await tx.select({ id: company.id }).from(company).where(eq(company.companySettingsId, joined.companySettingsId ?? 0));
      if (!target?.id) throw new HttpError(406, "accounts.inviterNotFound");
      // Only now: without a valid link the answer must not depend on whether the address has an account.
      refuseTaken();
      companyId = target.id;
      newRoleId = joined.id;
      invitationId = invitation.id;
      addressProven = invitation.mailed;
    } else {
      refuseTaken();
      const created = await createCompany(tx, {
        name: cleanText(input.companyName) ?? null,
        employeesCount: input.employeesCount ?? 0,
        language: input.language,
        timeZone: input.timeZone,
      });
      companyId = created.companyId;
      newRoleId = (await defaultRole("ADMIN", tx))!.id;
    }

    // Only a mailed invitation proves the address: its sender never saw the link.
    const authUserId = await createSignIn(tx, { email, name: `${firstName} ${lastName}`.trim(), passwordHash, verified: addressProven });
    const userId = await insertPerson(tx, {
      ...person,
      authUserId,
      companyId,
      roleId: newRoleId,
      ownsCompany: roleId == null,
      enabled: !confirmByMail,
    });
    if (invitationId !== null) await tx.delete(userInvitation).where(eq(userInvitation.id, invitationId));
    if (mailToken) await saveMailToken(mailToken, userId, "activate", tx);
    return { userId, authUserId };
  });

  // Neither mail is awaited: how long the mail server takes would tell a new address from one with an account.
  if (!made) noticeOfSignup(email, locale).catch(logFailure);
  else if (mailToken) {
    void sendMail({
      to: [email],
      subjectKey: "email.signupSubject",
      template: "signup",
      params: { verifyTokenLink: confirmLink("activate", mailToken) },
      locale,
    });
  }
  return made && !confirmByMail ? { enabled: true, ...made } : { enabled: false };
}

/** Tells the owner of an account that someone tried to sign up with its address, at most now and then. */
async function noticeOfSignup(email: string, locale: Locale): Promise<void> {
  const [owner] = await db
    .select({ email: ownUser.email, roleType: role.roleType })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .where(eq(sql`lower(${ownUser.email})`, email));
  // The super admin's address is a placeholder, not a mailbox of this installation.
  if (!owner || owner.roleType === RoleType.indexOf("ROLE_SUPER_ADMIN") || !(await tryConsume("signupNotice", email))) return;
  await sendMail({
    to: [owner.email],
    subjectKey: "email.signupTakenSubject",
    template: "signup-taken",
    params: { signInLink: appLinks.signIn(owner.email) },
    locale,
  });
}

/** The page an account e-mail leads to. It asks before it does what the link is for. */
export const confirmLink = (action: MailLinkKind, token: string): string => appLinks.confirmAccount(action, token);

/** Links in account e-mails work for 20 minutes, and only for the action they were sent for. Only the hash is kept. */
export async function saveMailToken(token: string, userId: number, kind: MailLinkKind, tx: Tx | typeof db = db): Promise<void> {
  await tx.insert(verificationToken).values({ token: hashToken(token), userId, payload: kind, createdAt: new Date(), expiryDate: new Date(Date.now() + 20 * 60_000) });
}
