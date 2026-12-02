#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Universal installer for luci-app-homeproxy-dashboard on OpenWrt / ImmortalWrt.
# Supports:
#   1) apk package (OpenWrt / ImmortalWrt 25.12+ / SNAPSHOT)
#   2) ipk package (OpenWrt / ImmortalWrt 24.10)
#   3) direct archive install (zero ABI mismatch fallback for custom kernels)

set -eu

REPO="${REPO:-xiaokaRepo/luci-app-homeproxy-dashboard}"
BRANCH="${BRANCH:-main}"
GH_PROXY="${GH_PROXY:-}"
TMP_DIR="/tmp/hp-dashboard-install"

cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT

fetch() {
	url="$1"
	out="$2"
	if command -v curl >/dev/null 2>&1; then
		curl -fsSL --connect-timeout 10 --max-time 60 "$url" -o "$out"
	else
		wget -qO "$out" "$url"
	fi
}

gh_url() {
	case "$1" in
		https://github.com/*|https://raw.githubusercontent.com/*)
			printf '%s%s\n' "$GH_PROXY" "$1"
			;;
		*)
			printf '%s\n' "$1"
			;;
	esac
}

detect_pm() {
	if command -v apk >/dev/null 2>&1; then echo "apk"
	elif command -v opkg >/dev/null 2>&1; then echo "opkg"
	else echo "none"
	fi
}

install_from_release() {
	pm="$1"
	ext="ipk"
	[ "$pm" = "apk" ] && ext="apk"

	api_json="$TMP_DIR/release.json"
	fetch "https://api.github.com/repos/${REPO}/releases/latest" "$api_json" 2>/dev/null || return 1

	pkg_url="$(grep -oE "\"browser_download_url\": *\"[^\"]*luci-app-homeproxy-dashboard[^\"]*\\.${ext}\"" "$api_json" | head -n 1 | sed -E 's/.*"([^"]+)".*/\1/')"
	[ -n "$pkg_url" ] || return 1

	pkg_file="$TMP_DIR/pkg.${ext}"
	echo "[hp-dashboard] Downloading release package ($ext)..."
	fetch "$(gh_url "$pkg_url")" "$pkg_file" || return 1

	if [ "$pm" = "apk" ]; then
		apk add --allow-untrusted "$pkg_file"
	else
		opkg install "$pkg_file"
	fi
}

install_from_tarball() {
	tar_file="$TMP_DIR/repo.tar.gz"
	tar_url="$(gh_url "https://github.com/${REPO}/archive/refs/heads/${BRANCH}.tar.gz")"
	echo "[hp-dashboard] Downloading archive from ${REPO}@${BRANCH}..."
	fetch "$tar_url" "$tar_file"

	mkdir -p "$TMP_DIR/src"
	tar -xzf "$tar_file" -C "$TMP_DIR/src" --strip-components=1

	echo "[hp-dashboard] Installing files to OpenWrt filesystem..."
	cp -a "$TMP_DIR/src/htdocs/luci-static/resources/." /www/luci-static/resources/
	cp -a "$TMP_DIR/src/root/usr/." /usr/
	cp -a "$TMP_DIR/src/root/lib/." /lib/
	cp -a "$TMP_DIR/src/root/etc/homeproxy/." /etc/homeproxy/
	cp -a "$TMP_DIR/src/root/etc/uci-defaults/." /etc/uci-defaults/
	if [ ! -f /etc/config/hp_dashboard ]; then
		cp -a "$TMP_DIR/src/root/etc/config/hp_dashboard" /etc/config/hp_dashboard
	fi

	chmod 755 /usr/share/rpcd/ucode/luci.hp_dashboard \
		/etc/homeproxy/scripts/enable_clash_api.sh \
		/etc/uci-defaults/40_luci-app-homeproxy-dashboard
	chmod 644 /etc/homeproxy/scripts/hp_dashboard_hook.uc \
		/usr/share/rpcd/acl.d/luci-app-homeproxy-dashboard.json \
		/usr/share/luci/menu.d/luci-app-homeproxy-dashboard.json
}

main() {
	mkdir -p "$TMP_DIR"
	PM="$(detect_pm)"
	echo "[hp-dashboard] Detected package manager: $PM"

	if [ "${FORCE_TARBALL:-0}" != "1" ] && [ "$PM" != "none" ]; then
		if install_from_release "$PM"; then
			echo "[hp-dashboard] Installed via $PM package."
		else
			echo "[hp-dashboard] Release $PM package unavailable, falling back to archive install..."
			install_from_tarball
		fi
	else
		install_from_tarball
	fi

	echo "[hp-dashboard] Initializing configuration & local Clash API hook..."
	/etc/uci-defaults/40_luci-app-homeproxy-dashboard || true
	rm -rf /tmp/luci-indexcache /tmp/luci-modulecache/ 2>/dev/null || true

	echo "[hp-dashboard] Reloading rpcd and HomeProxy..."
	/etc/init.d/rpcd restart >/dev/null 2>&1 || /etc/init.d/rpcd reload >/dev/null 2>&1 || true
	if [ -x /etc/init.d/homeproxy ]; then
		/etc/init.d/homeproxy reload >/dev/null 2>&1 || /etc/init.d/homeproxy restart >/dev/null 2>&1 || true
	fi

	echo "[hp-dashboard] Done! Open LuCI -> Services -> HomeProxy -> Dashboard."
}

main "$@"
