import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MutationObserver, onlineManager, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { keepUnsent, keptCount, queryClient, resendKept, type QueuedRequest, useSendOrQueue } from "./offline";

/** Makes the changes while offline, so they wait in the queue. */
function queueOffline() {
  onlineManager.setOnline(false);
  for (const path of ["comments", "work-orders/1/change-status"]) {
    const queue = new MutationObserver<unknown, Error, QueuedRequest>(queryClient, { mutationKey: ["queued"] });
    void queue.mutate({ method: "post", path, body: {}, refresh: [] }).catch(() => {});
  }
}

/** Keeps them for user 7 and empties the queue, as a lost session does. */
function expireSeven() {
  queueOffline();
  keepUnsent(7);
  queryClient.clear();
  onlineManager.setOnline(true);
}

describe("unsent changes after a lost session", () => {
  beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    queryClient.clear();
  });

  it("the same user gets their unsent changes back, in order", async () => {
    expireSeven();
    expect(keptCount()).toBe(2);
    resendKept(7);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(vi.mocked(fetch).mock.calls.map(([url]) => url)).toEqual(["/api/comments", "/api/work-orders/1/change-status"]);
    expect(keptCount()).toBe(0);
  });

  it("two tabs that hold the same queue keep it once", () => {
    queueOffline();
    keepUnsent(7);
    keepUnsent(7);
    queryClient.clear();
    onlineManager.setOnline(true);
    expect(keptCount()).toBe(2);
  });

  it("name who made them, so the server can refuse them under another session", async () => {
    let send!: ReturnType<typeof useSendOrQueue>;
    const Page = () => {
      send = useSendOrQueue();
      return null;
    };
    renderToStaticMarkup(createElement(QueryClientProvider, { client: queryClient }, createElement(Page)));
    queryClient.setQueryData(["auth", "me"], { id: 7 });
    await send({ method: "post", path: "comments", refresh: [] });
    expireSeven();
    resendKept(7);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(3));
    const authors = vi.mocked(fetch).mock.calls.map(([, init]) => new Headers(init!.headers).get("x-acting-user"));
    expect(authors).toEqual(["7", "7", "7"]);
  });

  it("another user never sends them", () => {
    expireSeven();
    resendKept(8);
    expect(keptCount()).toBe(0);
    resendKept(7);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("a later 401 with nothing waiting keeps the first set", () => {
    expireSeven();
    keepUnsent(7);
    expect(keptCount()).toBe(2);
  });
});
