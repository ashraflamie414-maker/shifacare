// Pure routing helpers (unit tested).
export function normalizePath(pathname) {
  // old links such as /products.html keep working
  const clean = pathname.replace(/\.html$/, "").replace(/\/+$/, "");
  return clean === "" || clean === "/index" ? "/" : clean;
}

export function matchPath(pattern, path) {
  const a = pattern.split("/");
  const b = path.split("/");
  if (a.length !== b.length) return null;
  const params = {};
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].startsWith(":")) {
      if (!b[i]) return null;
      params[a[i].slice(1)] = b[i];
    } else if (a[i] !== b[i]) return null;
  }
  return params;
}

export const STAFF_ROLES = ["staff", "pharmacist", "admin"];
export const CUSTOMER_ROLES = ["customer"];

// Decides what a protected route shows. The server still enforces permissions.
export function guard(user, roles) {
  if (!user) return "login";
  if (roles && !roles.includes(user.role)) return "forbidden";
  return "allow";
}

// Only allow redirects to our own pages after login.
export function safeNext(next) {
  return next && /^\/(?!\/)[A-Za-z0-9\/_-]*(\?[A-Za-z0-9=&._-]*)?$/.test(next) ? next : "/";
}
