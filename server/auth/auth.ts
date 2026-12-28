import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { setSessionCookie } from "better-auth/cookies";
import { genericOAuth } from "better-auth/plugins";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { addressProvingProviders, config, isProduction, ssoProviderId, trustedOrigins, trustedSsoProviders } from "../config.ts";
import { addressKey } from "../lib/client-ip.ts";
import { resetLogin, tryLogin, tryReset } from "../lib/rate-limit.ts";
import { account, db, systemDb, ownUser, rateLimit, role, session, user, verification } from "../db/index.ts";
import { sendPasswordReset } from "../lib/emails.ts";
import { logFailure } from "../lib/sentry.ts";
import { RoleType } from "../lib/enums.ts";
import { t } from "../i18n/index.ts";
import { localeFromTag } from "../i18n/locales.ts";
import { allowedAdmins } from "../services/signup.ts";
import { domainUsesSso, provisionSsoPerson } from "../services/sso.ts";
import { awaitsConfirmation, claimAccount, claimFromStranger, credentialHash, invalidateSessions, managedElsewhere, resetDeletesKeys, revokeKeys } from "./credentials.ts";
import { hashPassword, MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, passwordProblem, verifyPassword } from "./password.ts";
import { withHashedSessionTokens } from "./session-storage.ts";

const oauthProvider = ssoProviderId();

const discoveryUrl =
  config.OAUTH2_DISCOVERY_URL ??
  (oauthProvider === "google" ? "https://accounts.google.com/.well-known/openid-configuration" : undefined);
// Microsoft's shared endpoints cannot be checked for the issuer, and any tenant there can claim any address.
if (oauthProvider && (!discoveryUrl || (oauthProvider === "microsoft" && /\/(common|organizations|consumers)\//.test(discoveryUrl)))) {
  throw new Error(
    "OAUTH2_DISCOVERY_URL is required. For Microsoft: https://login.microsoftonline.com/<tenant-id>/v2.0/.well-known/openid-configuration",
  );
}
const trustedProviders = trustedSsoProviders();

/** What Better Auth itself answers. */
export const WRONG_PASSWORD = { code: "INVALID_EMAIL_OR_PASSWORD", message: "Invalid email or password" };
const accountKey = (email: unknown): string => String(email ?? "").trim().toLowerCase();
/** The password hash of each sign-in in progress, as it was before the password was checked. */
const hashAtStart = new WeakMap<Request, string | undefined>();
async function hashFor(email: string): Promise<string | undefined> {
  const [found] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  return found && credentialHash(found.id);
}
/** `clientIp` has replaced this header with the address Express resolved. */
const clientAddress = (request: Request) => addressKey(request.headers.get("x-forwarded-for") ?? undefined);

/** Signs in someone the server has already authenticated (sign-up, LDAP, account switch). Not reachable over HTTP. */
const serverSessions = {
  id: "server-sessions",
  endpoints: {
    startSession: createAuthEndpoint({ method: "POST", body: z.object({ userId: z.string(), switchedFrom: z.string().optional() }) }, async (ctx) => {
      const found = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
      if (!found) throw new APIError("UNAUTHORIZED");
      const created = await ctx.context.internalAdapter.createSession(found.id, false, { switchedFrom: ctx.body.switchedFrom });
      await setSessionCookie(ctx, { session: created, user: found });
      return ctx.json({ ok: true });
    }),
  },
} satisfies BetterAuthPlugin;

/**
 * Single sign-on may join a password account only when that account's address was proven (an invitation
 * token, a mailed link). Otherwise whoever registered the address first would receive its sign-in.
 */
async function refuseUnprovenLink(authUserId: string): Promise<void> {
  const [password] = await db
    .select({ id: account.id })
    .from(account)
    .where(and(eq(account.userId, authUserId), eq(account.providerId, "credential")));
  if (!password) return;
  const [identity] = await db.select({ verified: user.emailVerified }).from(user).where(eq(user.id, authUserId));
  if (!identity?.verified) {
    throw new APIError("FORBIDDEN", { code: "ACCOUNT_NOT_VERIFIED", message: "This account's e-mail address is not confirmed, so it cannot be linked to single sign-on." });
  }
}

/** Mails the link of a requested password reset, unless the account may not have one. */
async function mailReset(who: { id: string; email: string }, url: string): Promise<void> {
  const [person] = await db
    .select({ enabled: ownUser.enabled, roleType: role.roleType })
    .from(ownUser)
    .innerJoin(role, eq(role.id, ownUser.roleId))
    .where(eq(ownUser.authUserId, who.id));
  // The super admin's address is public: its password comes from SUPER_ADMIN_PASSWORD only.
  if (!person?.enabled || person.roleType === RoleType.indexOf("ROLE_SUPER_ADMIN")) return;
  if (await managedElsewhere(who.id)) return;
  // Say so in the mail when using the link will end API keys (see onPasswordReset).
  await sendPasswordReset(who.email, url, await resetDeletesKeys(who.id));
}

export const auth = betterAuth({
  baseURL: config.APP_URL,
  basePath: "/api/auth",
  secret: config.BETTER_AUTH_SECRET,
  trustedOrigins,
  // A failure Better Auth would show on its own page (a callback without state) goes to the sign-in page.
  onAPIError: { errorURL: new URL("/sign-in?sso=error", config.APP_URL).href },
  database: withHashedSessionTokens(drizzleAdapter(systemDb, { provider: "pg", schema: { user, session, account, verification, rateLimit } })),
  // These find sessions by user, where only the hash is known.
  disabledPaths: ["/list-sessions", "/revoke-session", "/revoke-other-sessions"],
  // The tokens of reset links and provider round trips, readable only by whoever holds the link.
  verification: { storeIdentifier: "hashed" },
  emailAndPassword: {
    enabled: true,
    // Sign-up goes through /api/auth/signup, which also creates the company records.
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    revokeSessionsOnPasswordReset: true,
    // Not awaited: an address without an account would be answered sooner, which tells the two apart.
    sendResetPassword: ({ user: who, url }) => {
      mailReset(who, url).catch(logFailure);
      return Promise.resolve();
    },
    onPasswordReset: async ({ user: who }, request) => {
      // Strangers' guesses may have used up the account's sign-in attempts; its owner has just shown who they are.
      if (request) await resetLogin(accountKey(who.email), clientAddress(request));
      await invalidateSessions(who.id);
      // The reset link was mailed, so its user owns the address.
      await claimAccount(who.id, { deleteKeys: true });
      const [person] = await db.select({ id: ownUser.id, authUserId: ownUser.authUserId }).from(ownUser).where(eq(ownUser.authUserId, who.id));
      if (person) await revokeKeys(person);
    },
    password: {
      hash: hashPassword,
      verify: ({ hash, password }) => verifyPassword(password, hash),
    },
  },
  account: {
    // Microsoft joins an existing account only by an address it says is verified (see mapProfileToUser).
    accountLinking: { enabled: true, trustedProviders: addressProvingProviders() },
    encryptOAuthTokens: true,
  },
  plugins: [
    serverSessions,
    genericOAuth({
      config: oauthProvider
        ? [
            {
              providerId: oauthProvider,
              clientId: config.OAUTH2_CLIENT_ID!,
              clientSecret: config.OAUTH2_CLIENT_SECRET!,
              discoveryUrl: discoveryUrl!,
              scopes: ["openid", "email", "profile"],
              // Microsoft Entra ID may only send preferred_username.
              ...(oauthProvider === "microsoft" && {
                mapProfileToUser: async (profile: Record<string, unknown>) => {
                  const email = String(profile.email ?? profile.preferred_username ?? "");
                  // Whoever manages the tenant's users can type any address there; this optional claim says its domain's owner verified it.
                  const emailVerified = !!profile.email && ["true", "1"].includes(String(profile.xms_edov).toLowerCase());
                  if (emailVerified) await claimFromStranger(email, oauthProvider, String(profile.sub));
                  return { email, emailVerified };
                },
              }),
            },
          ]
        : [],
    }),
  ],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      // Guessing one account's password, or mailing it over and over, from many addresses. Server-side
      // calls (no request) are limited by the route that makes them.
      if (ctx.request && (ctx.path === "/sign-in/email" || ctx.path === "/request-password-reset")) {
        const email = accountKey(ctx.body?.email);
        const allowed =
          ctx.path === "/sign-in/email" ? await tryLogin(email, clientAddress(ctx.request)) : await tryReset(email, clientAddress(ctx.request));
        if (!allowed) {
          throw new APIError("TOO_MANY_REQUESTS", { code: "TOO_MANY_ATTEMPTS", message: "Too many attempts. Please try again later." });
        }
        if (ctx.path === "/sign-in/email") hashAtStart.set(ctx.request, await hashFor(email));
      }
      if (ctx.path !== "/reset-password") return;
      const problem = passwordProblem(String(ctx.body?.newPassword ?? ""));
      if (problem) {
        const locale = localeFromTag(ctx.headers?.get("x-locale") || ctx.headers?.get("accept-language"));
        throw new APIError("BAD_REQUEST", { code: "WEAK_PASSWORD", message: t(locale, problem.key, problem.params) });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      const made = ctx.context.newSession;
      if (!made || !ctx.request) return;
      // A reset that finished while this sign-in was being checked has already ended the other sessions.
      // What it replaced or removed must not open one more.
      if (ctx.path === "/sign-in/email") {
        // Nor may a password open an account its directory or provider manages.
        // Locked, so a change that is still being saved counts too.
        if ((await credentialHash(made.user.id, db, true)) !== hashAtStart.get(ctx.request) || (await managedElsewhere(made.user.id))) {
          await ctx.context.internalAdapter.deleteSession(made.session.token);
          throw new APIError("UNAUTHORIZED", WRONG_PASSWORD);
        }
        await resetLogin(accountKey(ctx.body?.email), clientAddress(ctx.request));
      } else if (oauthProvider && ctx.path.startsWith("/callback/")) {
        const [link] = await db
          .select({ id: account.id })
          .from(account)
          .where(and(eq(account.userId, made.user.id), eq(account.providerId, oauthProvider)));
        if (!link) await ctx.context.internalAdapter.deleteSession(made.session.token);
      }
    }),
  },
  databaseHooks: {
    // Email sign-up is off, so Better Auth only creates users for a first SSO sign-in.
    user: {
      create: {
        before: async (next) => {
          // An account opened for an unchecked address would keep its creator's sign-in after the owner arrives.
          if (!trustedProviders.length && !next.emailVerified) {
            throw new APIError("FORBIDDEN", { code: "EMAIL_NOT_VERIFIED", message: "Your sign-in provider has not verified this e-mail address." });
          }
          const admins = allowedAdmins();
          // A listed address opens its company even when others on its domain already did.
          const listed = admins.includes(next.email.toLowerCase());
          if (!listed && (admins.length || (await domainUsesSso(next.email)))) {
            throw new APIError("FORBIDDEN", { code: "INVITATION_REQUIRED", message: "You must be invited to your organization." });
          }
          // Unverified, the account goes to whoever proves the address later (claimFromStranger).
          return { data: { ...next, emailVerified: next.emailVerified || addressProvingProviders().length > 0 } };
        },
        after: async (made) => {
          if (oauthProvider) await provisionSsoPerson(made, oauthProvider);
        },
      },
    },
    account: {
      create: {
        before: async (next) => {
          if (next.providerId !== "credential") await refuseUnprovenLink(next.userId);
        },
        after: async (made) => {
          if (made.providerId !== oauthProvider) return;
          // The directory sync finds its people by this binding, and must go on disabling those who leave.
          await db
            .update(ownUser)
            .set({ ssoProvider: made.providerId, ssoProviderId: made.accountId })
            .where(and(eq(ownUser.authUserId, made.userId), sql`${ownUser.ssoProvider} is distinct from 'LDAP'`));
        },
      },
      update: {
        after: async (changed) => {
          if (changed.providerId === "credential") await invalidateSessions(changed.userId);
        },
      },
    },
    session: {
      create: {
        before: async (next) => {
          const [person] = await db
            .select({ id: ownUser.id, enabled: ownUser.enabled, active: ownUser.enabledInSubscription })
            .from(ownUser)
            .where(eq(ownUser.authUserId, next.userId));
          // As for a wrong password: whoever just signed up with an address must not learn it was free.
          if (person && !person.enabled && (await awaitsConfirmation(person.id))) throw new APIError("UNAUTHORIZED", WRONG_PASSWORD);
          if (!person?.enabled || !person.active) {
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: "This account is disabled." });
          }
          await db.update(ownUser).set({ lastLogin: new Date() }).where(eq(ownUser.id, person.id));
        },
      },
    },
  },
  session: { additionalFields: { switchedFrom: { type: "string", required: false, input: false, returned: false } } },
  rateLimit: {
    enabled: isProduction,
    storage: "database",
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/request-password-reset": { window: 60, max: 5 },
    },
  },
  advanced: { cookiePrefix: "wrenchio", useSecureCookies: config.APP_URL.startsWith("https:") },
});
