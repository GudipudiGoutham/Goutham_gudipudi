#!/bin/bash
# ─────────────────────────────────────────────────────────────────────────────
#  Paste this into Oracle Cloud → Create instance → "Show advanced options" →
#  Management → Initialization script → "Paste cloud-init script".
#  The server installs the whole portfolio by itself on first boot (≈10 min).
#
#  Change the 4 values below first:
#    DOMAIN          your DuckDNS (or is-a.dev) address
#    ADMIN_EMAIL     the email you log in to the admin portal with
#    ADMIN_PASSWORD  10+ characters: letters, numbers and @ % + = : , . _ ! -
#    ADMIN_PATH      your private admin link, e.g. studio-goutham-2026
# ─────────────────────────────────────────────────────────────────────────────
DOMAIN="goutham-gudipudi.duckdns.org"
ADMIN_EMAIL="gudipudigouthamms@gmail.com"
ADMIN_PASSWORD="CHANGE-ME-to-your-password"
ADMIN_PATH="studio-goutham-2026"

curl -fsSL https://raw.githubusercontent.com/GudipudiGoutham/Goutham_gudipudi/main/deploy/setup-server.sh -o /root/setup-portfolio.sh
ADMIN_PASSWORD_CHOICE="$ADMIN_PASSWORD" ADMIN_PATH_CHOICE="$ADMIN_PATH" \
  bash /root/setup-portfolio.sh "$DOMAIN" "$ADMIN_EMAIL" > /var/log/portfolio-setup.log 2>&1
