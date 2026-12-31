/**
 * The company AI assistant end to end: settings, the streamed chat, what each person's role lets the
 * tools see, and the drafts. A fake OpenAI-compatible provider runs on localhost and records each request.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Client, PASSWORD, startServer, TEST_DATABASE_URL, type TestServer } from "./support.ts";

/* eslint-disable @typescript-eslint/no-explicit-any */
const describeIfDb = describe.skipIf(!TEST_DATABASE_URL);
const uid = () => randomUUID().slice(0, 8);

const sse = (...chunks: unknown[]) => chunks.map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`).join("") + "data: [DONE]\n\n";
const text = (content: string) => sse({ choices: [{ delta: { content } }] });
/** A tool call whose arguments arrive in two pieces, as providers stream them. */
const toolCall = (name: string, args: object, id = "call_1") => {
  const raw = JSON.stringify(args);
  const cut = Math.max(1, Math.floor(raw.length / 2));
  return sse(
    { choices: [{ delta: { tool_calls: [{ index: 0, id, type: "function", function: { name, arguments: raw.slice(0, cut) } }] } }] },
    { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: raw.slice(cut) } }] } }] },
  );
};

interface Recorded {
  body: any;
  auth: string | undefined;
}

/** An OpenAI-compatible endpoint on localhost. `reply` decides each answer; every request is recorded. */
async function fakeProvider() {
  const requests: Recorded[] = [];
  const fake = {
    reply: (_body: any): { status?: number; sse?: string } => ({ sse: text("Hello.") }),
    requests,
    url: "",
    server: undefined as Server | undefined,
  };
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push({ body, auth: req.headers.authorization });
    const reply = fake.reply(body);
    res.writeHead(reply.status ?? 200, { "content-type": "text/event-stream" });
    res.end(reply.sse ?? "");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  fake.server = server;
  fake.url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
  return fake;
}

const lines = (body: unknown) => String(body).trim().split("\n").map((line) => JSON.parse(line) as any);
const ask = (client: Client, question: string, timeZone = "UTC") =>
  client.request<any>("POST", "/ai-assistant/chat", { timeZone, messages: [{ role: "user", content: question }] });
const ref = (id: number) => ({ id });

describeIfDb("AI assistant", () => {
  let server: TestServer;
  let admin: Client;
  let other: Client;
  let provider: Awaited<ReturnType<typeof fakeProvider>>;
  let elsewhere: Awaited<ReturnType<typeof fakeProvider>>;
  const made: Record<string, any> = {};

  const save = (client: Client, body: object) => client.request<any>("PUT", "/ai-assistant/settings", body);
  const enable = (endpoint = provider.url, apiKey = "sk-test-key") => save(admin, { enabled: true, endpoint, model: "test-model", apiKey });

  beforeAll(async () => {
    server = await startServer({ AI_ALLOW_PRIVATE_ENDPOINTS: "true" });
    const first = await server.signUp("aiplant");
    admin = first.client;
    other = (await server.signUp("aiother")).client;
    provider = await fakeProvider();
    elsewhere = await fakeProvider();

    made.belt = (await admin.post<{ id: number }>("/work-orders", { title: "Replace belt" })).body.id;
    made.otherBelt = (await other.post<{ id: number }>("/work-orders", { title: "Replace belt" })).body.id;
    made.keyed = (await admin.post<{ code: string }>("/api-keys", { label: "ai" })).body.code;
  }, 120_000);

  afterAll(async () => {
    await server?.stop();
    provider?.server?.close();
    elsewhere?.server?.close();
  });

  it("is off until the company saves a working setting", async () => {
    expect((await admin.get<{ enabled: boolean }>("/ai-assistant")).body).toEqual({ enabled: false });
    const saved = await enable();
    expect(saved.body).toMatchObject({ enabled: true, apiKeyConfigured: true });
    expect(JSON.stringify(saved.body)).not.toContain("sk-test-key");
    expect((await admin.get<{ enabled: boolean }>("/ai-assistant")).body).toEqual({ enabled: true });
  });

  it("keeps the key only for the address it was entered for", async () => {
    // A new address without a key is refused before anything is saved, so the old setting stays.
    const refused = await save(admin, { enabled: true, endpoint: `${elsewhere.url}`, model: "test-model" });
    expect(refused.status).toBe(400);
    expect(refused.body.message).toBe("The address changed. Enter the API key again.");

    provider.requests.length = 0;
    provider.reply = () => ({ sse: text("Still here.") });
    const kept = await ask(admin, "Hello?");
    expect(kept.status).toBe(200);
    expect(provider.requests[0]!.auth).toBe("Bearer sk-test-key");
    expect(elsewhere.requests).toHaveLength(0);

    // Saved off with a new address: the key is cleared, so the assistant reports that it is not set up.
    const off = await save(admin, { enabled: false, endpoint: elsewhere.url, model: "test-model" });
    expect(off.body).toMatchObject({ apiKeyConfigured: false });
    expect((await ask(admin, "Hello?")).body.message).toBe("The assistant is not set up.");

    // The original address again, with its key kept when none is sent.
    await enable();
    const unchanged = await save(admin, { enabled: true, endpoint: provider.url, model: "test-model" });
    expect(unchanged.body).toMatchObject({ enabled: true, apiKeyConfigured: true });
  });

  it("refuses the settings to a technician and to an API key", async () => {
    const roles = (await admin.get<any[]>("/roles")).body as any;
    const technician = roles.find((r: any) => r.code === "TECHNICIAN").id as number;
    const email = `tech-${uid()}@example.test`;
    const invited = await admin.post<any>("/users/invite", { role: ref(technician), emails: [email] });
    const token = new URL(invited.body.links[0].url).searchParams.get("token");
    const tech = server.client();
    await tech.post("/auth/signup", { email, password: PASSWORD, firstName: "Tech", lastName: "Pro", role: ref(technician), invitationToken: token });

    expect((await tech.get("/ai-assistant/settings")).status).toBe(403);
    expect((await save(tech, { enabled: false, endpoint: "", model: "" })).status).toBe(403);

    const keyed = server.client({ "x-api-key": made.keyed });
    expect((await keyed.get("/ai-assistant/settings")).status).toBe(403);
  });

  it("refuses a private address unless the server allows them", async () => {
    // Read after startServer: the server modules load the environment when they are first imported.
    const { config } = await import("../../server/config.ts");
    config.AI_ALLOW_PRIVATE_ENDPOINTS = false;
    try {
      expect((await save(admin, { enabled: false, endpoint: provider.url, model: "m" })).status).toBe(400);
    } finally {
      config.AI_ALLOW_PRIVATE_ENDPOINTS = true;
    }
  });

  it("accepts a long key, which is sealed to fit the column", async () => {
    const key = "k".repeat(300);
    const reply = await save(admin, { enabled: true, endpoint: provider.url, model: "test-model", apiKey: key });
    expect(reply.status).toBe(200);
    expect(reply.body).toMatchObject({ apiKeyConfigured: true });
    await enable();
  });

  it("lets the model look up only company A's work orders, then streams the answer", async () => {
    provider.requests.length = 0;
    provider.reply = (body) =>
      body.messages.at(-1).role === "tool" ? { sse: text("Found one: the belt.") } : { sse: toolCall("find_work_orders", { text: "belt" }) };

    const reply = await ask(admin, "Which belt jobs are there?");
    expect(reply.status).toBe(200);
    const events = lines(reply.body);
    expect(events.map((e) => e.type)).toEqual(["tool", "results", "delta", "done"]);
    const [results] = events.filter((e) => e.type === "results");
    expect(results.items.map((item: any) => item.id)).toEqual([made.belt]);
    expect(results.items.map((item: any) => item.id)).not.toContain(made.otherBelt);

    expect(provider.requests[0]!.auth).toBe("Bearer sk-test-key");
    const toolMessage = provider.requests[1]!.body.messages.at(-1);
    expect(toolMessage.role).toBe("tool");
    expect(toolMessage.content).toContain('"total":1');
  });

  it("offers a requester only the tools their role allows", async () => {
    const roles = (await admin.get<any[]>("/roles")).body as any;
    const requester = roles.find((r: any) => r.code === "REQUESTER").id as number;
    const email = `req-${uid()}@example.test`;
    const invited = await admin.post<any>("/users/invite", { role: ref(requester), emails: [email] });
    const token = new URL(invited.body.links[0].url).searchParams.get("token");
    const client = server.client();
    await client.post("/auth/signup", { email, password: PASSWORD, firstName: "Req", lastName: "Uester", role: ref(requester), invitationToken: token });

    provider.requests.length = 0;
    provider.reply = (body) =>
      body.messages.at(-1).role === "tool" ? { sse: text("None.") } : { sse: toolCall("find_work_orders", {}) };
    const reply = await ask(client, "Any work orders?");
    expect(reply.status).toBe(200);

    const names = provider.requests[0]!.body.tools.map((t: any) => t.function.name);
    expect(names).toContain("draft_request");
    expect(names).not.toContain("find_parts");
    expect(names).not.toContain("draft_work_order");
    expect(provider.requests[1]!.body.messages.at(-1).content).toContain('"total":0');
  });

  it("refuses a draft that points at another company's asset", async () => {
    provider.requests.length = 0;
    provider.reply = (body) =>
      body.messages.at(-1).role === "tool"
        ? { sse: text("I could not use that asset.") }
        : { sse: toolCall("draft_work_order", { title: "Fix it", assetId: 999_999 }) };
    const reply = await ask(admin, "Draft a fix for that asset.");
    const events = lines(reply.body);
    expect(events.some((e) => e.type === "draft")).toBe(false);
    expect(provider.requests[1]!.body.messages.at(-1).content).toContain("error");
  });

  it("keeps the dates a draft gives, as days", async () => {
    provider.reply = (body) =>
      body.messages.at(-1).role === "tool"
        ? { sse: text("Prepared.") }
        : { sse: toolCall("draft_request", { title: "Belt noise", dueDate: "2027-01-15", priority: "HIGH" }) };
    const request = lines((await ask(admin, "Draft a request for the belt noise.")).body);
    const draft = request.find((e) => e.type === "draft");
    expect(draft.draft).toMatchObject({ kind: "request", title: "Belt noise", dueDate: "2027-01-15", priority: "HIGH" });

    provider.reply = (body) =>
      body.messages.at(-1).role === "tool"
        ? { sse: text("Prepared.") }
        : { sse: toolCall("draft_work_order", { title: "Replace belt", dueDate: "2027-01-15" }) };
    const order = lines((await ask(admin, "Draft a work order due 15 January 2027.")).body);
    expect(order.find((e) => e.type === "draft").draft).toMatchObject({ kind: "workOrder", dueDate: "2027-01-15" });
  });

  it("reports a rejected key as a 502 with the key message", async () => {
    provider.reply = () => ({ status: 401, sse: "" });
    const reply = await ask(admin, "Hello?");
    expect(reply.status).toBe(502);
    expect(reply.body.message).toBe("The AI provider rejected the API key.");
  });

  it("streams a plain answer and ends with done", async () => {
    provider.reply = () => ({ sse: text("ok") });
    const ok = await ask(admin, "Hello?");
    expect(ok.status).toBe(200);
    expect(lines(ok.body).at(-1)).toEqual({ type: "done" });
  });
});
