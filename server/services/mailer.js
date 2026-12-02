'use strict';
const nodemailer = require('nodemailer');
const config = require('../config');
const { escapeHtml } = require('../lib/util');

let transport = null;
const configured = () => Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);

function getTransport() {
  if (!transport && configured()) {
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
async function send({ to, subject, html, text, replyTo, attachments }) {
  const t = getTransport();
  if (!t) {
    console.log(`[mail:skipped] SMTP not configured → to=${to} subject="${subject}"`);
    return { ok: false, skipped: true };
  }
  try {
    await t.sendMail({ from: config.smtp.from, to, subject, html, text, replyTo, attachments });
    return { ok: true };
  } catch (err) {
    console.error('[mail:error]', err.message);
    return { ok: false, error: err.message };
  }
}

const reset = () => { transport = null; };

module.exports = { send, layout, configured, reset };
