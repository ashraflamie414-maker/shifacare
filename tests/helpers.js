process.env.NODE_ENV = 'test';
process.env.JWT_ACCESS_SECRET = 'test-secret-test-secret-test-secret-123456';
process.env.CRON_SECRET = 'cron-test-secret';
process.env.CORS_ORIGINS = 'http://localhost:5173';
const request = require('supertest');
const mongoose = require('mongoose');
const db = require('../backend/src/db');
const { createApp } = require('../backend/src/app');
const { seed } = require('../backend/scripts/seed');

const base = () => process.env.TEST_MONGO_URI.replace(/\/?(\?.*)?$/, '/');

// Safety: the suite drops its database at the end, so it refuses to run against anything that is not a throw-away
// "shifacare_test_*" database on a local server (or a server you explicitly name in TEST_MONGO_URI).
function assertIsolated(uri) {
  const name = uri.split('/').pop().split('?')[0];
  if (!/^shifacare_test_[a-z0-9_]+$/.test(name)) throw new Error(`Refusing to use database "${name}" for tests`);
  if (/mongodb\+srv:|mongodb\.net/.test(uri) && !process.env.ALLOW_REMOTE_TEST_DB) throw new Error('Refusing to run tests against a remote (Atlas) database');
}
async function setup(name) {
  assertIsolated(`${base()}shifacare_test_${name}`);
  assertIsolated(process.env.TEST_MONGO_URI.replace(/\/?(\?.*)?$/, '/') + `shifacare_test_${name}`);
  await db.connect(`${base()}shifacare_test_${name}`);
  await seed();
  return createApp();
}
const teardown = async () => { await mongoose.connection.dropDatabase(); await db.disconnect(); };

const CREDS = {
  admin: ['admin@curacare.test', 'Admin@12345'],
  pharmacist: ['pharmacist@curacare.test', 'Pharma@12345'],
  staff: ['staff@curacare.test', 'Staff@12345'],
  user: ['user@curacare.test', 'User@12345'],
  customer2: ['customer1@curacare.test', 'User@12345'],
  overrideAdmin: ['override.admin@curacare.test', 'Override@12345']
};
async function login(app, who) {
  const agent = request.agent(app);
  const res = await agent.post('/api/v1/auth/login').send({ email: CREDS[who][0], password: CREDS[who][1] });
  if (res.status !== 200) throw new Error(`login ${who} failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { agent, token: res.body.token, auth: { Authorization: `Bearer ${res.body.token}` }, user: res.body.user };
}
// 1x1 PNG
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');

module.exports = { assertIsolated, request, setup, teardown, login, CREDS, PNG };
