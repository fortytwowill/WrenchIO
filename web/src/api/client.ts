// Typed fetch wrapper for the Atlas API, with one shared refresh on 401.
const BASE = "/api/";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const tokens = {
  get access() {
    return localStorage.getItem("accessToken");
  },
  set(access: string, refresh?: string) {
    localStorage.setItem("accessToken", access);
    if (refresh) localStorage.setItem("refreshToken", refresh);
  },
  clear() {
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
  },
};

let onSignedOut = () => {};
export const setSignedOutHandler = (fn: () => void) => {
  onSignedOut = fn;
};

let refreshing: Promise<boolean> | null = null;

// A network failure must not sign the user out: offline is a normal state here.
function refresh(): Promise<boolean> {
  refreshing ??= (async () => {
    const refreshToken = localStorage.getItem("refreshToken");
    if (!refreshToken) return false;
    const res = await fetch(`${BASE}auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });
    if (res.status === 401 || res.status === 403) return false;
    if (!res.ok) throw new ApiError(res.status, "");
    const data = await res.json();
    if (!data?.accessToken) return false;
    tokens.set(data.accessToken, data.refreshToken);
    return true;
  })().finally(() => {
    refreshing = null;
  });
  return refreshing;
}

async function request<T>(method: string, path: string, body?: unknown, retried = false): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  const access = tokens.access;
  if (access) headers.Authorization = `Bearer ${access}`;
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });

  if (res.status === 401 && access && !retried) {
    if (await refresh()) return request<T>(method, path, body, true);
    tokens.clear();
    onSignedOut();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, typeof data?.message === "string" ? data.message : "");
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
