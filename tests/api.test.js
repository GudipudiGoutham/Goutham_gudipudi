'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-test-'));
Object.assign(process.env, {
  DATA_DIR: path.join(tmp, 'data'), UPLOAD_DIR: path.join(tmp, 'uploads'),
  ADMIN_EMAIL: 'admin@test.dev', ADMIN_PASSWORD: 'Sup3rSecretPass', JWT_SECRET: 'x'.repeat(40),
  ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', GITHUB_TOKEN: '', SMTP_HOST: '', TWILIO_ACCOUNT_SID: '', TIMEZONE: 'UTC', ADMIN_PATH: 'secret-admin',
});

const { app } = require('../server/index');
const auth = require('../server/middleware/auth');
const { seedIfEmpty } = require('../server/seed');

let server, base, cookie = '';
const req = async (method, url, body, extra = {}) => {
  const res = await fetch(base + url, {
    method, redirect: 'manual',
    headers: { 'Content-Type': 'application/json', ...(cookie && { Cookie: cookie }), ...extra },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, body: json, headers: res.headers };
};

before(async () => {
  auth.ensureAdmin();
  seedIfEmpty();
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('public portfolio is served with seeded content', async () => {
  const r = await req('GET', '/api/portfolio');
  assert.equal(r.status, 200);
  assert.ok(r.body.profile.name);
  assert.ok(r.body.projects.length > 0);
  assert.equal(r.body.profile.passwordHash, undefined);
});

test('admin API and admin page are protected', async () => {
  assert.equal((await req('GET', '/api/admin/overview')).status, 401);
  const page = await req('GET', '/secret-admin/');
  assert.equal(page.status, 302);
  assert.match(page.headers.get('location'), /\/secret-admin\/login$/);
  assert.equal(page.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.equal((await req('GET', '/admin/')).status, 404, 'default /admin path should not exist when ADMIN_PATH is changed');
});

test('login rejects bad password and accepts the right one', async () => {
  assert.equal((await req('POST', '/api/auth/login', { email: 'admin@test.dev', password: 'nope' })).status, 401);
  const ok = await req('POST', '/api/auth/login', { email: 'admin@test.dev', password: 'Sup3rSecretPass' });
  assert.equal(ok.status, 200);
  cookie = ok.headers.get('set-cookie').split(';')[0];
  assert.match(ok.headers.get('set-cookie'), /HttpOnly/i);
  assert.equal((await req('GET', '/api/admin/overview')).status, 200);
});

test('cross-origin admin writes are blocked', async () => {
  const r = await req('PUT', '/api/admin/profile', { name: 'Hacker' }, { Origin: 'https://evil.example' });
  assert.equal(r.status, 403);
});

test('admin edits appear on the public site', async () => {
  await req('PUT', '/api/admin/profile', { name: 'Goutham Test', title: 'Engineer' });
  const created = await req('POST', '/api/admin/content/projects', { title: 'Brand New Project', tech: 'Node, AI', featured: true });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.tech, ['Node', 'AI']);
  const pub = await req('GET', '/api/portfolio');
  assert.equal(pub.body.profile.name, 'Goutham Test');
  assert.ok(pub.body.projects.some((p) => p.title === 'Brand New Project'));
  assert.equal((await req('POST', '/api/admin/content/projects', { title: '' })).status, 400);
  assert.equal((await req('DELETE', `/api/admin/content/projects/${created.body.id}`)).status, 200);
});

test('contact form stores the message in the admin inbox', async () => {
  assert.equal((await req('POST', '/api/contact', { name: 'A', email: 'bad', message: 'hello there' })).status, 400);
  const r = await req('POST', '/api/contact', { name: 'Recruiter', email: 'r@company.com', subject: 'Role', message: 'We would like to talk.' });
  assert.equal(r.status, 200);
  const inbox = await req('GET', '/api/admin/messages');
  assert.ok(inbox.body.some((m) => m.email === 'r@company.com' && m.status === 'new'));
});

test('meeting booking works and prevents double booking', async () => {
  // Open every day, all day, no notice, so the test is time-independent.
  const all = { start: '00:00', end: '23:59' };
  await req('PUT', '/api/admin/availability', { enabled: true, slotMinutes: 30, bufferMinutes: 0, minNoticeHours: 0, maxDaysAhead: 10, days: { mon: [all], tue: [all], wed: [all], thu: [all], fri: [all], sat: [all], sun: [all] } });
  const days = await req('GET', '/api/meetings/days');
  assert.ok(days.body.days.length > 0);
  const date = days.body.days[1]?.date || days.body.days[0].date;
  const slots = await req('GET', `/api/meetings/slots?date=${date}`);
  const start = slots.body.slots[0];
  const book = { name: 'Guest', email: 'guest@x.com', topic: 'Intro', start, timezone: 'Europe/London' };
  assert.equal((await req('POST', '/api/meetings/book', book)).status, 200);
  assert.equal((await req('POST', '/api/meetings/book', book)).status, 409);
  const after = await req('GET', `/api/meetings/slots?date=${date}`);
  assert.ok(!after.body.slots.includes(start));
});

test('Mike answers (offline mode) and suggests booking', async () => {
  const r = await req('POST', '/api/chat', { sessionId: 's1', messages: [{ role: 'user', content: 'Can I schedule a call?' }] });
  assert.equal(r.status, 200);
  assert.ok(r.body.reply.length > 0);
  assert.deepEqual(r.body.actions, ['book']);
  assert.ok(!r.body.reply.includes('[[action'));
});

test('planner tasks CRUD', async () => {
  const t = await req('POST', '/api/admin/tasks', { title: 'Apply to jobs', date: '2030-01-01', time: '09:00', priority: 'high' });
  assert.equal(t.status, 201);
  const done = await req('PUT', `/api/admin/tasks/${t.body.id}`, { done: true });
  assert.equal(done.body.done, true);
  const agenda = await req('GET', '/api/admin/agenda?date=2030-01-01');
  assert.equal(agenda.body.tasks.length, 1);
});

test('uploads reject files whose content does not match their type', async () => {
  const fd = new FormData();
  fd.append('file', new Blob(['<script>alert(1)</script>'], { type: 'image/png' }), 'x.png');
  const res = await fetch(`${base}/api/admin/upload`, { method: 'POST', headers: { Cookie: cookie }, body: fd });
  assert.equal(res.status, 400);
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001ff0a2db40000000049454e44ae426082', 'hex');
  const fd2 = new FormData();
  fd2.append('file', new Blob([png], { type: 'image/png' }), 'dot.png');
  const ok = await fetch(`${base}/api/admin/upload`, { method: 'POST', headers: { Cookie: cookie }, body: fd2 });
  assert.equal(ok.status, 201);
  const { url } = await ok.json();
  assert.equal((await fetch(base + url)).status, 200);
});

test('changing the password signs out old sessions', async () => {
  const old = cookie;
  const r = await req('POST', '/api/auth/credentials', { currentPassword: 'Sup3rSecretPass', newPassword: 'An0therGoodPass' });
  assert.equal(r.status, 200);
  const res = await fetch(`${base}/api/admin/overview`, { headers: { Cookie: old } });
  assert.equal(res.status, 401);
});

test('publish snapshot rewrites uploaded files for GitHub Pages', async () => {
  const publisher = require('../server/services/publish');
  const login = await req('POST', '/api/auth/login', { email: 'admin@test.dev', password: 'An0therGoodPass' });
  cookie = login.headers.get('set-cookie').split(';')[0];
  await req('PUT', '/api/admin/profile', { avatar: '/uploads/123-abc.png', resumeUrl: '/uploads/9-cv.pdf' });
  const { snapshot, assets } = publisher.buildSnapshot();
  assert.equal(snapshot.profile.avatar, 'assets/uploads/123-abc.png');
  assert.equal(snapshot.profile.resumeUrl, 'assets/uploads/9-cv.pdf');
  assert.deepEqual(assets.sort(), ['123-abc.png', '9-cv.pdf']);
  assert.equal(snapshot.meetingsEnabled, false);
  assert.match(snapshot.contactEndpoint, /^https:\/\/formsubmit\.co\/ajax\//);
  assert.equal(snapshot.profile.passwordHash, undefined);
  const { missing } = await publisher.collectFiles();
  assert.deepEqual(missing.sort(), ['123-abc.png', '9-cv.pdf']);
});

test('publish status endpoint is admin-only', async () => {
  const anon = await fetch(`${base}/api/admin/publish`);
  assert.equal(anon.status, 401);
});

test('integration keys are saved, applied and never returned in full', async () => {
  const config = require('../server/config');
  const r = await req('PUT', '/api/admin/integrations', { ownerEmail: 'me@test.dev', smtpUser: 'me@gmail.com', smtpPass: 'abcd efgh ijkl mnop', smtpHost: 'smtp.gmail.com', smtpPort: 465, smtpSecure: true, twilioFrom: '+1 555 000 1234' });
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.smtpPass, { set: true, hint: '••••mnop' });
  assert.equal(r.body.twilioFrom, '+15550001234');
  assert.equal(config.smtp.pass, 'abcd efgh ijkl mnop');
  assert.equal(config.ownerEmail, 'me@test.dev');
  const again = await req('PUT', '/api/admin/integrations', { smtpPass: '', smtpUser: 'me@gmail.com' });
  assert.equal(again.body.smtpPass.set, true, 'empty secret keeps the saved one');
  assert.ok(!JSON.stringify((await req('GET', '/api/admin/integrations')).body).includes('efgh'));
  assert.equal((await req('PUT', '/api/admin/integrations', { ownerPhone: '12345' })).status, 400);
  assert.equal((await fetch(`${base}/api/admin/integrations`)).status, 401);
});

test('replies are sent through Brevo when configured (works where SMTP is blocked)', async () => {
  const http = require('http');
  const received = [];
  const mock = http.createServer((rq, rs) => {
    let b = ''; rq.on('data', (c) => (b += c)); rq.on('end', () => {
      received.push({ key: rq.headers['api-key'], body: JSON.parse(b) });
      rs.writeHead(201, { 'Content-Type': 'application/json' }); rs.end('{"messageId":"<x@brevo>"}');
    });
  });
  await new Promise((r) => mock.listen(0, r));
  process.env.BREVO_API_URL = `http://127.0.0.1:${mock.address().port}/v3/smtp/email`;
  try {
    // No email set up → clear message
    const msgs = (await req('GET', '/api/admin/messages')).body;
    const m = msgs.find((x) => x.email === 'r@company.com');
    await req('PUT', '/api/admin/integrations', { smtpUser: '', smtpPass: '', clear: { smtpPass: true } });
    const none = await req('POST', `/api/admin/messages/${m.id}/reply`, { body: 'Thanks!' });
    assert.equal(none.status, 400);
    assert.match(none.body.error, /Brevo/);

    const saved = await req('PUT', '/api/admin/integrations', { brevoKey: 'xkeysib-test-1234', brevoSenderEmail: 'me@gmail.com', brevoSenderName: 'Goutham' });
    assert.equal(saved.body.emailProvider, 'brevo');
    assert.deepEqual(saved.body.brevoKey, { set: true, hint: '••••1234' });
    const ok = await req('POST', `/api/admin/messages/${m.id}/reply`, { body: 'Thanks for reaching out!' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.status, 'replied');
    const sent = received.at(-1);
    assert.equal(sent.key, 'xkeysib-test-1234');
    assert.deepEqual(sent.body.sender, { email: 'me@gmail.com', name: 'Goutham' });
    assert.deepEqual(sent.body.to, [{ email: 'r@company.com' }]);
    assert.match(sent.body.subject, /^Re: /);
    assert.match(sent.body.htmlContent, /Thanks for reaching out!/);

    // Meeting confirmation carries the .ics invite as a base64 attachment
    const mail = require('../server/services/mailer');
    await mail.send({ to: 'g@x.com', subject: 'Invite', html: '<p>x</p>', attachments: [{ filename: 'invite.ics', content: 'BEGIN:VCALENDAR' }] });
    assert.deepEqual(received.at(-1).body.attachment, [{ name: 'invite.ics', content: Buffer.from('BEGIN:VCALENDAR').toString('base64') }]);
  } finally {
    delete process.env.BREVO_API_URL;
    mock.close();
  }
});

test('forgot password: code by email/phone, reset, and safety limits', async () => {
  const mailer = require('../server/services/mailer');
  const config = require('../server/config');
  const sms = require('../server/services/sms');
  const sent = [];
  const realSend = mailer.send, realSms = sms.notifyOwner;
  mailer.send = async (m) => { sent.push(m); return { ok: true }; };
  sms.notifyOwner = async (text) => { sent.push({ sms: text }); return { ok: true }; };
  config.ownerPhone = '+19285550123';
  const codeFrom = () => sent.filter((m) => m.subject).at(-1).subject.match(/(\d{6})/)[1];
  let skew = 0; // simulated time passing, so the 30-second resend cooldown is satisfied
  const wait30s = () => { skew += 31000; const now = Date.now; Date.now = () => now() + skew; return () => { Date.now = now; }; };
  try {
    // Unknown identifier: same generic answer, nothing sent
    const unknown = await req('POST', '/api/auth/forgot', { identifier: 'stranger@evil.com' });
    assert.equal(unknown.status, 200);
    assert.equal(unknown.body.sentTo, undefined);
    assert.equal(sent.length, 0);

    // By phone number (forgot the email): code goes to email AND phone, and includes the login email
    const byPhone = await req('POST', '/api/auth/forgot', { identifier: '(928) 555-0123' });
    assert.equal(byPhone.status, 200);
    assert.ok(byPhone.body.sentTo.some((x) => x.includes('@')) && byPhone.body.sentTo.some((x) => x.endsWith('0123')));
    const emailMsg = sent.find((m) => m.subject);
    assert.match(emailMsg.html, /admin@test\.dev/);
    assert.match(sent.find((m) => m.sms).sms, /Login email: admin@test\.dev/);
    const code = codeFrom();

    // Weak password and wrong code are rejected
    assert.equal((await req('POST', '/api/auth/reset', { code, newPassword: 'short' })).status, 400);
    const wrong = await req('POST', '/api/auth/reset', { code: code === '000000' ? '111111' : '000000', newPassword: 'BrandNewPass99' });
    assert.match(wrong.body.error, /Wrong code/);

    // Correct code resets the password, signs in, and cannot be reused
    const ok = await req('POST', '/api/auth/reset', { code, newPassword: 'BrandNewPass99' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.email, 'admin@test.dev');
    cookie = ok.headers.get('set-cookie').split(';')[0];
    assert.equal((await req('GET', '/api/admin/overview')).status, 200);
    assert.match((await req('POST', '/api/auth/reset', { code, newPassword: 'BrandNewPass99' })).body.error, /expired|already used/);
    assert.equal((await req('POST', '/api/auth/login', { email: 'admin@test.dev', password: 'BrandNewPass99' })).status, 200);

    // Five wrong guesses lock the code
    let restore = wait30s();
    await req('POST', '/api/auth/forgot', { identifier: 'admin@test.dev' });
    restore();
    const good = codeFrom();
    const bad = good === '999999' ? '888888' : '999999';
    for (let i = 0; i < 5; i++) await req('POST', '/api/auth/reset', { code: bad, newPassword: 'BrandNewPass99' });
    assert.match((await req('POST', '/api/auth/reset', { code: good, newPassword: 'BrandNewPass99' })).body.error, /Too many wrong codes/);

    // Codes expire after 10 minutes
    restore = wait30s();
    await req('POST', '/api/auth/forgot', { identifier: 'admin@test.dev' });
    restore();
    const late = codeFrom();
    const now = Date.now; Date.now = () => now() + skew + 15 * 60 * 1000;
    try { assert.match((await req('POST', '/api/auth/reset', { code: late, newPassword: 'BrandNewPass99' })).body.error, /expired/); } finally { Date.now = now; }

    // Nothing configured → clear message with the backup option
    mailer.send = async () => ({ ok: false, skipped: true });
    sms.notifyOwner = async () => ({ ok: false, skipped: true });
    restore = wait30s();
    const none = await req('POST', '/api/auth/forgot', { identifier: 'admin@test.dev' });
    restore();
    assert.equal(none.status, 503);
    assert.match(none.body.error, /ADMIN_RESET_PASSWORD/);
  } finally {
    mailer.send = realSend; sms.notifyOwner = realSms;
  }
});

test('backup reset: ADMIN_RESET_PASSWORD on startup resets the password', async () => {
  const auth = require('../server/middleware/auth');
  process.env.ADMIN_RESET_PASSWORD = 'RecoveredPass2026';
  try { auth.ensureAdmin(); } finally { delete process.env.ADMIN_RESET_PASSWORD; }
  assert.equal((await req('POST', '/api/auth/login', { email: 'admin@test.dev', password: 'RecoveredPass2026' })).status, 200);
});
