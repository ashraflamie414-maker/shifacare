// Refresh-token rotation. Each refresh token is random, stored only as a SHA-256 hash and used once.
// Using an already-used token means it was stolen, so the whole "family" is revoked.
const crypto = require('crypto');
const config = require('../config');
const { RefreshToken } = require('../models');
const { unauthorized } = require('../utils/httpError');

const COOKIE = 'refresh_token';
const hash = (t) => crypto.createHash('sha256').update(t).digest('hex');
const cookieOptions = () => ({
  httpOnly: true,
  secure: config.cookieSecure,
  sameSite: config.cookieSameSite,
  path: '/api/v1/auth',
  maxAge: config.refreshTtlDays * 86400000
});

async function issue(user, req, family = crypto.randomUUID()) {
  const raw = crypto.randomBytes(48).toString('base64url');
  await RefreshToken.create({
    userId: user._id, tokenHash: hash(raw), family,
    expiresAt: new Date(Date.now() + config.refreshTtlDays * 86400000),
    ip: req.ip, userAgent: String(req.get('user-agent') || '').slice(0, 200)
  });
  return raw;
}

async function rotate(raw, req) {
  if (!raw) throw unauthorized('No refresh token');
  const stored = await RefreshToken.findOne({ tokenHash: hash(raw) });
  if (!stored) throw unauthorized('Invalid refresh token');
  if (stored.revokedAt) {
    await RefreshToken.updateMany({ family: stored.family, revokedAt: null }, { revokedAt: new Date() });
    throw unauthorized('Refresh token was already used. Please log in again.');
  }
  if (stored.expiresAt <= new Date()) throw unauthorized('Refresh token expired');
  const next = await issue({ _id: stored.userId }, req, stored.family);
  stored.revokedAt = new Date();
  stored.replacedBy = hash(next);
  await stored.save();
  return { raw: next, userId: stored.userId };
}

async function revoke(raw) {
  if (!raw) return;
  const stored = await RefreshToken.findOne({ tokenHash: hash(raw) });
  if (stored) await RefreshToken.updateMany({ family: stored.family, revokedAt: null }, { revokedAt: new Date() });
}

const revokeAllForUser = (userId) => RefreshToken.updateMany({ userId, revokedAt: null }, { revokedAt: new Date() });

module.exports = { COOKIE, cookieOptions, issue, rotate, revoke, revokeAllForUser };
