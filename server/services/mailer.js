'use strict';
const nodemailer = require('nodemailer');
const config = require('../config');
const { escapeHtml } = require('../lib/util');

let transport = null;
const smtpConfigured = () => Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
const brevoConfigured = () => Boolean(config.brevo.key && config.brevo.senderEmail);
const configured = () => brevoConfigured() || smtpConfigured();
const provider = () => (brevoConfigured() ? 'brevo' : smtpConfigured() ? 'smtp' : 'none');

function getTransport() {
  if (!transport && smtpConfigured()) {
    transport = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: { user: config.smtp.user, pass: config.smtp.pass },
    });
  }
  return transport;
}

/** Wrap content in a clean, branded HTML email. */
function layout(title, bodyHtml) {
  return `<!doctype html><html><body style="margin:0;background:#f4f5fb;font-family:Segoe UI,Arial,sans-serif;color:#1d2033">
  <table width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 12px">
  <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#fff;border-radius:14px;overflow:hidden">
    <tr><td style="background:linear-gradient(135deg,#6d5dfc,#22c1c3);padding:22px 28px;color:#fff;font-size:20px;font-weight:600">${escapeHtml(title)}</td></tr>
    <tr><td style="padding:28px;font-size:15px;line-height:1.6">${bodyHtml}</td></tr>
    <tr><td style="padding:16px 28px;background:#fafbff;color:#8a8fa8;font-size:12px">Sent automatically from ${escapeHtml(config.siteUrl)}</td></tr>
  </table></td></tr></table></body></html>`;
}

/**
 * Send an email. Returns { ok, skipped?, error? } and never throws, so a mail
 * outage can't break a form submission (the message is still saved in the inbox).
 */
/** Brevo transactional email API (HTTPS, so it works where SMTP ports are blocked). */
async function sendBrevo({ to, subject, html, text, replyTo, attachments }) {
  const email = (s) => { const m = String(s || '').match(/<([^>]+)>/); return (m ? m[1] : String(s || '')).trim(); };
  const body = {
    sender: { email: config.brevo.senderEmail, name: config.brevo.senderName || undefined },
    to: String(to).split(',').map((x) => ({ email: email(x) })).filter((x) => x.email),
    subject,
    htmlContent: html || undefined,
    textContent: html ? undefined : text,
    replyTo: replyTo ? { email: email(replyTo) } : undefined,
    attachment: attachments?.length
      ? attachments.map((a) => ({ name: a.filename, content: Buffer.from(a.content).toString('base64') }))
      : undefined,
  };
  try {
    const res = await fetch(process.env.BREVO_API_URL || 'https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': config.brevo.key, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => ({}));
      const msg = detail.message || `HTTP ${res.status}`;
      console.error('[mail:brevo:error]', res.status, msg);
      const hint = /sender/i.test(msg) ? ' — verify the sender email in Brevo (Senders, Domains & Dedicated IPs → Senders)' : res.status === 401 ? ' — check the Brevo API key' : '';
      return { ok: false, error: `Brevo: ${msg}${hint}` };
    }
    return { ok: true };
  } catch (err) {
    console.error('[mail:brevo:error]', err.message);
    return { ok: false, error: `Brevo unreachable: ${err.message}` };
  }
}

async function send(opts) {
  if (brevoConfigured()) return sendBrevo(opts);
  const { to, subject, html, text, replyTo, attachments } = opts;
  const t = getTransport();
  if (!t) {
    console.log(`[mail:skipped] email not configured → to=${to} subject="${subject}"`);
    return { ok: false, skipped: true };
  }
  try {
    await t.sendMail({ from: config.smtp.from, to, subject, html, text, replyTo, attachments });
    return { ok: true };
  } catch (err) {
    console.error('[mail:error]', err.message);
    const blocked = /ETIMEDOUT|ECONNREFUSED|ENETUNREACH|Greeting never received|Connection timeout/i.test(err.message);
    return { ok: false, error: blocked ? `${err.message} — this host blocks SMTP; use Brevo (Settings → Keys)` : err.message };
  }
}

const reset = () => { transport = null; };

module.exports = { send, layout, configured, provider, reset };
