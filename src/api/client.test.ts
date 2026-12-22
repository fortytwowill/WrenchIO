// The rules that protect a technician's session and saved work when the signal drops.
import { beforeEach, expect, test, vi } from "vitest";
import { api, setSignedOutHandler } from "./client";

const signedOut = vi.fn();
setSignedOutHandler(signedOut);
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

beforeEach(() => signedOut.mockClear());

test("a lost session signs out", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(401)));
  await expect(api.get("work-orders/1")).rejects.toMatchObject({ status: 401 });
  expect(signedOut).toHaveBeenCalledOnce();
});

test("losing the signal keeps the session", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("offline")));
  await expect(api.get("work-orders/1")).rejects.toThrow("offline");
  expect(signedOut).not.toHaveBeenCalled();
});

test("a wrong password does not sign out, and the server's message is kept", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(401, { message: "Invalid", code: "INVALID" })));
  await expect(api.post("auth/sign-in/email", {})).rejects.toMatchObject({ message: "Invalid", code: "INVALID" });
  expect(signedOut).not.toHaveBeenCalled();
});
