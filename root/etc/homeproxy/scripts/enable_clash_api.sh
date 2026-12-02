#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-or-later
# Idempotently inject or remove the HomeProxy Dashboard Clash API & hot-switch hook
# in /etc/homeproxy/scripts/generate_client.uc.

set -eu

GEN_FILE="/etc/homeproxy/scripts/generate_client.uc"
BACKUP_FILE="/etc/homeproxy/scripts/generate_client.uc.hp_dashboard.orig"
MARKER_START="/* hp-dashboard-hook-start */"
MARKER_END="/* hp-dashboard-hook-end */"
ACTION="${1:---enable}"

[ -f "$GEN_FILE" ] || {
	echo "HomeProxy generate_client.uc not found: $GEN_FILE" >&2
	exit 1
}

remove_hook() {
	if grep -qF "$MARKER_START" "$GEN_FILE"; then
		awk -v s="$MARKER_START" -v e="$MARKER_END" '
			index($0, s) { skip = 1; next }
			index($0, e) { skip = 0; next }
			!skip { print }
		' "$GEN_FILE" > "${GEN_FILE}.tmp"
		mv "${GEN_FILE}.tmp" "$GEN_FILE"
	fi
}

enable_hook() {
	[ -f "$BACKUP_FILE" ] || cp -p "$GEN_FILE" "$BACKUP_FILE"
	remove_hook

	if ! grep -q "sing-box-c\.json" "$GEN_FILE"; then
		echo "Unexpected generate_client.uc format: missing sing-box-c.json write" >&2
		exit 1
	fi

	awk -v s="$MARKER_START" -v e="$MARKER_END" -v q="'" '
		!inserted && index($0, "sing-box-c.json") && index($0, "writefile") {
			print s
			print "try { include(" q "/etc/homeproxy/scripts/hp_dashboard_hook.uc" q ", { config, uci, uciconfig, RUN_DIR, generate_outbound, generate_endpoint, routing_mode, main_node }); } catch (e) {}"
			print e
			inserted = 1
		}
		{ print }
	' "$GEN_FILE" > "${GEN_FILE}.tmp"

	if command -v ucode >/dev/null 2>&1; then
		if ! ucode -c "${GEN_FILE}.tmp" >/dev/null 2>&1; then
			rm -f "${GEN_FILE}.tmp"
			echo "Hook syntax validation failed; keeping original generate_client.uc" >&2
			exit 1
		fi
	fi

	mv "${GEN_FILE}.tmp" "$GEN_FILE"
}

case "$ACTION" in
	--enable)
		enable_hook
		echo "HomeProxy Dashboard hook enabled."
		;;
	--disable)
		remove_hook
		echo "HomeProxy Dashboard hook removed."
		;;
	--restore)
		if [ -f "$BACKUP_FILE" ]; then
			mv "$BACKUP_FILE" "$GEN_FILE"
			echo "Restored original generate_client.uc from backup."
		else
			remove_hook
			echo "Removed hook from generate_client.uc."
		fi
		;;
	--status)
		if grep -qF "$MARKER_START" "$GEN_FILE"; then
			echo "enabled"
		else
			echo "disabled"
		fi
		;;
	*)
		echo "Usage: $0 [--enable|--disable|--restore|--status]" >&2
		exit 1
		;;
esac
