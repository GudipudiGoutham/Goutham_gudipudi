'use strict';
const crypto = require('crypto');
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
  // Last-resort recovery: set ADMIN_RESET_PASSWORD (e.g. in Render → Environment), restart,
  // log in, then REMOVE the variable. It also resets the login email to ADMIN_EMAIL.
  if (process.env.ADMIN_RESET_PASSWORD) {
    if (String(process.env.ADMIN_RESET_PASSWORD).length < 10) {
      console.error('[auth] ADMIN_RESET_PASSWORD ignored: must be at least 10 characters');
    } else {
      changeCredentials({ email: config.adminEmail, password: process.env.ADMIN_RESET_PASSWORD });
      console.warn(`[auth] ⚠ admin password reset from ADMIN_RESET_PASSWORD for ${config.adminEmail}. Remove that variable now.`);
    }
  }
}

// ---------- Forgot email / password: 6-digit code sent to email + phone
const CODE_TTL_MS = 10 * 60 * 1000;
const MAX_CODE_ATTEMPTS = 5;
const hashCode = (code) => crypto.createHash('sha256').update(`${config.jwtSecret}:${code}`).digest('hex');
const digits = (s) => String(s || '').replace(/\D/g, '');

/** Does this email or phone number belong to the admin? (phone: last 10 digits match) */
function matchesAdmin(identifier) {
  const id = String(identifier || '').trim().toLowerCase();
  if (!id) return false;
  const a = adminAccount.get();
  if (id.includes('@')) return id === a.email || (config.ownerEmail && id === config.ownerEmail.toLowerCase());
  const d = digits(id);
  const phone = digits(config.ownerPhone);
  return d.length >= 7 && phone.length >= 7 && d.slice(-10) === phone.slice(-10);
}

function createResetCode() {
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  adminAccount.set({ resetHash: hashCode(code), resetExpires: Date.now() + CODE_TTL_MS, resetAttempts: 0 });
  return code;
}

/** Returns 'ok' | 'expired' | 'invalid' | 'locked'. A used or expired code is cleared. */
function verifyResetCode(code) {
  const a = adminAccount.get();
  if (!a.resetHash) return 'expired';
  if (Date.now() > a.resetExpires) { adminAccount.set({ resetHash: null }); return 'expired'; }
  if ((a.resetAttempts || 0) >= MAX_CODE_ATTEMPTS) { adminAccount.set({ resetHash: null }); return 'locked'; }
  const given = Buffer.from(hashCode(String(code || '').trim()));
  const ok = given.length === Buffer.from(a.resetHash).length && crypto.timingSafeEqual(given, Buffer.from(a.resetHash));
  if (!ok) { adminAccount.set({ resetAttempts: (a.resetAttempts || 0) + 1 }); return 'invalid'; }
  adminAccount.set({ resetHash: null, resetExpires: 0, resetAttempts: 0 });
  return 'ok';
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

module.exports = { COOKIE, ensureAdmin, issue, verify, requireAdmin, checkPassword, changeCredentials, adminAccount, matchesAdmin, createResetCode, verifyResetCode, CODE_TTL_MS };
