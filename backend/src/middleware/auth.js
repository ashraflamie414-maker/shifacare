const jwt = require('jsonwebtoken');
const config = require('../config');
const { User } = require('../models');
const { unauthorized, forbidden } = require('../utils/httpError');
const { asyncHandler } = require('../utils/helpers');

const signAccessToken = (user) =>
  jwt.sign({ sub: String(user._id), role: user.role }, config.jwtAccessSecret, { expiresIn: config.accessTtl, algorithm: 'HS256' });

// Reads "Authorization: Bearer <jwt>", checks it and loads the user (so a disabled account stops working at once).
const authenticate = asyncHandler(async (req, res, next) => {
  const header = req.get('authorization') || '';
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) throw unauthorized();
  let payload;
  try { payload = jwt.verify(token, config.jwtAccessSecret, { algorithms: ['HS256'] }); }
  catch { throw unauthorized('Session expired or invalid'); }
  const user = await User.findById(payload.sub);
  if (!user || !user.isActive) throw unauthorized('Account not available');
  req.user = user;
  next();
});

// Role check. Always runs after authenticate.
const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return next(unauthorized());
  if (!roles.includes(req.user.role)) return next(forbidden());
  next();
};

module.exports = { signAccessToken, authenticate, authorize };
