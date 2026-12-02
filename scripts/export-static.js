'use strict';
/**
 * Writes public/data/portfolio.json: a snapshot of the website content used when the
 * site is hosted without a server (GitHub Pages).
 *
 *   npm run export-static               → snapshot of the content in server/seed.js
 *   npm run export-static -- --live     → snapshot of your current content (data/ folder,
 *                                         i.e. what you edited in the admin portal)
 *
 * Images uploaded in the admin portal live in uploads/ and are not on GitHub Pages;
 * put images you want on the static site in public/assets/ and reference them as
 * "assets/your-file.jpg".
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

const live = process.argv.includes('--live');
if (!live) process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'portfolio-export-'));

const models = require('../server/models');
const { seedIfEmpty } = require('../server/seed');
if (!live) seedIfEmpty();

const snapshot = models.publicPortfolio();
const strip = (r) => { const { createdAt, updatedAt, ...rest } = r; return rest; }; // eslint-disable-line no-unused-vars
for (const k of Object.keys(models.CONTENT_SECTIONS)) snapshot[k] = snapshot[k].map(strip);
delete snapshot.profile.updatedAt;
snapshot.meetingsEnabled = false;
snapshot.settings.showSections = { ...snapshot.settings.showSections, meetings: false };
snapshot.settings.mike = {
  enabled: true,
  greeting: `Hi! I'm Mike 👋 Ask me anything about ${snapshot.profile.name.split(' ')[0]}'s experience, skills, education, certifications or projects.`,
};
// Contact form on static hosting → FormSubmit (free form-to-email). The first message
// triggers a one-time confirmation email to this address.
snapshot.contactEndpoint = process.env.STATIC_CONTACT_ENDPOINT || (snapshot.profile.email ? `https://formsubmit.co/ajax/${snapshot.profile.email}` : '');
snapshot.generatedAt = new Date().toISOString().slice(0, 10);

const out = path.join(__dirname, '..', 'public', 'data', 'portfolio.json');
fs.writeFileSync(out, JSON.stringify(snapshot, null, 2) + '\n');
console.log(`[export-static] wrote ${path.relative(process.cwd(), out)} (${live ? 'live data' : 'seed content'})`);
