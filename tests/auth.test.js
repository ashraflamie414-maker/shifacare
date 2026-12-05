const { request, setup, teardown, login } = require('./helpers');
const { User } = require('../backend/src/models');
let app;
beforeAll(async () => { app = await setup('auth'); });
afterAll(teardown);

describe('registration and login', () => {
  test('register creates a customer and never returns the password hash', async () => {
    const res = await request(app).post('/api/v1/auth/register').send({ fullName: 'New Person', email: 'New@Example.com', password: 'longenough1' });
    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ email: 'new@example.com', role: 'customer' });
    expect(JSON.stringify(res.body)).not.toMatch(/passwordHash|longenough1/);
    const stored = await User.findOne({ email: 'new@example.com' }).select('+passwordHash');
    expect(stored.passwordHash).toMatch(/^\$2[aby]\$/); // bcrypt, salted
  });

  test('register rejects bad input (400) and duplicates (409), and cannot pick a role', async () => {
    const bad = await request(app).post('/api/v1/auth/register').send({ fullName: 'Ab', email: 'nope', password: 'short' });
    expect(bad.status).toBe(400);
    const dup = await request(app).post('/api/v1/auth/register').send({ fullName: 'New Person', email: 'new@example.com', password: 'longenough1' });
    expect(dup.status).toBe(409);
    const escalate = await request(app).post('/api/v1/auth/register').send({ fullName: 'Evil Admin', email: 'evil@example.com', password: 'longenough1', role: 'admin' });
    expect(escalate.status).toBe(400);
  });

  test('login returns an access token and an HTTP-only refresh cookie', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: 'user@curacare.test', password: 'User@12345' });
    expect(res.status).toBe(200);
    expect(res.body.token.split('.')).toHaveLength(3);
    const cookie = res.headers['set-cookie'].find((c) => c.startsWith('refresh_token='));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Path=\/api\/v1\/auth/);
  });

  test('wrong password and unknown email give the same 401', async () => {
    const a = await request(app).post('/api/v1/auth/login').send({ email: 'user@curacare.test', password: 'wrong-password' });
    const b = await request(app).post('/api/v1/auth/login').send({ email: 'ghost@curacare.test', password: 'wrong-password' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.body.error).toBe(b.body.error);
  });

  test('five wrong passwords lock the account for a while (brute-force protection)', async () => {
    for (let i = 0; i < 5; i += 1) await request(app).post('/api/v1/auth/login').send({ email: 'customer3@curacare.test', password: 'wrong-password' });
    const locked = await request(app).post('/api/v1/auth/login').send({ email: 'customer3@curacare.test', password: 'User@12345' });
    expect(locked.status).toBe(429);
  });

  test('NoSQL injection in the login body is rejected', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ email: { $ne: '' }, password: { $ne: '' } });
    expect(res.status).toBe(400);
  });
});

describe('tokens', () => {
  test('/auth/me needs a valid bearer token', async () => {
    expect((await request(app).get('/api/v1/auth/me')).status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set('Authorization', 'Bearer abc.def.ghi')).status).toBe(401);
    const { auth } = await login(app, 'user');
    const me = await request(app).get('/api/v1/auth/me').set(auth);
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe('user@curacare.test');
  });

  const cookieOf = (res) => (res.headers['set-cookie'] || []).find((c) => c.startsWith('refresh_token=')).split(';')[0];
  const loginRaw = () => request(app).post('/api/v1/auth/login').send({ email: 'user@curacare.test', password: 'User@12345' });

  test('refresh rotates the cookie; reusing an old refresh token revokes the whole family', async () => {
    const c0 = cookieOf(await loginRaw());
    const first = await request(app).post('/api/v1/auth/refresh').set('Cookie', c0);
    expect(first.status).toBe(200);
    expect(first.body.token).toBeTruthy();
    const c1 = cookieOf(first);
    expect(c1).not.toBe(c0);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', c1)).status).toBe(200); // the new one works (rotates again)
    // replay of the already rotated token c0: refused, and the family is revoked
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', c0)).status).toBe(401);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', c1)).status).toBe(401);
  });

  test('refresh without a cookie is 401; logout revokes the refresh token', async () => {
    expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);
    const c = cookieOf(await loginRaw());
    expect((await request(app).post('/api/v1/auth/logout').set('Cookie', c)).status).toBe(200);
    expect((await request(app).post('/api/v1/auth/refresh').set('Cookie', c)).status).toBe(401);
  });
});
