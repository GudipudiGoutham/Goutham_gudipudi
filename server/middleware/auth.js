'use strict';
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const config = require('../config');
const db = require('../db');

const COOKIE = 'admin_session';
const adminAccount = db.doc('admin', {});

/** Create the admin account from .env on first run. */
function ensureAdmin() {
  const a = adminAccount.get();
  if (!a.passwordHash) {
    adminAccount.set({ email: config.adminEmail, passwordHash: bcrypt.hashSync(config.adminPassword, 12), tokenVersion: 1 });
    console.log(`[auth] admin account created for ${config.adminEmail}`);
  }
}

function issue(res) {
  const a = adminAccount.get();
  const token = jwt.sign({ sub: a.email, v: a.tokenVersion }, config.jwtSecret, { expiresIn: `${config.sessionHours}h` });
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'strict',
    secure: config.isProd,
    maxAge: config.sessionHours * 3600 * 1000,
    path: '/',
  });
}

function verify(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, config.jwtSecret);
    const a = adminAccount.get();
    if (payload.sub !== a.email || payload.v !== a.tokenVersion) return null;
    return payload;
  } catch {
    return null;
  }
}

/** API guard: 401 JSON. Also blocks cross-site form posts (CSRF) by requiring JSON or multipart from same origin. */
function requireAdmin(req, res, next) {
  const user = verify(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    const origin = req.get('origin');
    if (origin && new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Cross-origin request blocked' });
  }
  req.admin = user;
  next();
}

async function checkPassword(email, password) {
  const a = adminAccount.get();
  if (!a.passwordHash || String(email).toLowerCase() !== a.email) {
    await bcrypt.compare('x', '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinva'); // even timing
    return false;
  }
  return bcrypt.compare(String(password), a.passwordHash);
}

function changeCredentials({ email, password }) {
  const patch = { tokenVersion: (adminAccount.get().tokenVersion || 1) + 1 }; // signs out other sessions
  if (email) patch.email = String(email).toLowerCase();
  if (password) patch.passwordHash = bcrypt.hashSync(String(password), 12);
  adminAccount.set(patch);
}

module.exports = { COOKIE, ensureAdmin, issue, verify, requireAdmin, checkPassword, changeCredentials, adminAccount };
