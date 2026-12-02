'use strict';
/**
 * Tiny JSON document store with an in-memory cache.
 * - Default: each collection is a JSON file in DATA_DIR (atomic temp-file + rename).
 * - With MongoDB (init(db) at startup): everything is loaded into memory once and
 *   every change is written through to the `kv` collection, in order, per name.
 *   Used on hosts whose disk is wiped on restart (e.g. Render's free plan).
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

fs.mkdirSync(config.paths.data, { recursive: true });

const cache = new Map();
const listeners = new Set();
let kv = null; // MongoDB collection when enabled
const writeChains = new Map(); // name → promise, keeps writes for one name in order
let writeErrors = 0;
const stored = new Set(); // names that exist in MongoDB

function file(name) {
  if (!/^[a-z_]+$/.test(name)) throw new Error('bad collection name');
  return path.join(config.paths.data, `${name}.json`);
}

function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let value = fallback;
  if (kv) { cache.set(name, value); return value; } // everything was preloaded in init()
  try {
    value = JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  cache.set(name, value);
  return value;
}

function persistRemote(name, value) {
  const json = JSON.stringify(value);
  const prev = writeChains.get(name) || Promise.resolve();
  const next = prev
    .then(() => kv.updateOne({ _id: name }, { $set: { json, updatedAt: new Date() } }, { upsert: true }))
    .catch((err) => { writeErrors++; console.error(`[db] MongoDB write failed for "${name}":`, err.message); });
  writeChains.set(name, next);
}

function save(name, value) {
  cache.set(name, value);
  stored.add(name);
  if (kv) {
    persistRemote(name, value);
  } else {
    const target = file(name);
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, target);
  }
  for (const fn of listeners) {
    try { fn(name); } catch { /* listener errors never break writes */ }
  }
}

const now = () => new Date().toISOString();
const id = () => crypto.randomUUID();

/** Single JSON object (e.g. profile, settings). */
function doc(name, defaults = {}) {
  return {
    get: () => ({ ...defaults, ...load(name, {}) }),
    set(patch) {
      const next = { ...defaults, ...load(name, {}), ...patch, updatedAt: now() };
      save(name, next);
      return next;
    },
  };
}

/** Array of records with id/createdAt/updatedAt. */
function collection(name) {
  const all = () => load(name, []);
  return {
    name,
    all: () => [...all()],
    find: (pred) => all().filter(pred),
    get: (rid) => all().find((r) => r.id === rid) || null,
    insert(data) {
      const rec = { ...data, id: id(), createdAt: now(), updatedAt: now() };
      save(name, [...all(), rec]);
      return rec;
    },
    update(rid, patch) {
      let out = null;
      const next = all().map((r) => {
        if (r.id !== rid) return r;
        out = { ...r, ...patch, id: r.id, createdAt: r.createdAt, updatedAt: now() };
        return out;
      });
      if (out) save(name, next);
      return out;
    },
    remove(rid) {
      const list = all();
      const next = list.filter((r) => r.id !== rid);
      if (next.length === list.length) return false;
      save(name, next);
      return true;
    },
    replaceAll(list) { save(name, list); },
  };
}

/** Switch to MongoDB: preload every stored document into memory. */
async function init(mongoDb) {
  const coll = mongoDb.collection('kv');
  const docs = await coll.find({}).toArray();
  cache.clear();
  stored.clear();
  for (const d of docs) {
    try { cache.set(d._id, JSON.parse(d.json)); stored.add(d._id); } catch { console.error(`[db] could not parse stored "${d._id}"`); }
  }
  kv = coll;
  return docs.length;
}

/** Wait until every pending MongoDB write has finished (used on shutdown). */
async function flush() {
  await Promise.all([...writeChains.values()]);
}

/** True when something has been stored under this name. */
const has = (name) => (kv ? stored.has(name) : fs.existsSync(file(name)));

module.exports = {
  init,
  has,
  flush,
  mode: () => (kv ? 'mongodb' : 'files'),
  stats: () => ({ writeErrors }),
  doc,
  collection,
  onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  _resetCache: () => cache.clear(),
};
