// Append-only audit trail. Who did what, when, to which record, why, and how it ended.
const { AuditLog } = require('../models');

const pick = (obj, keys) => (obj ? Object.fromEntries(keys.filter((k) => obj[k] !== undefined).map((k) => [k, obj[k]])) : undefined);

// ctx is the Express request (or { user, ip }).
async function record(ctx, { action, entityType, entityId, reason, result = 'success', before, after, meta }) {
  const user = ctx.user;
  return AuditLog.create({
    actorId: user?._id, actorEmail: user?.email, actorRole: user?.role,
    action, entityType, entityId: entityId ? String(entityId) : undefined,
    reason: reason || undefined, result, before, after, meta, ip: ctx.ip
  });
}

module.exports = { record, pick };
