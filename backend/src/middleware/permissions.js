// The permission matrix. One place decides what each role may do.
// Roles are separate: nothing is inherited. If a pharmacist should also manage stock, add the staff
// permission to ROLE_PERMISSIONS.pharmacist on purpose (it is not done here).
const { unauthorized, forbidden } = require('../utils/httpError');

const ROLES = ['customer', 'staff', 'pharmacist', 'admin'];

const ROLE_PERMISSIONS = {
  customer: ['cart:own', 'addresses:own', 'orders:own', 'prescriptions:own'],
  staff: ['products:manage', 'orders:view', 'orders:fulfil', 'stats:operational'],
  pharmacist: ['prescriptions:review'],
  admin: ['users:manage', 'products:manage', 'orders:view', 'orders:intervene', 'stats:full', 'stats:operational', 'reports:manage', 'audit:read']
};

// Extra permissions that can be switched on for one account. Off by default. Never self-granted.
const GRANTABLE = { 'prescriptions:override': ['admin'] };

function permissionsOf(user) {
  if (!user) return [];
  const base = ROLE_PERMISSIONS[user.role] || [];
  const extra = (user.permissions || []).filter((p) => (GRANTABLE[p] || []).includes(user.role));
  return [...new Set([...base, ...extra])];
}
const can = (user, permission) => permissionsOf(user).includes(permission);

// Allows the request when the user has at least one of the permissions.
const requirePermission = (...needed) => (req, res, next) => {
  if (!req.user) return next(unauthorized());
  if (!needed.some((p) => can(req.user, p))) return next(forbidden());
  next();
};

module.exports = { ROLES, ROLE_PERMISSIONS, GRANTABLE, permissionsOf, can, requirePermission };
