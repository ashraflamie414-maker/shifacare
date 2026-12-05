const express = require('express');
const { z } = require('zod');
const { Cart, Product } = require('../models');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const { asyncHandler } = require('../utils/helpers');
const { notFound, conflict } = require('../utils/httpError');
const { cartView } = require('../services/cart');

const router = express.Router();
router.use(authenticate, requirePermission('cart:own'));

const pid = z.object({ productId: z.coerce.number().int().positive() });
const addBody = z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(99).default(1) }).strict();
const qtyBody = z.object({ quantity: z.number().int().min(1).max(99) }).strict();

router.get('/', asyncHandler(async (req, res) => res.json(await cartView(req.user._id))));

router.post('/items', validate(addBody), asyncHandler(async (req, res) => {
  const product = await Product.findOne({ seq: req.body.productId, isActive: true });
  if (!product) throw notFound('Product not found');
  const cart = (await Cart.findOne({ userId: req.user._id })) || new Cart({ userId: req.user._id, items: [] });
  const line = cart.items.find((i) => String(i.product) === String(product._id));
  const wanted = (line?.quantity || 0) + req.body.quantity;
  if (product.stockQuantity < 1) throw conflict(`${product.name} is out of stock`);
  if (wanted > product.stockQuantity) throw conflict(`Only ${product.stockQuantity} of ${product.name} in stock`);
  if (line) line.quantity = wanted; else cart.items.push({ product: product._id, quantity: wanted });
  await cart.save();
  res.status(201).json(await cartView(req.user._id));
}));

router.put('/items/:productId', validate(pid, 'params'), validate(qtyBody), asyncHandler(async (req, res) => {
  const product = await Product.findOne({ seq: req.params.productId });
  const cart = await Cart.findOne({ userId: req.user._id });
  const line = product && cart?.items.find((i) => String(i.product) === String(product._id));
  if (!line) throw notFound('That product is not in your cart');
  if (req.body.quantity > product.stockQuantity) throw conflict(`Only ${product.stockQuantity} of ${product.name} in stock`);
  line.quantity = req.body.quantity;
  await cart.save();
  res.json(await cartView(req.user._id));
}));

router.delete('/items/:productId', validate(pid, 'params'), asyncHandler(async (req, res) => {
  const product = await Product.findOne({ seq: req.params.productId });
  if (product) await Cart.updateOne({ userId: req.user._id }, { $pull: { items: { product: product._id } } });
  res.json(await cartView(req.user._id));
}));

router.delete('/', asyncHandler(async (req, res) => {
  await Cart.updateOne({ userId: req.user._id }, { items: [] });
  res.json(await cartView(req.user._id));
}));

module.exports = router;
