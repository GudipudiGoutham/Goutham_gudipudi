'use strict';
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieParser = require('cookie-parser');
const path = require('path');
const fs = require('fs');
const config = require('./config');
const auth = require('./middleware/auth');
const { seedIfEmpty } = require('./seed');
const db = require('./db');
const mongo = require('./storage/mongo');

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
      imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
      connectSrc: ["'self'"],
      frameAncestors: ["'none'"],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: config.isProd ? [] : null,
    },
  },
  crossOriginEmbedderPolicy: false,
}));
app.use(compression({ filter: (req, res) => !req.path.startsWith('/api/events') && compression.filter(req, res) }));
app.use(cookieParser());
app.use(express.json({ limit: '5mb' }));

// ---------- API
app.use('/api', require('./routes/public'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/admin', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, require('./routes/admin'));
app.get('/api/health', (req, res) => {
  const mailer = require('./services/mailer');
  const sms = require('./services/sms');
  // Only says WHICH services are connected — never any keys.
  res.json({ ok: true, uptime: Math.round(process.uptime()), storage: db.mode(), email: mailer.provider(), sms: sms.configured() ? 'twilio' : 'none', version: (process.env.RENDER_GIT_COMMIT || '').slice(0, 7) || undefined });
});
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// ---------- Uploaded media (images, resume)
const files = require('./storage/files');
const UPLOAD_TYPES = { '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.gif': 'image/gif', '.avif': 'image/avif', '.pdf': 'application/pdf' };
app.get('/uploads/:name', async (req, res, next) => {
  try {
    const f = await files.read(req.params.name);
    if (!f) return res.status(404).send('Not found');
    res.set({
      'Content-Type': f.type || UPLOAD_TYPES[path.extname(req.params.name).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'public, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
    });
    res.send(f.buffer);
  } catch (err) { next(err); }
});

// ---------- Admin portal: separate folder, separate path, never indexed, login-gated.
const adminRouter = express.Router();
adminRouter.use((req, res, next) => { res.set({ 'X-Robots-Tag': 'noindex, nofollow', 'Cache-Control': 'no-store' }); next(); });
adminRouter.get(['/', '/index.html'], (req, res) => {
  if (!req.originalUrl.split('?')[0].endsWith('/') && !req.originalUrl.includes('index.html')) return res.redirect(301, `${config.adminPath}/`);
  if (!auth.verify(req)) return res.redirect(`${config.adminPath}/login`);
  res.sendFile(path.join(config.paths.admin, 'index.html'));
});
adminRouter.get(['/login', '/login.html'], (req, res) => {
  if (auth.verify(req)) return res.redirect(`${config.adminPath}/`);
  res.sendFile(path.join(config.paths.admin, 'login.html'));
});
adminRouter.use(express.static(config.paths.admin, { index: false }));
app.use(config.adminPath, adminRouter);

// ---------- Public portfolio
app.get('/robots.txt', (req, res) => res.type('text/plain').send(`User-agent: *\nAllow: /\nDisallow: /api/\n`));
app.use(express.static(config.paths.public, { maxAge: config.isProd ? '1h' : 0 }));
app.use((req, res) => res.status(404).sendFile(path.join(config.paths.public, '404.html')));

// ---------- Errors
app.use((err, req, res, next) => { // eslint-disable-line no-unused-vars
  const status = err.status || (err.code === 'LIMIT_FILE_SIZE' ? 413 : err.type === 'entity.too.large' ? 413 : 500);
  if (status >= 500) console.error('[error]', err);
  const message = status >= 500 ? 'Something went wrong' : err.code === 'LIMIT_FILE_SIZE' ? 'File is too large (max 8 MB)' : err.message;
  if (req.path.startsWith('/api')) return res.status(status).json({ error: message });
  res.status(status).send(message);
});

process.on('unhandledRejection', (err) => console.error('[unhandledRejection]', err));

async function start() {
  if (config.mongoUri) {
    const mdb = await mongo.connect(config.mongoUri);
    const n = await db.init(mdb);
    require('./storage/files').use(mdb);
    console.log(`[db] using MongoDB (${n} stored documents loaded)`);
  } else {
    fs.mkdirSync(config.paths.uploads, { recursive: true });
  }
  auth.ensureAdmin();
  seedIfEmpty();
  require('./services/integrations').apply();
  require('./services/jobs').start();
  const server = app.listen(config.port, () => {
    console.log(`\n  Portfolio  → ${config.siteUrl}/`);
    console.log(`  Admin      → ${config.siteUrl}${config.adminPath}  (${config.adminEmail})`);
    console.log(`  Mike AI    → ${config.ai.enabled ? `Claude (${config.ai.model})` : 'offline mode (set ANTHROPIC_API_KEY)'}`);
    console.log(`  Storage    → ${db.mode()}\n`);
  });
  // Hosts stop the app with SIGTERM on redeploy: finish pending database writes first.
  for (const sig of ['SIGTERM', 'SIGINT']) {
    process.once(sig, async () => {
      server.close();
      await db.flush();
      await mongo.close();
      process.exit(0);
    });
  }
  return server;
}

if (require.main === module) {
  start().catch((err) => {
    console.error('[startup] failed:', err.message);
    if (config.mongoUri) console.error('[startup] check MONGODB_URI and that Atlas Network Access allows 0.0.0.0/0');
    process.exit(1);
  });
}
module.exports = { app, start };
