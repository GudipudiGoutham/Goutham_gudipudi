# Personal Portfolio: Website, Admin Portal, AI Assistant and Automations

**🌐 Live site: https://gudipudigoutham.github.io/Goutham_gudipudi/**

A full-stack personal portfolio built with Node.js and Express. **Everything on the website is edited from a private admin portal**: text, images, profile picture and resume. Changes show up on visitors' screens immediately, without a page reload.

| | What it does |
|---|---|
| 🌐 **Public website** | About, Experience, Education, Skills, Certifications, Projects, Book a meeting, Contact. Responsive, dark and light themes, animations. |
| 🔐 **Admin portal** (separate `admin/` folder and URL) | Login-protected editor for every section, with image upload, a media library and a resume PDF upload. Visitors never see a link to it. |
| 📬 **Contact mailing** | Each message is saved to the admin inbox and **emailed to you**. You also get an **SMS or WhatsApp alert on your phone**, and the sender gets an automatic thank-you email. You can reply to messages from the admin portal. |
| 📅 **Meeting scheduler** | Visitors pick a free slot, shown in their own timezone. Both sides get a calendar invite (`.ics`), and you get an SMS. Automatic reminders go out before each meeting. You can cancel or reschedule, and the guest is notified. |
| 🗒 **Daily planner** | Calendar and tasks with time and priority. Each morning you get an SMS and email **digest** of your tasks and meetings. |
| 🤖 **Mike, the AI chatbot** | A floating assistant on the right side, powered by Claude. It answers only from your live portfolio data and can open the scheduler or contact form. Conversations are logged in the admin portal. |

---

## 1. Project structure

```
├── public/              ← PUBLIC website (what visitors see)
│   ├── index.html
│   ├── css/style.css
│   ├── js/app.js        ← renders all sections from the API, live updates, scheduler, contact form
│   └── js/mike.js       ← Mike chat widget
├── admin/               ← ADMIN portal (served only at ADMIN_PATH, login required)
│   ├── login.html
│   ├── index.html
│   ├── css/admin.css
│   └── js/admin.js      ← dashboard, editors, inbox, meetings, planner, settings
├── server/              ← Backend API
│   ├── index.js         ← Express app, security headers, routing
│   ├── config.js        ← reads .env
│   ├── db.js            ← JSON document store (no external database needed)
│   ├── models.js        ← data model and section schemas
│   ├── seed.js          ← sample content on first run
│   ├── middleware/auth.js
│   ├── routes/          ← public.js, auth.js, admin.js
│   └── services/        ← mailer, sms (Twilio), notify, scheduling, mike (Claude), jobs (automations)
├── tests/api.test.js    ← end-to-end API tests
├── data/                ← your content (git-ignored, created automatically)
├── uploads/             ← your images and resume (git-ignored)
├── .env.example         ← every setting, documented
├── Dockerfile · render.yaml
```

## 2. Run it locally

Requires **Node.js 18.18 or newer**.

```bash
npm install
```

```bash
cp .env.example .env
```

Edit `.env` and at minimum set ADMIN_EMAIL, ADMIN_PASSWORD and JWT_SECRET. Then start the server:

```bash
npm start
```

- Website: http://localhost:3000
- Admin: http://localhost:3000/admin (or whatever you set `ADMIN_PATH` to)

The first start creates your admin account from `.env` and fills the site with **sample content**. Replace it from the admin portal.

Use `npm run dev` for auto-reload while developing, and `npm test` to run the test suite.

## 3. Connect the integrations

Each integration is optional. Anything not configured is skipped and the rest keeps working. The **Admin → Dashboard → Integrations** panel shows what is connected and has *Send test* buttons.

### Email (contact messages go to your inbox)
1. Choose the mailbox that sends and receives site mail. A **separate mailbox** just for the portfolio is a good idea, e.g. `contact@yourdomain.com` or a new Gmail account.
2. For Gmail, turn on 2-Step Verification, then create an **App Password** (Google Account → Security → App passwords).
3. In `.env`:
   ```
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=465
   SMTP_SECURE=true
   SMTP_USER=yourportfolio@gmail.com
   SMTP_PASS=<16-character app password>
   MAIL_FROM="Your Name <yourportfolio@gmail.com>"
   OWNER_EMAIL=you@yourpersonalmail.com    # where notifications arrive
   ```

### Phone notifications (SMS or WhatsApp)
1. Create a [Twilio](https://console.twilio.com) account and get a phone number.
2. In `.env`: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` (your Twilio number), and `OWNER_PHONE` (your mobile in `+91…` format).
3. To get alerts on WhatsApp instead, set `TWILIO_WHATSAPP=true` and use your Twilio WhatsApp sender as `TWILIO_FROM`.

You are notified for: new contact messages, new meeting bookings, meeting reminders, and the daily planner digest. Each one can be switched on or off in **Admin → Settings**.

### Mike, the AI assistant
1. Create an API key at [console.anthropic.com](https://console.anthropic.com).
2. Set `ANTHROPIC_API_KEY=` in `.env`. The default model is `claude-opus-5-5`; change it with `MIKE_MODEL`.
3. Customise Mike's greeting and add extra instructions in **Admin → Settings → Mike**.

Without a key, Mike still works in a simpler keyword-based offline mode.

## 4. Using the admin portal

| Page | Use it to |
|---|---|
| Dashboard | See unread messages, upcoming meetings, today's plan and integration status |
| Profile & About | Edit your name, title, tagline, about text, **profile picture**, resume PDF and social links |
| Experience / Education / Skills / Certifications / Projects | Add, edit and delete entries, with logos, badges and cover images (drag and drop) |
| Media library | See all uploads, copy links, delete files |
| Inbox | Read contact messages, reply by email, star and archive |
| Meetings / Availability | Set weekly hours, meeting length, buffer, notice period, holidays and the default meeting link; manage bookings |
| Mike conversations | See what visitors asked the chatbot |
| Daily planner | Calendar, tasks, priorities and the "send me today's plan" button |
| Settings & automation | Accent colour, visible sections, notification switches, digest time, reminder timing, Mike settings, delivery log |
| Account & backup | Change your login email and password (this signs out other devices), and download or restore a full backup |

**Keeping the admin portal private:** set `ADMIN_PATH` to something hard to guess (e.g. `studio-x7k2`). The public site never links to it, search engines are told not to index it, the login is rate-limited, sessions use secure HttpOnly cookies, and changing the password signs out every other session.

## 5. Deploy

> **⭐ Full version for $0, no credit card:** [deploy/FREE-RENDER.md](deploy/FREE-RENDER.md) uses Render's free plan (sign in with GitHub) and MongoDB Atlas free (sign in with Google). That gives you the client site and the private admin portal, with messages, replies, appointments and the to-do planner, all saved in the free database. Setup takes about 15 minutes.

### Quick free preview on GitHub Pages (no server)
`public/` also works as plain static files. On GitHub Pages it reads `public/data/portfolio.json` instead of the API, and the root `index.html` redirects visitors to `public/`.
- Turn it on in **Settings → Pages → Build and deployment → Source: Deploy from a branch → `main` / `(root)`**. The site is then at `https://<user>.github.io/<repo>/`.
- What works: every portfolio section, the contact form (sent by email through the free FormSubmit service; your first message triggers a one-time confirmation email), and Mike with built-in answers.
- What doesn't: the admin portal, live editing, SMS, meeting booking and Claude-powered Mike, because these need the server.
- **To update it:** run the site on your computer (`npm start`), edit in the admin portal, then open **Admin → Publish to GitHub Pages → Publish now**. This sends your text, photos and resume to GitHub in one commit. It needs a fine-grained `GITHUB_TOKEN` in `.env` with **Contents: Read and write** on this repository; the Publish page explains how to create one. Without a token, it saves the files into your project folder so you can upload them yourself.
- From the command line: `npm run export-static -- --live` writes the same files locally.

### Full version

> **Free option ($0):** [deploy/FREE-HOSTING.md](deploy/FREE-HOSTING.md) explains how to run it on an Oracle Cloud Always Free server with a free DuckDNS or is-a.dev address and automatic HTTPS. A single script, `deploy/setup-server.sh`, sets everything up.

Your content lives in `data/` and `uploads/`, so the host needs **persistent storage**.

- **Render:** push this repository, choose *New → Blueprint*, and it reads `render.yaml`, which includes a persistent disk. Fill in the environment variables it asks for.
- **Docker / VPS:**
  ```bash
  docker build -t portfolio .
  ```
  ```bash
  docker run -d -p 3000:3000 --env-file .env -v $PWD/data:/app/data -v $PWD/uploads:/app/uploads portfolio
  ```
- **Any Node host** (Railway, a DigitalOcean droplet, AWS Lightsail…): `npm ci --omit=dev && npm start`, with `data/` and `uploads/` on a persistent volume.

In production (`NODE_ENV=production`) the server refuses to start unless `JWT_SECRET` (32+ characters) and a non-default `ADMIN_PASSWORD` are set. Set `SITE_URL` to your real domain so links in emails are correct.

## 6. Security notes
- Helmet security headers with a strict Content-Security-Policy (no inline scripts)
- bcrypt password hashing, JWT in an HttpOnly + SameSite=strict cookie, cross-origin write blocking
- Rate limits on login, the contact form, booking and chat; a honeypot field against spam bots
- Uploads are restricted to JPG, PNG, WEBP, GIF, AVIF and PDF, up to 8 MB, and the file's content is checked against its type
- All user content is HTML-escaped when rendered
