'use strict';
/**
 * "Publish to GitHub Pages": turns the live content into the static snapshot the
 * public site reads when there is no server (public/data/portfolio.json), copies any
 * uploaded images / resume it references into public/assets/uploads/, and commits
 * those files to GitHub in a single commit through the GitHub REST API.
 * Without GITHUB_TOKEN the files are written into the local checkout instead.
 */
const fs = require('fs');
const path = require('path');
const config = require('../config');
const models = require('../models');
const db = require('../db');
const uploads = require('../storage/files');

const DATA_FILE = 'public/data/portfolio.json';
const ASSET_DIR = 'public/assets/uploads';
const state = db.doc('publish', { lastPublishedAt: null, lastCommitUrl: '', lastError: '' });

/** Snapshot of public content. Uploaded-file URLs (/uploads/x) become assets/uploads/x. */
function buildSnapshot() {
  const snap = JSON.parse(JSON.stringify(models.publicPortfolio()));
  const assets = new Set();
  const rewrite = (v) => {
    if (typeof v === 'string' && /^\/uploads\/[\w.-]+$/.test(v)) {
      const name = path.basename(v);
      assets.add(name);
      return `assets/uploads/${name}`;
    }
    if (Array.isArray(v)) return v.map(rewrite);
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, rewrite(x)]));
    return v;
  };
  const out = rewrite(snap);
  for (const k of Object.keys(models.CONTENT_SECTIONS)) out[k] = out[k].map(({ createdAt, updatedAt, ...r }) => r); // eslint-disable-line no-unused-vars
  delete out.profile.updatedAt;
  out.meetingsEnabled = false;
  out.settings.showSections = { ...out.settings.showSections, meetings: false };
  out.settings.mike = {
    enabled: out.settings.mike?.enabled !== false,
    greeting: `Hi! I'm Mike 👋 Ask me anything about ${String(out.profile.name || '').split(' ')[0]}'s experience, skills, education, certifications or projects.`,
  };
  out.contactEndpoint = process.env.STATIC_CONTACT_ENDPOINT || (out.profile.email ? `https://formsubmit.co/ajax/${out.profile.email}` : '');
  out.generatedAt = new Date().toISOString().slice(0, 10);
  return { snapshot: out, assets: [...assets] };
}

/** Files to publish: [{ path, buffer }]. Missing uploads are skipped and reported. */
async function collectFiles() {
  const { snapshot, assets } = buildSnapshot();
  const files = [{ path: DATA_FILE, buffer: Buffer.from(JSON.stringify(snapshot, null, 2) + '\n') }];
  const missing = [];
  for (const name of assets) {
    const f = await uploads.read(name);
    if (f) files.push({ path: `${ASSET_DIR}/${name}`, buffer: f.buffer });
    else missing.push(name);
  }
  return { files, missing };
}

function writeLocal(files) {
  for (const f of files) {
    const dest = path.join(config.paths.root, f.path);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, f.buffer);
  }
}

const fetchGitHub = (...args) => fetch(...args);

async function gh(method, url, body) {
  const res = await fetchGitHub(`${process.env.GITHUB_API_URL || 'https://api.github.com'}/repos/${config.github.repo}${url}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.github.token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'portfolio-publisher',
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body ? JSON.stringify(body) : undefined,
  }).catch((err) => { throw new Error(`Could not reach GitHub (${err.cause?.code || err.message}). Check your internet connection.`); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const hint = res.status === 401 ? ' (token invalid or expired)' : res.status === 403 || res.status === 404 ? ' (check the token has Contents: Read and write on this repository)' : '';
    throw new Error(`GitHub ${res.status}: ${data.message || 'request failed'}${hint}`);
  }
  return data;
}

/** One commit containing all files, via the Git Data API. */
async function commitToGitHub(files, message) {
  const branch = config.github.branch;
  const ref = await gh('GET', `/git/ref/heads/${encodeURIComponent(branch)}`);
  const parent = await gh('GET', `/git/commits/${ref.object.sha}`);
  const tree = [];
  for (const f of files) {
    const blob = await gh('POST', '/git/blobs', { content: f.buffer.toString('base64'), encoding: 'base64' });
    tree.push({ path: f.path, mode: '100644', type: 'blob', sha: blob.sha });
  }
  const newTree = await gh('POST', '/git/trees', { base_tree: parent.tree.sha, tree });
  if (newTree.sha === parent.tree.sha) return { changed: false, url: parent.html_url };
  const commit = await gh('POST', '/git/commits', { message, tree: newTree.sha, parents: [ref.object.sha] });
  await gh('PATCH', `/git/refs/heads/${encodeURIComponent(branch)}`, { sha: commit.sha });
  return { changed: true, url: commit.html_url };
}

function status() {
  const s = state.get();
  return {
    configured: Boolean(config.github.token && config.github.repo),
    repo: config.github.repo,
    branch: config.github.branch,
    pagesUrl: config.github.pagesUrl,
    lastPublishedAt: s.lastPublishedAt,
    lastCommitUrl: s.lastCommitUrl,
    lastError: s.lastError,
  };
}

async function publish() {
  const { files, missing } = await collectFiles();
  const bytes = files.reduce((n, f) => n + f.buffer.length, 0);
  if (bytes > 50 * 1024 * 1024) throw Object.assign(new Error('Too much to publish at once (over 50 MB of images). Remove unused uploads.'), { status: 400 });
  if (!config.github.token) {
    writeLocal(files);
    return { mode: 'local', files: files.map((f) => f.path), missing };
  }
  try {
    const r = await commitToGitHub(files, `Publish portfolio content from admin portal (${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC)`);
    state.set({ lastPublishedAt: new Date().toISOString(), lastCommitUrl: r.url, lastError: '' });
    return { mode: 'github', changed: r.changed, commitUrl: r.url, pagesUrl: config.github.pagesUrl, files: files.map((f) => f.path), missing };
  } catch (err) {
    state.set({ lastError: err.message });
    throw Object.assign(err, { status: 424 });
  }
}

module.exports = { buildSnapshot, collectFiles, publish, status, writeLocal };
