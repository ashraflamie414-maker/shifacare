const express = require('express');
const { z } = require('zod');
const { Order, Product, User, ORDER_STATUSES } = require('../models');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requirePermission, can } = require('../middleware/permissions');
const { asyncHandler, escapeRegex, pageParams, pageResult, requireId } = require('../utils/helpers');
const { bad } = require('../utils/httpError');
const svc = require('../services/orders');
const audit = require('../services/audit');
const { listProducts, listQuery: productQuery } = require('./products');

// Staff and admin work screens. A pharmacist has none of these permissions, so every route here is 403 for them.
const router = express.Router();
router.use(authenticate);

const orderQuery = z.object({
  page: z.coerce.number().int().min(1).optional(), limit: z.coerce.number().int().min(1).max(100).optional(),
  status: z.enum(ORDER_STATUSES).optional(),
  paymentStatus: z.enum(['pending', 'successful', 'failed', 'refunded']).optional(),
  paymentMethod: z.enum(['cash_on_delivery', 'card']).optional(),
  search: z.string().trim().max(100).optional(),
  from: z.coerce.date().optional(), to: z.coerce.date().optional(),
  minTotal: z.coerce.number().min(0).optional(), maxTotal: z.coerce.number().min(0).optional()
}).passthrough();

router.get('/orders', requirePermission('orders:view'), validate(orderQuery, 'query'), asyncHandler(async (req, res) => {
  const q = req.query;
  const pp = pageParams(q, 10, 100);
  const seeEmail = can(req.user, 'users:manage'); // staff only see what is needed to deliver the order
  const f = {};
  if (q.status) f.status = q.status;
  if (q.paymentStatus) f['payment.status'] = q.paymentStatus;
  if (q.paymentMethod) f['payment.method'] = q.paymentMethod;
  if (q.from || q.to) f.createdAt = { ...(q.from && { $gte: q.from }), ...(q.to && { $lte: q.to }) };
  if (q.minTotal !== undefined || q.maxTotal !== undefined) f.totalAmount = { ...(q.minTotal !== undefined && { $gte: q.minTotal }), ...(q.maxTotal !== undefined && { $lte: q.maxTotal }) };
  if (q.search) {
    const re = new RegExp(escapeRegex(q.search), 'i');
    const users = await User.find({ $or: seeEmail ? [{ name: re }, { email: re }] : [{ name: re }] }).select('_id').limit(200);
    f.$or = [{ orderNumber: re }, { userId: { $in: users.map((u) => u._id) } }];
  }
  const [rows, total] = await Promise.all([
    Order.find(f).populate('userId', seeEmail ? 'name email phone' : 'name phone').sort({ createdAt: -1 }).skip(pp.skip).limit(pp.limit),
    Order.countDocuments(f)
  ]);
  res.json(pageResult(rows.map((o) => svc.toClient(o, { hideEmail: !seeEmail })), total, pp));
}));

// Staff move an order to the next allowed step. An admin may do the same as an intervention, but must give a reason.
const statusBody = z.object({ status: z.enum(ORDER_STATUSES), reason: z.string().trim().min(5).max(300).optional() }).strict();
router.patch('/orders/:id/status', requirePermission('orders:fulfil', 'orders:intervene'), validate(statusBody), asyncHandler(async (req, res) => {
  const intervention = !can(req.user, 'orders:fulfil');
  if (intervention && !req.body.reason) throw bad('An admin intervention needs a reason of at least 5 characters', { details: [{ path: 'reason' }] });
  const order = await svc.loadOwned(req.user, requireId(req.params.id, 'Order'), { staffOk: true });
  const from = order.status;
  await svc.setStatus(order, req.body.status, req.user);
  await audit.record(req, {
    action: intervention ? 'order.status.intervention' : 'order.status.change', entityType: 'order', entityId: order._id,
    reason: req.body.reason, before: { status: from }, after: { status: order.status }, meta: { orderNumber: order.orderNumber }
  });
  res.json(svc.toClient(order, { hideEmail: !can(req.user, 'users:manage') }));
}));

router.get('/products', requirePermission('products:manage'), validate(productQuery, 'query'), asyncHandler(async (req, res) => res.json(await listProducts(req.query, { includeHidden: true }))));

const statsQuery = z.object({ days: z.coerce.number().int().min(0).max(365).optional() }).passthrough();
// Admin gets the full dashboard. Staff get operational numbers only (no sales figures).
router.get('/stats', requirePermission('stats:operational', 'stats:full'), validate(statsQuery, 'query'), asyncHandler(async (req, res) => {
  const days = req.query.days || 0;
  const full = can(req.user, 'stats:full');
  const match = days ? { createdAt: { $gte: new Date(Date.now() - days * 86400000) } } : {};
  const valid = { ...match, status: { $ne: 'cancelled' } };
  const [statusRows, lowStock] = await Promise.all([
    Order.aggregate([{ $match: match }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Product.countDocuments({ isActive: true, stockQuantity: { $lte: 5 } })
  ]);
  const byStatusMap = Object.fromEntries(statusRows.map((r) => [r._id, r.n]));
  const out = {
    orders: statusRows.reduce((n, r) => n + r.n, 0),
    openOrders: (byStatusMap.confirmed || 0) + (byStatusMap.processing || 0) + (byStatusMap.shipped || 0),
    lowStock,
    byStatus: ORDER_STATUSES.map((s) => ({ label: s, value: byStatusMap[s] || 0 })),
    scope: full ? 'full' : 'operational'
  };
  if (!full) return res.json(out);
  const [totals, dayRows, topRows] = await Promise.all([
    Order.aggregate([{ $match: valid }, { $group: { _id: null, sales: { $sum: '$totalAmount' }, count: { $sum: 1 } } }]),
    Order.aggregate([{ $match: valid }, { $group: { _id: { $dateToString: { format: '%m-%d', date: '$createdAt' } }, v: { $sum: '$totalAmount' } } }, { $sort: { _id: -1 } }, { $limit: 14 }]),
    Order.aggregate([{ $match: valid }, { $unwind: '$items' }, { $group: { _id: '$items.name', q: { $sum: '$items.quantity' } } }, { $sort: { q: -1, _id: 1 } }, { $limit: 5 }])
  ]);
  const sales = totals[0]?.sales || 0;
  const validCount = totals[0]?.count || 0;
  res.json({
    ...out, sales, average: validCount ? Math.round(sales / validCount) : 0,
    salesByDay: dayRows.reverse().map((r) => ({ label: r._id, value: r.v })),
    topProducts: topRows.map((r) => ({ label: r._id, value: r.q }))
  });
}));

module.exports = router;
