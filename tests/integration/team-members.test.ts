/** Who may choose the members of a team: being in one opens its work. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

type Team = { id: number; name: string; users: { id: number }[] };

describe.skipIf(!TEST_DATABASE_URL)("team members", () => {
  let server: TestServer;
  let admin: Client;
  let roles: { id: number; code: string }[];

  beforeAll(async () => {
    server = await startServer();
    admin = (await server.signUp("teams")).client;
    roles = (await admin.get<typeof roles>("/roles")).body;
  }, 120_000);
  afterAll(async () => {
    await server?.stop();
  });

  const roleId = (code: string) => roles.find((r) => r.code === code)!.id;
  async function join(code: string) {
    const email = `${code.toLowerCase()}-${randomUUID().slice(0, 8)}@example.test`;
    const role = { id: roleId(code) };
    const { links } = (await admin.post<{ links: { url: string }[] }>("/users/invite", { role, emails: [email] })).body;
    const client = server.client();
    const invitationToken = new URL(links[0]!.url).searchParams.get("token");
    const made = await client.post<{ user: { id: number } }>("/auth/signup", { email, password: PASSWORD, firstName: "Ada", lastName: "Byron", role, invitationToken });
    expect(made.status).toBe(200);
    return { client, email, id: made.body.user.id };
  }

  it("a creator who may no longer manage people cannot add anyone, but may still rename the team", async () => {
    const creator = await join("ADMIN");
    const mate = await join("TECHNICIAN");
    const team = (await creator.client.post<Team>("/teams", { name: "Night shift", users: [{ id: mate.id }] })).body;
    const order = (await admin.post<{ id: number }>("/work-orders", { title: "Team job", team: { id: team.id } })).body;
    // Still an administrator: choosing members works.
    expect((await creator.client.patch(`/teams/${team.id}`, { name: "Night shift", users: [] })).status).toBe(200);
    expect((await creator.client.patch(`/teams/${team.id}`, { name: "Night shift", users: [{ id: mate.id }] })).status).toBe(200);

    expect((await admin.patch(`/users/${creator.id}/role?role=${roleId("LIMITED_TECHNICIAN")}`)).status).toBe(200);
    const demoted = server.client();
    expect((await demoted.post("/auth/sign-in/email", { email: creator.email, password: PASSWORD })).status).toBe(200);

    const added = await demoted.patch(`/teams/${team.id}`, { name: "Mine", users: [{ id: mate.id }, { id: creator.id }] });
    expect(added.status).toBe(403);
    expect((await demoted.patch(`/work-orders/${order.id}`, { title: "Taken over" })).status).toBe(403);

    // The form sends the members along with a new name.
    const renamed = await demoted.patch<Team>(`/teams/${team.id}`, { name: "Late shift", users: [{ id: mate.id }] });
    expect(renamed.status).toBe(200);
    expect(renamed.body).toMatchObject({ name: "Late shift", users: [{ id: mate.id }] });
  });
});
