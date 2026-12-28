/** How much invitation mail one company, or one mailbox, can cause. */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Mailbox, startMailbox } from "./mailbox.ts";
import { startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

describe.skipIf(!TEST_DATABASE_URL)("invitation mail", () => {
  let server: TestServer;
  let box: Mailbox;
  beforeAll(async () => {
    box = await startMailbox();
    server = await startServer({ SMTP_URL: box.url, EMAIL_NOTIFICATIONS: "true", INVITATION_VIA_EMAIL: "true" });
  }, 120_000);
  afterAll(async () => {
    await server?.stop();
    box?.stop();
  });
  beforeEach(() => box.clear());

  const address = () => `guest-${randomUUID().slice(0, 8)}@example.test`;
  async function company() {
    const { client } = await server.signUp("inviter");
    const role = (await client.get<{ id: number; code: string }[]>("/roles")).body.find((r) => r.code === "TECHNICIAN")!;
    return (emails: string[], extra = {}) => client.post<{ links: { email: string }[] }>("/users/invite", { role: { id: role.id }, emails, ...extra });
  }

  it("goes once to an address listed many times", async () => {
    const invite = await company();
    const guest = address();
    expect((await invite([guest, guest.toUpperCase(), ...Array<string>(50).fill(guest)])).status).toBe(200);
    expect(box.mails).toHaveLength(1);
  });

  it("stops filling one mailbox, and leaves other people and other companies free to be invited", async () => {
    const invite = await company();
    const guest = address();
    const statuses = [];
    for (let i = 0; i < 5; i++) statuses.push((await invite([guest])).status);
    expect(statuses).toEqual([200, 200, 200, 429, 429]);
    expect(box.to(guest)).toHaveLength(3);
    expect((await invite([address()])).status).toBe(200);
    expect((await (await company())([guest])).status).toBe(200);
  });

  it("takes nothing for a request it refuses", async () => {
    const invite = await company();
    const [limited, other] = [address(), address()];
    for (let i = 0; i < 3; i++) expect((await invite([limited])).status).toBe(200);
    // One address over its limit refuses the list, which must cost neither the company nor the others.
    const list = Array.from({ length: 95 }, address);
    for (let i = 0; i < 4; i++) expect((await invite([other, ...list, limited])).status).toBe(429);
    expect((await invite([other, ...list])).status).toBe(200);
    // The company's 100 are used up now: being refused for that costs the address nothing either.
    for (let i = 0; i < 10; i++) expect((await invite([address(), other])).status).toBe(429);
    expect((await (await company())([other])).status).toBe(200);
    expect(box.to(other)).toHaveLength(2);
  }, 60_000);

  it("stops one mailbox being filled from many companies", async () => {
    const guest = address();
    for (let i = 0; i < 5; i++) {
      const invite = await company();
      for (let n = 0; n < 3; n++) await invite([guest]);
    }
    expect(box.to(guest)).toHaveLength(10);
  });

  it("tells a company only so often that an address has an account", async () => {
    const { email: taken } = await server.signUp("elsewhere");
    const invite = await company();
    const link = { disableSendingEmail: true };
    for (let i = 0; i < 30; i++) expect((await invite([address()], link)).status).toBe(200);
    const statuses = [];
    for (let i = 0; i < 21; i++) statuses.push((await invite([taken], link)).status);
    expect(statuses).toEqual([...Array<number>(20).fill(406), 429]);
    // From then on the answer no longer depends on the address.
    expect((await invite([address()], link)).status).toBe(429);
    expect((await (await company())([address()], link)).status).toBe(200);
  }, 60_000);

  it("has a budget for each company, which links handed out without mail do not use", async () => {
    const invite = await company();
    const many = (n: number) => Array.from({ length: n }, address);
    expect((await invite(many(100), { disableSendingEmail: true })).body.links).toHaveLength(100);
    expect((await invite(many(100))).status).toBe(200);
    expect((await invite(many(20))).status).toBe(429);
    expect(box.mails).toHaveLength(100);
    expect((await invite(many(100), { disableSendingEmail: true })).status).toBe(200);
  }, 60_000);
});
