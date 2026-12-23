// The rules that protect a technician's session and saved work when the signal drops.
import i18next from "i18next";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { api, ApiError, failureText, setSignedOutHandler } from "./client";

const signedOut = vi.fn();
setSignedOutHandler(signedOut);
const reply = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

beforeAll(async () => {
  await i18next.init({ lng: "en", defaultNS: "common", resources: { en: { common: { state: { unreachable: "no server" } } } } });
});
beforeEach(() => signedOut.mockClear());

test("a lost session signs out", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(401)));
  await expect(api.get("work-orders/1")).rejects.toMatchObject({ status: 401 });
  expect(signedOut).toHaveBeenCalledOnce();
});

test("losing the signal keeps the session", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValueOnce(new TypeError("offline")));
  const lost = api.get("work-orders/1");
  await expect(lost).rejects.toThrow(TypeError);
  await expect(lost).rejects.toThrow("no server");
  expect(signedOut).not.toHaveBeenCalled();
});

test("a wrong password does not sign out, and the server's message is kept", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(reply(401, { message: "Invalid", code: "INVALID" })));
  await expect(api.post("auth/sign-in/email", {})).rejects.toMatchObject({ message: "Invalid", code: "INVALID" });
  expect(signedOut).not.toHaveBeenCalled();
});

test("a failure is told in the server's words, else as an unreachable server", () => {
  expect(failureText(new ApiError(403, "No."))).toBe("No.");
  expect(failureText(new TypeError("Failed to fetch"))).toBe("no server");
  expect(failureText(new ApiError(502, ""))).toBe("no server");
});
