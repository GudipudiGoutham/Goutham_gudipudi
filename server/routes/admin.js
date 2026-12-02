'use strict';
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { DateTime } = require('luxon');
const config = require('../config');
const models = require('../models');
const mailer = require('../services/mailer');
const sms = require('../services/sms');
const notify = require('../services/notify');
const jobs = require('../services/jobs');
const publisher = require('../services/publish');
const integrations = require('../services/integrations');
const scheduling = require('../services/scheduling');
const { requireAdmin } = require('../middleware/auth');
const { escapeHtml, clip, asyncH } = require('../lib/util');

const router = express.Router();
router.use(requireAdmin);

// ---------- Dashboard
router.get('/overview', (req, res) => {
  const zone = config.timezone;
  const today = DateTime.now().setZone(zone).toISODate();
  const upcoming = models.meetings.find((m) => m.status === 'confirmed' && m.start >= new Date().toISOString()).sort((a, b) => a.start.localeCompare(b.start));
  res.json({
    counts: Object.fromEntries(Object.keys(models.CONTENT_SECTIONS).map((k) => [k, models.content[k].all().length])),
    unreadMessages: models.messages.find((m) => m.status === 'new').length,
    totalMessages: models.messages.all().length,
    upcomingMeetings: upcoming.slice(0, 5),
    upcomingCount: upcoming.length,
    today: jobs.todaysAgenda(today),
    chats: models.chats.all().length,
    integrations: { email: mailer.configured(), sms: sms.configured(), ai: config.ai.enabled, ownerEmail: config.ownerEmail, ownerPhone: config.ownerPhone ? config.ownerPhone.replace(/.(?=.{4})/g, '•') : '' },
    timezone: zone,
    siteUrl: config.siteUrl,
  });
});

router.get('/schema', (req, res) => res.json(models.CONTENT_SECTIONS));

// ---------- Profile & settings
router.get('/profile', (req, res) => res.json(models.profile.get()));
router.put('/profile', (req, res) => {
  const b = req.body || {};
  const keys = ['name', 'title', 'tagline', 'about', 'location', 'email', 'phone', 'avatar', 'heroImage', 'resumeUrl', 'yearsExperience'];
  const patch = Object.fromEntries(keys.filter((k) => k in b).map((k) => [k, clip(b[k], k === 'about' ? 8000 : 500)]));
  if ('availableForWork' in b) patch.availableForWork = !!b.availableForWork;
  if (b.socials && typeof b.socials === 'object') {
    patch.socials = Object.fromEntries(['github', 'linkedin', 'twitter', 'website', 'instagram', 'youtube'].map((k) => [k, clip(b.socials[k], 300)]));
  }
  res.json(models.profile.set(patch));
});

router.get('/settings', (req, res) => res.json(models.settings.get()));
router.put('/settings', (req, res) => {
  const cur = models.settings.get();
  const b = req.body || {};
  const patch = {};
  if ('siteTitle' in b) patch.siteTitle = clip(b.siteTitle, 120);
  if ('metaDescription' in b) patch.metaDescription = clip(b.metaDescription, 300);
  if (/^#[0-9a-f]{6}$/i.test(b.accentColor || '')) patch.accentColor = b.accentColor;
  if (b.showSections) patch.showSections = Object.fromEntries(Object.keys(cur.showSections).map((k) => [k, !!b.showSections[k]]));
  if (b.notifications) {
    const n = b.notifications;
    patch.notifications = { ...cur.notifications };
    for (const k of ['smsOnContact', 'emailOnContact', 'autoReplyContact', 'smsOnMeeting', 'emailOnMeeting', 'dailyDigest']) if (k in n) patch.notifications[k] = !!n[k];
    if (/^\d{2}:\d{2}$/.test(n.digestTime || '')) patch.notifications.digestTime = n.digestTime;
    if (Number(n.meetingReminderMinutes) > 0) patch.notifications.meetingReminderMinutes = Math.min(1440, Number(n.meetingReminderMinutes));
  }
  if (b.mike) patch.mike = { enabled: !!b.mike.enabled, greeting: clip(b.mike.greeting, 500), extraInstructions: clip(b.mike.extraInstructions, 4000) };
  res.json(models.settings.set(patch));
});

// ---------- Generic content CRUD (experience, education, skills, certifications, projects)
router.param('section', (req, res, next, section) => {
  if (!models.CONTENT_SECTIONS[section]) return res.status(404).json({ error: 'Unknown section' });
  next();
});
router.get('/content/:section', (req, res) => res.json(models.sortSection(req.params.section, models.content[req.params.section].all())));
router.post('/content/:section', (req, res) => res.status(201).json(models.content[req.params.section].insert(models.cleanRecord(req.params.section, req.body || {}))));
router.put('/content/:section/:id', (req, res) => {
  const rec = models.content[req.params.section].update(req.params.id, models.cleanRecord(req.params.section, req.body || {}));
  if (!rec) return res.status(404).json({ error: 'Not found' });
  res.json(rec);
});
router.delete('/content/:section/:id', (req, res) => {
  if (!models.content[req.params.section].remove(req.params.id)) return res.status(404).json({ error: 'Not found' });
  res.json({ ok: true });
});

// ---------- Uploads (images + PDF resume)
const ALLOWED = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp', 'image/gif': '.gif', 'image/avif': '.avif', 'application/pdf': '.pdf' };
const SIGNATURES = [
  ['.jpg', [0xff, 0xd8, 0xff]], ['.png', [0x89, 0x50, 0x4e, 0x47]], ['.gif', [0x47, 0x49, 0x46]],
  ['.pdf', [0x25, 0x50, 0x44, 0x46]], ['.webp', [0x52, 0x49, 0x46, 0x46]],
];
fs.mkdirSync(config.paths.uploads, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: config.paths.uploads,
    filename: (req, file, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ALLOWED[file.mimetype]}`),
  }),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => cb(ALLOWED[file.mimetype] ? null : Object.assign(new Error('Only JPG, PNG, WEBP, GIF, AVIF or PDF files are allowed'), { status: 400 }), !!ALLOWED[file.mimetype]),
});
router.post('/upload', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
  // Verify the magic bytes match the declared type (AVIF has no simple prefix and is trusted on mimetype).
  const ext = path.extname(req.file.filename);
  const sig = SIGNATURES.find(([e]) => e === ext);
  if (sig) {
    const head = Buffer.alloc(4);
    const fd = fs.openSync(req.file.path, 'r'); fs.readSync(fd, head, 0, 4, 0); fs.closeSync(fd);
    if (!sig[1].every((b, i) => head[i] === b)) { fs.unlinkSync(req.file.path); return res.status(400).json({ error: 'File content does not match its type' }); }
  }
  res.status(201).json({ url: `/uploads/${req.file.filename}`, name: req.file.originalname, size: req.file.size });
});
router.get('/uploads', (req, res) => {
  const files = fs.readdirSync(config.paths.uploads).filter((f) => !f.startsWith('.')).map((f) => {
    const st = fs.statSync(path.join(config.paths.uploads, f));
    return { url: `/uploads/${f}`, name: f, size: st.size, createdAt: st.mtime };
  }).sort((a, b) => b.createdAt - a.createdAt);
  res.json(files);
});
router.delete('/uploads/:name', (req, res) => {
  const name = path.basename(req.params.name);
  const p = path.join(config.paths.uploads, name);
  if (!fs.existsSync(p)) return res.status(404).json({ error: 'Not found' });
  fs.unlinkSync(p);
  res.json({ ok: true });
});

// ---------- Inbox
router.get('/messages', (req, res) => res.json(models.messages.all().sort((a, b) => b.createdAt.localeCompare(a.createdAt))));
router.patch('/messages/:id', (req, res) => {
  const status = ['new', 'read', 'replied', 'archived'].includes(req.body?.status) ? req.body.status : undefined;
  const rec = models.messages.update(req.params.id, { ...(status && { status }), ...('starred' in (req.body || {}) && { starred: !!req.body.starred }) });
  if (!rec) return res.status(404).json({ error: 'Not found' });
  res.json(rec);
});
router.delete('/messages/:id', (req, res) => res.json({ ok: models.messages.remove(req.params.id) }));
router.post('/messages/:id/reply', asyncH(async (req, res) => {
  const m = models.messages.get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Not found' });
  const body = clip(req.body?.body, 10000);
  if (!body) return res.status(400).json({ error: 'Reply cannot be empty' });
  const owner = models.profile.get();
  const result = await mailer.send({
    to: m.email, replyTo: config.ownerEmail || undefined,
    subject: `Re: ${m.subject}`,
    html: mailer.layout(`Re: ${m.subject}`, `<div style="white-space:pre-wrap">${escapeHtml(body)}</div><p>— ${escapeHtml(owner.name)}</p><hr style="border:none;border-top:1px solid #eee"><p style="color:#8a8fa8;font-size:13px">On ${escapeHtml(new Date(m.createdAt).toUTCString())}, ${escapeHtml(m.name)} wrote:<br>${escapeHtml(m.message)}</p>`),
  });
  if (!result.ok) return res.status(502).json({ error: result.skipped ? 'Email is not configured (set SMTP_* in .env)' : `Email failed: ${result.error}` });
  res.json(models.messages.update(m.id, { status: 'replied', replies: [...(m.replies || []), { body, at: new Date().toISOString() }] }));
}));

// ---------- Meetings
router.get('/meetings', (req, res) => res.json(models.meetings.all().sort((a, b) => b.start.localeCompare(a.start))));
router.get('/availability', (req, res) => res.json({ ...models.availability.get(), timezone: config.timezone }));
router.put('/availability', (req, res) => {
  const b = req.body || {};
  const t = /^([01]\d|2[0-3]):[0-5]\d$/;
  const days = {};
  for (const k of scheduling.DAY_KEYS) {
    days[k] = (Array.isArray(b.days?.[k]) ? b.days[k] : []).filter((w) => t.test(w.start) && t.test(w.end) && w.start < w.end).map((w) => ({ start: w.start, end: w.end }));
  }
  const num = (v, d, lo, hi) => (Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : d);
  const cur = models.availability.get();
  res.json(models.availability.set({
    enabled: !!b.enabled,
    slotMinutes: num(b.slotMinutes, cur.slotMinutes, 10, 240),
    bufferMinutes: num(b.bufferMinutes, cur.bufferMinutes, 0, 120),
    minNoticeHours: num(b.minNoticeHours, cur.minNoticeHours, 0, 336),
    maxDaysAhead: num(b.maxDaysAhead, cur.maxDaysAhead, 1, 180),
    meetingLink: clip(b.meetingLink, 500),
    blockedDates: (Array.isArray(b.blockedDates) ? b.blockedDates : []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)),
    days,
  }));
});
router.patch('/meetings/:id', asyncH(async (req, res) => {
  const m = models.meetings.get(req.params.id);
  if (!m) return res.status(404).json({ error: 'Not found' });
  const b = req.body || {};
  const patch = {};
  if (['confirmed', 'cancelled', 'completed', 'declined'].includes(b.status)) patch.status = b.status;
  if ('meetingLink' in b) patch.meetingLink = clip(b.meetingLink, 500);
  if ('adminNotes' in b) patch.adminNotes = clip(b.adminNotes, 4000);
  const rec = models.meetings.update(m.id, patch);
  const owner = models.profile.get();
  if (patch.status === 'cancelled' && m.status !== 'cancelled') {
    await notify.guestEmail('meeting-cancel', m.email, {
      subject: `Cancelled: ${m.topic}`,
      attachments: [{ filename: 'cancel.ics', content: scheduling.buildIcs(rec, { organizerName: owner.name, organizerEmail: config.ownerEmail, method: 'CANCEL' }), contentType: 'text/calendar; method=CANCEL' }],
      html: mailer.layout('Meeting cancelled', `<p>Hi ${escapeHtml(m.name)},</p><p>Unfortunately our meeting <b>${escapeHtml(m.topic)}</b> on ${escapeHtml(scheduling.fmt(m.start, m.guestTimezone))} has been cancelled.${b.reason ? `<br><br>${escapeHtml(clip(b.reason, 1000))}` : ''}</p><p>Feel free to <a href="${config.siteUrl}/#meet">book another time</a>.</p><p>— ${escapeHtml(owner.name)}</p>`),
    });
  } else if (patch.meetingLink && patch.meetingLink !== m.meetingLink) {
    await notify.guestEmail('meeting-update', m.email, {
      subject: `Meeting link: ${m.topic}`,
      html: mailer.layout('Meeting link', `<p>Hi ${escapeHtml(m.name)},</p><p>Here is the link for <b>${escapeHtml(m.topic)}</b> on ${escapeHtml(scheduling.fmt(m.start, m.guestTimezone))}:</p><p><a href="${escapeHtml(patch.meetingLink)}">${escapeHtml(patch.meetingLink)}</a></p>`),
    });
  }
  res.json(rec);
}));
router.delete('/meetings/:id', (req, res) => res.json({ ok: models.meetings.remove(req.params.id) }));

// ---------- Daily planner
const cleanTask = (b) => ({
  title: clip(b.title, 200),
  notes: clip(b.notes, 4000),
  date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : DateTime.now().setZone(config.timezone).toISODate(),
  time: /^\d{2}:\d{2}$/.test(b.time || '') ? b.time : '',
  priority: ['low', 'normal', 'high'].includes(b.priority) ? b.priority : 'normal',
  category: clip(b.category, 60),
  done: !!b.done,
});
router.get('/tasks', (req, res) => {
  const { from, to } = req.query;
  let list = models.tasks.all();
  if (from) list = list.filter((t) => t.date >= from);
  if (to) list = list.filter((t) => t.date <= to);
  res.json(list.sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '99').localeCompare(String(b.time || '99'))));
});
router.post('/tasks', (req, res) => {
  const t = cleanTask(req.body || {});
  if (!t.title) return res.status(400).json({ error: 'Title is required' });
  res.status(201).json(models.tasks.insert(t));
});
router.put('/tasks/:id', (req, res) => {
  const cur = models.tasks.get(req.params.id);
  if (!cur) return res.status(404).json({ error: 'Not found' });
  res.json(models.tasks.update(cur.id, cleanTask({ ...cur, ...req.body })));
});
router.delete('/tasks/:id', (req, res) => res.json({ ok: models.tasks.remove(req.params.id) }));
router.get('/agenda', (req, res) => res.json(jobs.todaysAgenda(req.query.date)));

// ---------- Mike conversations & notifications
router.get('/chats', (req, res) => res.json(models.chats.all().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 200)));
router.delete('/chats/:id', (req, res) => res.json({ ok: models.chats.remove(req.params.id) }));
router.get('/notifications', (req, res) => res.json(models.notifications.all().reverse().slice(0, 200)));
router.post('/notifications/test', asyncH(async (req, res) => {
  const channel = req.body?.channel;
  if (channel === 'sms') return res.json(await notify.ownerSms('test', '✅ Test notification from your portfolio admin portal.'));
  if (channel === 'email') return res.json(await notify.ownerEmail('test', { subject: '✅ Test email from your portfolio', html: mailer.layout('It works!', '<p>Email notifications are configured correctly.</p>') }));
  if (channel === 'digest') { await jobs.sendDailyDigest(); return res.json({ ok: true }); }
  res.status(400).json({ error: 'channel must be sms, email or digest' });
}));

// ---------- Email / SMS / AI keys (secrets never returned)
router.get('/integrations', (req, res) => res.json(integrations.view()));
router.put('/integrations', (req, res) => res.json(integrations.save(req.body)));

// ---------- Publish to GitHub Pages
router.get('/publish', (req, res) => res.json(publisher.status()));
router.post('/publish', asyncH(async (req, res) => res.json(await publisher.publish())));

// ---------- Backup / restore
router.get('/backup', (req, res) => {
  const data = { exportedAt: new Date().toISOString(), profile: models.profile.get(), settings: models.settings.get(), availability: models.availability.get() };
  for (const k of Object.keys(models.CONTENT_SECTIONS)) data[k] = models.content[k].all();
  for (const k of ['messages', 'meetings', 'tasks']) data[k] = models[k].all();
  res.set('Content-Disposition', `attachment; filename="portfolio-backup-${DateTime.now().toISODate()}.json"`);
  res.json(data);
});
router.post('/restore', (req, res) => {
  const d = req.body || {};
  if (d.profile) models.profile.set(d.profile);
  if (d.settings) models.settings.set(d.settings);
  if (d.availability) models.availability.set(d.availability);
  for (const k of Object.keys(models.CONTENT_SECTIONS)) if (Array.isArray(d[k])) models.content[k].replaceAll(d[k]);
  for (const k of ['messages', 'meetings', 'tasks']) if (Array.isArray(d[k])) models[k].replaceAll(d[k]);
  res.json({ ok: true });
});

module.exports = router;
