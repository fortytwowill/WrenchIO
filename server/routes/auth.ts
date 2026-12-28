import { zTimeZone } from "../lib/inputs.ts";
import { and, eq, or } from "drizzle-orm";
import { APIError } from "better-auth/api";
import { fromNodeHeaders } from "better-auth/node";
import { type Request, type Response, Router } from "express";
import { z } from "zod";
import { config, ssoProviderId } from "../config.ts";
import { appLinks } from "../lib/app-links.ts";
import { auth } from "../auth/auth.ts";
import { credentialHash, deleteSignIns, endResetLinks, endSessions, managedElsewhere, revokeKeys, setPassword, type SignInOwner, switchedFrom } from "../auth/credentials.ts";
import { assertValidPassword, hashPassword, verifyPassword } from "../auth/password.ts";
import { inSystem, limitAnonymous, limitPublicRead, requireClient, requireSession, requireSuperAdmin } from "../auth/require-actor.ts";
import { startSession } from "../auth/session.ts";
import { db, ownUser, superAccountRelation, verificationToken } from "../db/index.ts";
import { actor } from "../lib/context.ts";
import { sendMail } from "../lib/emails.ts";
import { Language } from "../lib/enums.ts";
import { badRequest, forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, ok } from "../lib/http.ts";
import { addressKey } from "../lib/client-ip.ts";
import { publicJson } from "../lib/nul-byte-guard.ts";
import { orTooManyRequests, resetLimit, resetLogin, tryConsume, tryLogin, tryReset } from "../lib/rate-limit.ts";
import { localeOf, t } from "../i18n/index.ts";
import { deleteAccount, findByEmail, type MailLinkKind, mailTokenOwner } from "../services/accounts.ts";
import { ldapAuthenticate } from "../services/ldap.ts";
import { confirmLink, saveMailToken, signUp } from "../services/signup.ts";
import { userDtoById } from "../services/users.ts";
import { logFailure } from "../lib/sentry.ts";
import { asSystem } from "../db/scope.ts";

export const publicRouter = Router();
export const router = Router();

publicRouter.get("/auth/providers", limitPublicRead, inSystem, (_req, res) => {
  res.json({ sso: ssoProviderId() ?? null, ldap: Boolean(config.LDAP_URL) });
});

/** As long as the columns take. */
const text = z.string().max(255);
const optionalText = text.nullish();
const signupBody = z.object({
  email: text.trim().pipe(z.email()),
  password: z.string().min(1),
  firstName: text.trim().min(1),
  lastName: text.trim().min(1),
  phone: text.default(""),
  role: z.object({ id: z.coerce.number().int() }).nullish(),
  invitationToken: optionalText,
  companyName: optionalText,
  employeesCount: z.coerce.number().int().min(0).default(0),
  // The web app sends its locale ("EN-CA"); Java's enum only knows the language.
  language: z.preprocess(
    (v) => (typeof v === "string" && !(Language as readonly string[]).includes(v) ? v.split(/[-_]/)[0]!.toUpperCase() : v),
    z.enum(Language).nullish(),
  ),
  timeZone: zTimeZone.nullish(),
  utmParams: z
    .object({
      utm_source: optionalText,
      utm_medium: optionalText,
      utm_campaign: optionalText,
      utm_term: optionalText,
      utm_content: optionalText,
      gclid: optionalText,
      fbclid: optionalText,
      referrer: z.string().max(2000).nullish(),
    })
    .nullish(),
});

publicRouter.post("/auth/signup", limitAnonymous, publicJson, inSystem, async (req, res) => {
  const made = await signUp(body(req, signupBody), localeOf(req));
  if (!made.enabled) {
    res.json({ success: true, message: t(localeOf(req), "accounts.checkMailbox"), user: null, refreshToken: null });
    return;
  }
  await startSession(req, res, made.authUserId);
  res.json({ success: true, message: "OK", user: await userDtoById(made.userId), refreshToken: null });
});

/**
 * After starting a session for someone who knew the password `held` is the hash of. Replaced meanwhile, also by a
 * change still being saved: nothing may stay signed in on the old one.
 */
async function endIfReplaced(person: SignInOwner, held: string): Promise<boolean> {
  if (held === (await credentialHash(person.authUserId!, db, true))) return false;
  await endSessions(person);
  return true;
}

publicRouter.post("/auth/signin-ldap", limitAnonymous, publicJson, inSystem, async (req, res) => {
  const input = body(req, z.object({ username: z.string().trim().min(1), password: z.string().min(1) }));
  // Before any account is looked up, so the answer is the same for all of them.
  if (!config.LDAP_URL) throw new HttpError(403, "accounts.ldapDisabled");
  const key = input.username.toLowerCase();
  const address = addressKey(req.ip);
  await orTooManyRequests(tryLogin(key, address));
  const local = input.username.includes("@") ? await findByEmail(input.username) : undefined;
  if (local && local.ssoProvider !== "LDAP") {
    // A local account typed into the LDAP form signs in with its own password.
    const held = local.authUserId ? await credentialHash(local.authUserId) : undefined;
    if (!held || !(await verifyPassword(input.password, held)) || (await managedElsewhere(local.authUserId!))) throw new HttpError(403, "accounts.invalidCredentials");
    await startSession(req, res, local.authUserId);
    if (await endIfReplaced(local, held)) throw new HttpError(403, "accounts.invalidCredentials");
  } else {
    await startSession(req, res, await ldapAuthenticate(input.username, input.password, address));
  }
  await resetLogin(key, address);
  res.json(ok());
});

/** Opening a link changes nothing: mail scanners and browsers open them by themselves. The page asks, then POSTs. */
const askFirst = (action: MailLinkKind) => (req: Request, res: Response) => {
  res.redirect(302, confirmLink(action, typeof req.query.token === "string" ? req.query.token : ""));
};
const linkBody = z.object({ token: z.string().min(1).max(255) });

async function linkOwner(req: Request, kind: MailLinkKind) {
  const person = await mailTokenOwner(body(req, linkBody).token, kind);
  if (!person) throw badRequest("accounts.invalidLink");
  return person;
}

publicRouter.get("/auth/activate-account", limitAnonymous, inSystem, askFirst("activate"));
publicRouter.post("/auth/activate-account", limitAnonymous, publicJson, inSystem, async (req, res) => {
  const person = await linkOwner(req, "activate");
  await db.transaction(async (tx) => {
    // Using the link does not prove the address: its owner may confirm a sign-up they never made, while
    // someone else knows the password. Only a password reset proves it.
    await tx.update(ownUser).set({ enabled: true, enabledInSubscription: true }).where(eq(ownUser.id, person.id));
    await tx.delete(verificationToken).where(eq(verificationToken.userId, person.id));
  });
  res.json({ ...ok(), email: person.email });
});

publicRouter.get("/auth/delete-account-confirm", limitAnonymous, inSystem, askFirst("delete"));
publicRouter.post("/auth/delete-account-confirm", limitAnonymous, publicJson, inSystem, async (req, res) => {
  const person = await linkOwner(req, "delete");
  await db.delete(verificationToken).where(eq(verificationToken.userId, person.id));
  await deleteAccount(person);
  res.json(ok());
});

/** The address comes as ?email=, JSON, or the form the old web page posted. */
async function emailParam(req: Request): Promise<string> {
  const sent: unknown = req.body;
  let value: unknown = req.query.email ?? (sent && typeof sent === "object" && "email" in sent ? sent.email : undefined);
  const type = req.get("content-type") ?? "";
  if (value === undefined && /multipart\/form-data|x-www-form-urlencoded/.test(type)) {
    if (!(Number(req.get("content-length")) <= 4096)) throw badRequest("errors.invalidField", { field: "email" });
    const raw = Buffer.concat(await Array.fromAsync(req as AsyncIterable<Buffer>));
    const form = await new Response(raw, { headers: { "content-type": type } }).formData();
    value = form.get("email");
  }
  if (typeof value !== "string" || !value.trim()) throw badRequest("errors.invalidField", { field: "email" });
  return value.trim().toLowerCase();
}

async function requestReset(req: Request, res: Response): Promise<void> {
  const email = await emailParam(req);
  await orTooManyRequests(tryReset(email, addressKey(req.ip)));
  if (!config.EMAIL_NOTIFICATIONS) throw new HttpError(406, "accounts.mailDisabled");
  // The reply is the same whether or not the address exists.
  await auth.api
    .requestPasswordReset({ body: { email, redirectTo: appLinks.resetPassword() }, headers: fromNodeHeaders(req.headers) })
    .catch((error: unknown) => {
      if (!(error instanceof APIError)) logFailure(error);
    });
  res.json(ok(t(localeOf(req), "accounts.resetSent")));
}
publicRouter.get("/auth/resetpwd", limitAnonymous, inSystem, (req, res) => {
  res.redirect(302, appLinks.recoverPassword(typeof req.query.email === "string" ? req.query.email : undefined));
});
publicRouter.post("/auth/resetpwd", limitAnonymous, publicJson, inSystem, requestReset);

router.get("/auth/me", async (req, res) => {
  const me = await userDtoById(actor().id);
  const from = me.parentSuperAccount && (await switchedFrom(req.credential!));
  // Only a session that came from a super account can go back, and only to that one. It is in another company.
  const [origin] = from
    ? await asSystem(() =>
        db
          .select({ id: ownUser.id })
          .from(superAccountRelation)
          .innerJoin(ownUser, eq(ownUser.id, superAccountRelation.superUserId))
          .where(and(eq(superAccountRelation.childUserId, me.id), eq(ownUser.authUserId, from))),
      )
    : [];
  res.json({ ...me, parentSuperAccount: origin ? { ...me.parentSuperAccount, superUserId: origin.id } : null });
});

router.post("/auth/updatepwd", async (req, res) => {
  const input = body(req, z.object({ oldPassword: z.string().min(1), newPassword: z.string().min(1), revokeApiKeys: z.boolean().default(false) }));
  assertValidPassword(input.newPassword);
  const person = actor().user;
  await orTooManyRequests(tryConsume("oldPassword", `${person.id}`));
  const hash = await db.transaction(async (tx) => {
    // Checked against what sign-in reads now, and locked: a password reset finishing meanwhile is not overwritten.
    const current = person.authUserId ? await credentialHash(person.authUserId, tx, true) : undefined;
    if (!current || !(await verifyPassword(input.oldPassword, current))) throw new HttpError(406, "accounts.invalidCredentials");
    const next = await hashPassword(input.newPassword);
    await setPassword(person, next, tx);
    return next;
  });
  if (person.authUserId) await endResetLinks(person.authUserId);
  await resetLimit("oldPassword", `${person.id}`);
  if (input.revokeApiKeys) await revokeKeys(person);
  // Every session ended above; this browser gets a new one.
  if (!req.get("x-api-key")) {
    await startSession(req, res, person.authUserId);
    if (await endIfReplaced(person, hash)) throw new HttpError(406, "accounts.invalidCredentials");
  }
  res.json(ok());
});

router.post("/auth/logout-all", async (_req, res) => {
  await endSessions(actor().user);
  await revokeKeys(actor().user);
  res.json(ok("Logged out from all devices successfully"));
});

router.post("/auth/switch-account", requireClient, requireSession, async (req, res) => {
  // The other account is in another company.
  await asSystem(async () => {
    const targetId = intParam(req);
    const me = actor().id;
    const from = await switchedFrom(req.credential!);
    const relations = await db
      .select()
      .from(superAccountRelation)
      .where(
        or(
          and(eq(superAccountRelation.superUserId, me), eq(superAccountRelation.childUserId, targetId)),
          and(eq(superAccountRelation.superUserId, targetId), eq(superAccountRelation.childUserId, me)),
        ),
      );
    if (!relations.length) throw forbidden();
    // A super account switches to its children; a child switches back to its parent.
    const down = relations.some((r) => r.superUserId === me);
    const [target] = await db.select().from(ownUser).where(eq(ownUser.id, targetId));
    if (!target?.enabled) throw forbidden();
    // Whoever holds the child's own sign-in is not the super account's owner.
    if (!down && (!from || from !== target.authUserId)) throw forbidden();
    // The first in a chain of switches is the person behind it.
    await startSession(req, res, target.authUserId, down ? (from ?? actor().user.authUserId ?? undefined) : undefined);
    res.json(ok());
  });
});

router.post("/auth/delete-account-request", async (_req, res) => {
  if (!config.EMAIL_NOTIFICATIONS) throw new HttpError(406, "accounts.mailDisabled");
  const me = actor();
  await orTooManyRequests(tryConsume("deleteAccount", `${me.id}`));
  const token = crypto.randomUUID();
  await saveMailToken(token, me.id, "delete");
  await sendMail({
    to: [me.email],
    subjectKey: "email.deleteAccountSubject",
    template: "delete-account",
    params: {
      deleteConfirmLink: confirmLink("delete", token),
      ownsCompany: me.ownsCompany,
      companyName: me.company.name ?? "",
    },
    locale: me.locale,
  });
  res.json(ok("Account deletion link sent successfully"));
});

// The two :username routes are the platform operator's, across companies.
router.get("/auth/:username", requireSuperAdmin, async (req, res) => {
  const found = await findByEmail(String(req.params.username));
  if (!found) throw notFound();
  res.json(await userDtoById(found.id));
});

router.delete("/auth/:username", requireSuperAdmin, async (req, res) => {
  const [found] = await db.select().from(ownUser).where(eq(ownUser.username, String(req.params.username)));
  // Without its owner a company cannot be deleted by anyone, and directory sign-in loses its company.
  if (found?.ownsCompany) throw new HttpError(406, "errors.forbidden");
  if (found) {
    await db.transaction(async (tx) => {
      await tx.delete(ownUser).where(eq(ownUser.id, found.id));
      await deleteSignIns([found.authUserId], tx);
    });
  }
  res.type("text/plain").send(String(req.params.username));
});
