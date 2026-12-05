const express = require('express');
const { z } = require('zod');
const { Product, Category, NEEDS, AUDIENCES, nextProductSeq } = require('../models');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { requirePermission } = require('../middleware/permissions');
const audit = require('../services/audit');
const { asyncHandler, escapeRegex, pageParams, pageResult } = require('../utils/helpers');
const { notFound, conflict } = require('../utils/httpError');

const router = express.Router();

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
async function categoryId(name) {
  const cat = await Category.findOneAndUpdate({ slug: slug(name) }, { $setOnInsert: { name, slug: slug(name) } }, { upsert: true, new: true });
  return cat._id;
}

// Builds the MongoDB filter from the query string (shared by the shop list and the staff list).
async function buildFilter(q, { includeHidden = false } = {}) {
  const f = {};
  if (!includeHidden) f.isActive = true;
  else if (q.active) f.isActive = q.active === 'true';
  if (q.search) { const re = new RegExp(escapeRegex(q.search), 'i'); f.$or = [{ name: re }, { description: re }]; }
  if (q.audience) f.audiences = q.audience;
  if (q.need) f.needs = q.need;
  if (q.availability === 'in-stock') f.stockQuantity = { $gt: 0 };
  if (q.availability === 'out-of-stock') f.stockQuantity = 0;
  if (q.minPrice !== undefined || q.maxPrice !== undefined) {
    f.price = {};
    if (q.minPrice !== undefined) f.price.$gte = q.minPrice;
    if (q.maxPrice !== undefined) f.price.$lte = q.maxPrice;
  }
  if (q.prescription) f.requiresPrescription = q.prescription === 'true';
  if (q.category) { const c = await Category.findOne({ slug: slug(q.category) }); f.categoryId = c ? c._id : null; }
  if (q.ids) f.seq = { $in: q.ids };
  return f;
}

const SORTS = { newest: { seq: -1 }, 'price-asc': { price: 1, seq: 1 }, 'price-desc': { price: -1, seq: 1 }, name: { name: 1 } };

const listQuery = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  search: z.string().trim().max(100).optional(),
  audience: z.enum(AUDIENCES).optional(),
  need: z.enum(NEEDS).optional(),
  availability: z.enum(['in-stock', 'out-of-stock']).optional(),
  minPrice: z.coerce.number().min(0).optional(),
  maxPrice: z.coerce.number().min(0).optional(),
  category: z.string().trim().max(100).optional(),
  prescription: z.enum(['true', 'false']).optional(),
  active: z.enum(['true', 'false']).optional(),
  sort: z.enum(['newest', 'price-asc', 'price-desc', 'name']).optional(),
  ids: z.string().regex(/^\d+(,\d+)*$/).transform((s) => s.split(',').map(Number).slice(0, 50)).optional()
}).passthrough();

async function listProducts(q, opts) {
  const pp = pageParams(q, q.limit ? 10 : 20);
  const filter = await buildFilter(q, opts);
  const sort = q.sort && q.sort !== 'newest' ? SORTS[q.sort] : { seq: 1 };
  const [rows, total] = await Promise.all([
    Product.find(filter).populate('categoryId', 'name').sort(sort).skip(pp.skip).limit(pp.limit),
    Product.countDocuments(filter)
  ]);
  return pageResult(rows.map((p) => p.toClient()), total, pp);
}

router.get('/', validate(listQuery, 'query'), asyncHandler(async (req, res) => res.json(await listProducts(req.query))));

router.get('/categories', asyncHandler(async (req, res) => {
  res.json({ items: (await Category.find().sort({ name: 1 })).map((c) => c.name) });
}));

const idParam = z.object({ id: z.coerce.number().int().positive() });
async function findBySeq(id) {
  const p = await Product.findOne({ seq: id }).populate('categoryId', 'name');
  if (!p) throw notFound('Product not found');
  return p;
}

router.get('/:id', validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const p = await findBySeq(req.params.id);
  if (!p.isActive) throw notFound('Product not found');
  res.json(p.toClient());
}));

// ---------- staff-only writes ----------
const productBody = z.object({
  name: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(1000),
  price: z.number().positive().max(1000000),
  category: z.string().trim().min(1).max(100),
  form: z.string().trim().min(1).max(100),
  image: z.string().regex(/^[\w.-]+$/).max(100).default('product-1.svg'),
  needs: z.array(z.enum(NEEDS)).max(6).default([]),
  audiences: z.array(z.enum(AUDIENCES)).min(1).max(3).default(['adults']),
  requiresPrescription: z.boolean().default(false),
  stockQuantity: z.number().int().min(0).max(1000000).default(0),
  isActive: z.boolean().default(true)
}).strict();
const productPatch = productBody.partial().strict().refine((o) => Object.keys(o).length > 0, 'Nothing to update');

router.post('/', authenticate, requirePermission('products:manage'), validate(productBody), asyncHandler(async (req, res) => {
  const { category, ...rest } = req.body;
  const p = await Product.create({ ...rest, seq: await nextProductSeq(), categoryId: await categoryId(category) });
  await audit.record(req, { action: 'product.create', entityType: 'product', entityId: p.seq, after: { name: p.name, price: p.price, stockQuantity: p.stockQuantity, requiresPrescription: p.requiresPrescription } });
  res.status(201).json((await findBySeq(p.seq)).toClient());
}));

router.put('/:id', authenticate, requirePermission('products:manage'), validate(idParam, 'params'), validate(productPatch), asyncHandler(async (req, res) => {
  const p = await findBySeq(req.params.id);
  const { category, ...rest } = req.body;
  const keys = Object.keys(rest);
  const before = audit.pick(p, keys);
  Object.assign(p, rest);
  if (category) p.categoryId = await categoryId(category);
  await p.save();
  const restore = rest.isActive === true && before.isActive === false;
  await audit.record(req, { action: restore ? 'product.restore' : 'product.update', entityType: 'product', entityId: p.seq, before, after: audit.pick(p, keys), meta: category ? { category } : undefined });
  res.json((await findBySeq(p.seq)).toClient());
}));

router.patch('/:id/stock', authenticate, requirePermission('products:manage'), validate(idParam, 'params'),
  validate(z.object({ stockQuantity: z.number().int().min(0).max(1000000) }).strict()), asyncHandler(async (req, res) => {
    const p = await findBySeq(req.params.id);
    const was = p.stockQuantity;
    p.stockQuantity = req.body.stockQuantity;
    await p.save();
    await audit.record(req, { action: 'product.stock', entityType: 'product', entityId: p.seq, before: { stockQuantity: was }, after: { stockQuantity: p.stockQuantity } });
    res.json(p.toClient());
  }));

// Soft delete: old orders keep pointing at the product.
router.delete('/:id', authenticate, requirePermission('products:manage'), validate(idParam, 'params'), asyncHandler(async (req, res) => {
  const p = await findBySeq(req.params.id);
  if (!p.isActive) throw conflict('Product is already hidden');
  p.isActive = false;
  await p.save();
  await audit.record(req, { action: 'product.hide', entityType: 'product', entityId: p.seq, before: { isActive: true }, after: { isActive: false } });
  res.json({ message: 'Product removed from the shop' });
}));

module.exports = router;
module.exports.listProducts = listProducts;
module.exports.listQuery = listQuery;
