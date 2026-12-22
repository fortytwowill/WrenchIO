import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

describe.skipIf(!TEST_DATABASE_URL)("a fresh installation", () => {
  let server: TestServer;
  beforeAll(async () => {
    server = await startServer();
  }, 60_000);
  afterAll(async () => await server?.stop());

  test("signs a company up, then signs in again", async () => {
    const { email, client } = await server.signUp("smoke");
    expect((await client.get("/auth/me")).body).toMatchObject({ email });
    const again = server.client();
    expect((await again.post("/auth/sign-in/email", { email, password: PASSWORD })).status).toBe(200);
    expect((await again.get("/auth/me")).status).toBe(200);
  });

  test("refuses a stranger", async () => {
    expect((await server.client().get("/work-orders/1")).status).toBe(401);
  });

  test("keeps one company out of another's records", async () => {
    const a = await server.signUp("first");
    const b = await server.signUp("second");
    const made = await a.client.post<{ id: number }>("/locations", { name: "Plant A" });
    expect(made.status).toBe(200);
    expect([403, 404]).toContain((await b.client.get(`/locations/${made.body.id}`)).status);
    expect([403, 404]).toContain((await b.client.del(`/locations/${made.body.id}`)).status);
  });
});
