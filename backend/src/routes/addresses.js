const express = require('express');
const { z } = require('zod');
const { Address } = require('../models');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const { asyncHandler, requireId } = require('../utils/helpers');
const { notFound } = require('../utils/httpError');

const router = express.Router();
router.use(authenticate, requirePermission('addresses:own'));

const body = z.object({
  label: z.string().trim().min(1).max(30),
  street: z.string().trim().min(1).max(150),
  city: z.string().trim().min(1).max(60),
  governorate: z.string().trim().min(1).max(60),
  postalCode: z.string().trim().max(10).optional().default('')
}).strict();

router.get('/', asyncHandler(async (req, res) => res.json(await Address.find({ userId: req.user._id }).sort({ createdAt: 1 }))));
router.post('/', validate(body), asyncHandler(async (req, res) => {
  if ((await Address.countDocuments({ userId: req.user._id })) >= 10) throw require('../utils/httpError').conflict('You can save up to 10 addresses');
  res.status(201).json(await Address.create({ ...req.body, userId: req.user._id }));
}));
router.put('/:id', validate(body), asyncHandler(async (req, res) => {
  const a = await Address.findOneAndUpdate({ _id: requireId(req.params.id, 'Address'), userId: req.user._id }, req.body, { new: true });
  if (!a) throw notFound('Address not found');
  res.json(a);
}));
router.delete('/:id', asyncHandler(async (req, res) => {
  const a = await Address.findOneAndDelete({ _id: requireId(req.params.id, 'Address'), userId: req.user._id });
  if (!a) throw notFound('Address not found');
  res.json({ message: 'Address deleted' });
}));

module.exports = router;
