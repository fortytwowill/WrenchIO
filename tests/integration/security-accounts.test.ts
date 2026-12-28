/**
 * Accounts, invitations, mail links and what replies name about people: the holes listed under
 * "Known limits" in SECURITY.md. Each finding has a test that the hole is closed and one that the
 * legitimate use still works.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";
import { asSystem } from "../../server/db/scope.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const ref = (id: number) => ({ id });
const run = randomUUID().slice(0, 8);
const mail = (who: string) => `${who}-${run}@example.test`;
const MINI_KEYS = ["firstName", "id", "image", "lastName", "phone"];

let server: TestServer;
let admin: Client;
let adminId: number;

/** Dynamic: these server modules read the environment that startServer() sets, so they load after it. */
async function database() {
  const { systemDb: db, ownUser, user, account } = await import("../../server/db/index.ts");
  const { eq, and } = await import("drizzle-orm");
  return { db, ownUser, user, account, eq, and };
}

async function roleIdOf(from: Client, code: string): Promise<number> {
  const reply = await from.get<any[]>("/roles");
  return reply.body.find((r) => r.code === code)!.id;
}

/** `from` invites `email` as `code`; returns the secret from the link and the role id. */
async function invite(from: Client, code: string, email: string) {
  const roleId = await roleIdOf(from, code);
  const reply = await from.post<{ links: { url: string }[] }>("/users/invite", { role: ref(roleId), emails: [email] });
  expect(reply.status).toBe(200);
  return { roleId, token: new URL(reply.body.links[0]!.url).searchParams.get("token")! };
}

async function signUpInvited(client: Client, email: string, roleId: number, token: string) {
  return client.post<{ user: { id: number } }>("/auth/signup", {
    email,
    password: PASSWORD,
    firstName: email.split("@")[0],
    lastName: "Member",
    role: ref(roleId),
    invitationToken: token,
  });
}

/** A member of the admin's company, signed in. */
async function joined(code: string, email: string) {
  const { roleId, token } = await invite(admin, code, email);
  const client = server.client();
  const signed = await signUpInvited(client, email, roleId, token);
  expect(signed.status).toBe(200);
  return { client, id: signed.body.user.id };
}

async function authUserIdOf(personId: number): Promise<string> {
  const { db, ownUser, eq } = await database();
  const [person] = await db.select({ authUserId: ownUser.authUserId }).from(ownUser).where(eq(ownUser.id, personId));
  return person!.authUserId!;
}

/** Links an identity from an external provider the way Better Auth does after an SSO callback. */
async function linkSso(authUserId: string) {
  // Dynamic: loaded after startServer() sets the environment (see database()).
  const { auth } = await import("../../server/auth/auth.ts");
  const context = await auth.$context;
  return asSystem(() => context.internalAdapter.linkAccount({ userId: authUserId, providerId: "mock-sso", accountId: randomUUID() }));
}

async function ssoAccountsOf(authUserId: string): Promise<number> {
  const { db, account, eq, and } = await database();
  return (await db.select({ id: account.id }).from(account).where(and(eq(account.userId, authUserId), eq(account.providerId, "mock-sso")))).length;
}

async function personExists(personId: number): Promise<boolean> {
  const { db, ownUser, eq } = await database();
  return (await db.select({ id: ownUser.id }).from(ownUser).where(eq(ownUser.id, personId))).length === 1;
}

/** An account made by the public sign-up with no mail configured: nothing proves its address. */
async function openSignUp(tag: string) {
  return server.signUp(`${tag}-${run}`);
}

/** Stores a mail link the way an account e-mail would, so the test can click it. */
async function mailLink(personId: number, kind: "activate" | "delete"): Promise<string> {
  // Dynamic: loaded after startServer() sets the environment (see database()).
  const { saveMailToken } = await import("../../server/services/signup.ts");
  const token = randomUUID();
  const { db } = await database();
  await saveMailToken(token, personId, kind, db);
  return token;
}

describe.skipIf(!TEST_DATABASE_URL)("accounts, invitations and mail links", () => {
  beforeAll(async () => {
    server = await startServer();
    const owner = await server.signUp(`owner-${run}`);
    admin = owner.client;
    adminId = owner.user.id;
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
  });

  describe("replies that name a person", () => {
    let tech: { client: Client; id: number };
    let workOrder: number;

    beforeAll(async () => {
      tech = await joined("TECHNICIAN", mail("tech-reply"));
      workOrder = (await admin.post<{ id: number }>("/work-orders", { title: `Replies ${run}` })).body.id;
    });

    it("labour, cost and checklist replies name a person by id, name, phone and image only", async () => {
      const labor = await admin.post<any>("/labors", {
        workOrder: ref(workOrder),
        startedAt: "2024-01-01T00:00:00Z",
        duration: 60,
        assignedTo: ref(tech.id),
      });
      expect(labor.status).toBe(200);
      expect(Object.keys(labor.body.assignedTo).sort()).toEqual(MINI_KEYS);
      expect(labor.body.assignedTo).toMatchObject({ id: tech.id, firstName: mail("tech-reply").split("@")[0] });

      const cost = await admin.post<any>("/additional-costs", { workOrder: ref(workOrder), cost: 5, description: "Part run", assignedTo: ref(tech.id) });
      expect(cost.status).toBe(200);
      expect(Object.keys(cost.body.assignedTo).sort()).toEqual(MINI_KEYS);

      const listed = await admin.get<any[]>(`/labors/work-order/${workOrder}`);
      expect(Object.keys(listed.body[0]!.assignedTo).sort()).toEqual(MINI_KEYS);

      const checklist = await admin.post<any>("/checklists", { name: `Checks ${run}`, taskBases: [{ label: "Look", user: ref(tech.id) }] });
      expect(checklist.status).toBe(200);
      expect(Object.keys(checklist.body.taskBases[0].user).sort()).toEqual(MINI_KEYS);
    });
  });

  describe("own hourly rate", () => {
    it("a person cannot raise their own rate, and an ordinary edit keeps it", async () => {
      const requester = await joined("REQUESTER", mail("rate-self"));
      expect((await admin.patch(`/users/${requester.id}`, { firstName: "Rate", lastName: "Self", rate: 40 })).status).toBe(200);

      const raised = await requester.client.patch(`/users/${requester.id}`, { firstName: "Rate", lastName: "Self", rate: 999 });
      expect(raised.status).toBe(406);

      const renamed = await requester.client.patch(`/users/${requester.id}`, { firstName: "Renamed", lastName: "Self" });
      expect(renamed.status).toBe(200);
      const unchanged = await requester.client.patch(`/users/${requester.id}`, { firstName: "Renamed", lastName: "Self", rate: 40 });
      expect(unchanged.status).toBe(200);

      const stored = await admin.get<any>(`/users/${requester.id}`);
      expect(stored.body).toMatchObject({ firstName: "Renamed", rate: 40 });
    });

    it("someone who may edit people still sets their own rate", async () => {
      const owner = await admin.get<any>(`/users/${adminId}`);
      const reply = await admin.patch(`/users/${adminId}`, { firstName: owner.body.firstName, lastName: owner.body.lastName, rate: 50 });
      expect(reply.status).toBe(200);
      expect(reply.body).toMatchObject({ rate: 50 });
    });
  });

  describe("a rejected request", () => {
    it("is not reopened by its requester's edit", async () => {
      const requester = await joined("REQUESTER", mail("reopen"));
      const made = await requester.client.post<{ id: number }>("/requests", { title: `Door ${run}` });
      expect(made.status).toBe(200);
      const id = made.body.id;

      const rejected = await admin.patch<any>(`/requests/${id}/cancel?reason=No%20budget`);
      expect(rejected.body).toMatchObject({ cancelled: true });

      const edited = await requester.client.patch<any>(`/requests/${id}`, { title: `Door again ${run}`, cancelled: false });
      expect(edited.status).toBe(200);
      expect(edited.body).toMatchObject({ title: `Door again ${run}`, cancelled: true });

      expect((await admin.get<any>(`/requests/${id}`)).body).toMatchObject({ cancelled: true });
    });
  });

  describe("public request portal", () => {
    let asset: number;
    let otherAsset: number;
    let location: number;
    let noAsset: string;
    let openAsset: string;
    let fixedAsset: string;

    beforeAll(async () => {
      location = (await admin.post<{ id: number }>("/locations", { name: `Portal place ${run}` })).body.id;
      asset = (await admin.post<{ id: number }>("/assets", { name: `Portal asset ${run}`, location: ref(location), inServiceDate: "2020-01-01" })).body.id;
      otherAsset = (await admin.post<{ id: number }>("/assets", { name: `Portal asset 2 ${run}`, location: ref(location), inServiceDate: "2020-01-01" })).body.id;
      noAsset = (await admin.post<{ uuid: string }>("/request-portals", { title: `No asset ${run}`, fields: [{ type: "FILES" }] })).body.uuid;
      openAsset = (await admin.post<{ uuid: string }>("/request-portals", { title: `Open asset ${run}`, fields: [{ type: "ASSET" }] })).body.uuid;
      fixedAsset = (await admin.post<{ uuid: string }>("/request-portals", { title: `Fixed asset ${run}`, fields: [{ type: "ASSET", asset: ref(asset) }] })).body.uuid;
    });

    it("without an asset field it lists no assets and ignores an asset id", async () => {
      const anonymous = server.client({ "x-forwarded-for": "198.51.100.41" });
      expect((await anonymous.get(`/assets/public/mini/${noAsset}`)).status).toBe(403);
      expect((await anonymous.get(`/locations/public/mini/${noAsset}`)).status).toBe(403);

      const sent = await anonymous.post<{ id: number }>(`/requests/portal/${noAsset}`, { title: "From outside", asset: ref(asset) });
      expect(sent.status).toBe(200);
      expect((await admin.get<any>(`/requests/${sent.body.id}`)).body.asset ?? null).toBeNull();
    });

    it("with an open asset field it lists the company's assets and keeps the one chosen", async () => {
      const anonymous = server.client({ "x-forwarded-for": "198.51.100.42" });
      const listed = await anonymous.get<any[]>(`/assets/public/mini/${openAsset}`);
      expect(listed.status).toBe(200);
      expect(listed.body.map((a) => a.id)).toContain(asset);

      const sent = await anonymous.post<{ id: number }>(`/requests/portal/${openAsset}`, { title: "Picked", asset: ref(asset) });
      expect(sent.status).toBe(200);
      expect((await admin.get<any>(`/requests/${sent.body.id}`)).body.asset).toMatchObject({ id: asset });
    });

    it("with a fixed asset the fixed one wins over what the submitter sends", async () => {
      const anonymous = server.client({ "x-forwarded-for": "198.51.100.43" });
      expect((await anonymous.get(`/assets/public/mini/${fixedAsset}`)).status).toBe(403);

      const sent = await anonymous.post<{ id: number }>(`/requests/portal/${fixedAsset}`, { title: "Pinned", asset: ref(otherAsset) });
      expect(sent.status).toBe(200);
      expect((await admin.get<any>(`/requests/${sent.body.id}`)).body.asset).toMatchObject({ id: asset });
    });
  });

  describe("invitations after their sender is disabled", () => {
    it("stop letting anyone join, while the sender's company still invites normally", async () => {
      const manager = await joined("ADMIN", mail("manager"));
      const guest = mail("guest-dead");
      const { roleId, token } = await invite(manager.client, "TECHNICIAN", guest);

      expect((await admin.patch(`/users/${manager.id}/disable`)).status).toBe(200);
      expect((await signUpInvited(server.client(), guest, roleId, token)).status).toBe(406);

      const live = mail("guest-live");
      const current = await invite(admin, "TECHNICIAN", live);
      expect((await signUpInvited(server.client(), live, current.roleId, current.token)).status).toBe(200);
    });
  });

  describe("invitations after their sender lost rights", () => {
    it("do not hand out a role the sender can no longer give", async () => {
      const manager = await joined("ADMIN", mail("demoted"));
      const second = mail("demoted-second");
      const guest = mail("demoted-guest");
      const high = await invite(manager.client, "ADMIN", second);
      const low = await invite(manager.client, "TECHNICIAN", guest);
      const technician = await roleIdOf(admin, "TECHNICIAN");
      expect((await admin.patch(`/users/${manager.id}/role?role=${technician}`)).status).toBe(200);

      expect((await signUpInvited(server.client(), second, high.roleId, high.token)).status).toBe(406);
      expect((await signUpInvited(server.client(), guest, low.roleId, low.token)).status).toBe(406);
    });

    it("still let people join with a role within the sender's reach, and stop when that role grows past it", async () => {
      const role = async (name: string, extra: object) => (await admin.post<{ id: number }>("/roles", { name: `${name}-${run}`, ...extra })).body.id;
      const inviterRole = await role("inviter", { createPermissions: ["PEOPLE_AND_TEAMS"], viewPermissions: ["PEOPLE_AND_TEAMS", "ASSETS"] });
      const guestRole = await role("guest", { viewPermissions: ["ASSETS"] });
      const manager = await joined("ADMIN", mail("scoped"));
      const [one, two] = [mail("scoped-one"), mail("scoped-two")];
      const links = [];
      for (const email of [one, two]) {
        const sent = await manager.client.post<{ links: { url: string }[] }>("/users/invite", { role: ref(guestRole), emails: [email] });
        links.push(new URL(sent.body.links[0]!.url).searchParams.get("token")!);
      }
      expect((await admin.patch(`/users/${manager.id}/role?role=${inviterRole}`)).status).toBe(200);
      expect((await signUpInvited(server.client(), one, guestRole, links[0]!)).status).toBe(200);

      expect((await admin.patch(`/roles/${guestRole}`, { name: `guest-${run}`, viewPermissions: ["ASSETS", "SETTINGS"] })).status).toBe(200);
      expect((await signUpInvited(server.client(), two, guestRole, links[1]!)).status).toBe(406);
    });
  });

  describe("single sign-on and unproven addresses", () => {
    it("does not link into a password account whose address nothing proved, and password sign-in still works", async () => {
      const registered = await openSignUp("unproven");
      const authUserId = await authUserIdOf(registered.user.id);

      await expect(linkSso(authUserId)).rejects.toThrow();
      expect(await ssoAccountsOf(authUserId)).toBe(0);

      const signed = await server.client().post("/auth/sign-in/email", { email: registered.email, password: PASSWORD });
      expect(signed.status).toBe(200);
    });

    it("does not trust a link the inviter was handed, until a mailed password reset", async () => {
      const email = mail("handed-link");
      const member = await joined("LIMITED_TECHNICIAN", email);
      const authUserId = await authUserIdOf(member.id);
      await expect(linkSso(authUserId)).rejects.toThrow();
      const { auth } = await import("../../server/auth/auth.ts");
      const { systemDb: db, verification } = await import("../../server/db/index.ts");
      const token = randomUUID();
      await db.insert(verification).values({ id: randomUUID(), identifier: `reset-password:${token}`, value: authUserId, expiresAt: new Date(Date.now() + 60_000) });
      await asSystem(() => auth.api.resetPassword({ body: { token, newPassword: `${PASSWORD}-reset` } }));
      expect(await linkSso(authUserId)).toBeTruthy();
    });

    it("links an address a mailed invitation proved", async () => {
      // Mail is off here, so the invitation is marked as the invite route marks one it only mailed.
      const email = mail("proven-invite");
      const { roleId, token } = await invite(admin, "TECHNICIAN", email);
      // Dynamic: server modules load after startServer() sets the environment.
      const { systemDb: db, userInvitation } = await import("../../server/db/index.ts");
      const { eq } = await import("drizzle-orm");
      await db.update(userInvitation).set({ mailed: true }).where(eq(userInvitation.email, email));
      const signed = await signUpInvited(server.client(), email, roleId, token);
      expect(signed.status).toBe(200);
      const member = signed.body.user;
      expect(await linkSso(await authUserIdOf(member.id))).toBeTruthy();
      expect(await ssoAccountsOf(await authUserIdOf(member.id))).toBe(1);
    });

    it("does not count an activation link as proof: the owner may confirm a sign-up they never made", async () => {
      const registered = await openSignUp("proven-mail");
      const authUserId = await authUserIdOf(registered.user.id);
      await expect(linkSso(authUserId)).rejects.toThrow();

      const token = await mailLink(registered.user.id, "activate");
      expect((await server.client().post("/auth/activate-account", { token })).status).toBe(200);

      await expect(linkSso(authUserId)).rejects.toThrow();
    });
  });

  describe("the company owner", () => {
    it("cannot be disabled, deleted or given another role by another administrator", async () => {
      const other = await joined("ADMIN", mail("rival"));
      const technician = await roleIdOf(admin, "TECHNICIAN");
      for (const [path, body] of [
        [`/users/${adminId}/disable`],
        [`/users/soft-delete/${adminId}`],
        [`/users/${adminId}/role?role=${technician}`],
        [`/users/${adminId}`, { role: ref(technician) }],
      ] as const) {
        expect((await other.client.patch(path, body)).status, path).toBe(406);
      }
      expect((await admin.get<any>("/auth/me")).body).toMatchObject({ id: adminId, enabled: true, role: { code: "ADMIN" } });
      // Everything else about them stays editable, and other administrators are not protected.
      expect((await other.client.patch(`/users/${adminId}`, { jobTitle: "Owner" })).status).toBe(200);
      expect((await admin.patch(`/users/${other.id}/disable`)).status).toBe(200);
    });

    it("may still leave", async () => {
      const owner = await openSignUp("leaver");
      expect((await owner.client.patch(`/users/soft-delete/${owner.user.id}`)).status).toBe(200);
      expect((await owner.client.get("/auth/me")).status).toBe(401);
    });
  });

  describe("account mail links", () => {
    it("an activation link does not delete the account, and a deletion link does not activate it", async () => {
      const member = await joined("TECHNICIAN", mail("link-cross"));
      const activation = await mailLink(member.id, "activate");
      expect((await server.client().post("/auth/delete-account-confirm", { token: activation })).status).toBe(400);
      expect(await personExists(member.id)).toBe(true);

      const registered = await openSignUp("link-cross");
      const deletion = await mailLink(registered.user.id, "delete");
      expect((await server.client().post("/auth/activate-account", { token: deletion })).status).toBe(400);
      await expect(linkSso(await authUserIdOf(registered.user.id))).rejects.toThrow();
    });

    it("each link still does its own action", async () => {
      const registered = await openSignUp("link-own");
      const activation = await mailLink(registered.user.id, "activate");
      expect((await server.client().post("/auth/activate-account", { token: activation })).status).toBe(200);

      const member = await joined("TECHNICIAN", mail("link-own-delete"));
      const deletion = await mailLink(member.id, "delete");
      expect((await server.client().post("/auth/delete-account-confirm", { token: deletion })).status).toBe(200);
      expect(await personExists(member.id)).toBe(false);
    });

    it("a deletion link ends once its person is disabled", async () => {
      const member = await joined("TECHNICIAN", mail("link-disabled"));
      const token = await mailLink(member.id, "delete");
      expect((await admin.patch(`/users/${member.id}/disable`)).status).toBe(200);
      expect((await server.client().post("/auth/delete-account-confirm", { token })).status).toBe(400);
      expect(await personExists(member.id)).toBe(true);
    });

    it("keeps a deleted person's comments, without an author", async () => {
      const member = await joined("ADMIN", mail("link-comment"));
      const made = await member.client.post<{ id: number }>("/work-orders", { title: "Keeps its history" });
      expect(made.status).toBe(200);
      expect((await member.client.post("/comments", { workOrder: ref(made.body.id), content: "Changed the belt" })).status).toBe(200);
      expect((await server.client().post("/auth/delete-account-confirm", { token: await mailLink(member.id, "delete") })).status).toBe(200);
      expect(await personExists(member.id)).toBe(false);
      const kept = await admin.post<any[]>(`/comments/search/${made.body.id}`);
      expect(kept.body).toEqual([expect.objectContaining({ content: "Changed the belt", user: null, authorDeleted: true })]);
    });
  });

  describe("deleting a role", () => {
    async function customRole(name: string): Promise<number> {
      const made = await admin.post<{ id: number }>("/roles", { name: `${name}-${run}`, viewPermissions: ["ASSETS"] });
      expect(made.status).toBe(200);
      return made.body.id;
    }

    it("is refused while someone holds it, and keeps the person, the role and its permissions", async () => {
      const roleId = await customRole("held");
      const member = await joined("TECHNICIAN", mail("role-holder"));
      expect((await admin.patch(`/users/${member.id}/role?role=${roleId}`)).status).toBe(200);

      const refused = await admin.del(`/roles/${roleId}`);

      expect(await personExists(member.id)).toBe(true);
      expect(refused.status).toBe(409);
      const kept = await admin.get<any>(`/roles/${roleId}`);
      expect(kept.status).toBe(200);
      expect(kept.body.viewPermissions).toEqual(["ASSETS"]);
    });

    it("works once nobody holds it", async () => {
      const roleId = await customRole("free");
      const member = await joined("TECHNICIAN", mail("role-leaver"));
      expect((await admin.patch(`/users/${member.id}/role?role=${roleId}`)).status).toBe(200);
      const technician = await roleIdOf(admin, "TECHNICIAN");
      expect((await admin.patch(`/users/${member.id}/role?role=${technician}`)).status).toBe(200);

      expect((await admin.del(`/roles/${roleId}`)).status).toBe(200);
      expect((await admin.get(`/roles/${roleId}`)).status).toBe(404);
      expect(await personExists(member.id)).toBe(true);
    });
  });
});
