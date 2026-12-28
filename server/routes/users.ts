import { zName, zAmount, zShort, zRef, zRequiredRef } from "../lib/inputs.ts";
import { workingRoleIds } from "../services/audience.ts";
import { and, asc, desc, eq, exists, gte, inArray, or, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { endResetLinks, endSessions, revokeKeys, setPassword } from "../auth/credentials.ts";
import { assertValidPassword, hashPassword } from "../auth/password.ts";
import { requireClient } from "../auth/require-actor.ts";
import { config } from "../config.ts";
import { appLinks } from "../lib/app-links.ts";
import { company, db, systemDb, file, location, ownUser, role, user, userInvitation, type Tx } from "../db/index.ts";
import { updatedByActor } from "../lib/audit.ts";
import { actor } from "../lib/context.ts";
import { byIds, userMini } from "../lib/dto.ts";
import { sendMail } from "../lib/emails.ts";
import { Language, ordinal } from "../lib/enums.ts";
import { forbidden, HttpError, notFound } from "../lib/errors.ts";
import { body, intParam, patchBody } from "../lib/http.ts";
import { assertCan, can } from "../lib/permissions.ts";
import { countRefusals, orTooManyRequests, tryInvite } from "../lib/rate-limit.ts";
import { searchCriteria, type SearchFields, searchRows } from "../lib/search.ts";
import { assertAttachable, assertRefs, inCompany } from "../lib/tenant.ts";
import { revokeApiKeys } from "../services/accounts.ts";
import { assertRoleWithinReach } from "../services/roles.ts";
import { cleanText } from "../services/sanitize.ts";
import { dropLapsedSignUp, emailTaken, issueInvitation, revokeInvitations } from "../services/signup.ts";
import { canViewPerson, forPickList, userDtoById, userDtos } from "../services/users.ts";

export const router = Router();

const searchFields: SearchFields = {
  id: ownUser.id,
  firstName: ownUser.firstName,
  lastName: ownUser.lastName,
  email: ownUser.email,
  phone: ownUser.phone,
  jobTitle: ownUser.jobTitle,
  rate: ownUser.rate,
  enabled: ownUser.enabled,
  enabledInSubscription: ownUser.enabledInSubscription,
  ownsCompany: ownUser.ownsCompany,
  role: ownUser.roleId,
  "role.id": ownUser.roleId,
  "role.name": { column: role.name, exists: (c) => exists(db.select({ x: sql`1` }).from(role).where(and(eq(role.id, ownUser.roleId), c))) },
  location: ownUser.locationId,
  createdAt: ownUser.createdAt,
  lastLogin: ownUser.lastLogin,
};

router.post("/users/search", async (req, res) => {
  const me = actor();
  const isClient = me.role.type === "ROLE_CLIENT";
  if (isClient) assertCan("view", "PEOPLE_AND_TEAMS");
  const criteria = body(req, searchCriteria);
  // Same rule as GET /users/:id: without view other, only people one created, and oneself.
  const visible = isClient && !can("viewOther", "PEOPLE_AND_TEAMS") ? or(eq(ownUser.createdBy, me.id), eq(ownUser.id, me.id)) : undefined;
  const scope = and(
    isClient ? inCompany(ownUser) : undefined,
    req.query.enabledOnly === "false" ? undefined : eq(ownUser.enabled, true),
    visible,
  );
  res.json(await searchRows(ownUser, searchFields, criteria, scope, (rows) => userDtos(rows, { shift: true })));
});

const inviteBody = z.object({
  role: z.object({ id: z.coerce.number().int() }),
  emails: z.array(z.string().trim()).max(100).default([]),
  disableSendingEmail: z.boolean().nullish(),
});

router.post("/users/invite", async (req, res) => {
  const me = actor();
  assertCan("create", "PEOPLE_AND_TEAMS");
  const input = body(req, inviteBody);
  const [joined] = await db.select().from(role).where(eq(role.id, input.role.id));
  if (!joined || (joined.companySettingsId !== null && joined.companySettingsId !== me.companySettings.id)) throw notFound();
  await assertRoleWithinReach(joined.id);
  const mailed = config.INVITATION_VIA_EMAIL && config.EMAIL_NOTIFICATIONS && !input.disableSendingEmail;
  const emails = [...new Map(input.emails.map((email) => [email.toLowerCase(), email])).values()];
  await countRefusals("invitationTaken", `${me.companyId}`, async () => {
    for (const email of emails) {
      await dropLapsedSignUp(email);
      if (!z.email().safeParse(email).success || (await emailTaken(email))) throw new HttpError(406, "accounts.emailInUse");
    }
  });
  if (mailed) await orTooManyRequests(tryInvite(me.companyId, emails));

  const invited = await db.transaction(async (tx) => {
    const made: { email: string; url: string }[] = [];
    for (const email of emails) {
      await revokeInvitations(email, me.companyId, tx);
      const token = await issueInvitation(email, joined.id, tx, mailed);
      made.push({ email, url: appLinks.signUp({ email, role: joined.id, token }) });
    }
    if (made.length && !me.company.invitedUsers) await tx.update(company).set({ invitedUsers: true }).where(eq(company.id, me.companyId));
    return made;
  });

  if (mailed) {
    for (const { email, url } of invited) {
      await sendMail({
        to: [email],
        subjectKey: "email.invitationSubject",
        template: "invite",
        params: { joinLink: url, inviter: `${me.firstName} ${me.lastName}`, company: me.company.name ?? "" },
        locale: me.locale,
      });
    }
  }
  // A mailed link only goes to its mailbox, which proves who owns the address.
  res.json({ success: true, message: "Users have been invited", links: mailed ? [] : invited });
});

router.get("/users/invitations/last-week", requireClient, async (_req, res) => {
  assertCan("view", "PEOPLE_AND_TEAMS");
  const members = db.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.companyId, actor().companyId));
  const rows = await db
    .select({ email: userInvitation.email, roleId: role.id, roleName: role.name })
    .from(userInvitation)
    .innerJoin(role, eq(role.id, userInvitation.roleId))
    .where(
      and(
        inArray(userInvitation.createdBy, members),
        gte(userInvitation.createdAt, new Date(Date.now() - 7 * 24 * 60 * 60 * 1000)),
      ),
    )
    .orderBy(desc(userInvitation.createdAt));
  // Someone who has an account by now, in any company, is no longer invited.
  const invited = [...new Set(rows.map((r) => r.email.toLowerCase()))];
  const email = sql<string>`lower(${ownUser.email})`;
  const joined = invited.length ? await systemDb.select({ email }).from(ownUser).where(inArray(email, invited)) : [];
  const taken = new Set(joined.map((r) => r.email));
  // Newest invitation per address.
  const latest = new Map<string, (typeof rows)[number]>();
  for (const r of rows) {
    const address = r.email.toLowerCase();
    if (!taken.has(address) && !latest.has(address)) latest.set(address, r);
  }
  res.json([...latest.values()]);
});

async function minis(rows: (typeof ownUser.$inferSelect)[]) {
  const images = await byIds(file, rows.map((u) => u.imageId));
  return rows.map((u) => forPickList(userMini(u, images.get(u.imageId!))!));
}

router.get("/users/mini", requireClient, async (req, res) => {
  const withRequesters = req.query.withRequesters === "true";
  const members = await db
    .select()
    .from(ownUser)
    .where(
      and(
        inCompany(ownUser),
        eq(ownUser.enabled, true),
        withRequesters ? undefined : and(eq(ownUser.enabledInSubscription, true), inArray(ownUser.roleId, workingRoleIds())),
      ),
    )
    .orderBy(asc(ownUser.id));
  res.json(await minis(members));
});

router.get("/users/mini/disabled", requireClient, async (_req, res) => {
  const members = await db
    .select()
    .from(ownUser)
    .where(and(inCompany(ownUser), eq(ownUser.enabledInSubscription, false)))
    .orderBy(asc(ownUser.id));
  res.json(await minis(members));
});

/** A person of the actor's company, or `status`. */
async function member(id: number, status = 404) {
  const [found] = await db.select().from(ownUser).where(and(eq(ownUser.id, id), inCompany(ownUser)));
  if (!found) throw new HttpError(status, "accounts.userNotFound");
  return found;
}

const personBody = z.object({
  firstName: zName,
  lastName: zName,
  rate: zAmount.pipe(z.number().int()),
  phone: zShort,
  jobTitle: zShort,
  location: zRef,
  image: zRef,
  newPassword: z.string().nullable(),
  language: z.enum(Language).nullable(),
  role: zRequiredRef,
});

/** Nobody else takes the owner's access: only they can delete the company, and directory sign-in finds it through them. */
function assertNotTheOwner(target: typeof ownUser.$inferSelect): void {
  if (target.ownsCompany && target.id !== actor().id) throw new HttpError(406, "errors.forbidden");
}

/** The role, once the actor may give it to this person. */
async function assignableRole(target: typeof ownUser.$inferSelect, roleId: number) {
  const me = actor();
  if (target.id === me.id) throw new HttpError(406, "accounts.ownRole");
  const [next] = await db.select().from(role).where(eq(role.id, roleId));
  if (!next || (next.companySettingsId !== null && next.companySettingsId !== me.companySettings.id)) throw notFound();
  if (!can("editOther", "PEOPLE_AND_TEAMS")) throw new HttpError(406, "errors.forbidden");
  await assertRoleWithinReach(target.roleId!);
  await assertRoleWithinReach(next.id);
  assertNotTheOwner(target);
  return next.id;
}

/** Ends the person's sessions too, so nothing goes on with the old rights. */
async function giveRole(tx: Tx, target: typeof ownUser.$inferSelect, roleId: number) {
  await tx.update(ownUser).set({ ...updatedByActor(), roleId }).where(eq(ownUser.id, target.id));
  await endSessions(target, tx);
}

router.patch("/users/:id", requireClient, async (req, res) => {
  const me = actor();
  const target = await member(intParam(req), 406);
  if (!can("editOther", "PEOPLE_AND_TEAMS") && target.createdBy !== me.id && target.id !== me.id) {
    throw new HttpError(406, "errors.forbidden");
  }
  const input = patchBody(req, personBody);
  await assertRefs(location, "location", input.location);
  await assertRefs(file, "image", input.image);
  await assertAttachable([input.image], [target.imageId]);
  if (input.newPassword) {
    // One's own password changes through /auth/updatepwd, which asks for the current one.
    if (target.id === me.id) throw new HttpError(406, "errors.forbidden");
    await assertRoleWithinReach(target.roleId!);
    // Nobody picks a password for the company owner, or for someone a provider or the directory signs in.
    if (target.ownsCompany || target.ssoProvider || target.createdViaSso) throw new HttpError(406, "errors.forbidden");
    if (config.INVITATION_VIA_EMAIL) throw new HttpError(404, "accounts.askForReset");
    assertValidPassword(input.newPassword);
  }
  // The rate is what the company pays and bills, so only someone who may edit other people sets it.
  if (!can("editOther", "PEOPLE_AND_TEAMS") && input.rate !== undefined && input.rate !== target.rate) throw new HttpError(406, "errors.forbidden");
  const roleId = input.role === undefined || input.role === target.roleId ? undefined : await assignableRole(target, input.role);
  const passwordHash = input.newPassword ? await hashPassword(input.newPassword) : null;
  const firstName = cleanText(input.firstName);
  const lastName = cleanText(input.lastName);
  await db.transaction(async (tx) => {
    await tx
      .update(ownUser)
      .set({
        ...updatedByActor(),
        firstName,
        lastName,
        rate: input.rate,
        phone: cleanText(input.phone),
        jobTitle: cleanText(input.jobTitle),
        locationId: input.location,
        imageId: input.image,
        language: input.language && ordinal(Language, input.language),
      })
      .where(eq(ownUser.id, target.id));
    if (target.authUserId && (firstName ?? lastName) !== undefined)
      await tx.update(user).set({ name: `${firstName ?? target.firstName} ${lastName ?? target.lastName}` }).where(eq(user.id, target.authUserId));
    if (passwordHash) await setPassword(target, passwordHash, tx);
    if (roleId !== undefined) await giveRole(tx, target, roleId);
  });
  if (passwordHash) {
    if (target.authUserId) await endResetLinks(target.authUserId);
    await revokeKeys(target);
  }
  res.json(await userDtoById(target.id));
});

router.get("/users/:id", async (req, res) => {
  const target = await member(intParam(req));
  if (!canViewPerson(target)) throw forbidden();
  res.json(await userDtoById(target.id, { shift: true }));
});

router.patch("/users/:id/role", requireClient, async (req, res) => {
  const target = await member(intParam(req));
  const roleId = await assignableRole(target, intParam(req, "role"));
  await db.transaction((tx) => giveRole(tx, target, roleId));
  res.json(await userDtoById(target.id));
});

/** Takes someone's access away: no sign-in, no sessions, no API keys. */
async function disable(target: typeof ownUser.$inferSelect, email?: string) {
  assertNotTheOwner(target);
  await db.transaction(async (tx) => {
    await tx
      .update(ownUser)
      .set({ ...updatedByActor(), enabled: false, enabledInSubscription: false, ...(email ? { email } : {}) })
      .where(eq(ownUser.id, target.id));
    // Frees the address for a later invitation.
    if (email && target.authUserId) await tx.update(user).set({ email }).where(eq(user.id, target.authUserId));
    await revokeApiKeys(target.id, tx);
    await endSessions(target, tx);
  });
}

router.patch("/users/:id/disable", requireClient, async (req, res) => {
  const target = await member(intParam(req));
  if (!can("editOther", "PEOPLE_AND_TEAMS")) throw new HttpError(406, "errors.forbidden");
  await assertRoleWithinReach(target.roleId!);
  await disable(target);
  res.json(await userDtoById(target.id));
});

router.patch("/users/:id/enable", requireClient, async (req, res) => {
  if (!can("editOther", "PEOPLE_AND_TEAMS")) throw new HttpError(406, "errors.forbidden");
  const target = await member(intParam(req));
  await assertRoleWithinReach(target.roleId!);
  await db.update(ownUser).set({ ...updatedByActor(), enabled: true, enabledInSubscription: true }).where(eq(ownUser.id, target.id));
  res.json(await userDtoById(target.id));
});

router.patch("/users/soft-delete/:id", requireClient, async (req, res) => {
  const id = intParam(req);
  const target = await member(id);
  if (id !== actor().id && !can("editOther", "PEOPLE_AND_TEAMS")) throw new HttpError(406, "errors.forbidden");
  await assertRoleWithinReach(target.roleId!);
  await disable(target, `${target.email}_${id}`);
  res.json(await userDtoById(target.id));
});
