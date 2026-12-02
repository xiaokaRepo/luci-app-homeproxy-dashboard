'use strict';
'require baseclass';

/*
 * Formatting helpers and inline crisp SVG icon library for HomeProxy Dashboard.
 */

var DEVICE_ICONS = {
	phone:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M10 18h4"/></svg>',
	tablet:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="18" rx="2.5"/><circle cx="12" cy="17.5" r=".7" fill="currentColor"/></svg>',
	laptop:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="11" rx="1.8"/><path d="M2 19h20"/></svg>',
	desktop: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
	nas:     '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="3" width="16" height="7" rx="1.5"/><rect x="4" y="14" width="16" height="7" rx="1.5"/><circle cx="8" cy="6.5" r=".8" fill="currentColor"/><circle cx="8" cy="17.5" r=".8" fill="currentColor"/><path d="M12 6.5h4M12 17.5h4"/></svg>',
	server:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="5.5" rx="1.2"/><rect x="3" y="9.25" width="18" height="5.5" rx="1.2"/><rect x="3" y="15.5" width="18" height="5.5" rx="1.2"/><circle cx="7" cy="5.75" r=".7" fill="currentColor"/><circle cx="7" cy="12" r=".7" fill="currentColor"/><circle cx="7" cy="18.25" r=".7" fill="currentColor"/></svg>',
	tv:      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 20h8"/></svg>',
	router:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="13" width="18" height="7" rx="2"/><path d="M7 13V7M17 13V7M9.5 9.5a3.5 3.5 0 0 1 5 0"/><circle cx="7" cy="16.5" r=".8" fill="currentColor"/><circle cx="11" cy="16.5" r=".8" fill="currentColor"/></svg>',
	iot:     '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4M4.9 4.9l2.8 2.8M16.3 16.3l2.8 2.8M19.1 4.9l-2.8 2.8M7.7 16.3l-2.8 2.8"/></svg>'
};

var UI_ICONS = {
	engine:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Z"/><path d="M12 12 4 7.5M12 12l8-4.5M12 12v9"/></svg>',
	bolt:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7l1-8Z"/></svg>',
	globe:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a13 13 0 0 1 0 18M12 3a13 13 0 0 0 0 18"/></svg>',
	shield:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3 5 6v6c0 5 3.5 8 7 9 3.5-1 7-4 7-9V6l-7-3Z"/></svg>',
	sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/><circle cx="9" cy="6" r="2" fill="var(--hpd-s2)"/><circle cx="15" cy="12" r="2" fill="var(--hpd-s2)"/><circle cx="11" cy="18" r="2" fill="var(--hpd-s2)"/></svg>',
	palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="9" cy="9" r="1.2" fill="currentColor"/><circle cx="15" cy="9" r="1.2" fill="currentColor"/><circle cx="8.5" cy="14" r="1.2" fill="currentColor"/><circle cx="14.5" cy="15" r="1.6" fill="currentColor"/></svg>',
	pulse:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h4l2.5-6 4 12 2.5-6H21"/></svg>',
	close:   '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
	refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>',
	direct:  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
	tail:    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="6" cy="6" r="2"/><circle cx="12" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="6" cy="12" r="2"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="18" cy="12" r="2"/><circle cx="12" cy="18" r="2"/></svg>'
};

function resolveUnitMode(pref) {
	if (pref === 'bits' || pref === 'bytes') return pref;
	var vt = document.documentElement.getAttribute('data-vt-units');
	if (vt === 'bytes' || vt === 'si-bytes') return 'bytes';
	return 'bits';
}

function formatRate(bytesPerSec, unitPref) {
	var v = Math.max(0, Number(bytesPerSec) || 0);
	var mode = resolveUnitMode(unitPref);
	if (mode === 'bytes') {
		if (v < 1024) return Math.round(v) + ' B/s';
		if (v < 1024 * 1024) return (v / 1024).toFixed(v < 10240 ? 1 : 0) + ' KB/s';
		if (v < 1024 * 1024 * 1024) return (v / (1024 * 1024)).toFixed(v < 10 * 1024 * 1024 ? 2 : 1) + ' MB/s';
		return (v / (1024 * 1024 * 1024)).toFixed(2) + ' GB/s';
	}
	var bits = v * 8;
	if (bits < 1000) return Math.round(bits) + ' bit/s';
	if (bits < 1e6) return (bits / 1e3).toFixed(bits < 1e4 ? 1 : 0) + ' kbit/s';
	if (bits < 1e9) return (bits / 1e6).toFixed(bits < 1e7 ? 2 : 1) + ' Mbit/s';
	return (bits / 1e9).toFixed(2) + ' Gbit/s';
}

function formatBytes(bytes) {
	var v = Math.max(0, Number(bytes) || 0);
	if (v < 1024) return Math.round(v) + ' B';
	if (v < 1048576) return (v / 1024).toFixed(1) + ' KB';
	if (v < 1073741824) return (v / 1048576).toFixed(1) + ' MB';
	return (v / 1073741824).toFixed(2) + ' GB';
}

function formatMemKB(kb) {
	var m = (Number(kb) || 0) / 1024;
	if (m < 1024) return Math.round(m) + ' MiB';
	return (m / 1024).toFixed(2) + ' GiB';
}

function formatUptime(sec) {
	var s = Math.max(0, Math.floor(Number(sec) || 0));
	var d = Math.floor(s / 86400);
	var h = Math.floor((s % 86400) / 3600);
	var m = Math.floor((s % 3600) / 60);
	if (d > 0) return d + 'd ' + h + 'h';
	if (h > 0) return h + 'h ' + m + 'm';
	return m + 'm';
}

function formatDelay(ms) {
	if (ms === null || ms === undefined || ms <= 0) return '--';
	return Math.round(ms) + ' ms';
}

function delayTone(ms) {
	if (ms === null || ms === undefined || ms <= 0) return 'muted';
	if (ms < 120) return 'ok';
	if (ms < 280) return 'warn';
	return 'err';
}

function modeLabel(mode) {
	var map = {
		gfwlist: 'GFWList 分流',
		bypass_mainland_china: '绕过大陆',
		custom: '自定义编排',
		global: '全局代理'
	};
	return map[mode] || mode || '未知';
}

function clamp(v, lo, hi) {
	return v < lo ? lo : (v > hi ? hi : v);
}

function svgEl(markup, cls) {
	var span = document.createElement('span');
	span.className = 'hpd-ico' + (cls ? ' ' + cls : '');
	span.setAttribute('aria-hidden', 'true');
	span.innerHTML = markup;
	return span;
}

function deviceIcon(type, cls) {
	return svgEl(DEVICE_ICONS[type] || DEVICE_ICONS.desktop, cls);
}

function uiIcon(name, cls) {
	return svgEl(UI_ICONS[name] || UI_ICONS.globe, cls);
}

function devicePaletteColor(ip) {
	var colors = ['#2dd4bf', '#6cb4ff', '#c8f031', '#f5b84a', '#a78bfa', '#fb7185', '#34d399', '#38bdf8'];
	var hash = 0;
	var s = String(ip || '');
	for (var i = 0; i < s.length; i++)
		hash = ((hash << 5) - hash + s.charCodeAt(i)) | 0;
	return colors[Math.abs(hash) % colors.length];
}

return baseclass.extend({
	DEVICE_ICONS: DEVICE_ICONS,
	UI_ICONS: UI_ICONS,
	resolveUnitMode: resolveUnitMode,
	formatRate: formatRate,
	formatBytes: formatBytes,
	formatMemKB: formatMemKB,
	formatUptime: formatUptime,
	formatDelay: formatDelay,
	delayTone: delayTone,
	modeLabel: modeLabel,
	clamp: clamp,
	deviceIcon: deviceIcon,
	uiIcon: uiIcon,
	devicePaletteColor: devicePaletteColor
});
