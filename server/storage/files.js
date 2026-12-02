'use strict';
/**
 * Uploaded files (images, resume). Stored on disk by default, or inside MongoDB
 * when the app runs on a host whose disk is wiped on restart (e.g. Render free).
 */
const fs = require('fs');
const path = require('path');
const config = require('../config');

let mongo = null; // MongoDB collection when enabled

const safeName = (n) => path.basename(String(n || ''));

function use(db) {
  mongo = db.collection('files');
}

async function save(name, buffer, type) {
  name = safeName(name);
  if (mongo) {
    await mongo.updateOne({ _id: name }, { $set: { type, size: buffer.length, createdAt: new Date(), data: buffer } }, { upsert: true });
    return;
  }
  fs.mkdirSync(config.paths.uploads, { recursive: true });
  fs.writeFileSync(path.join(config.paths.uploads, name), buffer);
}

async function read(name) {
  name = safeName(name);
  if (mongo) {
    const doc = await mongo.findOne({ _id: name });
    if (!doc) return null;
    const raw = doc.data;
    const buffer = Buffer.isBuffer(raw) ? raw : Buffer.from(raw.buffer ?? raw);
    return { buffer, type: doc.type };
  }
  const p = path.join(config.paths.uploads, name);
  if (!fs.existsSync(p)) return null;
  return { buffer: fs.readFileSync(p), type: null };
}

async function list() {
  if (mongo) {
    const docs = await mongo.find({}, { projection: { data: 0 } }).toArray();
    return docs.map((d) => ({ name: d._id, size: d.size, createdAt: new Date(d.createdAt) })).sort((a, b) => b.createdAt - a.createdAt);
  }
  if (!fs.existsSync(config.paths.uploads)) return [];
  return fs.readdirSync(config.paths.uploads).filter((f) => !f.startsWith('.')).map((f) => {
    const st = fs.statSync(path.join(config.paths.uploads, f));
    return { name: f, size: st.size, createdAt: st.mtime };
  }).sort((a, b) => b.createdAt - a.createdAt);
}

async function remove(name) {
  name = safeName(name);
  if (mongo) return (await mongo.deleteOne({ _id: name })).deletedCount > 0;
  const p = path.join(config.paths.uploads, name);
  if (!fs.existsSync(p)) return false;
  fs.unlinkSync(p);
  return true;
}

module.exports = { use, save, read, list, remove, mode: () => (mongo ? 'mongodb' : 'disk') };
