'use strict';
// MongoDB storage mode, tested against a small in-memory stand-in that implements
// the few driver calls the app uses (find/findOne/updateOne/deleteOne).
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-mongo-'));
Object.assign(process.env, {
  DATA_DIR: path.join(tmp, 'data'), UPLOAD_DIR: path.join(tmp, 'uploads'),
  ADMIN_EMAIL: 'admin@test.dev', ADMIN_PASSWORD: 'Sup3rSecretPass', JWT_SECRET: 'x'.repeat(40),
  ANTHROPIC_API_KEY: '', ANTHROPIC_AUTH_TOKEN: '', GITHUB_TOKEN: '', SMTP_HOST: '', TWILIO_ACCOUNT_SID: '', TIMEZONE: 'UTC',
});

function fakeMongo() {
  const stores = new Map();
  const clone = (v) => (Buffer.isBuffer(v) ? Buffer.from(v) : v instanceof Date ? new Date(v) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, clone(x)])) : v);
  return {
    stores,
    collection(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name);
      return {
        find: (q, opts = {}) => ({ toArray: async () => [...m.values()].map((d) => { const c = clone(d); for (const k of Object.keys(opts.projection || {})) delete c[k]; return c; }) }),
        findOne: async (q) => (m.has(q._id) ? clone(m.get(q._id)) : null),
        updateOne: async (q, u, o) => { await new Promise((r) => setTimeout(r, 2)); if (!m.has(q._id) && !o?.upsert) return { matchedCount: 0 }; m.set(q._id, { ...(m.get(q._id) || { _id: q._id }), ...clone(u.$set) }); return { matchedCount: 1 }; },
        deleteOne: async (q) => ({ deletedCount: m.delete(q._id) ? 1 : 0 }),
      };
    },
  };
}

const mdb = fakeMongo();
// Pretend a previous run already stored some content.
mdb.collection('kv').updateOne({ _id: 'profile' }, { $set: { json: JSON.stringify({ name: 'Stored Name', title: 'Data Engineer' }) } }, { upsert: true });

const db = require('../server/db');
const files = require('../server/storage/files');
let server, base, cookie = '';

before(async () => {
  await new Promise((r) => setTimeout(r, 10));
  await db.init(mdb);
  files.use(mdb);
  require('../server/middleware/auth').ensureAdmin();
  require('../server/seed').seedIfEmpty();
  const { app } = require('../server/index');
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
  const login = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'admin@test.dev', password: 'Sup3rSecretPass' }) });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
after(() => { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); });

test('content stored in MongoDB is loaded at startup (no reseed over it)', async () => {
  assert.equal(db.mode(), 'mongodb');
  const p = await (await fetch(`${base}/api/portfolio`)).json();
  assert.equal(p.profile.name, 'Stored Name');
});

test('messages and admin account are written through to MongoDB', async () => {
  const r = await fetch(`${base}/api/contact`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Client', email: 'c@x.com', message: 'Hello from a client' }) });
  assert.equal(r.status, 200);
  await db.flush();
  const kv = mdb.stores.get('kv');
  assert.ok(JSON.parse(kv.get('messages').json).some((m) => m.email === 'c@x.com'));
  assert.ok(JSON.parse(kv.get('admin').json).passwordHash, 'admin account persisted');
  assert.ok(!fs.existsSync(path.join(process.env.DATA_DIR, 'messages.json')), 'nothing written to local disk');
});

test('uploads are stored in and served from MongoDB', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6300010000050001ff0a2db40000000049454e44ae426082', 'hex');
  const fd = new FormData();
  fd.append('file', new Blob([png], { type: 'image/png' }), 'me.png');
  const up = await fetch(`${base}/api/admin/upload`, { method: 'POST', headers: { Cookie: cookie }, body: fd });
  assert.equal(up.status, 201);
  const { url } = await up.json();
  const name = url.split('/').pop();
  assert.ok(mdb.stores.get('files').has(name));
  const img = await fetch(base + url);
  assert.equal(img.status, 200);
  assert.equal(img.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await img.arrayBuffer()), png);
  const list = await (await fetch(`${base}/api/admin/uploads`, { headers: { Cookie: cookie } })).json();
  assert.equal(list[0].url, url);
  assert.equal((await fetch(`${base}/api/admin/uploads/${name}`, { method: 'DELETE', headers: { Cookie: cookie } })).status, 200);
  assert.equal((await fetch(base + url)).status, 404);
});

test('rapid edits to one record are saved in order (last write wins)', async () => {
  for (let i = 1; i <= 5; i++) {
    await fetch(`${base}/api/admin/profile`, { method: 'PUT', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify({ tagline: `v${i}` }) });
  }
  await db.flush();
  assert.equal(JSON.parse(mdb.stores.get('kv').get('profile').json).tagline, 'v5');
});

test('a brand-new empty database gets the starting content', async () => {
  const fresh = fakeMongo();
  await db.init(fresh);
  require('../server/models').profile.get(); // reading must not count as "saved"
  assert.equal(db.has('profile'), false);
  assert.equal(require('../server/seed').seedIfEmpty(), true);
  await db.flush();
  assert.equal(JSON.parse(fresh.stores.get('kv').get('profile').json).name, 'Goutham Gudipudi');
});
