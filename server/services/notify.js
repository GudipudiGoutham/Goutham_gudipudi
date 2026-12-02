'use strict';
/** Fan-out of owner notifications, with a delivery log visible in the admin portal. */
const config = require('../config');
const mailer = require('./mailer');
const sms = require('./sms');
const { notifications } = require('../models');

async function record(kind, channel, summary, result) {
  notifications.insert({ kind, channel, summary, ok: !!result.ok, skipped: !!result.skipped, error: result.error || '' });
  // Keep the log bounded.
  const all = notifications.all();
  if (all.length > 500) notifications.replaceAll(all.slice(-500));
  return result;
}

async function ownerSms(kind, text) {
  return record(kind, 'sms', text.slice(0, 140), await sms.notifyOwner(text));
}

async function ownerEmail(kind, { subject, html, replyTo, attachments }) {
  if (!config.ownerEmail) return record(kind, 'email', subject, { ok: false, skipped: true });
  return record(kind, 'email', subject, await mailer.send({ to: config.ownerEmail, subject, html, replyTo, attachments }));
}

async function guestEmail(kind, to, { subject, html, attachments }) {
  return record(kind, 'email', `${subject} → ${to}`, await mailer.send({ to, subject, html, attachments, replyTo: config.ownerEmail || undefined }));
}

module.exports = { ownerSms, ownerEmail, guestEmail };
