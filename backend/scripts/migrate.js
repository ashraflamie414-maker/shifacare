// Migrations: `npm run migrate`. Safe to run many times; each step is recorded in the "migrations" collection.
//   001  collections with JSON-schema validation (MongoDB refuses malformed documents even if the app has a bug)
//   002  indexes for every model (from the schemas)
//   003  product id counter starts after the highest existing id
//   004  audit log collection (append-only trail of sensitive actions)
//   005  users.permissions (optional extra permissions, empty by default). Additive: no data is removed.
const mongoose = require('mongoose');
const db = require('../src/db');
const models = require('../src/models');

const str = { bsonType: 'string' };
const validators = {
  users: { bsonType: 'object', required: ['name', 'email', 'passwordHash', 'role'], properties: { email: str, role: { enum: ['customer', 'staff', 'pharmacist', 'admin'] }, name: str } },
  products: { bsonType: 'object', required: ['seq', 'name', 'price', 'stockQuantity', 'categoryId'], properties: { price: { bsonType: ['double', 'int', 'long', 'decimal'], minimum: 0 }, stockQuantity: { bsonType: ['int', 'long', 'double'], minimum: 0 } } },
  orders: { bsonType: 'object', required: ['orderNumber', 'userId', 'items', 'totalAmount', 'status'], properties: { status: { enum: models.ORDER_STATUSES }, totalAmount: { bsonType: ['double', 'int', 'long', 'decimal'], minimum: 0 } } },
  prescriptions: { bsonType: 'object', required: ['userId', 'originalName', 'status'], properties: { status: { enum: ['pending', 'approved', 'rejected'] } } }
};

const steps = [
  ['001-validators', async (conn) => {
    const existing = new Set((await conn.db.listCollections().toArray()).map((c) => c.name));
    for (const [name, $jsonSchema] of Object.entries(validators)) {
      if (existing.has(name)) await conn.db.command({ collMod: name, validator: { $jsonSchema }, validationLevel: 'moderate', validationAction: 'error' });
      else await conn.db.createCollection(name, { validator: { $jsonSchema }, validationLevel: 'moderate', validationAction: 'error' });
    }
  }],
  ['002-indexes', async () => {
    for (const name of ['User', 'Address', 'Category', 'Product', 'Cart', 'Order', 'Prescription', 'Notification', 'RefreshToken', 'Report', 'EmailJob']) {
      await models[name].createCollection().catch(() => {});
      await models[name].syncIndexes();
    }
  }],
  ['003-product-counter', async () => {
    const top = await models.Product.findOne().sort({ seq: -1 }).select('seq');
    await models.Counter.updateOne({ _id: 'product' }, { $max: { seq: top?.seq || 0 } }, { upsert: true });
  }],
  ['004-audit-log', async (conn) => {
    const $jsonSchema = { bsonType: 'object', required: ['action', 'entityType', 'result'], properties: { result: { enum: ['success', 'denied', 'failed'] } } };
    const existing = new Set((await conn.db.listCollections().toArray()).map((c) => c.name));
    if (existing.has('auditlogs')) await conn.db.command({ collMod: 'auditlogs', validator: { $jsonSchema }, validationLevel: 'moderate', validationAction: 'error' });
    else await conn.db.createCollection('auditlogs', { validator: { $jsonSchema }, validationLevel: 'moderate', validationAction: 'error' });
    await models.AuditLog.syncIndexes();
  }],
  ['005-user-permissions', async (conn) => {
    await conn.db.collection('users').updateMany({ permissions: { $exists: false } }, { $set: { permissions: [] } });
  }]
];

async function migrate() {
  const conn = await db.connect();
  const log = conn.db.collection('migrations');
  const done = [];
  for (const [name, fn] of steps) {
    if (await log.findOne({ _id: name })) continue;
    await fn(conn);
    await log.insertOne({ _id: name, at: new Date() });
    done.push(name);
  }
  return done;
}

module.exports = { migrate };

if (require.main === module) {
  migrate().then((d) => { console.log(d.length ? `Applied: ${d.join(', ')}` : 'Database is up to date.'); return mongoose.disconnect(); })
    .catch((e) => { console.error('Migration failed:', e.message); process.exit(1); });
}
