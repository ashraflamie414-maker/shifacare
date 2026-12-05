const mongoose = require('mongoose');
const { notFound } = require('./httpError');

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const escapeRegex = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function pageParams(query, defaultLimit = 10, maxLimit = 50) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, skip: (page - 1) * limit };
}

const pageResult = (items, total, { page, limit }) => ({
  items, total, page, pages: Math.max(1, Math.ceil(total / limit))
});

const isId = (v) => mongoose.isValidObjectId(v) && String(new mongoose.Types.ObjectId(v)) === String(v);
function requireId(v, what = 'Item') {
  if (!isId(v)) throw notFound(`${what} not found`);
  return v;
}

const money = (n) => Math.round(n * 100) / 100;

module.exports = { asyncHandler, escapeRegex, pageParams, pageResult, isId, requireId, money };
