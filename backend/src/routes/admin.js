const bcrypt = require('bcryptjs');
const express = require('express');
const { z } = require('zod');
const config = require('../config');
const { User, Report, EmailJob, AuditLog } = require('../models');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requirePermission, ROLES, GRANTABLE } = require('../middleware/permissions');
const { asyncHandler, escapeRegex, pageParams, pageResult, requireId } = require('../utils/helpers');
const { notFound, conflict, bad } = require('../utils/httpError');
const jobs = require('../services/jobs');
const tokens = require('../services/tokens');
const audit = require('../services/audit');

// Admin only: users, roles, reports, background jobs and the audit log.
const router = express.Router();
router.use(authenticate);

const manageUsers = requirePermission('users:manage');
const roleEnum = z.enum(ROLES);
const asUser = (u) => ({ ...u.toJSON(), isActive: u.isActive });
const snap = (u) => ({ role: u.role, isActive: u.isActive, permissions: u.permissions });

const userQuery = z.object({
  page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).optional(),
  role: roleEnum.optional(), search: z.string().trim().max(100).optional()
}).passthrough();

router.get('/users', manageUsers, validate(userQuery, 'query'), asyncHandler(async (req, res) => {
  const pp = pageParams(req.query);
  const f = {};
  if (req.query.role) f.role = req.query.role;
  if (req.query.search) { const re = new RegExp(escapeRegex(req.query.search), 'i'); f.$or = [{ name: re }, { email: re }]; }
  const [rows, total] = await Promise.all([User.find(f).sort({ createdAt: -1 }).skip(pp.skip).limit(pp.limit), User.countDocuments(f)]);
  res.json(pageResult(rows.map(asUser), total, pp));
}));

// Admins create staff and pharmacist accounts. Public sign-up can only ever create a customer.
const createBody = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
  role: z.enum(['staff', 'pharmacist']),
  phone: z.string().trim().max(20).optional()
}).strict();
router.post('/users', manageUsers, validate(createBody), asyncHandler(async (req, res) => {
  const { password, ...rest } = req.body;
  if (await User.exists({ email: rest.email })) throw conflict('An account with this email already exists');
  const user = await User.create({ ...rest, passwordHash: await bcrypt.hash(password, config.bcryptRounds) });
  await audit.record(req, { action: `user.create.${user.role}`, entityType: 'user', entityId: user._id, after: { email: user.email, role: user.role }, meta: { email: user.email } });
  res.status(201).json(asUser(user));
}));

const patchBody = z.object({ role: roleEnum.optional(), isActive: z.boolean().optional(), reason: z.string().trim().min(3).max(300).optional() })
  .strict().refine((b) => b.role !== undefined || b.isActive !== undefined, 'Nothing to update');
router.patch('/users/:id', manageUsers, validate(patchBody), asyncHandler(async (req, res) => {
  const user = await User.findById(requireId(req.params.id, 'User'));
  if (!user) throw notFound('User not found');
  if (String(user._id) === String(req.user._id)) throw conflict('You cannot change your own role or status');
  const { role, isActive, reason } = req.body;
  if (role === 'admin' && user.role !== 'admin' && !reason) throw bad('Making someone an admin needs a reason', { details: [{ path: 'reason' }] });
  const before = snap(user);
  const entries = [];
  if (role && role !== user.role) {
    user.role = role;
    user.permissions = []; // extra permissions never survive a role change
    entries.push('user.role.change');
  }
  if (isActive !== undefined && isActive !== user.isActive) {
    user.isActive = isActive;
    entries.push(isActive ? 'user.enable' : 'user.disable');
  }
  if (!entries.length) return res.json(asUser(user));
  await user.save();
  await tokens.revokeAllForUser(user._id);
  for (const action of entries) await audit.record(req, { action, entityType: 'user', entityId: user._id, reason, before, after: snap(user), meta: { email: user.email } });
  res.json(asUser(user));
}));

// Switch the optional override permission on or off for an admin. Not for yourself.
const permBody = z.object({ permission: z.enum(Object.keys(GRANTABLE)), enabled: z.boolean(), reason: z.string().trim().min(5, 'A reason of at least 5 characters is needed').max(300) }).strict();
router.put('/users/:id/permissions', manageUsers, validate(permBody), asyncHandler(async (req, res) => {
  const user = await User.findById(requireId(req.params.id, 'User'));
  if (!user) throw notFound('User not found');
  if (String(user._id) === String(req.user._id)) throw conflict('You cannot change your own permissions');
  if (!GRANTABLE[req.body.permission].includes(user.role)) throw conflict(`This permission can only be given to: ${GRANTABLE[req.body.permission].join(', ')}`);
  const before = snap(user);
  const set = new Set(user.permissions);
  if (req.body.enabled) set.add(req.body.permission); else set.delete(req.body.permission);
  user.permissions = [...set];
  await user.save();
  await audit.record(req, { action: req.body.enabled ? 'permission.grant' : 'permission.revoke', entityType: 'user', entityId: user._id, reason: req.body.reason, before, after: snap(user), meta: { permission: req.body.permission, email: user.email } });
  res.json(asUser(user));
}));

// ---------- audit log (read only) ----------
const auditQuery = z.object({
  page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).optional(),
  action: z.string().trim().max(60).optional(), actor: z.string().trim().max(120).optional(),
  entityType: z.enum(['user', 'product', 'order', 'prescription']).optional(), entityId: z.string().trim().max(60).optional(),
  result: z.enum(['success', 'denied', 'failed']).optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional()
}).passthrough();
router.get('/audit', requirePermission('audit:read'), validate(auditQuery, 'query'), asyncHandler(async (req, res) => {
  const q = req.query;
  const pp = pageParams(q, 20, 100);
  const f = {};
  if (q.action) f.action = new RegExp(`^${escapeRegex(q.action)}`);
  if (q.actor) f.actorEmail = new RegExp(escapeRegex(q.actor), 'i');
  if (q.entityType) f.entityType = q.entityType;
  if (q.entityId) f.entityId = q.entityId;
  if (q.result) f.result = q.result;
  if (q.from || q.to) f.createdAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  const [rows, total] = await Promise.all([AuditLog.find(f).sort({ createdAt: -1 }).skip(pp.skip).limit(pp.limit).lean(), AuditLog.countDocuments(f)]);
  res.json(pageResult(rows.map(({ _id, __v, ...r }) => ({ id: String(_id), ...r, actorId: r.actorId && String(r.actorId) })), total, pp));
}));

// ---------- reports and background jobs ----------
const reports = requirePermission('reports:manage');
router.get('/reports', reports, asyncHandler(async (req, res) => {
  res.json({ items: (await Report.find({ type: 'daily-sales' }).sort({ periodStart: -1 }).limit(30)).map((r) => ({ id: String(r._id), createdAt: r.createdAt, ...r.data })) });
}));
router.post('/reports/generate', reports, validate(z.object({ date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).strict()), asyncHandler(async (req, res) => {
  const r = await jobs.generateDailyReport(req.body.date);
  res.status(201).json({ id: String(r._id), ...r.data });
}));
router.get('/emails', reports, asyncHandler(async (req, res) => {
  res.json({ items: await EmailJob.find().sort({ createdAt: -1 }).limit(50).select('to subject status attempts createdAt sentAt') });
}));
router.post('/jobs/email-queue', reports, asyncHandler(async (req, res) => res.json(await jobs.processEmailQueue())));

module.exports = router;
