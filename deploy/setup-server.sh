#!/usr/bin/env bash
# ---------------------------------------------------------------------------
#  One-command installer for a fresh Ubuntu 22.04 / 24.04 server
#  (e.g. Oracle Cloud "Always Free"). Installs Node.js 22 + Caddy (free HTTPS),
#  downloads the portfolio, creates the .env file, and keeps the site running.
#
#  Usage (on the server):
#     curl -fsSL https://raw.githubusercontent.com/GudipudiGoutham/Goutham_gudipudi/main/deploy/setup-server.sh -o setup.sh
#     sudo bash setup.sh goutham.duckdns.org you@example.com
#
#  Safe to run again: it updates the code and keeps your .env and data.
# ---------------------------------------------------------------------------
set -euo pipefail

DOMAIN="${1:-}"
ADMIN_EMAIL="${2:-}"
REPO_URL="${REPO_URL:-https://github.com/GudipudiGoutham/Goutham_gudipudi.git}"
BRANCH="${BRANCH:-main}"
APP_DIR=/opt/portfolio
APP_USER=portfolio

[ "$(id -u)" -eq 0 ] || { echo "Please run with sudo:  sudo bash $0 <domain> <admin-email>"; exit 1; }
if [ -z "$DOMAIN" ]; then read -rp "Your domain (e.g. goutham.duckdns.org): " DOMAIN; fi
if [ -z "$ADMIN_EMAIL" ]; then read -rp "Admin login email: " ADMIN_EMAIL; fi
DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"

step() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }

step "Installing system packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y curl git ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https iptables-persistent openssl

step "Opening ports 80 and 443 in the server firewall"
# Oracle's Ubuntu images block everything except SSH with iptables by default.
# New ACCEPT rules must go before Oracle's final REJECT rule, otherwise they never match.
for port in 80 443; do
  if ! iptables -C INPUT -p tcp -m state --state NEW --dport "$port" -j ACCEPT 2>/dev/null; then
    reject_line="$(iptables -L INPUT --line-numbers -n | awk '$2=="REJECT"{print $1; exit}')"
    if [ -n "$reject_line" ]; then
      iptables -I INPUT "$reject_line" -p tcp -m state --state NEW --dport "$port" -j ACCEPT
    else
      iptables -A INPUT -p tcp -m state --state NEW --dport "$port" -j ACCEPT
    fi
  fi
done
netfilter-persistent save >/dev/null 2>&1 || true

step "Adding 1 GB swap (helps small free servers)"
if ! swapon --show | grep -q '/swapfile'; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

step "Installing Node.js 22"
if ! command -v node >/dev/null || [ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
node -v

step "Installing Caddy (automatic free HTTPS certificates)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

step "Downloading the portfolio"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /usr/sbin/nologin "$APP_USER"
if [ -d "$APP_DIR/.git" ]; then
  sudo -u "$APP_USER" git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
  sudo -u "$APP_USER" git -C "$APP_DIR" reset --quiet --hard "origin/$BRANCH"
else
  mkdir -p "$APP_DIR" && chown "$APP_USER:$APP_USER" "$APP_DIR"
  sudo -u "$APP_USER" git clone --quiet --branch "$BRANCH" "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"
sudo -u "$APP_USER" npm ci --omit=dev --no-audit --no-fund
sudo -u "$APP_USER" mkdir -p data uploads

NEW_PASSWORD=""
if [ ! -f .env ]; then
  step "Creating .env"
  NEW_PASSWORD="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)Aa1"
  ADMIN_PATH="studio-$(openssl rand -hex 3)"
  cp .env.example .env
  set_env() { if grep -q "^$1=" .env; then sed -i "s|^$1=.*|$1=$2|" .env; else echo "$1=$2" >> .env; fi; }
  set_env NODE_ENV production
  set_env PORT 3000
  set_env SITE_URL "https://$DOMAIN"
  set_env ADMIN_PATH "$ADMIN_PATH"
  set_env ADMIN_EMAIL "$ADMIN_EMAIL"
  set_env ADMIN_PASSWORD "$NEW_PASSWORD"
  set_env JWT_SECRET "$(openssl rand -hex 48)"
  set_env OWNER_EMAIL "$ADMIN_EMAIL"
  chown "$APP_USER:$APP_USER" .env && chmod 600 .env
else
  sed -i "s|^SITE_URL=.*|SITE_URL=https://$DOMAIN|" .env
fi

step "Creating the background service"
cat > /etc/systemd/system/portfolio.service <<EOF
[Unit]
Description=Portfolio website
After=network-online.target
Wants=network-online.target

[Service]
User=$APP_USER
WorkingDirectory=$APP_DIR
ExecStart=/usr/bin/node server/index.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable --now portfolio >/dev/null
systemctl restart portfolio

step "Configuring HTTPS for $DOMAIN"
cat > /etc/caddy/Caddyfile <<EOF
$DOMAIN {
	encode gzip
	reverse_proxy localhost:3000
}
EOF
systemctl reload caddy || systemctl restart caddy

sleep 3
ADMIN_PATH_NOW="$(grep '^ADMIN_PATH=' .env | cut -d= -f2)"
echo
echo "=============================================================="
if systemctl is-active --quiet portfolio; then echo " ✅ Portfolio is running"; else echo " ❌ Portfolio failed to start — see: sudo journalctl -u portfolio -n 50"; fi
echo
echo "  Website : https://$DOMAIN"
echo "  Admin   : https://$DOMAIN/$ADMIN_PATH_NOW"
if [ -n "$NEW_PASSWORD" ]; then
  echo "  Login   : $ADMIN_EMAIL"
  echo "  Password: $NEW_PASSWORD"
  echo
  echo "  ⚠ Save this password now and change it in Admin → Account."
fi
echo
echo "  Add email / SMS / Mike keys:  sudo nano $APP_DIR/.env"
echo "  then restart:                 sudo systemctl restart portfolio"
echo "  Update to latest code later:  sudo bash $APP_DIR/deploy/setup-server.sh $DOMAIN"
echo "=============================================================="
echo "HTTPS can take 1–2 minutes the first time (needs the domain pointing to this server)."
