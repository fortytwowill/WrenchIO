// Typed fetch wrapper for the WrenchIO API. The session is an HTTP-only cookie.
import i18next from "i18next";

const BASE = "/api/";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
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
/** What to tell the person about a failed request: the server's own words, else that it cannot be reached. */
export const failureText = (error: unknown): string => (error instanceof ApiError && error.message) || unreachableText();

export async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  // The server words errors and e-mails in the language the app is showing.
  if (i18next.language) headers["x-locale"] = i18next.language;
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  const res = await fetch(BASE + path, {
    method,
    headers,
    credentials: "same-origin",
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  }).catch(() => {
    throw unreachable();
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    // A wrong password is also 401: only a lost session signs the app out.
    if (res.status === 401 && !path.startsWith("auth/sign")) onSignedOut();
    const message = typeof data?.message === "string" ? data.message : "";
    throw new ApiError(res.status, message, typeof data?.code === "string" ? data.code : undefined);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : undefined) as T;
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  patch: <T>(path: string, body?: unknown) => request<T>("PATCH", path, body ?? {}),
  del: <T = unknown>(path: string) => request<T>("DELETE", path),
};
