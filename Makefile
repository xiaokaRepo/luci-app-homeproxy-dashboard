#
# Copyright (C) 2026 xiaokaRepo
#
# This is free software, licensed under the GNU General Public License v3.
#

include $(TOPDIR)/rules.mk

PKG_NAME:=luci-app-homeproxy-dashboard
PKG_VERSION:=1.0.0
PKG_RELEASE:=1
PKG_LICENSE:=GPL-3.0-or-later
PKG_MAINTAINER:=xiaokaRepo <https://github.com/xiaokaRepo/luci-app-homeproxy-dashboard>

LUCI_TITLE:=HomeProxy Visual Traffic & Routing Orchestration Dashboard
LUCI_DESCRIPTION:=Real-time per-device traffic flow visualization, millisecond Clash API node hot-switching, \
	visual routing rule orchestration, multi-theme switcher, and native luci-theme-vantage adaptation for HomeProxy.
LUCI_DEPENDS:=+luci-base +rpcd +rpcd-mod-ucode +ucode-mod-fs +ucode-mod-uci +curl
LUCI_PKGARCH:=all
LUCI_MINIFY_CSS:=0

define Package/luci-app-homeproxy-dashboard/conffiles
/etc/config/hp_dashboard
endef

define Package/luci-app-homeproxy-dashboard/postinst
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	[ -x /etc/uci-defaults/40_luci-app-homeproxy-dashboard ] && \
		/etc/uci-defaults/40_luci-app-homeproxy-dashboard
	/etc/init.d/rpcd reload >/dev/null 2>&1 || /etc/init.d/rpcd restart >/dev/null 2>&1 || true
	[ -x /etc/init.d/homeproxy ] && /etc/init.d/homeproxy reload >/dev/null 2>&1 || true
fi
exit 0
endef

define Package/luci-app-homeproxy-dashboard/prerm
#!/bin/sh
if [ -z "$${IPKG_INSTROOT}" ]; then
	[ -x /etc/homeproxy/scripts/enable_clash_api.sh ] && \
		/etc/homeproxy/scripts/enable_clash_api.sh --restore >/dev/null 2>&1 || true
	rm -rf /tmp/luci-indexcache /tmp/luci-modulecache/ 2>/dev/null || true
	[ -x /etc/init.d/homeproxy ] && /etc/init.d/homeproxy reload >/dev/null 2>&1 || true
fi
exit 0
endef

include $(TOPDIR)/feeds/luci/luci.mk

# call BuildPackage - OpenWrt buildroot signature
