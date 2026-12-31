// Typed fetch wrapper for the WrenchIO API. The session is an HTTP-only cookie.
import i18next from "i18next";

const BASE = "/api/";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
    /** The whole reply, for callers that show more than the message. */
    readonly data?: unknown,
  ) {
    super(message);
  }
}

let onSignedOut = () => {};
export const setSignedOutHandler = (fn: () => void) => {
  onSignedOut = fn;
};

const unreachableText = () => i18next.t("state.unreachable");
/** fetch could not reach the server. Still a TypeError: the offline queue retries on that. */
export const unreachable = () => new TypeError(unreachableText());
/** What to tell the person about a failure: its own words, else that the server cannot be reached. */
export const failureText = (error: unknown): string =>
  (error instanceof Error && !(error instanceof TypeError) && error.message) || unreachableText();

/**
 * Sends a request and gives the raw reply. Anything but a success throws.
 * `userId`: who it is from; the server refuses it when the session is someone else's by now.
 */
export async function send(method: string, path: string, body?: unknown, userId?: number, signal?: AbortSignal): Promise<Response> {
  const headers: Record<string, string> = { Accept: "application/json" };
  // The server words errors and e-mails in the language the app is showing.
  if (i18next.language) headers["x-locale"] = i18next.language;
  if (userId !== undefined) headers["x-acting-user"] = String(userId);
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  const res = await fetch(BASE + path, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    signal,
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error;
    throw unreachable();
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    // A wrong password is also 401: only a lost session signs the app out.
    if (res.status === 401 && !path.startsWith("auth/sign")) onSignedOut();
    const message = typeof data?.message === "string" ? data.message : "";
    throw new ApiError(res.status, message, typeof data?.code === "string" ? data.code : undefined, data);
  }
  return res;
}

async function request<T>(method: string, path: string, body?: unknown, userId?: number): Promise<T> {
  const text = await (await send(method, path, body, userId)).text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown, userId?: number) => request<T>("POST", path, body ?? {}, userId),
  patch: <T>(path: string, body?: unknown, userId?: number) => request<T>("PATCH", path, body ?? {}, userId),
  put: <T>(path: string, body?: unknown) => request<T>("PUT", path, body ?? {}),
  del: <T = unknown>(path: string) => request<T>("DELETE", path),
};
