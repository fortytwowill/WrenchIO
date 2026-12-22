// Offline support.
// Reading: the query cache is kept in IndexedDB, so anything already seen opens without signal.
// Writing: `useQueuedWrite` sends plain {method, path, body} requests. Offline they wait, survive a
// restart and are sent in order when the connection returns.
// shortcut: the Atlas API has no idempotency keys, so a reply lost mid-send can apply a POST twice;
// add keys in the replacement server before queueing anything that must not repeat (stock, time).
import { notifications } from "@mantine/notifications";
import { createAsyncStoragePersister } from "@tanstack/query-async-storage-persister";
import { onlineManager, QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import i18next from "i18next";
import { del, get, set } from "idb-keyval";
import { api } from "./client";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const CACHE_KEY = "upkeeper-cache";

export type QueuedRequest = {
  method: "post" | "patch" | "del";
  path: string;
  body?: unknown;
  /** Query keys (resource names) to refresh once it is sent. */
  refresh: string[];
  /** Set when the change waited offline, so a later refusal has to be announced. */
  queued?: boolean;
};

export const persister = createAsyncStoragePersister({
  key: CACHE_KEY,
  storage: { getItem: (k) => get<string>(k).then((v) => v ?? null), setItem: set, removeItem: del },
});

export const clearOfflineData = () => del(CACHE_KEY);

export const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, gcTime: WEEK } },
});

const send = ({ method, path, body }: QueuedRequest) =>
  method === "del" ? api.del(path) : api[method](path, body);

queryClient.setMutationDefaults(["queued"], {
  mutationFn: (request: QueuedRequest) => send(request),
  // One queue for all of them keeps the order the technician did things in.
  scope: { id: "queued" },
  // TypeError is fetch failing to reach the server; an HTTP error is an answer and is not retried.
  retry: (count, error) => error instanceof TypeError && count < 5,
  // Nobody is waiting on a change sent later, so say when the server refuses it.
  onError: (error: Error, request: QueuedRequest) => {
    if (request.queued)
      notifications.show({
        color: "red",
        autoClose: false,
        title: i18next.t("state.notSent"),
        message: `${request.path}: ${error.message || i18next.t("state.error")}`,
      });
  },
  onSuccess: (_data: unknown, request: QueuedRequest) =>
    Promise.all(request.refresh.map((r) => queryClient.invalidateQueries({ queryKey: [r] }))),
});

export const persistOptions = { persister, maxAge: WEEK, buster: "1" };

/**
 * Send now, or keep on the device until the connection returns. Resolves as soon as the change is
 * safe: sent when online, queued when offline. Server errors reject.
 */
export function useSendOrQueue() {
  const mutation = useMutation<unknown, Error, QueuedRequest>({ mutationKey: ["queued"] }, useQueryClient());
  return async (request: QueuedRequest): Promise<"sent" | "queued"> => {
    if (onlineManager.isOnline()) {
      await mutation.mutateAsync(request);
      return "sent";
    }
    mutation.mutate({ ...request, queued: true });
    notifications.show({ message: i18next.t("state.queued") });
    return "queued";
  };
}
