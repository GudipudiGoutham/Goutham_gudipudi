'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const auth = require('../middleware/auth');
const { isEmail, asyncH, escapeHtml } = require('../lib/util');
const config = require('../config');
const mailer = require('../services/mailer');
const sms = require('../services/sms');

const router = express.Router();
const loginLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 10, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many login attempts. Try again in 15 minutes.' } });

router.post('/login', loginLimiter, asyncH(async (req, res) => {
  const { email, password } = req.body || {};
  if (!(await auth.checkPassword(email, password))) return res.status(401).json({ error: 'Invalid email or password' });
  auth.issue(res);
  res.json({ ok: true });
}));

// ---------- Forgot email or password
const forgotLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 5, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Try again in 15 minutes.' } });
const resetLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many attempts. Try again in 15 minutes.' } });
const maskEmail = (e) => String(e || '').replace(/^(.)(.*)(@.*)$/, (m, a, b, c) => a + '•'.repeat(Math.min(b.length, 6)) + c);
const maskPhone = (p) => (p ? `•••${String(p).replace(/\D/g, '').slice(-4)}` : '');
let lastCodeAt = 0;

router.post('/forgot', forgotLimiter, asyncH(async (req, res) => {
  const identifier = String(req.body?.identifier || '').trim();
  if (!identifier) return res.status(400).json({ error: 'Enter your email or mobile number' });
  const generic = { ok: true, message: 'If that matches the admin account, a 6-digit code has been sent to the email and mobile number on file.' };
  if (!auth.matchesAdmin(identifier)) return res.json(generic);
  if (Date.now() - lastCodeAt < 30 * 1000) return res.status(429).json({ error: 'A code was just sent. Please wait 30 seconds before asking again.' });
  lastCodeAt = Date.now();

  const code = auth.createResetCode();
  const loginEmail = auth.adminAccount.get().email;
  const mins = Math.round(auth.CODE_TTL_MS / 60000);
  const sentTo = [];
  const emails = [...new Set([loginEmail, config.ownerEmail].filter(Boolean).map((e) => e.toLowerCase()))];
  for (const to of emails) {
    const r = await mailer.send({
      to,
      subject: `Your admin code: ${code}`,
      html: mailer.layout('Admin portal sign-in help', `<p>Someone (hopefully you) asked to reset the admin portal password.</p>
        <p style="font-size:32px;letter-spacing:8px;font-weight:700;margin:18px 0">${code}</p>
        <p>This code expires in ${mins} minutes.</p>
        <p><b>Your login email is:</b> ${escapeHtml(loginEmail)}</p>
        <p style="color:#8a8fa8">If you didn't ask for this, ignore this email — your password stays the same.</p>`),
    });
    if (r.ok) sentTo.push(maskEmail(to));
  }
  const s = await sms.notifyOwner(`Admin code: ${code} (valid ${mins} min). Login email: ${loginEmail}. If you didn't ask for this, ignore it.`);
  if (s.ok) sentTo.push(maskPhone(config.ownerPhone));

  if (!sentTo.length) {
    return res.status(503).json({ error: "Couldn't send a code: email/SMS isn't set up yet. Use the backup reset: on Render, open your service → Environment → add ADMIN_RESET_PASSWORD = a new password (10+ characters) → Save, wait for the restart, log in, then delete that variable." });
  }
  res.json({ ...generic, sentTo });
}));

router.post('/reset', resetLimiter, asyncH(async (req, res) => {
  const { code, newPassword } = req.body || {};
  if (!/^\d{6}$/.test(String(code || '').trim())) return res.status(400).json({ error: 'Enter the 6-digit code' });
  if (String(newPassword || '').length < 10 || !/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
    return res.status(400).json({ error: 'New password must be 10+ characters with letters and numbers' });
  }
  const result = auth.verifyResetCode(code);
  if (result === 'expired') return res.status(400).json({ error: 'That code has expired or was already used. Ask for a new one.' });
  if (result === 'locked') return res.status(400).json({ error: 'Too many wrong codes. Ask for a new one.' });
  if (result !== 'ok') return res.status(400).json({ error: 'Wrong code. Check the latest email or SMS.' });
  auth.changeCredentials({ password: newPassword }); // also signs out every other session
  auth.issue(res);
  res.json({ ok: true, email: auth.adminAccount.get().email });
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
