'use strict';
/**
 * Tiny JSON document store. Each collection is a file in DATA_DIR.
 * Writes are atomic (write temp file + rename) and serialised per collection,
 * so the app needs no external database to run.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const config = require('./config');

fs.mkdirSync(config.paths.data, { recursive: true });

const cache = new Map();
const listeners = new Set();

function file(name) {
  if (!/^[a-z_]+$/.test(name)) throw new Error('bad collection name');
  return path.join(config.paths.data, `${name}.json`);
}

function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let value = fallback;
  try {
    value = JSON.parse(fs.readFileSync(file(name), 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') throw err;
  }
  cache.set(name, value);
  return value;
}

function save(name, value) {
  cache.set(name, value);
  const target = file(name);
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, target);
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

module.exports = {
  doc,
  collection,
  onChange: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
  _resetCache: () => cache.clear(),
};
