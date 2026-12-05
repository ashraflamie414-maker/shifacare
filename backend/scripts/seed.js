// Demo data: `npm run seed` (wipes the demo collections first). Refuses to run on NODE_ENV=production without --force.
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const db = require('../src/db');
const config = require('../src/config');
const m = require('../src/models');
const { migrate } = require('./migrate');

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// [name, description, price, image, category, form, needs, audiences, rx, stock]
const P = [
  ['Paracetamol 500 mg Tablets', 'Tablets for relief of mild pain and fever. Always read the leaflet before use.', 35, 1, 'Pain Relief', 'Tablets', ['pain', 'cold-flu'], ['adults', 'seniors'], false, 120],
  ['Vitamin C 1000 mg Effervescent', 'Fizzy orange-flavored tablets to dissolve in water, a tube of 20.', 120, 2, 'Vitamins', 'Effervescent tablets', ['vitamins', 'cold-flu'], ['adults', 'seniors'], false, 80],
  ['Cold & Flu Relief Sachets', 'Hot-drink sachets to ease cold and flu symptoms, box of 10.', 85, 3, 'Cold & Flu', 'Sachets', ['cold-flu'], ['adults', 'seniors'], false, 60],
  ['Moisturizing Hand & Body Cream', 'Rich daily cream for dry skin, fragrance free, 100 ml tube.', 95, 4, 'Skin Care', 'Cream', ['skin'], ['adults', 'seniors'], false, 45],
  ['Family First Aid Kit', 'A compact case with bandages, gauze, antiseptic wipes, tape and scissors.', 350, 5, 'First Aid', 'Kit', ['first-aid'], ['adults', 'kids', 'seniors'], false, 25],
  ['Digital Thermometer', 'Fast, easy-to-read digital thermometer with a fever beep.', 150, 6, 'First Aid', 'Device', ['first-aid', 'cold-flu'], ['adults', 'kids', 'seniors'], false, 40],
  ['Oral Rehydration Salts', 'Lemon-flavored salts to mix with water, a box of 6 sachets.', 40, 7, 'Digestive Health', 'Sachets', ['digestive'], ['adults', 'kids', 'seniors'], false, 90],
  ["Children's Multivitamin Syrup", 'Berry-flavored daily multivitamin syrup with a measuring cup, 150 ml.', 110, 8, 'Vitamins', 'Syrup', ['vitamins'], ['kids'], false, 35],
  ['Sunscreen SPF 50+', 'Light, non-greasy daily sun protection for face and body, 75 ml.', 220, 9, 'Skin Care', 'Lotion', ['skin'], ['adults'], false, 30],
  ["Children's Paracetamol Syrup", 'Strawberry-flavored syrup for fever and mild pain in children. Follow the leaflet dose and ask your pharmacist.', 45, 10, 'Pain Relief', 'Syrup', ['pain', 'cold-flu'], ['kids'], false, 70],
  ['Saline Nasal Drops', 'Gentle saline drops to clear a blocked nose, suitable for babies and children, 15 ml.', 55, 11, 'Cold & Flu', 'Drops', ['cold-flu'], ['kids', 'adults'], false, 50],
  ['Ibuprofen 400 mg Tablets', 'Anti-inflammatory tablets for muscle, back and period pain. Take with food.', 48, 12, 'Pain Relief', 'Tablets', ['pain'], ['adults'], false, 100],
  ['Antiseptic Wound Spray', 'Alcohol-free spray to clean small cuts and grazes, 100 ml.', 75, 13, 'First Aid', 'Spray', ['first-aid', 'skin'], ['adults', 'kids', 'seniors'], false, 55],
  ['Zinc 50 mg Tablets', 'Daily zinc support, box of 30 tablets.', 90, 2, 'Vitamins', 'Tablets', ['vitamins'], ['adults'], false, 65],
  ['Vitamin D3 5000 IU Capsules', 'Soft capsules with vitamin D3, one a week, box of 12.', 135, 8, 'Vitamins', 'Capsules', ['vitamins'], ['adults', 'seniors'], false, 4],
  ['Throat Lozenges Honey & Lemon', 'Soothing lozenges for a sore throat, pack of 24.', 38, 3, 'Cold & Flu', 'Lozenges', ['cold-flu'], ['adults', 'kids'], false, 150],
  ['Antacid Chewable Tablets', 'Fast relief from heartburn and indigestion, strip of 20.', 32, 7, 'Digestive Health', 'Chewable tablets', ['digestive'], ['adults', 'seniors'], false, 110],
  ['Probiotic Capsules', 'Daily probiotic for gut balance, box of 20 capsules.', 210, 7, 'Digestive Health', 'Capsules', ['digestive', 'vitamins'], ['adults'], false, 3],
  ['Baby Diaper Rash Cream', 'Zinc oxide cream that protects delicate skin, 50 g.', 62, 4, 'Skin Care', 'Cream', ['skin'], ['kids'], false, 48],
  ['Adhesive Bandages Assorted', 'Box of 100 plasters in three sizes.', 28, 5, 'First Aid', 'Box', ['first-aid'], ['adults', 'kids', 'seniors'], false, 0],
  ['Amoxicillin 500 mg Capsules', 'Antibiotic for bacterial infections. Needs an approved prescription.', 95, 1, 'Prescription Medicines', 'Capsules', ['cold-flu'], ['adults'], true, 40],
  ['Omeprazole 20 mg Capsules', 'Reduces stomach acid for reflux and ulcers. Needs an approved prescription.', 70, 7, 'Prescription Medicines', 'Capsules', ['digestive'], ['adults', 'seniors'], true, 35],
  ['Salbutamol Inhaler 100 mcg', 'Quick relief inhaler for asthma symptoms. Needs an approved prescription.', 85, 11, 'Prescription Medicines', 'Inhaler', ['cold-flu'], ['adults', 'kids', 'seniors'], true, 20],
  ['Metformin 500 mg Tablets', 'Blood sugar control for type 2 diabetes. Needs an approved prescription.', 60, 12, 'Prescription Medicines', 'Tablets', [], ['adults', 'seniors'], true, 50]
];

// Tiny but valid PDF used as the demo prescription file.
const DEMO_PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length 71>>stream\nBT /F1 14 Tf 20 60 Td (Demo prescription - Shifacare) Tj ET\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');

function rng(seed) { let s = seed; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

async function seed({ reset = true } = {}) {
  await db.connect();
  await migrate();
  if (reset) for (const name of ['User', 'Address', 'Category', 'Product', 'Cart', 'Order', 'Prescription', 'Notification', 'RefreshToken', 'Report', 'EmailJob']) await m[name].deleteMany({});
  await m.Counter.deleteMany({});

  const pw = (name, fallback) => bcrypt.hash(process.env[name] || fallback, config.bcryptRounds);
  const [admin, pharmacist, staff, demo, overrideAdmin] = await m.User.create([
    { name: 'Admin Demo', email: 'admin@curacare.test', role: 'admin', passwordHash: await pw('SEED_ADMIN_PASSWORD', 'Admin@12345'), phone: '01000000001' },
    { name: 'Dr. Mona Pharmacist', email: 'pharmacist@curacare.test', role: 'pharmacist', passwordHash: await pw('SEED_PHARMACIST_PASSWORD', 'Pharma@12345'), phone: '01000000002' },
    { name: 'Omar Store Staff', email: 'staff@curacare.test', role: 'staff', passwordHash: await pw('SEED_STAFF_PASSWORD', 'Staff@12345'), phone: '01000000003' },
    { name: 'Sara Customer', email: 'user@curacare.test', role: 'customer', passwordHash: await pw('SEED_USER_PASSWORD', 'User@12345'), phone: '01000000004' },
    // Optional demo account: an admin who has the separate prescriptions:override permission switched on.
    { name: 'Admin With Override', email: 'override.admin@curacare.test', role: 'admin', permissions: ['prescriptions:override'], passwordHash: await pw('SEED_OVERRIDE_ADMIN_PASSWORD', 'Override@12345'), phone: '01000000005' }
  ]);
  const names = ['Ahmed Hassan', 'Mariam Ali', 'Youssef Adel', 'Nour Ibrahim', 'Hana Samir', 'Karim Fathy'];
  const userHash = await pw('SEED_USER_PASSWORD', 'User@12345');
  const extra = await m.User.create(names.map((n, i) => ({ name: n, email: `customer${i + 1}@curacare.test`, role: 'customer', passwordHash: userHash, phone: `0101000000${i}` })));
  const customers = [demo, ...extra];

  const addresses = await m.Address.create(customers.map((u, i) => ({
    userId: u._id, label: 'Home', street: `${10 + i} Tahrir Street, Building ${i + 2}`, city: ['Cairo', 'Giza', 'Alexandria', 'Mansoura', 'Tanta', 'Cairo', 'Giza'][i], governorate: ['Cairo', 'Giza', 'Alexandria', 'Dakahlia', 'Gharbia', 'Cairo', 'Giza'][i], postalCode: `1${i}001`
  })));

  const cats = {};
  for (const c of [...new Set(P.map((p) => p[4]))]) cats[c] = await m.Category.create({ name: c, slug: slug(c) });
  const products = [];
  for (const [i, p] of P.entries()) {
    products.push(await m.Product.create({
      seq: i + 1, name: p[0], description: p[1], price: p[2], image: `product-${p[3]}.svg`, categoryId: cats[p[4]]._id, form: p[5],
      needs: p[6], audiences: p[7], requiresPrescription: p[8], stockQuantity: 500
    }));
  }
  await m.Counter.updateOne({ _id: 'product' }, { seq: P.length }, { upsert: true });

  // Prescriptions: one approved (unused), one pending and one rejected for the demo customer, more pending ones in the queue.
  const rxBase = { mimeType: 'application/pdf', size: DEMO_PDF.length, storage: { provider: 'database' }, fileData: DEMO_PDF };
  await m.Prescription.create([
    { ...rxBase, userId: demo._id, originalName: 'prescription-amoxicillin.pdf', status: 'approved', reviewedBy: pharmacist._id, reviewedAt: new Date(Date.now() - 86400000) },
    { ...rxBase, userId: demo._id, originalName: 'prescription-new.pdf', status: 'pending' },
    { ...rxBase, userId: demo._id, originalName: 'blurry-photo.pdf', status: 'rejected', reviewedBy: pharmacist._id, reviewedAt: new Date(Date.now() - 172800000), reviewNotes: 'The photo is blurry, please upload a clear one' },
    { ...rxBase, userId: extra[0]._id, originalName: 'rx-metformin.pdf', status: 'pending' },
    { ...rxBase, userId: extra[1]._id, originalName: 'rx-inhaler.pdf', status: 'pending' }
  ]);

  // ~45 orders spread over the last 30 days, so the dashboard has real charts.
  const rand = rng(42);
  const otc = products.filter((p) => !p.requiresPrescription);
  const stock = new Map(products.map((p) => [String(p._id), p.stockQuantity]));
  const flow = ['confirmed', 'processing', 'shipped', 'delivered'];
  for (let n = 0; n < 45; n += 1) {
    const ci = Math.floor(rand() * customers.length);
    const lines = [];
    const count = 1 + Math.floor(rand() * 3);
    for (let k = 0; k < count; k += 1) {
      const p = otc[Math.floor(rand() * otc.length)];
      if (!lines.find((l) => l.product === p)) lines.push({ product: p, quantity: 1 + Math.floor(rand() * 3) });
    }
    const subtotal = lines.reduce((s, l) => s + l.product.price * l.quantity, 0);
    const deliveryFee = subtotal < config.delivery.freeOver ? config.delivery.fee : 0;
    const age = Math.floor(rand() * 30);
    const created = new Date(Date.now() - age * 86400000 - Math.floor(rand() * 40000000));
    const status = rand() < 0.1 ? 'cancelled' : age > 12 ? 'delivered' : flow[Math.min(3, Math.floor(rand() * 4))];
    const card = rand() < 0.5;
    const a = addresses[ci];
    const history = [{ status: 'confirmed', changedAt: created }];
    if (status === 'cancelled') history.push({ status, changedAt: new Date(created.getTime() + 3600000) });
    else for (let s = 1; s <= flow.indexOf(status); s += 1) history.push({ status: flow[s], changedAt: new Date(created.getTime() + s * 7200000) });
    await m.Order.create({
      orderNumber: `SC-SEED-${String(n + 1).padStart(4, '0')}`, userId: customers[ci]._id, createdAt: created, status, history,
      items: lines.map((l) => ({ product: l.product._id, productSeq: l.product.seq, name: l.product.name, unitPrice: l.product.price, quantity: l.quantity })),
      subtotal, deliveryFee, totalAmount: subtotal + deliveryFee,
      payment: { method: card ? 'card' : 'cash_on_delivery', gateway: card ? 'sandbox' : undefined, cardLast4: card ? '4242' : undefined, status: status === 'cancelled' ? (card ? 'refunded' : 'pending') : card || status === 'delivered' ? 'successful' : 'pending' },
      addressId: a._id, address: { label: a.label, street: a.street, city: a.city, governorate: a.governorate, postalCode: a.postalCode }
    });
    if (status !== 'cancelled') for (const l of lines) stock.set(String(l.product._id), stock.get(String(l.product._id)) - l.quantity);
  }
  // Final stock: realistic, with a few low or sold out items for the dashboard.
  const base = P.map((p) => p[9]);
  for (const [i, p] of products.entries()) await m.Product.updateOne({ _id: p._id }, { stockQuantity: Math.max(0, Math.min(base[i], stock.get(String(p._id)) - (500 - base[i]))) });

  await m.Notification.create([
    { userId: demo._id, message: 'Welcome to Shifacare. Upload a prescription any time you need prescription medicines.' },
    { userId: demo._id, message: 'Your prescription prescription-amoxicillin.pdf was approved. You can use it at checkout.' }
  ]);
  await m.AuditLog.create({ action: 'permission.grant', entityType: 'user', entityId: String(overrideAdmin._id), reason: 'Seeded demo account', result: 'success', actorEmail: 'seed', actorRole: 'system', after: { permissions: overrideAdmin.permissions }, meta: { permission: 'prescriptions:override', email: overrideAdmin.email } });
  await m.EmailJob.create({ to: admin.email, subject: 'Shifacare demo data loaded', text: 'The demo database was seeded.', template: 'seed', status: 'logged' });
  return { users: await m.User.countDocuments(), products: await m.Product.countDocuments(), orders: await m.Order.countDocuments() };
}

module.exports = { seed };

if (require.main === module) {
  if (config.isProd && !process.argv.includes('--force')) { console.error('Refusing to wipe a production database. Use --force if you really mean it.'); process.exit(1); }
  seed().then((r) => { console.log('Seeded:', r); return mongoose.disconnect(); }).catch((e) => { console.error('Seed failed:', e); process.exit(1); });
}
