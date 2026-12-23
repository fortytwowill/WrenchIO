import { type BetterAuthPlugin, betterAuth } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware } from "better-auth/api";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { setSessionCookie } from "better-auth/cookies";
import { genericOAuth } from "better-auth/plugins";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { config, isProduction, ssoProviderId, trustedOrigins } from "../config.ts";
import { addressKey } from "../lib/client-ip.ts";
import { resetLogin, tryLogin, tryReset } from "../lib/rate-limit.ts";
import { account, apiKey, db, ownUser, rateLimit, role, session, user, verification } from "../db/index.ts";
import { sendPasswordReset } from "../lib/emails.ts";
import { RoleType } from "../lib/enums.ts";
import { t } from "../i18n/index.ts";
import { localeFromTag } from "../../src/i18n/locales.ts";
import { allowedAdmins } from "../services/signup.ts";
import { domainUsesSso, provisionSsoPerson } from "../services/sso.ts";
import { mirrorPassword } from "./credentials.ts";
import { MAX_PASSWORD_LENGTH, MIN_PASSWORD_LENGTH, passwordProblem } from "./password.ts";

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
// Google and a single Microsoft tenant own the addresses they send; any other provider must say it verified one.
const trustedProviders = oauthProvider === "google" || oauthProvider === "microsoft" ? [oauthProvider] : [];

const accountKey = (email: unknown): string => String(email ?? "").trim().toLowerCase();
/** `clientIp` has replaced this header with the address Express resolved. */
const clientAddress = (request: Request) => addressKey(request.headers.get("x-forwarded-for") ?? undefined);

/** Signs in someone the server has already authenticated (sign-up, LDAP, account switch). Not reachable over HTTP. */
const serverSessions = {
  id: "server-sessions",
  endpoints: {
    startSession: createAuthEndpoint({ method: "POST", body: z.object({ userId: z.string() }) }, async (ctx) => {
      const found = await ctx.context.internalAdapter.findUserById(ctx.body.userId);
      if (!found) throw new APIError("UNAUTHORIZED");
      const created = await ctx.context.internalAdapter.createSession(found.id);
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

export const auth = betterAuth({
  baseURL: config.APP_URL,
  basePath: "/api/auth",
  secret: config.BETTER_AUTH_SECRET,
  trustedOrigins,
  database: drizzleAdapter(db, { provider: "pg", schema: { user, session, account, verification, rateLimit } }),
  emailAndPassword: {
    enabled: true,
    // Sign-up goes through /api/auth/signup, which also creates the company records.
    disableSignUp: true,
    minPasswordLength: MIN_PASSWORD_LENGTH,
    maxPasswordLength: MAX_PASSWORD_LENGTH,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user: who, url }) => {
      const [person] = await db
        .select({ enabled: ownUser.enabled, roleType: role.roleType })
        .from(ownUser)
        .innerJoin(role, eq(role.id, ownUser.roleId))
        .where(eq(ownUser.authUserId, who.id));
      // The super admin's address is public: its password comes from SUPER_ADMIN_PASSWORD only.
      if (!person?.enabled || person.roleType === RoleType.indexOf("ROLE_SUPER_ADMIN")) return;
      // Say so in the mail when using the link will delete API keys (see onPasswordReset).
      const keys = who.emailVerified
        ? []
        : await db
            .select({ id: apiKey.id })
            .from(apiKey)
            .innerJoin(ownUser, eq(apiKey.userId, ownUser.id))
            .where(eq(ownUser.authUserId, who.id))
            .limit(1);
      await sendPasswordReset(who.email, url, keys.length > 0);
    },
    onPasswordReset: async ({ user: who }) => {
      await mirrorPassword(who.id);
      // The reset link was mailed, so its user owns the address. Keys made before that may be a squatter's.
      if (who.emailVerified) return;
      await db.update(user).set({ emailVerified: true }).where(eq(user.id, who.id));
      const owners = db.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.authUserId, who.id));
      await db.delete(apiKey).where(inArray(apiKey.userId, owners));
    },
    password: {
      hash: (password) => Bun.password.hash(password),
      // Verifies the argon2id hashes made here and the BCrypt hashes carried over from the Java app.
      verify: ({ hash, password }) => Bun.password.verify(password, hash),
    },
  },
  account: { accountLinking: { enabled: true, trustedProviders } },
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
                mapProfileToUser: (profile: Record<string, unknown>) => ({
                  email: String(profile.email ?? profile.preferred_username ?? ""),
                }),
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
      }
      if (ctx.path !== "/reset-password" && ctx.path !== "/change-password") return;
      const problem = passwordProblem(String(ctx.body?.newPassword ?? ""));
      if (problem) {
        const locale = localeFromTag(ctx.headers?.get("x-locale") || ctx.headers?.get("accept-language"));
        throw new APIError("BAD_REQUEST", { code: "WEAK_PASSWORD", message: t(locale, problem.key, problem.params) });
      }
      // A new password always ends the other sessions.
      if (ctx.path === "/change-password") return { context: { body: { ...ctx.body, revokeOtherSessions: true } } };
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/sign-in/email" && ctx.context.newSession && ctx.request) {
        await resetLogin(accountKey(ctx.body?.email), clientAddress(ctx.request));
      }
    }),
  },
  databaseHooks: {
    // Email sign-up is off, so Better Auth only creates users for a first SSO sign-in.
    user: {
      create: {
        before: async (next) => {
          const admins = allowedAdmins();
          // A listed address opens its company even when others on its domain already did.
          const listed = admins.includes(next.email.toLowerCase());
          if (!listed && (admins.length || (await domainUsesSso(next.email)))) {
            throw new APIError("FORBIDDEN", { code: "INVITATION_REQUIRED", message: "You must be invited to your organization." });
          }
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
          await db.update(ownUser).set({ ssoProvider: made.providerId, ssoProviderId: made.accountId }).where(eq(ownUser.authUserId, made.userId));
        },
      },
      update: {
        after: async (changed) => {
          if (changed.providerId === "credential") await mirrorPassword(changed.userId);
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
          if (!person?.enabled || !person.active) {
            throw new APIError("FORBIDDEN", { code: "ACCOUNT_DISABLED", message: "This account is disabled." });
          }
          await db.update(ownUser).set({ lastLogin: new Date() }).where(eq(ownUser.id, person.id));
        },
      },
    },
  },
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
