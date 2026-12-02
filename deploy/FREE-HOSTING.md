# Put the portfolio online for free

**Total cost: $0.** It takes about 45 minutes the first time.

| Piece | Free service | What you get |
|---|---|---|
| Server | Oracle Cloud **Always Free** | A small Linux server that runs all the time and keeps your files |
| Address | **DuckDNS** (works right away) or **is-a.dev** (takes a few days) | `goutham.duckdns.org` or `goutham.is-a.dev` |
| HTTPS (the padlock) | **Caddy** (installed by the setup script) | A free certificate that renews itself |

> GitHub Pages **can't** host this site. It only serves plain files, and this site needs a running server for the admin portal, email, SMS and Mike.

---

## ⚡ Easiest path: no terminal at all

1. **Get your address first:** at **https://www.duckdns.org**, sign in with GitHub and create a name, e.g. `goutham-gudipudi`. Leave the IP empty for now.
2. **Create the Oracle server** as in Step 1 below. Before you click **Create**:
   - Click **Show advanced options → Management → Initialization script → Paste cloud-init script**.
   - Paste the contents of [`deploy/oracle-user-data.sh`](oracle-user-data.sh), after changing its four values (address, email, password, admin link).
3. **Open the ports**, as in Step 1.3 below.
4. **Point the address at the server:** copy the server's **Public IP**, paste it into DuckDNS and click **update ip**.
5. **Wait about 10–15 minutes**, then open `https://your-name.duckdns.org`. Your admin portal is at `https://your-name.duckdns.org/<your ADMIN_PATH>`.
6. In the admin portal, open **Settings → 🔑 Email, SMS & AI keys** and paste your Gmail App Password, Twilio and Claude keys. They take effect immediately, with no restart. Then change your password in **Account**, because the one in the initialization script is visible in the Oracle console.

If the site isn't up after 20 minutes, use Steps 3–4 below. To see what happened, run `sudo cat /var/log/portfolio-setup.log` on the server.

---

## Step 1: Create the free server (Oracle Cloud)

1. Sign up at **https://www.oracle.com/cloud/free/**.
   - Oracle asks for a card to verify your identity. Always Free resources are not charged.
   - **Home region:** pick **US West (Phoenix)**. You can't change it later, and free capacity is only available in your home region.
2. In the console, go to **☰ Menu → Compute → Instances → Create instance**.
   - **Name:** `portfolio`
   - **Image:** click *Change image* → **Canonical Ubuntu 24.04**.
   - **Shape:** click *Change shape*. Choose **Ampere → VM.Standard.A1.Flex** with 1 OCPU and 6 GB of memory. Both are labelled *Always Free-eligible*.
     - If you see *"Out of capacity"*, choose **AMD → VM.Standard.E2.1.Micro** instead. It is also free.
   - **Networking:** leave the defaults and make sure **"Assign a public IPv4 address"** is on.
   - **SSH keys:** choose **Generate a key pair for me** and **download the private key**. Keep this file safe; it is how you log in to the server.
   - Click **Create**. After 1–2 minutes the status turns green (*Running*). Copy the **Public IP address**, e.g. `129.146.x.x`.
3. Open the website ports:
   - On the instance page, click the **Subnet** link, then the **Default Security List**, then **Add Ingress Rules**.
   - Add a rule with Source CIDR `0.0.0.0/0`, IP protocol **TCP**, and destination port **80**.
   - Add a second rule, the same but with destination port **443**.

## Step 2: Get your free address (DuckDNS)

1. Go to **https://www.duckdns.org** and sign in with GitHub.
2. Type a name, e.g. `goutham-gudipudi`, and click **add domain**.
3. Paste your server's **public IP** into the *current ip* box and click **update ip**.

Your address is now `goutham-gudipudi.duckdns.org`.

## Step 3: Connect to the server

On **Windows**, open **PowerShell**. On **Mac**, open **Terminal**. Then:

```bash
cd Downloads
```

Mac only:

```bash
chmod 400 ssh-key-*.key
```

Then log in (replace the IP with yours):

```bash
ssh -i ssh-key-2026-12-02.key ubuntu@129.146.x.x
```

Type `yes` if it asks about a fingerprint. You're now on the server.

> On Windows, if you get a *"bad permissions"* error, right-click the key file → Properties → Security → Advanced. Disable inheritance and leave only your own user with access.

## Step 4: Install everything with one command

Download the setup script:

```bash
curl -fsSL https://raw.githubusercontent.com/GudipudiGoutham/Goutham_gudipudi/main/deploy/setup-server.sh -o setup.sh
```

Run it, using your address and your email:

```bash
sudo bash setup.sh goutham-gudipudi.duckdns.org gudipudigouthamms@gmail.com
```

It takes 3–5 minutes. At the end it prints:

```
Website : https://goutham-gudipudi.duckdns.org
Admin   : https://goutham-gudipudi.duckdns.org/studio-xxxxxx
Login   : gudipudigouthamms@gmail.com
Password: ••••••••••••••••
```

**Save the admin link and password** somewhere safe, such as a password manager. The admin link is private and is not shown anywhere on the website. After logging in, change the password in **Admin → Account**.

## Step 5: Turn on email, phone alerts and Mike

> **Easier:** paste these in the admin portal under **Settings → 🔑 Email, SMS & AI keys**. Editing the file below is only needed if you prefer it.

Open the settings file on the server:

```bash
sudo nano /opt/portfolio/.env
```

Fill in the values. The comments in the file explain each one:
- **Email:** `SMTP_USER` is your Gmail address and `SMTP_PASS` is a Gmail **App Password**. To create one, go to your Google Account → Security → 2-Step Verification → App passwords.
- **SMS:** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, and `OWNER_PHONE` (your mobile number, e.g. `+1XXXXXXXXXX`). Twilio's free trial can only text **your own verified number**, which is all you need.
- **Mike AI:** `ANTHROPIC_API_KEY`. Without it, Mike still works in a simpler offline mode.

Save with `Ctrl+O`, `Enter`, `Ctrl+X`. Then restart the site:

```bash
sudo systemctl restart portfolio
```

In **Admin → Dashboard**, use **Send test email** and **Send test SMS** to check that alerts reach you.

---

## Everyday commands (on the server)

| What | Command |
|---|---|
| Update to the latest code from GitHub | `sudo bash /opt/portfolio/deploy/setup-server.sh goutham-gudipudi.duckdns.org` |
| Restart | `sudo systemctl restart portfolio` |
| See logs / errors | `sudo journalctl -u portfolio -n 100 --no-pager` |
| Is it running? | `systemctl status portfolio` |

Your content is stored in `/opt/portfolio/data` and your images in `/opt/portfolio/uploads`. Updates never delete them. Download a backup from time to time in **Admin → Account → Download backup**.

## Optional: switch to `goutham.is-a.dev`

**is-a.dev** gives developers free addresses that look more professional. You request one through GitHub, and someone approves it, usually within a few days.

1. Follow the instructions at **https://github.com/is-a-dev/register**. You create a small JSON file containing an `A` record that points to your server's IP.
2. Once it's approved, re-run the setup with the new address. HTTPS is set up automatically.
   ```bash
   sudo bash /opt/portfolio/deploy/setup-server.sh goutham.is-a.dev
   ```

## Troubleshooting

- **The site doesn't load:** check that the Oracle ingress rules for ports 80 and 443 exist (Step 1.3), and that DuckDNS shows your server's IP.
- **There's no padlock or HTTPS error:** wait 2 minutes after the address starts pointing at the server. To see what Caddy is doing, run `sudo journalctl -u caddy -n 50`.
- **"Portfolio failed to start":** run `sudo journalctl -u portfolio -n 50`. The usual cause is a typo in `.env`.
- **Oracle stopped my server:** Oracle can reclaim Always Free servers that sit almost completely idle for 7 days. A public website with visitors is normally fine. If it happens, start the server again from the console.
