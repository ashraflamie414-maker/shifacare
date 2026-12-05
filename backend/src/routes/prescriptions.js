const express = require('express');
const multer = require('multer');
const { z } = require('zod');
const config = require('../config');
const { Prescription, Order, Cart } = require('../models');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { can, requirePermission } = require('../middleware/permissions');
const { asyncHandler, requireId } = require('../utils/helpers');
const { bad, notFound, conflict, forbidden } = require('../utils/httpError');
const storage = require('../services/storage');
const audit = require('../services/audit');
const { notifyUser } = require('../services/notify');

const router = express.Router();
router.use(authenticate);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } });

const mine = (p) => ({
  id: String(p._id), originalName: p.originalName, uploadedAt: p.createdAt, status: p.status,
  reviewNotes: p.reviewNotes, reviewedAt: p.reviewedAt, used: !!p.usedByOrder
});

// ---------- who may review ----------
// A pharmacist reviews as part of the job. An admin can only act with the separate, optional
// "prescriptions:override" permission, and every use needs a reason and is written to the audit log.
async function reviewAccess(req, entityId) {
  if (can(req.user, 'prescriptions:review')) return { mode: 'review' };
  if (can(req.user, 'prescriptions:override')) {
    const reason = String(req.query.overrideReason || req.get('x-override-reason') || '').trim();
    if (reason.length < 5) throw bad('An override needs a reason of at least 5 characters (overrideReason)', { details: [{ path: 'overrideReason' }] });
    await audit.record(req, { action: 'prescription.override.access', entityType: 'prescription', entityId, reason: reason.slice(0, 300), meta: { method: req.method, path: req.path } });
    return { mode: 'override', reason: reason.slice(0, 300) };
  }
  if (req.user.role === 'admin') {
    await audit.record(req, { action: 'prescription.override.denied', entityType: 'prescription', entityId, result: 'denied', meta: { method: req.method, path: req.path } });
  }
  throw forbidden();
}
const gate = asyncHandler(async (req, res, next) => { req.rx = await reviewAccess(req, req.params.id); next(); });

// ---------- customer ----------
router.post('/', requirePermission('prescriptions:own'), upload.single('file'), asyncHandler(async (req, res) => {
  if (!req.file) throw bad('Choose a file first.');
  const type = storage.detectType(req.file.buffer);
  if (!type) throw bad('Only JPG, PNG or PDF files are allowed.');
  const stored = await storage.save({ buffer: req.file.buffer, mimeType: type, originalName: req.file.originalname });
  const name = String(req.file.originalname || 'prescription').replace(/[^\w .()-]/g, '_').slice(0, 120);
  const p = await Prescription.create({ userId: req.user._id, originalName: name, mimeType: type, size: req.file.size, ...stored });
  res.status(201).json(mine(p));
}));

router.get('/mine', requirePermission('prescriptions:own'), asyncHandler(async (req, res) => {
  res.json((await Prescription.find({ userId: req.user._id }).sort({ createdAt: -1 })).map(mine));
}));

// ---------- reviewer ----------
const reviewerView = (p) => ({ ...mine(p), customer: { name: p.userId?.name }, reviewedBy: p.reviewedBy ? { name: p.reviewedBy.name } : undefined });

router.get('/pending', gate, asyncHandler(async (req, res) => {
  const rows = await Prescription.find({ status: 'pending' }).sort({ createdAt: 1 }).limit(100).populate('userId', 'name');
  res.json(rows.map(reviewerView));
}));

// Review history: who decided, when, and what.
router.get('/reviewed', gate, asyncHandler(async (req, res) => {
  const rows = await Prescription.find({ status: { $ne: 'pending' } }).sort({ reviewedAt: -1 }).limit(100).populate('userId', 'name').populate('reviewedBy', 'name');
  res.json(rows.map(reviewerView));
}));

// The least the reviewer needs: the customer's name and the Rx items of the linked order (or of the cart).
router.get('/:id/context', gate, asyncHandler(async (req, res) => {
  const p = await Prescription.findById(requireId(req.params.id, 'Prescription')).populate('userId', 'name');
  if (!p) throw notFound('Prescription not found');
  let order = null;
  let items = [];
  if (p.usedByOrder) {
    order = await Order.findById(p.usedByOrder).select('orderNumber status items');
    items = (order?.items || []).map((i) => ({ name: i.name, quantity: i.quantity }));
  } else {
    const cart = await Cart.findOne({ userId: p.userId._id }).populate('items.product', 'name requiresPrescription');
    items = (cart?.items || []).filter((i) => i.product?.requiresPrescription).map((i) => ({ name: i.product.name, quantity: i.quantity }));
  }
  res.json({ prescription: reviewerView(p), order: order ? { orderNumber: order.orderNumber, status: order.status } : null, items });
}));

async function decide(req, res, status, { correction = false } = {}) {
  const p = await Prescription.findById(requireId(req.params.id, 'Prescription'));
  if (!p) throw notFound('Prescription not found');
  const before = { status: p.status, reviewNotes: p.reviewNotes };
  if (correction) {
    if (p.status === 'pending') throw conflict('This prescription has no decision to correct yet');
    if (p.status === status) throw conflict(`This prescription is already ${status}`);
    if (p.usedByOrder) throw conflict('This prescription was already used for an order and can no longer be corrected');
  } else if (p.status !== 'pending') throw conflict(`This prescription is already ${p.status}`);
  p.status = status;
  p.reviewedBy = req.user._id;
  p.reviewedAt = new Date();
  p.reviewNotes = status === 'rejected' ? req.body.reason : undefined;
  await p.save();
  await audit.record(req, {
    action: `prescription.${correction ? 'correction' : status === 'approved' ? 'approve' : 'reject'}`,
    entityType: 'prescription', entityId: p._id,
    reason: req.rx.mode === 'override' ? req.rx.reason : req.body.reason,
    before, after: { status, reviewNotes: p.reviewNotes },
    meta: { mode: req.rx.mode, ...(correction && { correctionReason: req.body.correctionReason }) }
  });
  await notifyUser(p.userId, status === 'approved'
    ? 'Your prescription was approved. You can use it at checkout.'
    : `Your prescription was rejected. Reason: ${req.body.reason}`, {
    email: { subject: `Your prescription was ${status}`, template: `prescription-${status}`, text: status === 'approved' ? 'Your prescription was approved. You can now place your order.' : `Your prescription was rejected.\nReason: ${req.body.reason}` }
  });
  res.json(mine(p));
}

const approveBody = z.object({}).strict();
const rejectBody = z.object({ reason: z.string().trim().min(3, 'A rejection needs a reason of at least 3 characters').max(300) }).strict();
router.patch('/:id/approve', gate, validate(approveBody), asyncHandler((req, res) => decide(req, res, 'approved')));
router.patch('/:id/reject', gate, validate(rejectBody), asyncHandler((req, res) => decide(req, res, 'rejected')));

// A decision is final unless corrected here, with a documented reason, before the prescription is used.
const correctBody = z.object({
  status: z.enum(['approved', 'rejected']),
  correctionReason: z.string().trim().min(10, 'A correction needs a reason of at least 10 characters').max(300),
  reason: z.string().trim().min(3).max(300).optional()
}).strict().refine((b) => b.status !== 'rejected' || !!b.reason, { message: 'reason: a rejection needs a reason', path: ['reason'] });
router.post('/:id/correct', gate, validate(correctBody), asyncHandler((req, res) => decide(req, res, req.body.status, { correction: true })));

// ---------- the file ----------
// The owner can open it. A reviewer (or an admin with the override permission, giving a reason) can open it. Nobody else.
router.get('/:id/file', asyncHandler(async (req, res) => {
  const id = requireId(req.params.id, 'Prescription');
  let viewer = 'owner';
  if (req.user.role !== 'customer') viewer = (await reviewAccess(req, id)).mode; // staff: 403; admin without override: 403 + audited
  const p = await Prescription.findById(id).select('+fileData');
  if (!p) throw notFound('Prescription not found');
  if (viewer === 'owner' && String(p.userId) !== String(req.user._id)) throw forbidden();
  if (viewer !== 'owner') await audit.record(req, { action: 'prescription.file.view', entityType: 'prescription', entityId: p._id, reason: viewer === 'override' ? String(req.query.overrideReason || req.get('x-override-reason')).trim().slice(0, 300) : undefined, meta: { mode: viewer } });
  const data = await storage.read(p);
  res.set({ 'Content-Type': p.mimeType, 'Content-Disposition': 'inline', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' });
  res.send(data);
}));

module.exports = router;
