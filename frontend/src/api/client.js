// One place for every HTTP call: base URL, token, refresh, error handling.
const API_BASE = typeof __API_BASE__ === "undefined" ? "/api/v1" : __API_BASE__;

export class ApiError extends Error {
  constructor(message, status, data) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export const session = {
  token: () => read("token"),
  user: () => { try { return JSON.parse(read("user")); } catch { return null; } },
  save(token, user) { write("token", token); write("user", JSON.stringify(user)); },
  clear() { write("token", null); write("user", null); window.dispatchEvent(new Event("session-expired")); }
};
function read(key) { try { return localStorage.getItem(key); } catch { return null; } }
function write(key, value) {
  try { value === null ? localStorage.removeItem(key) : localStorage.setItem(key, value); } catch { /* storage blocked */ }
}

let refreshing = null;
// Uses the HTTP-only refresh cookie (if the backend has /auth/refresh). One call at a time.
function refreshToken() {
  refreshing ??= fetch(`${API_BASE}/auth/refresh`, { method: "POST", credentials: "include" })
    .then(async (r) => {
      if (!r.ok) return false;
      const data = await r.json();
      if (!data.token) return false;
      session.save(data.token, data.user || session.user());
      return true;
    })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function send(path, { method = "GET", body, form, headers = {}, signal }) {
  const options = { method, headers: { ...headers }, credentials: "include", signal };
  const token = session.token();
  if (token) options.headers.Authorization = `Bearer ${token}`;
  if (form) options.body = form;
  else if (body !== undefined) {
    options.headers["Content-Type"] = "application/json";
    options.body = JSON.stringify(body);
  }
  try {
    return await fetch(`${API_BASE}${path}`, options);
  } catch (error) {
    if (error.name === "AbortError") throw error;
    throw new ApiError("Cannot reach the server. Please try again later.", 0);
  }
}

export async function api(path, options = {}) {
  const hadToken = !!session.token();
  let response = await send(path, options);
  const isAuthForm = ["/auth/login", "/auth/register", "/auth/logout"].includes(path);
  if (response.status === 401 && hadToken && !isAuthForm) {
    if (await refreshToken()) response = await send(path, options);
    if (response.status === 401) session.clear();
  }
  if (options.blob && response.ok) return response.blob();
  let data = null;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw new ApiError(data?.error || "Something went wrong", response.status, data);
  return data;
}
