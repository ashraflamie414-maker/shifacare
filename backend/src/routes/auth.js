const express = require('express');
const bcrypt = require('bcryptjs');
const { z } = require('zod');
const config = require('../config');
const { User } = require('../models');
const validate = require('../middleware/validate');
const { authenticate, signAccessToken } = require('../middleware/auth');
const { asyncHandler } = require('../utils/helpers');
const { HttpError, unauthorized, conflict } = require('../utils/httpError');
const tokens = require('../services/tokens');

const router = express.Router();

const registerSchema = z.object({
  fullName: z.string().trim().min(3, 'Name must be at least 3 characters').max(80),
  email: z.string().trim().toLowerCase().email('Enter a valid email address').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72, 'Password is too long')
}).strict();
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email().max(120), password: z.string().min(1).max(72) }).strict();

// A fixed hash so a wrong email takes as long as a wrong password (no account guessing by timing).
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', config.bcryptRounds);

router.post('/register', validate(registerSchema), asyncHandler(async (req, res) => {
  const { fullName, email, password } = req.body;
  if (await User.exists({ email })) throw conflict('An account with this email already exists');
  const user = await User.create({ name: fullName, email, passwordHash: await bcrypt.hash(password, config.bcryptRounds), role: 'customer' });
  res.status(201).json({ user });
}));

router.post('/login', validate(loginSchema), asyncHandler(async (req, res) => {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+passwordHash');
  if (user?.lockUntil && user.lockUntil > new Date()) throw new HttpError(429, 'Too many failed attempts. Try again in a few minutes.');
  const ok = await bcrypt.compare(password, user?.passwordHash || DUMMY_HASH);
  if (!user || !ok || !user.isActive) {
    if (user) {
      user.failedLogins += 1;
      if (user.failedLogins >= config.lockout.maxFailures) { user.lockUntil = new Date(Date.now() + config.lockout.minutes * 60000); user.failedLogins = 0; }
      await user.save();
    }
    throw unauthorized('Incorrect email or password');
  }
  if (user.failedLogins || user.lockUntil) { user.failedLogins = 0; user.lockUntil = undefined; await user.save(); }
  const refresh = await tokens.issue(user, req);
  res.cookie(tokens.COOKIE, refresh, tokens.cookieOptions());
  res.json({ token: signAccessToken(user), user });
}));

router.post('/refresh', asyncHandler(async (req, res) => {
  const { raw, userId } = await tokens.rotate(req.cookies?.[tokens.COOKIE], req).catch((e) => {
    res.clearCookie(tokens.COOKIE, { ...tokens.cookieOptions(), maxAge: undefined });
    throw e;
  });
  const user = await User.findById(userId);
  if (!user || !user.isActive) throw unauthorized('Account not available');
  res.cookie(tokens.COOKIE, raw, tokens.cookieOptions());
  res.json({ token: signAccessToken(user), user });
}));

router.post('/logout', asyncHandler(async (req, res) => {
  await tokens.revoke(req.cookies?.[tokens.COOKIE]);
  res.clearCookie(tokens.COOKIE, { ...tokens.cookieOptions(), maxAge: undefined });
  res.json({ message: 'Logged out' });
}));

router.get('/me', authenticate, (req, res) => res.json({ user: req.user }));

module.exports = router;
