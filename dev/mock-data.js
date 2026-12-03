/*
 * Interactive stateful mock backend for local preview and GitHub Pages live demo.
 */
(function(global) {
	'use strict';

	var now = Math.floor(Date.now() / 1000);
	var settings = {
		ui: {
			theme: 'vantage-auto',
			accent: '',
			refresh_interval: 2,
			rate_unit: 'auto',
			backdrop: 'grid',
			flow_particles: true,
			menu_position: 'homeproxy_first',
			show_idle_devices: false,
			visible_sections: 'kpi,topology,usage,charts,workspace'
		},
		clash: {
			enabled: true,
			port: '9099',
			hot_switch: true,
			test_url: 'https://www.gstatic.com/generate_204'
		},
		devices: []
	};

	var routingMode = 'custom';
	var activeMainNode = 'hp-node-self_dmit_eb';

	var nodes = [
		{ id: 'self_dmit_eb', tag: 'hp-node-self_dmit_eb', label: 'DMIT LAX Pro · VLESS', type: 'VLESS', delay_ms: 138 },
		{ id: 'jp_tokyo_hy2', tag: 'hp-node-jp_tokyo_hy2', label: 'Tokyo Edge · Hysteria2', type: 'Hysteria2', delay_ms: 46 },
		{ id: 'hk_bgp_vless', tag: 'hp-node-hk_bgp_vless', label: 'HongKong BGP · VLESS', type: 'VLESS', delay_ms: 34 },
		{ id: 'sg_direct_hy2', tag: 'hp-node-sg_direct_hy2', label: 'Singapore Direct · Hy2', type: 'Hysteria2', delay_ms: 68 },
		{ id: 'tw_hinet_hy2', tag: 'hp-node-tw_hinet_hy2', label: 'Taipei HiNet · Hy2', type: 'Hysteria2', delay_ms: 52 },
		{ id: 'us_sjc_vless', tag: 'hp-node-us_sjc_vless', label: 'SanJose Reality · VLESS', type: 'VLESS', delay_ms: 156 },
		{ id: 'direct-out', tag: 'direct-out', label: '直连 Direct', type: 'Direct', delay_ms: 8 }
	];

	var routingNodes = [
		{ id: 'rn_main', label: '主力节点组 (Main)', enabled: true, node: 'urltest', active_now_label: 'HongKong BGP · VLESS', active_delay_ms: 34, urltest_interval: 300, urltest_tolerance: 80, urltest_nodes: ['hk_bgp_vless', 'jp_tokyo_hy2', 'self_dmit_eb'], members: [{ id: 'hk_bgp_vless', tag: 'hp-node-hk_bgp_vless', label: 'HongKong BGP · VLESS', delay_ms: 34 }, { id: 'self_dmit_eb', tag: 'hp-node-self_dmit_eb', label: 'DMIT LAX Pro · VLESS', delay_ms: 138 }] },
		{ id: 'g_emby_lite', label: '🎬 Emby优选 (Top9+DMIT兜底)', enabled: true, node: 'urltest', active_now_label: 'Singapore Direct · Hy2', active_delay_ms: 68, urltest_interval: 600, urltest_tolerance: 150, urltest_nodes: ['sg_direct_hy2', 'jp_tokyo_hy2', 'self_dmit_eb'], members: [{ id: 'sg_direct_hy2', tag: 'hp-node-sg_direct_hy2', label: 'Singapore Direct · Hy2', delay_ms: 68 }, { id: 'self_dmit_eb', tag: 'hp-node-self_dmit_eb', label: 'DMIT LAX Pro · VLESS', delay_ms: 138 }] },
		{ id: 'rn_ai', label: 'AI / 开发专线 (US)', enabled: true, node: 'self_dmit_eb', active_now_label: 'DMIT LAX Pro · VLESS', active_delay_ms: 138, urltest_nodes: [], members: [] },
		{ id: 'rn_hk', label: '低延迟港线 (HK)', enabled: true, node: 'hk_bgp_vless', active_now_label: 'HongKong BGP · VLESS', active_delay_ms: 34, urltest_nodes: [], members: [] }
	];

	var mockUsage = {
		day_key: '2026-12-03',
		month_key: '2026-12',
		today: {
			total_rx: 4820000000, total_tx: 640000000, total: 5460000000,
			dmit_rx: 412000000, dmit_tx: 86000000, dmit_total: 498000000,
			outbounds: [
				{ tag: 'direct-out', label: '直连 Direct', kind: 'direct', rx: 2810000000, tx: 340000000, total: 3150000000 },
				{ tag: 'hp-node-sg_direct_hy2', label: 'Singapore Direct · Hy2', kind: 'proxy', rx: 1480000000, tx: 190000000, total: 1670000000 },
				{ tag: 'hp-node-self_dmit_eb', label: 'DMIT LAX Pro · VLESS', kind: 'proxy', rx: 412000000, tx: 86000000, total: 498000000 }
			],
			devices: [
				{ ip: '192.168.5.64', name: '客厅 Apple TV', rx: 2240000000, tx: 82000000, total: 2322000000 },
				{ ip: '192.168.5.111', name: 'MacBook Pro M4', rx: 1410000000, tx: 310000000, total: 1720000000 },
				{ ip: '192.168.5.101', name: 'Synology NAS', rx: 890000000, tx: 210000000, total: 1100000000 }
			]
		},
		month: {
			total_rx: 42800000000, total_tx: 5200000000, total: 48000000000,
			dmit_rx: 3820000000, dmit_tx: 620000000, dmit_total: 4440000000,
			outbounds: [
				{ tag: 'direct-out', label: '直连 Direct', kind: 'direct', rx: 26200000000, tx: 3100000000, total: 29300000000 },
				{ tag: 'hp-node-sg_direct_hy2', label: 'Singapore Direct · Hy2', kind: 'proxy', rx: 12100000000, tx: 1400000000, total: 13500000000 },
				{ tag: 'hp-node-self_dmit_eb', label: 'DMIT LAX Pro · VLESS', kind: 'proxy', rx: 3820000000, tx: 620000000, total: 4440000000 }
			],
			devices: [
				{ ip: '192.168.5.64', name: '客厅 Apple TV', rx: 19400000000, tx: 620000000, total: 20020000000 },
				{ ip: '192.168.5.111', name: 'MacBook Pro M4', rx: 12400000000, tx: 2800000000, total: 15200000000 }
			]
		}
	};

	var routingRules = [
		{ id: 'r_ai', label: 'OpenAI / Claude / Gemini', enabled: true, outbound: 'rn_ai', outbound_label: 'AI / 开发专线 (US)', domain_suffix: ['openai.com', 'anthropic.com', 'google.dev'], source_ip_cidr: [], rule_set: ['geosite-ai'], managed: false },
		{ id: 'r_media', label: 'Netflix / YouTube / Disney+', enabled: true, outbound: 'rn_media', outbound_label: '流媒体专用 (Tokyo)', domain_suffix: ['netflix.com', 'googlevideo.com'], source_ip_cidr: [], rule_set: ['geosite-streaming'], managed: false },
		{ id: 'r_gh', label: 'GitHub & Docker Hub', enabled: true, outbound: 'rn_hk', outbound_label: '低延迟港线 (HK)', domain_suffix: ['github.com', 'ghcr.io'], source_ip_cidr: [], rule_set: [], managed: false },
		{ id: 'hpd_dev_192_168_5_64', label: '[Dash] 客厅 Apple TV', enabled: true, outbound: 'rn_media', outbound_label: '流媒体专用 (Tokyo)', domain_suffix: [], source_ip_cidr: ['192.168.5.64'], rule_set: [], managed: true }
	];

	var devices = [
		{ ip: '192.168.5.111', mac: 'c8:80:6d:5a:1b:c7', name: 'MacBook Pro M4', hostname: 'macbook-pro', alias: 'MacBook Pro M4', icon: 'laptop', note: '主力开发机', online: true, baseRx: 4200000, baseTx: 680000, proxyShare: 0.72, domains: ['github.com', 'api.anthropic.com', 'generativelanguage.googleapis.com'], policy: { action: 'default', label: '跟随规则', target: '' } },
		{ ip: '192.168.5.64',  mac: 'cc:da:20:73:00:35', name: '客厅 Apple TV', hostname: 'apple-tv', alias: '客厅 Apple TV', icon: 'tv', note: '4K HDR', online: true, baseRx: 6800000, baseTx: 140000, proxyShare: 0.92, domains: ['rr3---sn.googlevideo.com', 'nflxvideo.net'], policy: { action: 'node', label: '流媒体专用 (Tokyo)', target: 'rn_media' } },
		{ ip: '192.168.5.201', mac: 'ba:12:2b:a2:3c:c8', name: 'iPhone 16 Pro', hostname: 'iphone', alias: 'iPhone 16 Pro', icon: 'phone', note: '', online: true, baseRx: 1450000, baseTx: 210000, proxyShare: 0.55, domains: ['x.com', 'telegram.org', 'wx.qq.com'], policy: { action: 'default', label: '跟随规则', target: '' } },
		{ ip: '192.168.5.124', mac: '00:0c:29:b7:91:f9', name: 'PVE Lab Server', hostname: 'pve-node1', alias: 'PVE Lab Server', icon: 'server', note: 'Docker + Tailscale', online: true, baseRx: 2100000, baseTx: 1250000, proxyShare: 0.35, tailscale: true, domains: ['registry-1.docker.io', '100.81.237.14'], policy: { action: 'default', label: '跟随规则', target: '' } },
		{ ip: '192.168.5.101', mac: 'cc:da:20:73:00:99', name: 'Synology NAS', hostname: 'ds923', alias: 'Synology NAS', icon: 'nas', note: '影音与备份', online: true, baseRx: 5200000, baseTx: 2400000, proxyShare: 0.05, domains: ['cn-hangzhou.aliyuncs.com', 'qbittorrent'], policy: { action: 'direct', label: '强制直连', target: 'direct-out' } },
		{ ip: '192.168.5.37',  mac: '54:ef:44:7c:65:95', name: 'Aqara Hub M3', hostname: 'aqara-m3', alias: 'Aqara Hub M3', icon: 'iot', note: '智能家居网关', online: true, baseRx: 18000, baseTx: 14000, proxyShare: 0, domains: ['aiot.aqara.cn'], policy: { action: 'direct', label: '强制直连', target: 'direct-out' } },
		{ ip: '192.168.5.211', mac: 'c4:f7:c1:07:61:75', name: 'iPad Air', hostname: 'ipad-air', alias: '', icon: 'tablet', note: '', online: false, baseRx: 0, baseTx: 0, proxyShare: 0, domains: [], policy: { action: 'default', label: '跟随规则', target: '' } }
	];

	var history = [];
	for (var i = 59; i >= 0; i--) {
		var wave = 0.65 + 0.35 * Math.sin(i * 0.28) + (Math.random() * 0.18);
		var prx = Math.round(9200000 * wave);
		var drx = Math.round(5400000 * (0.7 + 0.3 * Math.cos(i * 0.21)));
		var ttx = Math.round(2900000 * (0.6 + 0.4 * Math.sin(i * 0.35)));
		history.push({
			ts: now - i * 2,
			proxy_rx: prx,
			proxy_tx: Math.round(ttx * 0.42),
			direct_rx: drx,
			direct_tx: Math.round(ttx * 0.58),
			total_rx: prx + drx,
			total_tx: ttx,
			conns: 118 + Math.round(24 * Math.sin(i * 0.2))
		});
	}

	var activeConnections = [
		{ id: 'c1', source: 'clash', src_ip: '192.168.5.64', src_port: '52110', host: 'rr3---sn.googlevideo.com', dst_ip: '142.250.71.14', dst_port: '443', network: 'udp', outbound: 'hp-node-jp_tokyo_hy2', outbound_label: 'Tokyo Edge · Hysteria2', rule: 'rule_set: geosite-streaming', upload: 842100, download: 184520000 },
		{ id: 'c2', source: 'clash', src_ip: '192.168.5.111', src_port: '61422', host: 'api.anthropic.com', dst_ip: '160.79.104.10', dst_port: '443', network: 'tcp', outbound: 'hp-node-us_sjc_vless', outbound_label: 'SanJose Reality · VLESS', rule: 'domain_suffix: anthropic.com', upload: 1240000, download: 6420000 },
		{ id: 'c3', source: 'clash', src_ip: '192.168.5.111', src_port: '61488', host: 'github.com', dst_ip: '20.205.243.166', dst_port: '443', network: 'tcp', outbound: 'hp-node-hk_bgp_vless', outbound_label: 'HongKong BGP · VLESS', rule: 'domain_suffix: github.com', upload: 4120000, download: 38900000 },
		{ id: 'c4', source: 'clash', src_ip: '192.168.5.201', src_port: '49210', host: 'api.telegram.org', dst_ip: '149.154.167.220', dst_port: '443', network: 'tcp', outbound: activeMainNode, outbound_label: 'DMIT LAX Pro · VLESS', rule: 'default', upload: 310000, download: 4810000 },
		{ id: 'c5', source: 'conntrack', src_ip: '192.168.5.101', src_port: '55102', host: '223.5.5.5', dst_ip: '223.5.5.5', dst_port: '443', network: 'tcp', outbound: 'direct-out', outbound_label: '直连绕行', rule: 'nft-bypass', upload: 19200000, download: 94200000 },
		{ id: 'c6', source: 'conntrack', src_ip: '192.168.5.124', src_port: '41641', host: '100.81.237.14', dst_ip: '100.81.237.14', dst_port: '22', network: 'tcp', outbound: 'tailscale0', outbound_label: 'Tailscale 组网', rule: 'tailscale0', upload: 5210000, download: 12800000 }
	];

	function nodeByTag(tag) {
		return nodes.find(function(n) { return n.tag === tag; }) || nodes[0];
	}

	function jitter(v) {
		return Math.max(0, Math.round(v * (0.78 + Math.random() * 0.44)));
	}

	function buildSnapshot() {
		var ts = Math.floor(Date.now() / 1000);
		var activeMain = nodeByTag(activeMainNode);
		var totalRx = 0, totalTx = 0, proxyRx = 0, proxyTx = 0, directRx = 0, directTx = 0, tsRx = 0, tsTx = 0;

		var devOut = [];
		var d2l = [];
		var l2oMap = {};
		var outMap = {
			'direct-out': { tag: 'direct-out', label: '直连 Direct', type: 'Direct', kind: 'direct', delay_ms: 8, rx_bps: 0, tx_bps: 0, conn_count: 0, clients: [] },
			'tailscale0': { tag: 'tailscale0', label: 'Tailscale 组网', type: 'WireGuard', kind: 'tailscale', delay_ms: 19, rx_bps: 0, tx_bps: 0, conn_count: 0, clients: [] }
		};
		function ensureOb(tag) {
			if (!outMap[tag]) {
				var n = nodeByTag(tag);
				outMap[tag] = { tag: n.tag, label: n.label, type: n.type, kind: 'proxy', delay_ms: n.delay_ms, rx_bps: 0, tx_bps: 0, conn_count: 0, clients: [] };
			}
			return outMap[tag];
		}
		ensureOb(activeMain.tag);

		var proxyDevs = 0, activeDevs = 0;
		devices.forEach(function(d) {
			var rx = d.online ? jitter(d.baseRx) : 0;
			var tx = d.online ? jitter(d.baseTx) : 0;
			var pShare = (d.policy.action === 'direct') ? 0 : (d.policy.action === 'node' ? 0.95 : d.proxyShare);
			var pRx = Math.round(rx * pShare), pTx = Math.round(tx * pShare);
			var dRx = rx - pRx, dTx = tx - pTx;

			totalRx += rx; totalTx += tx;
			proxyRx += pRx; proxyTx += pTx;

			var targetProxyTag = activeMain.tag;
			if (d.ip === '192.168.5.64') targetProxyTag = 'hp-node-jp_tokyo_hy2';
			else if (d.ip === '192.168.5.111') targetProxyTag = 'hp-node-hk_bgp_vless';

			var outs = [];
			if (d.online) activeDevs++;
			if (pRx + pTx > 0) {
				proxyDevs++;
				outs.push(targetProxyTag);
				d2l.push({ from: d.ip, to: 'proxy', kind: 'proxy', rx_bps: pRx, tx_bps: pTx, conn_count: 14 });
				var ob = ensureOb(targetProxyTag);
				ob.rx_bps += pRx; ob.tx_bps += pTx; ob.conn_count += 14; ob.clients.push(d.ip);
				var lk = 'proxy->' + targetProxyTag;
				if (!l2oMap[lk]) l2oMap[lk] = { from: 'proxy', to: targetProxyTag, kind: 'proxy', rx_bps: 0, tx_bps: 0, conn_count: 0 };
				l2oMap[lk].rx_bps += pRx; l2oMap[lk].tx_bps += pTx; l2oMap[lk].conn_count += 14;
			}
			if (d.tailscale && d.online) {
				var tr = Math.round(dRx * 0.4), tt = Math.round(dTx * 0.4);
				tsRx += tr; tsTx += tt;
				dRx -= tr; dTx -= tt;
				outs.push('tailscale0');
				d2l.push({ from: d.ip, to: 'tailscale', kind: 'tailscale', rx_bps: tr, tx_bps: tt, conn_count: 6 });
				outMap['tailscale0'].rx_bps += tr; outMap['tailscale0'].tx_bps += tt; outMap['tailscale0'].conn_count += 6; outMap['tailscale0'].clients.push(d.ip);
				l2oMap['tailscale->tailscale0'] = { from: 'tailscale', to: 'tailscale0', kind: 'tailscale', rx_bps: tsRx, tx_bps: tsTx, conn_count: 6 };
			}
			if (dRx + dTx > 0) {
				directRx += dRx; directTx += dTx;
				outs.push('direct-out');
				d2l.push({ from: d.ip, to: 'direct', kind: 'direct', rx_bps: dRx, tx_bps: dTx, conn_count: 9 });
				outMap['direct-out'].rx_bps += dRx; outMap['direct-out'].tx_bps += dTx; outMap['direct-out'].conn_count += 9; outMap['direct-out'].clients.push(d.ip);
				l2oMap['direct->direct-out'] = { from: 'direct', to: 'direct-out', kind: 'direct', rx_bps: directRx, tx_bps: directTx, conn_count: outMap['direct-out'].conn_count };
			}

			devOut.push({
				ip: d.ip, mac: d.mac, name: d.alias || d.name, hostname: d.hostname, alias: d.alias,
				icon: d.icon, note: d.note, online: d.online, policy: d.policy,
				rx_bps: rx, tx_bps: tx, proxy_bps: pRx + pTx, direct_bps: dRx + dTx,
				conn_count: d.online ? (pRx > 0 ? 23 : 9) : 0,
				proxy_conns: pRx > 0 ? 14 : 0, direct_conns: dRx > 0 ? 9 : 0,
				outbounds: outs, top_domains: d.domains
			});
		});

		history.push({
			ts: ts, proxy_rx: proxyRx, proxy_tx: proxyTx,
			direct_rx: directRx + tsRx, direct_tx: directTx + tsTx,
			total_rx: totalRx, total_tx: totalTx, conns: 128 + Math.round(Math.random() * 14)
		});
		if (history.length > 120) history.shift();

		return {
			ts: ts,
			router: {
				hostname: 'openwrt', model: 'Phicomm N1', lan_ip: '192.168.5.29', gw_ip: '192.168.5.1',
				uptime: 974200 + (ts - now), load: [0.14, 0.11, 0.08], cpu_pct: 6 + Math.round(Math.random() * 5),
				mem_total_kb: 1830428, mem_avail_kb: 1514000, sb_running: true, sb_rss_kb: 64200, sb_ver: '1.14.4'
			},
			clash_api: { enabled: settings.clash.enabled, reachable: settings.clash.enabled, hot_switch: settings.clash.hot_switch },
			homeproxy: {
				routing_mode: routingMode, proxy_mode: 'redirect_tproxy', active_scene: 'daily',
				main_node: activeMain.id, main_node_label: activeMain.label,
				default_outbound: 'rn_main', default_outbound_label: activeMain.label,
				node_count: nodes.length, rule_count: routingRules.length
			},
			usage: mockUsage,
			kpi: {
				total_rx_bps: totalRx, total_tx_bps: totalTx,
				proxy_rx_bps: proxyRx, proxy_tx_bps: proxyTx, direct_rx_bps: directRx,
				active_devices: activeDevs, proxy_devices: proxyDevs, total_devices: devices.length,
				proxy_conns: 84, direct_conns: 48, total_conns: 132
			},
			selectors: {
				'main-out': {
					tag: 'main-out', label: '主力出站组 (Selector)', type: 'Selector',
					now: activeMain.tag, now_label: activeMain.label,
					all: nodes.map(function(n) { return { tag: n.tag, label: n.label, type: n.type, delay_ms: n.delay_ms }; })
				}
			},
			devices: devOut,
			lanes: [
				{ id: 'proxy', label: routingMode === 'custom' ? '规则代理' : 'GFW / 代理分流', kind: 'proxy', rx_bps: proxyRx, tx_bps: proxyTx, conn_count: 84, device_count: proxyDevs },
				{ id: 'direct', label: '直连绕行', kind: 'direct', rx_bps: directRx, tx_bps: directTx, conn_count: 42, device_count: activeDevs },
				{ id: 'tailscale', label: 'Tailscale 组网', kind: 'tailscale', rx_bps: tsRx, tx_bps: tsTx, conn_count: 6, device_count: 1 }
			],
			outbounds: Object.keys(outMap).map(function(k) { return outMap[k]; }).sort(function(a, b) { return (b.rx_bps + b.tx_bps) - (a.rx_bps + a.tx_bps); }),
			edges: { dev_to_lane: d2l, lane_to_out: Object.keys(l2oMap).map(function(k) { return l2oMap[k]; }) },
			history: history
		};
	}

	global.__HP_DASH_MOCK__ = {
		getSnapshot: buildSnapshot,
		getUsage: function() { return mockUsage; },
		resetUsage: function() { return { ok: true, usage: mockUsage }; },
		diagnoseRoute: function(domain, ip) {
			var hit = routingRules.find(function(r) {
				return r.enabled && (r.domain_suffix || []).some(function(s) { return domain && domain.indexOf(s) !== -1; });
			});
			return {
				ok: true, mode: routingMode,
				matched_rule: hit ? hit.label : '默认兜底出站',
				match_reason: hit ? ('domain_suffix: ' + domain) : (domain || ip || 'default'),
				chain: { outbound: hit ? hit.outbound : 'rn_main', label: hit ? hit.outbound_label : '主力节点组', leaf_label: 'Singapore Direct · Hy2', delay_ms: 68 }
			};
		},
		updateSubscriptions: function() { return { ok: true, before: nodes.length, after: nodes.length }; },
		applyScene: function(scene) {
			if (scene === 'dmit_emergency') routingMode = 'global';
			else if (scene === 'direct') routingMode = 'gfwlist';
			else routingMode = 'custom';
			return { ok: true, scene: scene };
		},
		getConnections: function(opts) {
			opts = opts || {};
			var q = (opts.search || '').toLowerCase();
			var list = activeConnections.filter(function(c) {
				if (opts.ip && c.src_ip !== opts.ip) return false;
				if (q && (c.src_ip + ' ' + c.host + ' ' + c.rule + ' ' + c.outbound_label).toLowerCase().indexOf(q) === -1) return false;
				return true;
			});
			return { clash_reachable: true, total: list.length, connections: list };
		},
		closeConnection: function(id) {
			if (!id) activeConnections = activeConnections.filter(function(c) { return c.source !== 'clash'; });
			else activeConnections = activeConnections.filter(function(c) { return c.id !== id; });
			return { ok: true };
		},
		getOrchestration: function() {
			return {
				routing_mode: routingMode, proxy_mode: 'redirect_tproxy',
				main_node: nodeByTag(activeMainNode).id, default_outbound: 'rn_main',
				nodes: nodes, routing_nodes: routingNodes, routing_rules: routingRules,
				clash_reachable: true
			};
		},
		hotSwitch: function(group, target, persist) {
			activeMainNode = target;
			return { ok: true, group: group, target: target, persisted: !!persist };
		},
		testDelay: function(tag, tags) {
			var list = tag ? [tag] : (tags || []);
			var res = {};
			list.forEach(function(t) {
				var n = nodeByTag(t);
				var d = Math.max(12, Math.round((n.delay_ms || 80) * (0.85 + Math.random() * 0.3)));
				n.delay_ms = d;
				res[t] = { ok: true, delay: d };
			});
			return { ok: true, results: res };
		},
		applyOrchestration: function(ch) {
			ch = ch || {};
			if (ch.routing_mode) routingMode = ch.routing_mode;
			(ch.device_policies || []).forEach(function(dp) {
				var dev = devices.find(function(x) { return x.ip === dp.ip; });
				if (dev) {
					var lbl = dp.action === 'direct' ? '强制直连' : (dp.action === 'block' ? '已阻断' : (dp.action === 'node' ? dp.target : '跟随规则'));
					dev.policy = { action: dp.action, label: lbl, target: dp.target || '' };
				}
			});
			(ch.rule_ops || []).forEach(function(op) {
				if (op.op === 'toggle') {
					var r = routingRules.find(function(x) { return x.id === op.id; });
					if (r) r.enabled = !!op.enabled;
				} else if (op.op === 'set_outbound') {
					var r2 = routingRules.find(function(x) { return x.id === op.id; });
					if (r2) r2.outbound = op.outbound;
				} else if (op.op === 'delete') {
					routingRules = routingRules.filter(function(x) { return x.id !== op.id; });
				} else if (op.op === 'create') {
					routingRules.unshift({
						id: 'hpd_rule_' + Date.now(), label: op.label, enabled: true,
						outbound: op.outbound, outbound_label: op.outbound,
						domain_suffix: op.domain_suffix || [], source_ip_cidr: op.source_ip_cidr || [],
						rule_set: [], managed: true
					});
				}
			});
			return { ok: true, reloaded: true };
		},
		getSettings: function() { return JSON.parse(JSON.stringify(settings)); },
		saveSettings: function(payload) {
			if (payload.ui) Object.assign(settings.ui, payload.ui);
			if (payload.clash) Object.assign(settings.clash, payload.clash);
			if (payload.device_alias && payload.device_alias.ip) {
				var d = devices.find(function(x) { return x.ip === payload.device_alias.ip; });
				if (d) {
					d.alias = payload.device_alias.alias || d.name;
					d.icon = payload.device_alias.icon || d.icon;
					d.note = payload.device_alias.note || '';
				}
			}
			return { ok: true, menu_changed: false, clash_changed: false };
		}
	};
})(window);
