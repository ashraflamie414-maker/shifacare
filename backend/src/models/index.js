const mongoose = require('mongoose');
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);
const { Schema } = mongoose;
const oid = Schema.Types.ObjectId;

const opts = { timestamps: true };
const idJson = (extra) => ({
  virtuals: true,
  versionKey: false,
  transform(doc, ret) { ret.id = String(ret._id); if (extra) extra(doc, ret); delete ret._id; return ret; }
});

// ---------- users ----------
const userSchema = new Schema({
  name: { type: String, required: true, trim: true, minlength: 3, maxlength: 80 },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 120 },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ['customer', 'staff', 'pharmacist', 'admin'], default: 'customer', index: true },
  phone: { type: String, trim: true, maxlength: 20 },
  isActive: { type: Boolean, default: true },
  permissions: { type: [{ type: String, enum: ['prescriptions:override'] }], default: [] },
  failedLogins: { type: Number, default: 0 },
  lockUntil: { type: Date }
}, opts);
userSchema.set('toJSON', idJson((doc, ret) => {
  ret.fullName = ret.name;
  ret.permissions = require('../middleware/permissions').permissionsOf({ role: ret.role, permissions: ret.permissions });
  ret.prescriptionOverride = ret.permissions.includes('prescriptions:override');
  delete ret.passwordHash; delete ret.failedLogins; delete ret.lockUntil; delete ret.updatedAt; delete ret.createdAt; delete ret.isActive;
}));

// ---------- addresses (user 1..n) ----------
const addressSchema = new Schema({
  userId: { type: oid, ref: 'User', required: true, index: true },
  label: { type: String, required: true, trim: true, maxlength: 30 },
  street: { type: String, required: true, trim: true, maxlength: 150 },
  city: { type: String, required: true, trim: true, maxlength: 60 },
  governorate: { type: String, required: true, trim: true, maxlength: 60 },
  postalCode: { type: String, trim: true, maxlength: 10, default: '' }
}, opts);
addressSchema.set('toJSON', { versionKey: false, transform(d, r) { r._id = String(r._id); delete r.userId; delete r.createdAt; delete r.updatedAt; return r; } });

// ---------- counters (numeric product ids the frontend uses) ----------
const Counter = mongoose.model('Counter', new Schema({ _id: String, seq: { type: Number, default: 0 } }));

// ---------- categories (category 1..n products) ----------
const categorySchema = new Schema({
  name: { type: String, required: true, unique: true, trim: true, maxlength: 100 },
  slug: { type: String, required: true, unique: true }
}, opts);

// ---------- products ----------
const NEEDS = ['pain', 'cold-flu', 'vitamins', 'skin', 'digestive', 'first-aid'];
const AUDIENCES = ['adults', 'kids', 'seniors'];
const productSchema = new Schema({
  seq: { type: Number, required: true, unique: true },
  name: { type: String, required: true, trim: true, maxlength: 200 },
  description: { type: String, required: true, trim: true, maxlength: 1000 },
  price: { type: Number, required: true, min: 0.01 },
  image: { type: String, default: 'product-1.svg', match: /^[\w.-]+$/ },
  categoryId: { type: oid, ref: 'Category', required: true, index: true },
  form: { type: String, required: true, trim: true, maxlength: 100 },
  needs: { type: [{ type: String, enum: NEEDS }], default: [] },
  audiences: { type: [{ type: String, enum: AUDIENCES }], default: ['adults'] },
  requiresPrescription: { type: Boolean, default: false },
  stockQuantity: { type: Number, required: true, min: 0, validate: Number.isInteger },
  isActive: { type: Boolean, default: true }
}, opts);
productSchema.index({ isActive: 1, price: 1 });
productSchema.index({ needs: 1 });
productSchema.index({ audiences: 1 });
productSchema.index({ name: 1 });
productSchema.index({ stockQuantity: 1 });
productSchema.methods.toClient = function toClient(categoryName) {
  const cat = categoryName ?? this.categoryId?.name ?? '';
  return {
    id: this.seq, name: this.name, description: this.description, price: this.price, image: this.image,
    category: cat, form: this.form, needs: this.needs, audiences: this.audiences,
    requiresPrescription: this.requiresPrescription, stockQuantity: this.stockQuantity,
    available: this.stockQuantity > 0, isActive: this.isActive
  };
};

// ---------- carts (user 1..1 cart, cart n..m products) ----------
const cartSchema = new Schema({
  userId: { type: oid, ref: 'User', required: true, unique: true },
  items: [{ _id: false, product: { type: oid, ref: 'Product', required: true }, quantity: { type: Number, required: true, min: 1, max: 99 } }]
}, opts);

// ---------- orders (user 1..n orders, order n..m products via items) ----------
const ORDER_STATUSES = ['confirmed', 'processing', 'shipped', 'delivered', 'cancelled'];
const orderSchema = new Schema({
  orderNumber: { type: String, required: true, unique: true },
  userId: { type: oid, ref: 'User', required: true },
  items: [{
    _id: false,
    product: { type: oid, ref: 'Product', required: true },
    productSeq: Number,
    name: String,
    unitPrice: { type: Number, min: 0 },
    quantity: { type: Number, min: 1 }
  }],
  subtotal: { type: Number, required: true, min: 0 },
  deliveryFee: { type: Number, default: 0, min: 0 },
  totalAmount: { type: Number, required: true, min: 0 },
  status: { type: String, enum: ORDER_STATUSES, default: 'confirmed' },
  history: [{ _id: false, status: String, changedAt: Date, by: { type: oid, ref: 'User' } }],
  payment: {
    method: { type: String, enum: ['cash_on_delivery', 'card'], required: true },
    status: { type: String, enum: ['pending', 'successful', 'failed', 'refunded'], default: 'pending' },
    gateway: String, reference: String, cardLast4: String, failureReason: String, paymentUrl: String, paidAt: Date
  },
  addressId: { type: oid, ref: 'Address' },
  address: { label: String, street: String, city: String, governorate: String, postalCode: String },
  prescriptionId: { type: oid, ref: 'Prescription' },
  idempotencyKey: { type: String }
}, opts);
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index({ status: 1, createdAt: -1 });
orderSchema.index({ 'payment.status': 1 });
orderSchema.index({ userId: 1, idempotencyKey: 1 }, { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } } });

// ---------- prescriptions (user 1..n; at most one order uses each) ----------
const prescriptionSchema = new Schema({
  userId: { type: oid, ref: 'User', required: true },
  originalName: { type: String, required: true, maxlength: 200 },
  mimeType: { type: String, required: true, enum: ['image/jpeg', 'image/png', 'application/pdf'] },
  size: { type: Number, required: true },
  storage: { provider: { type: String, enum: ['cloudinary', 'database'], required: true }, publicId: String, resourceType: String, format: String, url: String },
  fileData: { type: Buffer, select: false },
  status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
  reviewedBy: { type: oid, ref: 'User' },
  reviewedAt: Date,
  reviewNotes: String,
  usedByOrder: { type: oid, ref: 'Order', default: null }
}, opts);
prescriptionSchema.index({ status: 1, createdAt: 1 });
prescriptionSchema.index({ userId: 1, createdAt: -1 });

// ---------- notifications ----------
const notificationSchema = new Schema({
  userId: { type: oid, ref: 'User', required: true },
  message: { type: String, required: true, maxlength: 300 },
  isRead: { type: Boolean, default: false },
  orderId: { type: oid, ref: 'Order' }
}, opts);
notificationSchema.index({ userId: 1, isRead: 1, createdAt: -1 });

// ---------- refresh tokens (rotation + reuse detection) ----------
const refreshTokenSchema = new Schema({
  userId: { type: oid, ref: 'User', required: true, index: true },
  tokenHash: { type: String, required: true, unique: true },
  family: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true },
  revokedAt: Date,
  replacedBy: String,
  ip: String,
  userAgent: String
}, opts);
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 }); // MongoDB deletes expired rows itself

// ---------- background-job collections ----------
const reportSchema = new Schema({
  type: { type: String, required: true },
  periodStart: Date, periodEnd: Date,
  data: Schema.Types.Mixed
}, opts);
reportSchema.index({ type: 1, periodStart: -1 });

const emailJobSchema = new Schema({
  to: { type: String, required: true },
  subject: { type: String, required: true },
  text: { type: String, required: true },
  template: String,
  status: { type: String, enum: ['queued', 'sent', 'logged', 'failed'], default: 'queued' },
  attempts: { type: Number, default: 0 },
  error: String,
  sentAt: Date
}, opts);
emailJobSchema.index({ status: 1, createdAt: 1 });

// ---------- audit log (append only: updates and deletes are blocked in code) ----------
const auditSchema = new Schema({
  actorId: { type: oid, ref: 'User' },
  actorEmail: String,
  actorRole: String,
  action: { type: String, required: true, index: true },
  entityType: { type: String, required: true },
  entityId: String,
  reason: { type: String, maxlength: 500 },
  result: { type: String, enum: ['success', 'denied', 'failed'], default: 'success' },
  before: Schema.Types.Mixed,
  after: Schema.Types.Mixed,
  meta: Schema.Types.Mixed,
  ip: String
}, { timestamps: { createdAt: true, updatedAt: false } });
auditSchema.index({ createdAt: -1 });
auditSchema.index({ actorId: 1, createdAt: -1 });
auditSchema.index({ entityType: 1, entityId: 1, createdAt: -1 });
const blocked = () => { throw new Error('The audit log cannot be changed or deleted'); };
['updateOne', 'updateMany', 'findOneAndUpdate', 'findOneAndReplace', 'replaceOne', 'deleteOne', 'deleteMany', 'findOneAndDelete', 'findOneAndRemove'].forEach((op) => auditSchema.pre(op, blocked));
auditSchema.pre('save', function onSave(next) { if (!this.isNew) return next(new Error('The audit log cannot be changed or deleted')); next(); });

const model = (name, schema) => mongoose.models[name] || mongoose.model(name, schema);

const models = {
  User: model('User', userSchema),
  Address: model('Address', addressSchema),
  Counter: mongoose.models.Counter || Counter,
  Category: model('Category', categorySchema),
  Product: model('Product', productSchema),
  Cart: model('Cart', cartSchema),
  Order: model('Order', orderSchema),
  Prescription: model('Prescription', prescriptionSchema),
  Notification: model('Notification', notificationSchema),
  RefreshToken: model('RefreshToken', refreshTokenSchema),
  Report: model('Report', reportSchema),
  EmailJob: model('EmailJob', emailJobSchema),
  AuditLog: model('AuditLog', auditSchema),
  NEEDS, AUDIENCES, ORDER_STATUSES
};

models.nextProductSeq = async () => (await models.Counter.findByIdAndUpdate('product', { $inc: { seq: 1 } }, { new: true, upsert: true })).seq;

module.exports = models;
