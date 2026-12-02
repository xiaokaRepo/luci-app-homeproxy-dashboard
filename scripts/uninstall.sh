#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Clean uninstaller for luci-app-homeproxy-dashboard.

set -eu

PURGE="${1:-}"

if [ -x /etc/homeproxy/scripts/enable_clash_api.sh ]; then
	/etc/homeproxy/scripts/enable_clash_api.sh --restore || true
fi

if command -v apk >/dev/null 2>&1 && apk info -e luci-app-homeproxy-dashboard >/dev/null 2>&1; then
	apk del luci-app-homeproxy-dashboard || true
elif command -v opkg >/dev/null 2>&1 && opkg list-installed luci-app-homeproxy-dashboard | grep -q '^luci-app-homeproxy-dashboard'; then
	opkg remove luci-app-homeproxy-dashboard || true
fi

rm -rf /www/luci-static/resources/homeproxy-dashboard \
	/www/luci-static/resources/view/homeproxy/dashboard.js \
	/usr/share/rpcd/ucode/luci.hp_dashboard \
	/usr/share/rpcd/acl.d/luci-app-homeproxy-dashboard.json \
	/usr/share/luci/menu.d/luci-app-homeproxy-dashboard.json \
	/etc/homeproxy/scripts/hp_dashboard_hook.uc \
	/etc/homeproxy/scripts/enable_clash_api.sh \
	/etc/uci-defaults/40_luci-app-homeproxy-dashboard \
	/lib/upgrade/keep.d/luci-app-homeproxy-dashboard \
	/tmp/hp_dashboard_state.json \
	/tmp/hp_dashboard_history.json \
	/tmp/hp_dashboard_ts.json \
	/tmp/luci-indexcache /tmp/luci-modulecache/

if [ "$PURGE" = "--purge" ]; then
	rm -f /etc/config/hp_dashboard
	echo "[hp-dashboard] Purged /etc/config/hp_dashboard."
fi

/etc/init.d/rpcd restart >/dev/null 2>&1 || true
if [ -x /etc/init.d/homeproxy ]; then
	/etc/init.d/homeproxy reload >/dev/null 2>&1 || /etc/init.d/homeproxy restart >/dev/null 2>&1 || true
fi

echo "[hp-dashboard] Uninstalled cleanly."
