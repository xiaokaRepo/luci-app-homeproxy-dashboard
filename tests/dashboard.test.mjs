import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const rootDir = path.resolve(import.meta.dirname, '..');

function loadLuciModule(relPath, depMap = {}) {
	const full = path.join(rootDir, relPath);
	const raw = fs.readFileSync(full, 'utf8');
	const reqRe = /['"]require\s+([a-zA-Z0-9_.-]+)(?:\s+as\s+([a-zA-Z0-9_$]+))?['"]\s*;?/g;
	const deps = [];
	let m;
	while ((m = reqRe.exec(raw)) !== null) {
		deps.push({ mod: m[1], alias: m[2] || m[1].split('.').pop() });
	}
	const cleaned = raw.replace(reqRe, '');
	const makeExtendable = (proto = {}) => ({
		extend: (p) => Object.assign({}, proto, p)
	});
	const builtins = {
		baseclass: makeExtendable(),
		view: makeExtendable(),
		rpc: { declare: () => () => Promise.resolve({}) },
		...depMap
	};
	const sandbox = {
		window: { matchMedia: () => ({ matches: true }) },
		document: {
			documentElement: {
				getAttribute: () => null,
				hasAttribute: () => false,
				setAttribute: () => {}
			},
			createElement: () => ({ setAttribute: () => {}, innerHTML: '', className: '' }),
			querySelector: () => null
		},
		console,
		Math,
		Date,
		Promise,
		Number,
		String,
		Object,
		Array,
		JSON
	};
	const fn = vm.runInNewContext(`(function(${deps.map(d => d.alias).join(',')}){\n${cleaned}\n})`, sandbox);
	return fn(...deps.map(d => builtins[d.mod] || builtins[d.alias] || {}));
}

test('All JSON config/ACL/menu files are valid JSON', () => {
	const files = [
		'root/usr/share/luci/menu.d/luci-app-homeproxy-dashboard.json',
		'root/usr/share/rpcd/acl.d/luci-app-homeproxy-dashboard.json'
	];
	for (const f of files) {
		const parsed = JSON.parse(fs.readFileSync(path.join(rootDir, f), 'utf8'));
		assert.equal(typeof parsed, 'object');
	}
});

test('fmt.js formats bitrates, byte rates, bytes, uptime, and latency tones', () => {
	const fmt = loadLuciModule('htdocs/luci-static/resources/homeproxy-dashboard/fmt.js');
	assert.equal(fmt.formatRate(125000, 'bits'), '1.00 Mbit/s');
	assert.equal(fmt.formatRate(1048576, 'bytes'), '1.00 MB/s');
	assert.equal(fmt.formatBytes(1536), '1.5 KB');
	assert.equal(fmt.formatUptime(90061), '1d 1h');
	assert.equal(fmt.delayTone(45), 'ok');
	assert.equal(fmt.delayTone(180), 'warn');
	assert.equal(fmt.delayTone(420), 'err');
	assert.equal(fmt.modeLabel('custom'), '自定义编排');
});

test('themes.js exposes 6 themes including vantage-auto', () => {
	const themes = loadLuciModule('htdocs/luci-static/resources/homeproxy-dashboard/themes.js');
	assert.equal(themes.THEMES.length, 6);
	assert.equal(themes.THEMES[0].id, 'vantage-auto');
	assert.equal(themes.isDarkNow('vantage-dark'), true);
	assert.equal(themes.isDarkNow('vantage-light'), false);
});

test('mock-data.js produces complete snapshot and supports hotSwitch + orchestration', () => {
	const ctx = { window: {}, Date, Math, JSON, Object, Array, String };
	vm.runInNewContext(fs.readFileSync(path.join(rootDir, 'dev/mock-data.js'), 'utf8'), ctx);
	const mock = ctx.window.__HP_DASH_MOCK__;
	assert.ok(mock);
	const snap = mock.getSnapshot();
	assert.ok(snap.devices.length >= 5);
	assert.ok(snap.lanes.length >= 2);
	assert.ok(snap.outbounds.length >= 2);
	assert.ok(snap.history.length >= 50);

	const sw = mock.hotSwitch('main-out', 'hp-node-jp_tokyo_hy2', true);
	assert.equal(sw.ok, true);
	const snap2 = mock.getSnapshot();
	assert.equal(snap2.selectors['main-out'].now, 'hp-node-jp_tokyo_hy2');

	const ap = mock.applyOrchestration({
		routing_mode: 'gfwlist',
		device_policies: [{ ip: '192.168.5.111', action: 'direct' }]
	});
	assert.equal(ap.ok, true);
	assert.equal(mock.getOrchestration().routing_mode, 'gfwlist');

	const diag = mock.diagnoseRoute('openai.com', '192.168.5.111');
	assert.equal(diag.ok, true);
	assert.ok(diag.chain.label);
	assert.equal(mock.applyScene('daily').ok, true);
	assert.ok(mock.getUsage().today.dmit_total > 0);
});

test('All LuCI frontend JS files parse cleanly without syntax errors', () => {
	const jsFiles = [
		'htdocs/luci-static/resources/homeproxy-dashboard/fmt.js',
		'htdocs/luci-static/resources/homeproxy-dashboard/api.js',
		'htdocs/luci-static/resources/homeproxy-dashboard/themes.js',
		'htdocs/luci-static/resources/homeproxy-dashboard/backdrop.js',
		'htdocs/luci-static/resources/homeproxy-dashboard/charts.js',
		'htdocs/luci-static/resources/homeproxy-dashboard/topology.js',
		'htdocs/luci-static/resources/homeproxy-dashboard/orchestrator.js',
		'htdocs/luci-static/resources/view/homeproxy/dashboard.js'
	];
	for (const f of jsFiles) {
		const raw = fs.readFileSync(path.join(rootDir, f), 'utf8');
		const cleaned = raw.replace(/['"]require\s+[^'"]+['"]\s*;?/g, '');
		assert.doesNotThrow(() => new vm.Script(`(function(){\n${cleaned}\n})`), f);
	}
});
