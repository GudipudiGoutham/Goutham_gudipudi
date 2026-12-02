'use strict';
const express = require('express');
const rateLimit = require('express-rate-limit');
const { DateTime } = require('luxon');
const config = require('../config');
const models = require('../models');
const db = require('../db');
const notify = require('../services/notify');
const mailer = require('../services/mailer');
const mike = require('../services/mike');
const scheduling = require('../services/scheduling');
const { escapeHtml, isEmail, clip, asyncH } = require('../lib/util');

const router = express.Router();

const formLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 8, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many submissions. Please try again later.' } });
const chatLimiter = rateLimit({ windowMs: 60 * 1000, limit: 15, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Mike needs a breather — try again in a minute.' } });

router.get('/portfolio', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json(models.publicPortfolio());
});

// ---- Live updates: browsers re-render as soon as the admin saves something.
const clients = new Set();
const PUBLIC_COLLECTIONS = new Set(['profile', 'settings', 'availability', ...Object.keys(models.CONTENT_SECTIONS)]);
db.onChange((name) => {
  if (!PUBLIC_COLLECTIONS.has(name)) return;
  for (const res of clients) res.write(`event: update\ndata: ${JSON.stringify({ section: name })}\n\n`);
});
router.get('/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  res.write('retry: 5000\n\n');
  clients.add(res);
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => { clearInterval(ping); clients.delete(res); });
});

// ---- Contact form → inbox + email + SMS
router.post('/contact', formLimiter, asyncH(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true }); // honeypot: bots fill hidden field
  const msg = { name: clip(b.name, 120), email: clip(b.email, 254).toLowerCase(), phone: clip(b.phone, 40), subject: clip(b.subject, 200) || 'New message', message: clip(b.message, 5000) };
  if (!msg.name || !isEmail(msg.email) || msg.message.length < 5) return res.status(400).json({ error: 'Please provide your name, a valid email and a message.' });

  const saved = models.messages.insert({ ...msg, status: 'new', replies: [] });
  res.json({ ok: true, id: saved.id });

  // Notifications happen after responding so the visitor never waits on SMTP/Twilio.
  const n = models.settings.get().notifications;
  const owner = models.profile.get();
  if (n.smsOnContact) notify.ownerSms('contact', `New portfolio message from ${msg.name} <${msg.email}>${msg.phone ? ` ${msg.phone}` : ''}: "${msg.subject}" — ${msg.message.slice(0, 200)}`);
  if (n.emailOnContact) notify.ownerEmail('contact', {
    subject: `📬 ${msg.subject} — from ${msg.name}`,
    replyTo: msg.email,
    html: mailer.layout('New contact message', `<p><b>From:</b> ${escapeHtml(msg.name)} &lt;${escapeHtml(msg.email)}&gt;${msg.phone ? `<br><b>Phone:</b> ${escapeHtml(msg.phone)}` : ''}</p>
      <p><b>Subject:</b> ${escapeHtml(msg.subject)}</p><div style="white-space:pre-wrap;background:#f6f7fd;padding:14px;border-radius:10px">${escapeHtml(msg.message)}</div>
      <p style="margin-top:18px">Just hit <b>Reply</b> to answer, or manage it in the <a href="${config.siteUrl}${config.adminPath}">admin inbox</a>.</p>`),
  });
  if (n.autoReplyContact) notify.guestEmail('contact-autoreply', msg.email, {
    subject: `Thanks for reaching out, ${msg.name.split(' ')[0]}!`,
    html: mailer.layout(`Thanks for your message`, `<p>Hi ${escapeHtml(msg.name)},</p><p>Thanks for getting in touch — I've received your message and will get back to you soon.</p><p>Best regards,<br>${escapeHtml(owner.name)}</p>`),
  });
}));

// ---- Meeting scheduler
router.get('/meetings/days', (req, res) => {
  const a = models.availability.get();
  res.json({ enabled: a.enabled, timezone: config.timezone, slotMinutes: a.slotMinutes, days: scheduling.upcomingDays(21) });
});

router.get('/meetings/slots', (req, res) => {
  const date = String(req.query.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).json({ error: 'date=YYYY-MM-DD required' });
  res.json({ date, timezone: config.timezone, slots: scheduling.slotsForDate(date) });
});

router.post('/meetings/book', formLimiter, asyncH(async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });
  const a = models.availability.get();
  const start = DateTime.fromISO(String(b.start || ''), { zone: 'utc' });
  const guestTimezone = DateTime.local().setZone(String(b.timezone || '')).isValid ? String(b.timezone) : config.timezone;
  const m = { name: clip(b.name, 120), email: clip(b.email, 254).toLowerCase(), phone: clip(b.phone, 40), topic: clip(b.topic, 160) || 'Intro call', notes: clip(b.notes, 2000) };
  if (!m.name || !isEmail(m.email) || !start.isValid) return res.status(400).json({ error: 'Name, valid email and a time slot are required.' });
  if (!a.enabled || !scheduling.isSlotOpen(start.toISO())) return res.status(409).json({ error: 'Sorry, that slot was just taken. Please pick another time.' });

  const meeting = models.meetings.insert({
    ...m, guestTimezone,
    start: start.toISO(), end: start.plus({ minutes: a.slotMinutes }).toISO(),
    status: 'confirmed', meetingLink: a.meetingLink || '', reminderSent: false, source: b.source === 'mike' ? 'mike' : 'website',
  });
  res.json({ ok: true, meeting: { id: meeting.id, start: meeting.start, end: meeting.end, topic: meeting.topic } });

  const n = models.settings.get().notifications;
  const owner = models.profile.get();
  const ics = scheduling.buildIcs(meeting, { organizerName: owner.name, organizerEmail: config.ownerEmail });
  const attach = [{ filename: 'invite.ics', content: ics, contentType: 'text/calendar; method=REQUEST' }];
  if (n.smsOnMeeting) notify.ownerSms('meeting', `New meeting booked: ${m.name} <${m.email}> — "${m.topic}" on ${scheduling.fmt(meeting.start)}.`);
  if (n.emailOnMeeting) notify.ownerEmail('meeting', {
    subject: `📅 New meeting: ${m.topic} with ${m.name}`, replyTo: m.email, attachments: attach,
    html: mailer.layout('New meeting booked', `<p><b>${escapeHtml(m.name)}</b> (${escapeHtml(m.email)}${m.phone ? `, ${escapeHtml(m.phone)}` : ''}) booked <b>${escapeHtml(m.topic)}</b>.</p><p><b>When:</b> ${escapeHtml(scheduling.fmt(meeting.start))}</p>${m.notes ? `<p><b>Notes:</b><br>${escapeHtml(m.notes)}</p>` : ''}<p><a href="${config.siteUrl}${config.adminPath}">Manage in admin →</a></p>`),
  });
  notify.guestEmail('meeting-confirm', m.email, {
    subject: `Confirmed: ${m.topic} with ${owner.name}`, attachments: attach,
    html: mailer.layout('Your meeting is confirmed', `<p>Hi ${escapeHtml(m.name)},</p><p>Your meeting <b>${escapeHtml(m.topic)}</b> with ${escapeHtml(owner.name)} is confirmed for <b>${escapeHtml(scheduling.fmt(meeting.start, guestTimezone))}</b>.</p>${meeting.meetingLink ? `<p><a href="${escapeHtml(meeting.meetingLink)}">Join link</a></p>` : '<p>A meeting link will be shared before the call.</p>'}<p>The calendar invite is attached.</p>`),
  });
}));

// ---- Mike chatbot
router.post('/chat', chatLimiter, asyncH(async (req, res) => {
  const s = models.settings.get();
  if (!s.mike.enabled) return res.status(503).json({ error: 'Mike is offline right now.' });
  const raw = Array.isArray(req.body?.messages) ? req.body.messages : [];
  const history = raw.slice(-12)
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  while (history.length && history[0].role !== 'user') history.shift();
  if (!history.length || history[history.length - 1].role !== 'user') return res.status(400).json({ error: 'Send a message first.' });

  const out = await mike.reply(history);
  const actions = [];
  const text = out.text.replace(/\[\[action:(book|contact)\]\]/g, (_, a) => { actions.push(a); return ''; }).trim();

  const sessionId = clip(req.body.sessionId, 64) || 'anon';
  const existing = models.chats.find((c) => c.sessionId === sessionId)[0];
  const entry = [{ role: 'user', content: history[history.length - 1].content }, { role: 'assistant', content: text }];
  if (existing) models.chats.update(existing.id, { turns: [...existing.turns, ...entry].slice(-60) });
  else {
    models.chats.insert({ sessionId, turns: entry });
    const all = models.chats.all();
    if (all.length > 300) models.chats.replaceAll(all.slice(-300)); // keep the log bounded
  }

  res.json({ reply: text, actions: [...new Set(actions)], source: out.source });
}));

module.exports = router;
