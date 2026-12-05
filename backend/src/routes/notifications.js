const express = require('express');
const { Notification } = require('../models');
const { authenticate } = require('../middleware/auth');
const { asyncHandler, requireId } = require('../utils/helpers');
const { notFound } = require('../utils/httpError');

const router = express.Router();
router.use(authenticate);

const shape = (n) => ({ _id: String(n._id), message: n.message, isRead: n.isRead, createdAt: n.createdAt, orderId: n.orderId ? String(n.orderId) : undefined });

router.get('/', asyncHandler(async (req, res) => {
  const [rows, unreadCount] = await Promise.all([
    Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(50),
    Notification.countDocuments({ userId: req.user._id, isRead: false })
  ]);
  res.json({ notifications: rows.map(shape), unreadCount });
}));
router.post('/read-all', asyncHandler(async (req, res) => {
  await Notification.updateMany({ userId: req.user._id, isRead: false }, { isRead: true });
  res.json({ message: 'All notifications marked as read' });
}));
router.patch('/:id/read', asyncHandler(async (req, res) => {
  const n = await Notification.findOneAndUpdate({ _id: requireId(req.params.id, 'Notification'), userId: req.user._id }, { isRead: true }, { new: true });
  if (!n) throw notFound('Notification not found');
  res.json(shape(n));
}));

module.exports = router;
