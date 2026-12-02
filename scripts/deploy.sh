#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Deploy local working tree of luci-app-homeproxy-dashboard to an OpenWrt router over SSH.
# Usage: ./scripts/deploy.sh [ssh-host]

set -eu

HOST="${1:-openwrt}"
ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"

echo "[deploy] Deploying luci-app-homeproxy-dashboard to ${HOST}..."

COPYFILE_DISABLE=1 tar -C "$ROOT_DIR/htdocs/luci-static/resources" -cf - homeproxy-dashboard view/homeproxy/dashboard.js \
	| ssh "$HOST" 'mkdir -p /www/luci-static/resources/view/homeproxy && tar -C /www/luci-static/resources -xf -'

COPYFILE_DISABLE=1 tar -C "$ROOT_DIR/root" -cf - \
	usr/share/rpcd/ucode/luci.hp_dashboard \
	usr/share/rpcd/acl.d/luci-app-homeproxy-dashboard.json \
	usr/share/luci/menu.d/luci-app-homeproxy-dashboard.json \
	etc/homeproxy/scripts/hp_dashboard_hook.uc \
	etc/homeproxy/scripts/enable_clash_api.sh \
	etc/uci-defaults/40_luci-app-homeproxy-dashboard \
	lib/upgrade/keep.d/luci-app-homeproxy-dashboard \
	| ssh "$HOST" 'tar -C / -xf -'

# Only seed /etc/config/hp_dashboard if not already present (preserves user settings & secret)
ssh "$HOST" 'test -f /etc/config/hp_dashboard' || \
	ssh "$HOST" 'cat > /etc/config/hp_dashboard' < "$ROOT_DIR/root/etc/config/hp_dashboard"

ssh "$HOST" '
set -e
chmod 755 /usr/share/rpcd/ucode/luci.hp_dashboard \
	/etc/homeproxy/scripts/enable_clash_api.sh \
	/etc/uci-defaults/40_luci-app-homeproxy-dashboard
chmod 644 /etc/homeproxy/scripts/hp_dashboard_hook.uc \
	/usr/share/rpcd/acl.d/luci-app-homeproxy-dashboard.json \
	/usr/share/luci/menu.d/luci-app-homeproxy-dashboard.json

ucode -c /usr/share/rpcd/ucode/luci.hp_dashboard
ucode -c /etc/homeproxy/scripts/hp_dashboard_hook.uc

/etc/uci-defaults/40_luci-app-homeproxy-dashboard
rm -rf /tmp/luci-indexcache /tmp/luci-modulecache/ 2>/dev/null || true

/etc/init.d/rpcd restart
sleep 1

if [ -x /etc/init.d/homeproxy ]; then
	/etc/init.d/homeproxy restart
	sleep 2
	sing-box check --config /var/run/homeproxy/sing-box-c.json
fi
echo "[deploy] Verified and running on $(cat /proc/sys/kernel/hostname)"
'
