// Health check, Vercel Cron entry point and the Paymob webhook.
const crypto = require('crypto');
const express = require('express');
const config = require('../config');
const db = require('../db');
const { Order } = require('../models');
const { asyncHandler } = require('../utils/helpers');
const { unauthorized } = require('../utils/httpError');
const jobs = require('../services/jobs');
const payments = require('../services/payments');
const { notifyUser } = require('../services/notify');
const pkg = require('../../../package.json');

const health = express.Router();
health.get('/', (req, res) => {
  const up = db.isUp();
  res.status(up ? 200 : 503).json({ status: up ? 'ok' : 'degraded', database: up ? 'up' : 'down', version: pkg.version, uptime: Math.round(process.uptime()), time: new Date().toISOString() });
});

const system = express.Router();

// Called once a day by Vercel Cron (it sends "Authorization: Bearer $CRON_SECRET"), or by an admin.
system.get('/jobs/daily', asyncHandler(async (req, res) => {
  const given = Buffer.from((req.get('authorization') || '').replace(/^Bearer /, ''));
  const want = Buffer.from(config.cronSecret);
  if (!config.cronSecret || given.length !== want.length || !crypto.timingSafeEqual(given, want)) throw unauthorized('Invalid cron secret');
  res.json(await jobs.runDaily());
}));

system.post('/payments/paymob/webhook', asyncHandler(async (req, res) => {
  const obj = req.body?.obj;
  if (!obj || !payments.verifyPaymobHmac(obj, req.query.hmac)) throw unauthorized('Invalid signature');
  const order = await Order.findOne({ 'payment.gateway': 'paymob', 'payment.reference': String(obj.order?.id) });
  // Only an order that is still waiting for payment (or failed and is retried) can change: a refunded or paid one never moves.
  if (order && ['pending', 'failed'].includes(order.payment.status) && order.status !== 'cancelled') {
    if (obj.success === true || obj.success === 'true') {
      order.payment.status = 'successful';
      order.payment.paidAt = new Date();
      order.payment.failureReason = undefined;
      order.payment.cardLast4 = String(obj.source_data?.pan || '').slice(-4) || order.payment.cardLast4;
      await notifyUser(order.userId, `Payment received for order ${order.orderNumber}.`, { orderId: order._id });
    } else if (!(obj.pending === true || obj.pending === 'true')) {
      order.payment.status = 'failed';
      order.payment.failureReason = 'The payment was not completed';
    }
    await order.save();
  }
  res.json({ received: true });
}));

module.exports = { health, system };
