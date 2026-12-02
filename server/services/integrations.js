'use strict';
/**
 * Email / SMS / AI credentials editable from Admin → Settings, so nobody has to
 * edit .env on the server. Saved values (data/integrations.json, server-side only)
 * override .env and take effect immediately. Secrets are never sent back to the
 * browser — only whether they are set and their last 4 characters.
 */
const config = require('../config');
const db = require('../db');
const mailer = require('./mailer');
const mike = require('./mike');

const store = db.doc('integrations', {});

// field → [object path, type, secret?]
const FIELDS = {
  ownerEmail: [['ownerEmail'], 'email'],
  ownerPhone: [['ownerPhone'], 'phone'],
  smtpHost: [['smtp', 'host'], 'text'],
  smtpPort: [['smtp', 'port'], 'number'],
  smtpSecure: [['smtp', 'secure'], 'bool'],
  smtpUser: [['smtp', 'user'], 'text'],
  smtpPass: [['smtp', 'pass'], 'text', true],
  mailFrom: [['smtp', 'from'], 'text'],
  twilioSid: [['twilio', 'sid'], 'text'],
  twilioToken: [['twilio', 'token'], 'text', true],
  twilioFrom: [['twilio', 'from'], 'phone'],
  twilioWhatsapp: [['twilio', 'whatsapp'], 'bool'],
  anthropicKey: [['ai', 'key'], 'text', true],
  brevoKey: [['brevo', 'key'], 'text', true],
  brevoSenderEmail: [['brevo', 'senderEmail'], 'email'],
  brevoSenderName: [['brevo', 'senderName'], 'text'],
};

const getPath = (p) => p.reduce((o, k) => o[k], config);
function setPath(p, v) {
  const obj = p.slice(0, -1).reduce((o, k) => o[k], config);
  obj[p[p.length - 1]] = v;
}

function coerce(type, v) {
  if (type === 'bool') return v === true || v === 'true' || v === 'on';
  if (type === 'number') { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; }
  const s = String(v ?? '').trim().slice(0, 500);
  if (type === 'email' && s && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s)) throw Object.assign(new Error('Owner email is not a valid email address'), { status: 400 });
  if (type === 'phone' && s && !/^(whatsapp:)?\+\d{7,15}$/.test(s.replace(/[\s-]/g, ''))) throw Object.assign(new Error('Phone numbers must be in international format, e.g. +19285551234'), { status: 400 });
  return type === 'phone' ? s.replace(/[\s-]/g, '') : s;
}

/** Apply saved overrides on top of .env (called at startup and after saving). */
function apply() {
  const saved = store.get();
  for (const [k, [p]] of Object.entries(FIELDS)) if (k in saved && saved[k] !== null) setPath(p, saved[k]);
  if (!config.smtp.from && config.smtp.user) config.smtp.from = config.smtp.user;
  mailer.reset();
  mike.resetClient();
}

/** Masked view for the admin UI. */
function view() {
  const out = { emailProvider: mailer.provider() };
  for (const [k, [p, type, secret]] of Object.entries(FIELDS)) {
    const v = getPath(p);
    out[k] = secret ? { set: Boolean(v), hint: v ? `••••${String(v).slice(-4)}` : '' } : (type === 'bool' ? !!v : v ?? '');
  }
  return out;
}

/** Save posted values. Empty secret fields keep the current secret unless clear[field] is true. */
function save(body = {}) {
  const saved = { ...store.get() };
  delete saved.updatedAt;
  for (const [k, [, type, secret]] of Object.entries(FIELDS)) {
    if (!(k in body)) continue;
    if (secret && !body[k] && !(body.clear && body.clear[k])) continue;
    saved[k] = secret && body.clear && body.clear[k] ? '' : coerce(type, body[k]);
  }
  store.set(saved);
  apply();
  return view();
}

module.exports = { apply, view, save };
