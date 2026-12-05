const crypto = require('crypto');
const { Cart, Order, Product, Prescription, Address, User } = require('../models');
const { bad, notFound, conflict, forbidden } = require('../utils/httpError');
const { money } = require('../utils/helpers');
const { deliveryFor } = require('./cart');
const { can } = require('../middleware/permissions');
const payments = require('./payments');
const { notifyUser } = require('./notify');

const orderNumber = () => `SC-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

function toClient(o, { customer, hideEmail } = {}) {
  const u = customer || (o.userId && o.userId.name ? o.userId : null);
  const out = {
    id: String(o._id), orderNumber: o.orderNumber, createdAt: o.createdAt, status: o.status,
    items: o.items.map((i) => ({ productId: i.productSeq, name: i.name, quantity: i.quantity, unitPrice: i.unitPrice })),
    subtotal: o.subtotal, deliveryFee: o.deliveryFee, totalAmount: o.totalAmount,
    payment: {
      method: o.payment.method, status: o.payment.status, cardLast4: o.payment.cardLast4,
      failureReason: o.payment.failureReason, gateway: o.payment.gateway, paymentUrl: o.payment.paymentUrl
    },
    address: o.address, history: o.history.map((h) => ({ status: h.status, changedAt: h.changedAt }))
  };
  if (u) out.customer = hideEmail ? { name: u.name, phone: u.phone } : { name: u.name, email: u.email, phone: u.phone };
  return out;
}

async function restoreStock(order) {
  await Promise.all(order.items.map((i) => Product.updateOne({ _id: i.product }, { $inc: { stockQuantity: i.quantity } })));
  if (order.prescriptionId) await Prescription.updateOne({ _id: order.prescriptionId, usedByOrder: order._id }, { usedByOrder: null });
}

async function applyPayment(order, result) {
  order.payment.status = result.status;
  order.payment.gateway = result.gateway ?? order.payment.gateway;
  order.payment.reference = result.reference ?? order.payment.reference;
  order.payment.cardLast4 = result.cardLast4 ?? order.payment.cardLast4;
  order.payment.failureReason = result.failureReason;
  order.payment.paymentUrl = result.paymentUrl;
  if (result.status === 'successful') order.payment.paidAt = result.paidAt || new Date();
  await order.save();
}

async function createOrder(user, body, idempotencyKey) {
  if (idempotencyKey) {
    const existing = await Order.findOne({ userId: user._id, idempotencyKey });
    if (existing) return { order: toClient(existing), duplicate: true, status: 200 };
  }
  const cart = await Cart.findOne({ userId: user._id }).populate('items.product');
  const lines = (cart?.items || []).filter((i) => i.product);
  if (!lines.length) throw bad('Your cart is empty');

  const problems = [];
  for (const l of lines) {
    if (!l.product.isActive) problems.push(`${l.product.name} is no longer sold`);
    else if (l.product.stockQuantity < l.quantity) problems.push(`${l.product.name}: only ${l.product.stockQuantity} in stock`);
  }
  if (problems.length) throw conflict('Some items are not available', { problems });

  const subtotal = money(lines.reduce((s, l) => s + l.product.price * l.quantity, 0));
  const deliveryFee = deliveryFor(subtotal);
  const total = money(subtotal + deliveryFee);
  if (body.expectedTotal !== undefined && Math.abs(body.expectedTotal - total) > 0.001) {
    throw conflict('The total changed since you opened checkout', { currentTotal: total });
  }

  const address = await Address.findOne({ _id: body.addressId, userId: user._id });
  if (!address) throw bad('Choose a valid delivery address');

  const needsRx = lines.some((l) => l.product.requiresPrescription);
  let rx = null;
  if (needsRx) {
    if (!body.prescriptionId) throw bad('Your cart has prescription medicines. You need an approved prescription.');
    const found = await Prescription.findOne({ _id: body.prescriptionId, userId: user._id });
    if (!found) throw forbidden('That prescription does not belong to you');
    if (found.status !== 'approved') throw bad('The prescription is not approved yet');
    if (found.usedByOrder) throw conflict('That prescription was already used for an order');
    rx = found;
  }

  // Reserve stock atomically, line by line. A guard in the update stops overselling under concurrency.
  const reserved = [];
  for (const l of lines) {
    const res = await Product.updateOne({ _id: l.product._id, isActive: true, stockQuantity: { $gte: l.quantity } }, { $inc: { stockQuantity: -l.quantity } });
    if (res.modifiedCount !== 1) {
      await Promise.all(reserved.map((r) => Product.updateOne({ _id: r.product._id }, { $inc: { stockQuantity: r.quantity } })));
      throw conflict('Some items are not available', { problems: [`${l.product.name} just went out of stock`] });
    }
    reserved.push(l);
  }

  let order;
  try {
    order = await Order.create({
      orderNumber: orderNumber(), userId: user._id, subtotal, deliveryFee, totalAmount: total, status: 'confirmed',
      items: lines.map((l) => ({ product: l.product._id, productSeq: l.product.seq, name: l.product.name, unitPrice: l.product.price, quantity: l.quantity })),
      history: [{ status: 'confirmed', changedAt: new Date(), by: user._id }],
      payment: { method: body.paymentMethod, status: 'pending', gateway: body.paymentMethod === 'card' ? payments.gatewayName() : undefined },
      addressId: address._id,
      address: { label: address.label, street: address.street, city: address.city, governorate: address.governorate, postalCode: address.postalCode },
      prescriptionId: rx?._id, idempotencyKey
    });
  } catch (e) {
    await Promise.all(reserved.map((r) => Product.updateOne({ _id: r.product._id }, { $inc: { stockQuantity: r.quantity } })));
    if (e.code === 11000 && idempotencyKey) {
      const existing = await Order.findOne({ userId: user._id, idempotencyKey });
      if (existing) return { order: toClient(existing), duplicate: true, status: 200 };
    }
    throw e;
  }
  if (rx) {
    const claimed = await Prescription.updateOne({ _id: rx._id, usedByOrder: null }, { usedByOrder: order._id });
    if (claimed.modifiedCount !== 1) {
      await restoreStock(order);
      await Order.deleteOne({ _id: order._id });
      throw conflict('That prescription was already used for an order');
    }
  }

  if (body.paymentMethod === 'card') {
    const result = await payments.charge({ card: body.card, amount: total, user, orderNumber: order.orderNumber });
    await applyPayment(order, result);
  }
  await Cart.updateOne({ userId: user._id }, { items: [] });
  await notifyUser(user._id, `Order ${order.orderNumber} confirmed. Total ${total} EGP.`, {
    orderId: order._id,
    email: { subject: `Your Shifacare order ${order.orderNumber}`, template: 'order-confirmed', text: `Hello ${user.name},\n\nYour order ${order.orderNumber} is confirmed. Total: ${total} EGP.\nYou can follow it in My orders.\n\nShifacare` }
  });
  return { order: toClient(order), duplicate: false, status: 201 };
}

async function loadOwned(user, id, { staffOk = false } = {}) {
  const order = await Order.findById(id).populate('userId', 'name email phone');
  if (!order) throw notFound('Order not found');
  const ownerId = String(order.userId._id);
  if (ownerId !== String(user._id) && !(staffOk && can(user, 'orders:view'))) throw notFound('Order not found');
  return order;
}

async function payOrder(user, id, body) {
  const order = await loadOwned(user, id);
  const p = order.payment;
  const canPay = order.status !== 'cancelled' && (p.status === 'failed' || (p.status === 'pending' && p.method === 'card'));
  if (!canPay) throw conflict('This order cannot be paid now');
  if (body.paymentMethod === 'cash_on_delivery') {
    order.payment = { method: 'cash_on_delivery', status: 'pending' };
    await order.save();
  } else {
    order.payment.method = 'card';
    const result = await payments.charge({ card: body.card, amount: order.totalAmount, user, orderNumber: order.orderNumber });
    await applyPayment(order, result);
    if (result.status === 'successful') await notifyUser(user._id, `Payment received for order ${order.orderNumber}.`, { orderId: order._id });
  }
  return toClient(order);
}

async function cancelOrder(user, id) {
  const order = await loadOwned(user, id);
  if (order.status !== 'confirmed') throw conflict('Only a confirmed order can be cancelled');
  await setStatus(order, 'cancelled', user);
  return toClient(order);
}

const NEXT = { confirmed: ['processing', 'cancelled'], processing: ['shipped', 'cancelled'], shipped: ['delivered'], delivered: [], cancelled: [] };

async function setStatus(order, to, by) {
  if (!NEXT[order.status].includes(to) && !(by.role === 'customer' && to === 'cancelled' && order.status === 'confirmed')) {
    throw conflict(`An order that is ${order.status} cannot become ${to}`);
  }
  const wasActive = order.status !== 'cancelled';
  order.status = to;
  order.history.push({ status: to, changedAt: new Date(), by: by._id });
  if (to === 'cancelled') {
    if (wasActive) await restoreStock(order);
    if (order.payment.status === 'successful') order.payment.status = 'refunded';
  }
  if (to === 'delivered' && order.payment.method === 'cash_on_delivery' && order.payment.status === 'pending') {
    order.payment.status = 'successful';
    order.payment.paidAt = new Date();
  }
  await order.save();
  const ownerId = order.userId._id || order.userId;
  if (String(ownerId) !== String(by._id)) {
    await notifyUser(ownerId, `Your order ${order.orderNumber} is now ${to}.`, {
      orderId: order._id,
      email: { subject: `Order ${order.orderNumber}: ${to}`, template: 'order-status', text: `Your order ${order.orderNumber} is now ${to}.\n\nShifacare` }
    });
  }
  return order;
}

module.exports = { createOrder, payOrder, cancelOrder, setStatus, loadOwned, toClient, NEXT, applyPayment, User };
