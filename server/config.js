'use strict';
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const bool = (v, d = false) => (v === undefined || v === '' ? d : /^(1|true|yes|on)$/i.test(v));

const ROOT = path.join(__dirname, '..');

const config = {
  env: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT) || 3000,
  // Render sets RENDER_EXTERNAL_URL automatically.
  siteUrl: (process.env.SITE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, ''),
  // Optional MongoDB (e.g. free MongoDB Atlas). When set, all data and uploads are
  // stored there instead of the local data/ and uploads/ folders.
  mongoUri: process.env.MONGODB_URI || '',

  // Admin portal lives on its own path. Change ADMIN_PATH to something private
  // (e.g. /studio-8f3k) so visitors never stumble onto it.
  adminPath: '/' + (process.env.ADMIN_PATH || 'admin').replace(/^\/+|\/+$/g, ''),
  adminEmail: (process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase(),
  adminPassword: process.env.ADMIN_PASSWORD || 'ChangeMe!2026',
  jwtSecret: process.env.JWT_SECRET || 'dev-only-secret-change-me',
  sessionHours: Number(process.env.SESSION_HOURS) || 12,

  paths: {
    root: ROOT,
    data: process.env.DATA_DIR || path.join(ROOT, 'data'),
    uploads: process.env.UPLOAD_DIR || path.join(ROOT, 'uploads'),
    public: path.join(ROOT, 'public'),
    admin: path.join(ROOT, 'admin'),
  },

  // Where contact-form messages and meeting requests are delivered.
  ownerEmail: process.env.OWNER_EMAIL || '',
  ownerPhone: process.env.OWNER_PHONE || '',
  timezone: process.env.TIMEZONE || 'America/Phoenix',

  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: bool(process.env.SMTP_SECURE, false),
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || process.env.SMTP_USER || '',
  },

  // Email over HTTPS through Brevo (free: 300/day). Needed on hosts that block
  // SMTP ports, such as Render's free plan. Takes priority over SMTP when set.
  brevo: {
    key: process.env.BREVO_API_KEY || '',
    senderEmail: process.env.BREVO_SENDER_EMAIL || '',
    senderName: process.env.BREVO_SENDER_NAME || '',
  },

  twilio: {
    sid: process.env.TWILIO_ACCOUNT_SID || '',
    token: process.env.TWILIO_AUTH_TOKEN || '',
    from: process.env.TWILIO_FROM || '',
    // Set TWILIO_WHATSAPP=true to send WhatsApp messages instead of SMS.
    whatsapp: bool(process.env.TWILIO_WHATSAPP, false),
  },

  // "Publish to GitHub Pages" (admin portal). Token: fine-grained PAT with
  // Contents: Read and write on this one repository.
  github: {
    token: process.env.GITHUB_TOKEN || '',
    repo: process.env.GITHUB_REPO || 'GudipudiGoutham/Goutham_gudipudi',
    branch: process.env.GITHUB_BRANCH || 'main',
    pagesUrl: process.env.GITHUB_PAGES_URL || 'https://gudipudigoutham.github.io/Goutham_gudipudi/',
  },

  ai: {
    model: process.env.MIKE_MODEL || 'claude-opus-5-5',
    key: process.env.ANTHROPIC_API_KEY || '',
    get enabled() { return Boolean(this.key || process.env.ANTHROPIC_AUTH_TOKEN); },
  },
};

config.isProd = config.env === 'production';

if (config.isProd) {
  const problems = [];
  if (config.jwtSecret === 'dev-only-secret-change-me' || config.jwtSecret.length < 32) problems.push('JWT_SECRET (min 32 chars)');
  if (config.adminPassword === 'ChangeMe!2026') problems.push('ADMIN_PASSWORD');
  if (problems.length) {
    console.error(`[config] Refusing to start in production. Set: ${problems.join(', ')}`);
    process.exit(1);
  }
}

module.exports = config;
