// The rules that protect a technician's session and saved work when the signal drops.
import { beforeEach, expect, test, vi } from "vitest";
import { api, setSignedOutHandler, tokens } from "./client";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => store.set(k, v),
  removeItem: (k: string) => store.delete(k),
});
const signedOut = vi.fn();
setSignedOutHandler(signedOut);
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

beforeEach(() => {
  store.clear();
  signedOut.mockClear();
  tokens.set("old", "refresh");
});

test("an expired token is refreshed once and the request repeated", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn()
      .mockResolvedValueOnce(reply(401))
      .mockResolvedValueOnce(reply(200, { accessToken: "new" }))
      .mockResolvedValueOnce(reply(200, { ok: true })),
  );
  await expect(api.get("x")).resolves.toEqual({ ok: true });
  expect(tokens.access).toBe("new");
});

test("losing the signal during refresh keeps the session", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(401)).mockRejectedValueOnce(new TypeError("offline")));
  await expect(api.get("x")).rejects.toThrow("offline");
  expect(tokens.access).toBe("old");
  expect(signedOut).not.toHaveBeenCalled();
});

test("a refused refresh token signs out", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(401)).mockResolvedValueOnce(reply(401)));
  await expect(api.get("x")).rejects.toMatchObject({ status: 401 });
  expect(tokens.access).toBeNull();
  expect(signedOut).toHaveBeenCalledOnce();
});
