/** Microsoft single sign-on: which addresses may join an account that already exists. */
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { beforeSso, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const run = randomUUID().slice(0, 8);

describe.skipIf(!TEST_DATABASE_URL)("Microsoft single sign-on", () => {
  let server: TestServer;
  let tenant: Server;
  let claims: Record<string, unknown> = {};

  beforeAll(async () => {
    let url = "";
    tenant = createServer((req, res) => {
      const reply = req.url!.startsWith("/token")
        ? { access_token: "token", token_type: "Bearer" }
        : req.url!.startsWith("/userinfo")
          ? { name: "Some One", id: claims.sub, ...claims }
          : { issuer: url, authorization_endpoint: `${url}/authorize`, token_endpoint: `${url}/token`, userinfo_endpoint: `${url}/userinfo` };
      req.resume().on("end", () => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(reply)));
    });
    const listening = Promise.withResolvers<void>();
    tenant.listen(0, "127.0.0.1", () => listening.resolve());
    await listening.promise;
    url = `http://127.0.0.1:${(tenant.address() as AddressInfo).port}`;
    server = await startServer({
      OAUTH2_PROVIDER: "microsoft",
      OAUTH2_CLIENT_ID: "test-client",
      OAUTH2_CLIENT_SECRET: "test-secret",
      OAUTH2_DISCOVERY_URL: `${url}/.well-known/openid-configuration`,
    });
  });
  afterAll(async () => {
    await server?.stop();
    tenant?.close();
  });

  /** Signs in through the tenant and returns the identity that got a session, if any. */
  async function signIn(says: Record<string, unknown>): Promise<string | undefined> {
    claims = says;
    const client = server.client();
    const begun = await client.post<{ url: string }>("/auth/sign-in/social", { provider: "microsoft", callbackURL: "/" });
    const state = new URL(begun.body.url).searchParams.get("state")!;
    await client.get(`/auth/callback/microsoft?code=ok&state=${encodeURIComponent(state)}`);
    return (await client.get<{ user: { id: string } } | null>("/auth/get-session")).body?.user.id;
  }

  /** A password account whose address was proven, and its identity. */
  async function passwordAccount(email: string): Promise<string> {
    await beforeSso(() => server.client().post("/auth/signup", { email, password: PASSWORD, firstName: "Vic", lastName: "Tim", companyName: email }));
    // Dynamic: server modules read the environment that startServer() sets.
    const { systemDb, user } = await import("../../server/db/index.ts");
    const { eq } = await import("drizzle-orm");
    const [found] = await systemDb.update(user).set({ emailVerified: true }).where(eq(user.email, email)).returning({ id: user.id });
    return found!.id;
  }

  it("joins an existing account only when Microsoft says the domain's owner verified the address", async () => {
    const email = `victim@ms-${run}.test`;
    const victim = await passwordAccount(email);
    expect(await signIn({ sub: "attacker", email })).toBeUndefined();
    expect(await signIn({ sub: "attacker", email, xms_edov: false })).toBeUndefined();
    expect(await signIn({ sub: "attacker", email, xms_edov: "0" })).toBeUndefined();
    // The flag speaks of the email claim, not of the user name used when there is none.
    expect(await signIn({ sub: "attacker", preferred_username: email, xms_edov: true })).toBeUndefined();

    expect(await signIn({ sub: "victim", email, xms_edov: true })).toBe(victim);
    // Joined: from then on the subject identifies the person.
    expect(await signIn({ sub: "victim", email })).toBe(victim);
  });

  it("still opens an account for a new person without the claim", async () => {
    const says = { sub: "new", preferred_username: `new@ms-new-${run}.test` };
    const made = await signIn(says);
    expect(made).toBeDefined();
    expect(await signIn(says)).toBe(made);
  });
});
