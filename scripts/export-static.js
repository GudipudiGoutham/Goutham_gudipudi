'use strict';
/**
 * Writes public/data/portfolio.json: a snapshot of the website content used when the
 * site is hosted without a server (GitHub Pages).
 *
 *   npm run export-static               → snapshot of the content in server/seed.js
 *   npm run export-static -- --live     → snapshot of your current content (data/ folder,
 *                                         i.e. what you edited in the admin portal)
 *
 * Images and the resume uploaded in the admin portal are copied to
 * public/assets/uploads/ so they work on GitHub Pages too.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const live = process.argv.includes('--live');
if (!live) process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-export-'));

const { seedIfEmpty } = require('../server/seed');
const publisher = require('../server/services/publish');
if (!live) seedIfEmpty();

publisher.collectFiles().then(({ files, missing }) => {
  publisher.writeLocal(files);
  console.log(`[export-static] wrote ${files.map((f) => f.path).join(', ')} (${live ? 'live data' : 'seed content'})`);
  if (missing.length) console.warn(`[export-static] missing uploads (skipped): ${missing.join(', ')}`);
});
