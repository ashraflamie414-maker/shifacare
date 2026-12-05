const express = require('express');
const { z } = require('zod');
const { Order, ORDER_STATUSES } = require('../models');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const audit = require('../services/audit');
const { asyncHandler, pageParams, pageResult, requireId } = require('../utils/helpers');
const svc = require('../services/orders');

const router = express.Router();
router.use(authenticate);

const card = z.object({ number: z.string().min(12).max(23), expiry: z.string().regex(/^(0[1-9]|1[0-2])\/\d{2}$/, 'Use MM/YY'), cvv: z.string().regex(/^\d{3,4}$/) }).strict();
const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const createBody = z.object({
  addressId: objectId,
  paymentMethod: z.enum(['cash_on_delivery', 'card']),
  expectedTotal: z.number().min(0).optional(),
  prescriptionId: objectId.optional(),
  card: card.optional()
}).strict().refine((b) => b.paymentMethod !== 'card' || !!b.card, { message: 'card: card details are required', path: ['card'] });
const payBody = z.object({ paymentMethod: z.enum(['cash_on_delivery', 'card']), card: card.optional() }).strict()
  .refine((b) => b.paymentMethod !== 'card' || !!b.card, { message: 'card: card details are required', path: ['card'] });

const listQuery = z.object({
  page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(50).optional(),
  status: z.enum(ORDER_STATUSES).optional(), from: z.coerce.date().optional(), to: z.coerce.date().optional()
}).passthrough();

const mine = requirePermission('orders:own');
router.post('/', mine, validate(createBody), asyncHandler(async (req, res) => {
  const key = (req.get('idempotency-key') || '').slice(0, 100) || undefined;
  const { status, ...body } = await svc.createOrder(req.user, req.body, key);
  res.status(status).json(body);
}));

router.get('/', mine, validate(listQuery, 'query'), asyncHandler(async (req, res) => {
  const pp = pageParams(req.query);
  const f = { userId: req.user._id };
  if (req.query.status) f.status = req.query.status;
  if (req.query.from || req.query.to) f.createdAt = { ...(req.query.from && { $gte: req.query.from }), ...(req.query.to && { $lte: req.query.to }) };
  const [rows, total] = await Promise.all([Order.find(f).sort({ createdAt: -1 }).skip(pp.skip).limit(pp.limit), Order.countDocuments(f)]);
  res.json(pageResult(rows.map((o) => svc.toClient(o)), total, pp));
}));

router.get('/:id', requirePermission('orders:own', 'orders:view'), asyncHandler(async (req, res) => {
  res.json(svc.toClient(await svc.loadOwned(req.user, requireId(req.params.id, 'Order'), { staffOk: true }), { hideEmail: !require('../middleware/permissions').can(req.user, 'users:manage') }));
}));
router.post('/:id/pay', mine, validate(payBody), asyncHandler(async (req, res) => res.json(await svc.payOrder(req.user, requireId(req.params.id, 'Order'), req.body))));
router.post('/:id/cancel', mine, asyncHandler(async (req, res) => {
  const out = await svc.cancelOrder(req.user, requireId(req.params.id, 'Order'));
  await audit.record(req, { action: 'order.cancel', entityType: 'order', entityId: req.params.id, before: { status: 'confirmed' }, after: { status: 'cancelled' } });
  res.json(out);
}));

module.exports = router;
