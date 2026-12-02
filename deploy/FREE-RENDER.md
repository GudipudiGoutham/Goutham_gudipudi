# Full website + admin portal for $0 (no credit card)

| Piece | Free service | How you sign in |
|---|---|---|
| Server | **Render**, free plan | Sign in with GitHub |
| Database (messages, appointments, to-dos, photos) | **MongoDB Atlas**, free cluster | Sign in with Google |
| Keeps the site awake | **GitHub Actions** (already set up in this repository) | nothing to do |

It takes about 15 minutes. When you're done you'll have two links:

- 🌐 **Client site:** `https://goutham-gudipudi.onrender.com`
- 🔐 **Your admin portal:** `https://goutham-gudipudi.onrender.com/<your ADMIN_PATH>`

---

## Part A: Free database (MongoDB Atlas), about 7 minutes

1. Open **https://www.mongodb.com/cloud/atlas/register** and click **Sign up with Google**.
2. Answer the short welcome questions however you like.
3. On **Deploy your cluster**, choose the **Free** option.
   - Provider: **AWS**. Region: **Oregon (us-west-2)**, which is close to the Render server.
   - Click **Create Deployment**.
4. A **Connect to Cluster0** window opens:
   - Under *Create a database user*: Username `portfolio`, then click **Autogenerate Secure Password**.
   - **Copy the password** and keep it in Notepad for a moment.
   - Click **Create Database User**, then **Choose a connection method → Drivers**.
5. Copy the **connection string**. It looks like this:
   ```
   mongodb+srv://portfolio:<db_password>@cluster0.abcde.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
   ```
   In Notepad, replace `<db_password>` (including the `< >`) with the password you copied. This full line is your **MONGODB_URI**.
6. In the left menu, go to **Network Access → Add IP Address → Allow access from anywhere** (`0.0.0.0/0`) → **Confirm**.
   - This is required because Render's free servers don't have a fixed address. Your database is still protected by the username and password.

## Part B: Free server (Render), about 5 minutes

1. Open this link:
   **https://render.com/deploy?repo=https://github.com/GudipudiGoutham/Goutham_gudipudi**
2. Click **Sign in with GitHub** and allow access.
3. Render shows a service called **goutham-gudipudi** on the **Free** plan, and asks for 4 values:

   | Setting | What to type |
   |---|---|
   | `MONGODB_URI` | the line from Part A, step 5 |
   | `ADMIN_EMAIL` | `gudipudigouthamms@gmail.com` |
   | `ADMIN_PASSWORD` | a password with **10+ characters** that you'll remember |
   | `ADMIN_PATH` | your private admin link name, e.g. `studio-goutham-2026` |

4. Click **Deploy Blueprint** (or **Apply**). Wait 3–5 minutes until the status says **Live**.
5. Your site address is shown at the top of the service page, e.g. `https://goutham-gudipudi.onrender.com`.
   - If Render gave it a different address (e.g. with extra letters), add that address on GitHub so the keep-awake job pings the right site: repository **Settings → Secrets and variables → Actions → Variables → New variable**, Name `SITE_URL`, Value = your Render address.

## Part C: Turn everything on, about 3 minutes

1. Open `https://<your-render-address>/<ADMIN_PATH>` and log in with your email and password.
2. **Email (free, through Brevo).** Render's free plan blocks normal (SMTP) email, so the site sends email through Brevo instead (free, 300 emails/day, no card):
   1. Sign up at **https://www.brevo.com** (Google sign-in works).
   2. Click your name (top right) → **Senders, Domains & Dedicated IPs → Senders → Add a sender**. Enter your Gmail address, then click the confirmation link Brevo emails you.
   3. Go to **SMTP & API → API Keys → Generate a new API key**, name it `portfolio`, and copy it.
   4. In the admin portal, go to **Settings → 🔑 Email, SMS & AI keys → Email via Brevo**. Paste the key, enter your Gmail as the sender, and click **Save keys**.
   - Replies to clients come from your Gmail address, and clients' answers go straight to your Gmail inbox. The first few may land in the client's spam folder; ask them to mark the email as "not spam".
   - Optional: Twilio (SMS alerts) and the Anthropic key (smarter Mike).
3. On the **Dashboard**, click **Send test email** to check that email works.

That's it. Client messages, bookings and chats now appear in your admin portal, and anything you edit appears on the client site immediately. Everything is saved in your free database, so restarts and updates never lose data.

---

## Good to know

- **Free-plan sleep:** Render sleeps after 15 minutes without visitors. The *Keep site awake* job in this repository (the **Actions** tab) visits every 10 minutes to prevent that. Make sure Actions are enabled: on GitHub, open the **Actions** tab and click *Enable* if asked. GitHub pauses scheduled jobs after 60 days without any commits; if that happens, open Actions → *Keep site awake* → **Enable workflow**.
- **Monthly hours:** Render gives 750 free hours per month, which is enough for one site running all month.
- **Updates:** every change merged into `main` on GitHub redeploys the site automatically.
- **Storage:** the free database holds 512 MB, which is plenty for text, messages and a few dozen photos. Keep images under about 1 MB each.
- **Backups:** download one from time to time in **Admin → Account → Download backup**.

## Forgot your admin email or password?

1. On the admin login page, click **Forgot email or password?**
2. Enter your email **or** your mobile number and click **Send code**.
3. You get a **6-digit code** by email, and by SMS if Twilio is set up. The message also tells you your login email.
4. Enter the code and a new password. You're signed in, and every other device is signed out.

The code expires after 10 minutes and locks after 5 wrong tries.

**Backup option**, if email and SMS aren't working:
1. In Render, open your service → **Environment** → add `ADMIN_RESET_PASSWORD` = a new password (10+ characters) → **Save**.
2. Wait for the restart, then log in with that password and the `ADMIN_EMAIL` address.
3. **Delete the `ADMIN_RESET_PASSWORD` variable afterwards.** While it's set, the password is reset on every restart.

## Troubleshooting

| Problem | Fix |
|---|---|
| Render shows **Deploy failed** with "MONGODB_URI" or "server selection" in the logs | Check the password inside MONGODB_URI (no `< >`), and that Atlas Network Access has `0.0.0.0/0` |
| "Refusing to start in production. Set: ADMIN_PASSWORD" | In Render → your service → **Environment**, set ADMIN_PASSWORD, then **Manual Deploy** |
| The admin link shows "page not found" | Use exactly the ADMIN_PATH you typed, e.g. `/studio-goutham-2026` |
| The site takes about 1 minute to open | It was asleep. Check the *Keep site awake* job is enabled (see above) |
