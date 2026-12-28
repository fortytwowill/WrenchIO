// Offline support.
// Reading: the query cache is kept in IndexedDB, so anything already seen opens without signal.
// Writing: `useQueuedWrite` sends plain {method, path, body} requests. Offline they wait, survive a
// restart and are sent in order when the connection returns.
// shortcut: the API has no idempotency keys, so a reply lost mid-send can apply a POST twice;
// add keys before queueing anything that must not repeat (stock, time).
import { notifications } from "@mantine/notifications";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { MutationObserver, onlineManager, QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import i18next from "i18next";
import { del, get, set } from "idb-keyval";
import { api, ApiError, failureText } from "./client";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const CACHE_KEY = "wrenchio-cache";

export type QueuedRequest = {
  method: "post" | "patch";
  path: string;
  body?: unknown;
  /** Query keys (resource names) to refresh once it is sent. */
  refresh: string[];
  /** Set when the change waited offline, so a later refusal has to be announced. */
  queued?: boolean;
  /** Who made the change. The cookie may be someone else's by the time it is sent or tried again. */
  userId?: number;
};

export const persister = createAsyncStoragePersister({
  key: CACHE_KEY,
  storage: { getItem: (k) => get<string>(k).then((v) => v ?? null), setItem: set, removeItem: del },
});

export const clearOfflineData = () => del(CACHE_KEY);

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, gcTime: WEEK } },
});

queryClient.setMutationDefaults(["queued"], {
  mutationFn: ({ method, path, body, userId }: QueuedRequest) => api[method](path, body, userId),
  // One queue for all of them keeps the order the technician did things in.
  scope: { id: "queued" },
  // TypeError is fetch failing to reach the server; an HTTP error is an answer and is not retried.
  retry: (count, error) => error instanceof TypeError && count < 5,
  // Nobody is waiting on a change sent later, so say when the server refuses it.
  onError: (error: Error, request: QueuedRequest) => {
    // A 401 is not a refusal: the change is kept for the next sign-in (see keepUnsent).
    if (request.queued && !(error instanceof ApiError && error.status === 401))
      notifications.show({
        color: "red",
        autoClose: false,
        title: i18next.t("state.notSent"),
        message: `${request.path}: ${failureText(error)}`,
      });
  },
  onSuccess: (_data: unknown, request: QueuedRequest) =>
    Promise.all(request.refresh.map((r) => queryClient.invalidateQueries({ queryKey: [r] }))),
});

export const persistOptions = { persister, maxAge: WEEK, buster: "1" };

const KEPT_KEY = "wrenchio-unsent";
/** `at`: when the change was made, which tells apart two that ask for the same. */
type Kept = { userId: number; requests: (QueuedRequest & { at: number })[] };
const readKept = () => JSON.parse(localStorage.getItem(KEPT_KEY) ?? "null") as Kept | null;

/** How many changes wait on this device for their user to sign in again. */
export const keptCount = (): number => readKept()?.requests.length ?? 0;

/**
 * Before a lost session wipes the device: sets the changes not sent yet aside, for `userId` only.
 * With nothing waiting it leaves an earlier set alone, so the next 401 of a burst cannot erase it.
 * shortcut: a change in flight when another request's 401 arrives is kept even if the server then
 * accepts it, so it can apply twice; the same limit as above, cured by idempotency keys.
 */
export function keepUnsent(userId: number | undefined): void {
  const unsent = queryClient
    .getMutationCache()
    .findAll({ mutationKey: ["queued"], status: "pending" })
    .map((m) => ({ ...(m.state.variables as QueuedRequest), at: m.state.submittedAt }));
  if (userId === undefined || unsent.length === 0) return;
  const kept = readKept();
  const earlier = kept?.userId === userId ? kept.requests : [];
  // Another tab opened with the same stored queue may have kept these already.
  const requests = [...earlier, ...unsent.filter((u) => !earlier.some((e) => e.at === u.at && e.path === u.path))];
  localStorage.setItem(KEPT_KEY, JSON.stringify({ userId, requests } satisfies Kept));
}

/** After sign-in: sends what was set aside if `userId` made it, in order. Anyone else's is deleted unsent. */
export function resendKept(userId: number): void {
  const kept = readKept();
  // Removed before sending, so a second call finds nothing.
  localStorage.removeItem(KEPT_KEY);
  if (kept?.userId !== userId) return;
  const queue = new MutationObserver<unknown, Error, QueuedRequest>(queryClient, { mutationKey: ["queued"] });
  for (const request of kept.requests) void queue.mutate({ ...request, queued: true, userId }).catch(() => {});
}

/**
 * Send now, or keep on the device until the connection returns. Resolves as soon as the change is
 * safe: sent when online, queued when offline. Server errors reject.
 */
export function useSendOrQueue() {
  const client = useQueryClient();
  const mutation = useMutation<unknown, Error, QueuedRequest>({ mutationKey: ["queued"] }, client);
  return async (change: Omit<QueuedRequest, "userId" | "queued">): Promise<"sent" | "queued"> => {
    const request = { ...change, userId: client.getQueryData<{ id: number }>(["auth", "me"])?.id };
    if (onlineManager.isOnline()) {
      await mutation.mutateAsync(request);
      return "sent";
    }
    mutation.mutate({ ...request, queued: true });
    notifications.show({ message: i18next.t("state.queued") });
    return "queued";
  };
}
