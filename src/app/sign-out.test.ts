import { beforeEach, describe, expect, it, vi } from "vitest";
import { finishSignOut, forgetSignOut, signOutPending, startSignOut } from "./sign-out";

const answer = (status: number) => vi.mocked(fetch).mockImplementation(async () => new Response("{}", { status }));

describe("signing out", () => {
  beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    vi.stubGlobal("fetch", vi.fn());
  });

  it("is over once the server confirms", async () => {
    answer(200);
    const done = startSignOut();
    expect(signOutPending()).toBe(true);
    await done;
    expect(signOutPending()).toBe(false);
    await finishSignOut();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("stays pending while the server cannot be reached or fails, until it confirms", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));
    await expect(startSignOut()).rejects.toThrow();
    expect(signOutPending()).toBe(true);
    answer(503);
    await expect(finishSignOut()).rejects.toThrow();
    expect(signOutPending()).toBe(true);
    answer(200);
    await finishSignOut();
    expect(signOutPending()).toBe(false);
  });

  it("asks once when several callers wait for it", async () => {
    answer(200);
    await Promise.all([startSignOut(), finishSignOut(), finishSignOut()]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("is dropped when a new sign-in took over the cookie", async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError("offline"));
    await startSignOut().catch(() => {});
    forgetSignOut();
    await finishSignOut();
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});
