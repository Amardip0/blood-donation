const rawApi = import.meta.env.VITE_API_URL?.trim().replace(/\/+$/, "");
export const API_BASE = rawApi || (import.meta.env.DEV ? "http://localhost:5000/api" : "/api");

export function getSocketUrl() {
  const rawSocket = import.meta.env.VITE_SOCKET_URL?.trim().replace(/\/+$/, "");
  if (rawSocket) return rawSocket;
  if (rawApi) return rawApi.replace(/\/api$/, "");
  return import.meta.env.DEV ? "http://localhost:5000" : window.location.origin;
}

let inMemoryToken = null;
let refreshPromise = null;

export function setAccessToken(token) {
  inMemoryToken = token || null;
}

async function tryRefresh() {
  if (!refreshPromise) {
    refreshPromise = fetch(`${API_BASE}/auth/refresh`, {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" }
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json().catch(() => null);
        if (data?.accessToken) inMemoryToken = data.accessToken;
        return data;
      })
      .catch(() => null)
      .finally(() => {
        refreshPromise = null;
      });
  }
  return refreshPromise;
}

export async function api(path, options = {}) {
  const { skipRefresh = false, headers: customHeaders, ...rest } = options;
  const headers = { "Content-Type": "application/json", ...(customHeaders || {}) };
  if (inMemoryToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${inMemoryToken}`;
  }

  let response = await fetch(`${API_BASE}${path}`, {
    credentials: "include",
    headers,
    ...rest
  });

  if (
    response.status === 401 &&
    !skipRefresh &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register") &&
    !path.startsWith("/auth/refresh") &&
    !path.startsWith("/admin/")
  ) {
    const refreshed = await tryRefresh();
    if (refreshed?.accessToken) {
      headers.Authorization = `Bearer ${refreshed.accessToken}`;
      response = await fetch(`${API_BASE}${path}`, {
        credentials: "include",
        headers,
        ...rest
      });
    }
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = data;
    throw err;
  }
  return data;
}
