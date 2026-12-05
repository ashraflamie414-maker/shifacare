// What each role may do. The server decides for real (401/403); this only decides what to show.
// Four separate roles: nothing is inherited (a pharmacist has no staff powers).
export const ROLE_PERMISSIONS = {
  customer: ["cart:own", "addresses:own", "orders:own", "prescriptions:own"],
  staff: ["products:manage", "orders:view", "orders:fulfil", "stats:operational"],
  pharmacist: ["prescriptions:review"],
  admin: ["users:manage", "products:manage", "orders:view", "orders:intervene", "stats:full", "stats:operational", "reports:manage", "audit:read"]
};

// The server sends the user's real permission list (including the optional override). Fall back to the role defaults.
export const permissionsOf = (user) => (Array.isArray(user?.permissions) ? user.permissions : ROLE_PERMISSIONS[user?.role] || []);
export const can = (user, permission) => permissionsOf(user).includes(permission);
export const canAny = (user, list) => list.some((p) => can(user, p));

// The sections of the work area, and who sees them.
export const WORK_TABS = [
  { key: "dashboard", label: "Dashboard", perms: ["stats:operational", "stats:full"] },
  { key: "orders", label: "Orders", perms: ["orders:view"] },
  { key: "products", label: "Products & stock", perms: ["products:manage"] },
  { key: "prescriptions", label: "Prescriptions", perms: ["prescriptions:review", "prescriptions:override"] },
  { key: "users", label: "Users", perms: ["users:manage"] },
  { key: "audit", label: "Audit log", perms: ["audit:read"] }
];
export const tabsFor = (user) => WORK_TABS.filter((t) => canAny(user, t.perms));

export const AREA_TITLE = { staff: "Staff area", pharmacist: "Pharmacist area", admin: "Admin area" };

export const ROLE_LABEL = { customer: "Customer", staff: "Staff", pharmacist: "Pharmacist", admin: "Admin" };

// The account menu links for this user. Only pages the role can open are listed (the server still enforces it).
// Profile is for everyone; the rest follow the role: customers get their own pages, the other three roles get their work area.
export function accountLinks(user) {
  if (!user) return [];
  const links = [{ to: "/profile", label: "Profile" }];
  if (user.role === "customer") {
    links.push({ to: "/orders", label: "My orders" }, { to: "/prescriptions", label: "My prescriptions" }, { to: "/notifications", label: "Notifications" });
  } else if (tabsFor(user).length) {
    links.push({ to: "/staff", label: AREA_TITLE[user.role] || "Work area" });
  }
  return links;
}
