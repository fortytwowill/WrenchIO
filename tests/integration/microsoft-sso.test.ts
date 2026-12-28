/** Microsoft single sign-on: which addresses may join an account that already exists. */
import { generateKeyPairSync, randomUUID, sign } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { beforeSso, type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

const run = randomUUID().slice(0, 8);

describe.skipIf(!TEST_DATABASE_URL)("Microsoft single sign-on", () => {
  let server: TestServer;
  let tenant: Server;
  let claims: Record<string, unknown> = {};
  const keys = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const base64 = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
  /** As Entra sends them: the claims come in a signed ID token, xms_edov among them. */
  function idToken(issuer: string): string {
    const now = Math.floor(Date.now() / 1000);
    const content = `${base64({ alg: "RS256", kid: "test" })}.${base64({ iss: issuer, aud: "test-client", iat: now, exp: now + 300, name: "Some One", ...claims })}`;
    return `${content}.${sign("sha256", Buffer.from(content), keys.privateKey).toString("base64url")}`;
  }

  beforeAll(async () => {
    let url = "";
    tenant = createServer((req, res) => {
      const reply = req.url!.startsWith("/token")
        ? { access_token: "token", token_type: "Bearer", id_token: idToken(url) }
        : req.url!.startsWith("/keys")
          ? { keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid: "test", alg: "RS256", use: "sig" }] }
          : req.url!.startsWith("/userinfo")
            ? { name: "Some One", ...claims }
            : {
                issuer: url,
                authorization_endpoint: `${url}/authorize`,
                token_endpoint: `${url}/token`,
                userinfo_endpoint: `${url}/userinfo`,
                jwks_uri: `${url}/keys`,
                id_token_signing_alg_values_supported: ["RS256"],
              };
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
  async function signIn(says: Record<string, unknown>, client: Client = server.client()): Promise<string | undefined> {
    const begun = await client.post<{ url: string }>("/auth/sign-in/social", { provider: "microsoft", callbackURL: "/" });
    const asked = new URL(begun.body.url).searchParams;
    claims = { nonce: asked.get("nonce"), ...says };
    const state = asked.get("state")!;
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

  it("hands an account opened with an unverified address to the person who proves it", async () => {
    const email = `owner@ms-first-${run}.test`;
    const squatter = server.client();
    const id = await signIn({ sub: "squatter", email }, squatter);
    expect(id).toBeDefined();
    const key = await squatter.post<{ code: string }>("/api-keys", { label: "integration" });
    expect(key.status).toBe(200);
    const withKey = async () => (await server.client({ "x-api-key": key.body.code }).get("/auth/me")).status;
    expect(await withKey()).toBe(200);

    expect(await signIn({ sub: "owner", email, xms_edov: true })).toBe(id);
    expect((await squatter.get("/auth/me")).status).toBe(401);
    expect(await withKey()).toBe(401);
    expect(await signIn({ sub: "squatter", email })).toBeUndefined();
    expect(await signIn({ sub: "owner", email })).toBe(id);
  });

  it("leaves the stranger no key that was being made in a linked account at that moment", async () => {
    const email = `owner@ms-race-${run}.test`;
    const id = (await signIn({ sub: "race-squatter", email }))!;
    const linked = await passwordAccount(`linked@ms-race-${run}.test`);
    const { systemDb, apiKey, ownUser, superAccountRelation } = await import("../../server/db/index.ts");
    const { eq } = await import("drizzle-orm");
    const { hashApiKey } = await import("../../server/auth/require-actor.ts");
    const [top] = await systemDb.select().from(ownUser).where(eq(ownUser.authUserId, id));
    const [child] = await systemDb.select().from(ownUser).where(eq(ownUser.authUserId, linked));
    await systemDb.insert(superAccountRelation).values({ superUserId: top!.id, childUserId: child!.id });

    // Makes a key as the server does, but holds the commit until the owner's sign-in waits for it or is done.
    const code = randomUUID();
    let owner: Promise<string | undefined> | undefined;
    await systemDb.transaction(async (tx) => {
      await tx.select().from(ownUser).where(eq(ownUser.id, child!.id)).for("update");
      await tx.insert(apiKey).values({ label: "planted", code: hashApiKey(code), userId: child!.id, companyId: child!.companyId!, switchedFrom: id });
      let done = false;
      owner = signIn({ sub: "race-owner", email, xms_edov: true }).finally(() => (done = true));
      while (!done && !(await server.lockWaits())) continue;
    });
    expect(await owner).toBe(id);
    expect((await server.client({ "x-api-key": code }).get("/auth/me")).status).toBe(401);
  });

  it("keeps the account and its keys when the same person's address becomes verified", async () => {
    const email = `same@ms-same-${run}.test`;
    const client = server.client();
    const id = await signIn({ sub: "same", email }, client);
    const key = await client.post<{ code: string }>("/api-keys", { label: "integration" });
    expect(await signIn({ sub: "same", email, xms_edov: true })).toBe(id);
    expect((await server.client({ "x-api-key": key.body.code }).get("/auth/me")).status).toBe(200);
    // Proven now, so nobody else can claim it.
    expect(await signIn({ sub: "late", email })).toBeUndefined();
  });

  it("does not take over an unproven account that has a password", async () => {
    const email = `password@ms-pass-${run}.test`;
    await beforeSso(() => server.client().post("/auth/signup", { email, password: PASSWORD, firstName: "Vic", lastName: "Tim", companyName: email }));
    expect(await signIn({ sub: "password", email, xms_edov: true })).toBeUndefined();
    expect((await server.client().post("/auth/sign-in/email", { email, password: PASSWORD })).status).toBe(200);
  });

  it("still opens an account for a new person without the claim", async () => {
    const says = { sub: "new", preferred_username: `new@ms-new-${run}.test` };
    const made = await signIn(says);
    expect(made).toBeDefined();
    expect(await signIn(says)).toBe(made);
  });
});
