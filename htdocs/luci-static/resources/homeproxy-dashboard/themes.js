'use strict';
'require baseclass';

/*
 * Multi-theme engine with native luci-theme-vantage auto-sync.
 * Watches html[data-darkmode], html[data-vt-backdrop], html[data-vt-units]
 * so toggling Vantage's top-bar mode updates the dashboard immediately.
 */

var THEMES = [
	{
		id: 'vantage-auto',
		name: 'Vantage 跟随',
		desc: '自动同步 Vantage 亮/暗与系统配色',
		swatches: ['#15171a', '#c8f031', '#2dd4bf', '#6cb4ff']
	},
	{
		id: 'vantage-dark',
		name: 'Vantage 暗黑',
		desc: '炭黑仪表台 + 荧光青柠信号色',
		swatches: ['#0d0e10', '#c8f031', '#2dd4bf', '#a78bfa']
	},
	{
		id: 'vantage-light',
		name: 'Vantage 浅白',
		desc: '冷灰纸白 + 橄榄绿高精度面板',
		swatches: ['#f8f9fa', '#4b6600', '#0b7f6c', '#1c64c4']
	},
	{
		id: 'cyber-teal',
		name: 'Cyber 赛博青',
		desc: '深海夜空 + 电光青与紫罗兰流线',
		swatches: ['#08101c', '#22d3ee', '#a78bfa', '#34d399']
	},
	{
		id: 'nordic-slate',
		name: 'Nordic 柔雾',
		desc: '北欧低饱和灰蓝，长时间盯屏护眼',
		swatches: ['#1b222c', '#88c0d0', '#a3be8c', '#ebcb8b']
	},
	{
		id: 'amber-ops',
		name: 'Amber 暖琥珀',
		desc: '黑曜石终端 + 暖琥珀专业监控风格',
		swatches: ['#12100e', '#f59e0b', '#10b981', '#60a5fa']
	}
];

function isVantageActive() {
	var r = document.documentElement;
	return !!(r.hasAttribute('data-vt-look-save') || r.hasAttribute('data-darkmode') || document.querySelector('link[href*="vantage.css"]'));
}

function isDarkNow(themeId) {
	if (themeId === 'vantage-light') return false;
	if (themeId === 'vantage-dark' || themeId === 'cyber-teal' || themeId === 'nordic-slate' || themeId === 'amber-ops')
		return true;
	var dm = document.documentElement.getAttribute('data-darkmode');
	if (dm === 'true') return true;
	if (dm === 'false') return false;
	return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
}

function apply(rootEl, themeId, accentHex) {
	if (!rootEl) return;
	var tid = themeId || 'vantage-auto';
	var dark = isDarkNow(tid);
	rootEl.setAttribute('data-hpd-theme', tid);
	rootEl.setAttribute('data-hpd-dark', dark ? 'true' : 'false');
	rootEl.setAttribute('data-hpd-vantage', isVantageActive() ? 'true' : 'false');

	if (accentHex && /^#[0-9a-fA-F]{6}$/.test(accentHex)) {
		rootEl.style.setProperty('--hpd-accent', accentHex);
		rootEl.style.setProperty('--hpd-accent-text', accentHex);
		rootEl.style.setProperty('--hpd-accent-line', accentHex);
	} else {
		rootEl.style.removeProperty('--hpd-accent');
		rootEl.style.removeProperty('--hpd-accent-text');
		rootEl.style.removeProperty('--hpd-accent-line');
	}
}

function observeVantage(callback) {
	var observer = new MutationObserver(function() {
		if (typeof callback === 'function') callback();
	});
	observer.observe(document.documentElement, {
		attributes: true,
		attributeFilter: ['data-darkmode', 'data-theme', 'data-vt-backdrop', 'data-vt-units', 'data-vt-rates']
	});
	var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
	var mqHandler = function() {
		if (typeof callback === 'function') callback();
	};
	if (mq && mq.addEventListener) mq.addEventListener('change', mqHandler);
	return function disconnect() {
		observer.disconnect();
		if (mq && mq.removeEventListener) mq.removeEventListener('change', mqHandler);
	};
}

return baseclass.extend({
	THEMES: THEMES,
	isVantageActive: isVantageActive,
	isDarkNow: isDarkNow,
	apply: apply,
	observeVantage: observeVantage
});
