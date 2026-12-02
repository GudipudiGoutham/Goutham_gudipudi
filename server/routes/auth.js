'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const { isEmail, asyncH } = require('../lib/util');

const router = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many login attempts. Try again in 15 minutes.' } });

router.post('/login', loginLimiter, asyncH(async (req, res) => {
  const { email, password } = req.body || {};
  if (!(await auth.checkPassword(email, password))) return res.status(401).json({ error: 'Invalid email or password' });
  auth.issue(res);
  res.json({ ok: true });
}));

router.post('/logout', (req, res) => {
  res.clearCookie(auth.COOKIE, { path: '/' });
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const u = auth.verify(req);
  if (!u) return res.status(401).json({ error: 'Not authenticated' });
  res.json({ email: u.sub });
});

router.post('/credentials', auth.requireAdmin, asyncH(async (req, res) => {
  const { currentPassword, email, newPassword } = req.body || {};
  if (!(await auth.checkPassword(req.admin.sub, currentPassword))) return res.status(400).json({ error: 'Current password is incorrect' });
  if (email && !isEmail(email)) return res.status(400).json({ error: 'Invalid email' });
  if (newPassword && (String(newPassword).length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword))) {
    return res.status(400).json({ error: 'New password must be 10+ characters with letters and numbers' });
  }
  auth.changeCredentials({ email, password: newPassword });
  auth.issue(res);
  res.json({ ok: true });
}));

module.exports = router;
