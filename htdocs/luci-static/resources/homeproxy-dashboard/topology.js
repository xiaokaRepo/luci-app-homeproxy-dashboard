'use strict';
'require baseclass';
'require homeproxy-dashboard.fmt as fmt';
'require homeproxy-dashboard.backdrop as backdrop';

/*
 * Interactive Vantage-style Live Traffic Flow Path.
 * - Desktop: 3-column flow topology (Devices -> HomeProxy Engine & Lanes -> Outbounds)
 *   with SVG cubic Bezier wires + Canvas traveling traffic particles + ambient circuit backdrop.
 * - Mobile (<= 720px): Automatically switches to a touch-friendly vertical flow stack,
 *   with a one-tap toggle to inspect the full horizontal topology canvas.
 */

var LANE_COLORS = {
	proxy:     '--hpd-accent',
	direct:    '--hpd-ok',
	tailscale: '--hpd-info',
	block:     '--hpd-err'
};

function create(container, callbacks) {
	callbacks = callbacks || {};

	var state = {
		snapshot: null,
		settings: {},
		filter: 'all',      /* all | proxy | direct */
		search: '',
		forceCanvas: false, /* allow mobile users to toggle into horizontal canvas */
		hoverTarget: null,  /* { type: 'device'|'lane'|'outbound', id: '...' } */
		wires: [],          /* computed wire geometry for particle animation */
		particles: []
	};

	container.innerHTML = '';
	var shell = document.createElement('div');
	shell.className = 'hpd-card hpd-topo-card';

	/* Card Header */
	var header = document.createElement('div');
	header.className = 'hpd-card-hd hpd-topo-hd';
	header.innerHTML =
		'<div class="hpd-card-title">' +
			'<span class="hpd-card-ico"></span>' +
			'<span>实时数据流向 · Traffic Path</span>' +
			'<span class="hpd-pill hpd-pill-subtle" data-role="topo-count">0 设备</span>' +
		'</div>' +
		'<div class="hpd-topo-controls">' +
			'<input type="search" class="hpd-input hpd-input-sm" data-role="topo-search" placeholder="筛选设备 / IP / 域名…">' +
			'<div class="hpd-seg" role="tablist">' +
				'<button type="button" class="hpd-seg-btn is-active" data-filter="all">全部</button>' +
				'<button type="button" class="hpd-seg-btn" data-filter="proxy">代理</button>' +
				'<button type="button" class="hpd-seg-btn" data-filter="direct">直连</button>' +
			'</div>' +
			'<button type="button" class="hpd-btn hpd-btn-sm hpd-mobile-only" data-role="toggle-mode">画布视图</button>' +
		'</div>';
	header.querySelector('.hpd-card-ico').appendChild(fmt.uiIcon('pulse'));

	/* Stage container (holds backdrop canvas, SVG wire layer, particle canvas, and 3-tier DOM grid) */
	var stage = document.createElement('div');
	stage.className = 'hpd-topo-stage';

	var wireSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
	wireSvg.setAttribute('class', 'hpd-wire-svg');
	wireSvg.setAttribute('aria-hidden', 'true');

	var particleCanvas = document.createElement('canvas');
	particleCanvas.className = 'hpd-particle-canvas';
	particleCanvas.setAttribute('aria-hidden', 'true');

	var grid = document.createElement('div');
	grid.className = 'hpd-topo-grid';

	var mobileStack = document.createElement('div');
	mobileStack.className = 'hpd-topo-mobile';

	stage.appendChild(wireSvg);
	stage.appendChild(particleCanvas);
	stage.appendChild(grid);
	stage.appendChild(mobileStack);

	/* Legend footer */
	var legend = document.createElement('div');
	legend.className = 'hpd-topo-legend';
	legend.innerHTML =
		'<div class="hpd-legend-items">' +
			'<span><i style="background:var(--hpd-accent)"></i>代理通道</span>' +
			'<span><i style="background:var(--hpd-ok)"></i>直连绕行</span>' +
			'<span><i style="background:var(--hpd-info)"></i>Tailscale</span>' +
			'<span><i style="background:var(--hpd-err)"></i>阻断拦截</span>' +
		'</div>' +
		'<div class="hpd-legend-hint">点击任意设备可编排路由 · 点击出站节点可毫秒热切</div>';

	shell.appendChild(header);
	shell.appendChild(stage);
	shell.appendChild(legend);
	container.appendChild(shell);

	/* Mount Vantage-style ambient circuit backdrop */
	var bg = backdrop.mount(stage, function() {
		var kpi = state.snapshot ? state.snapshot.kpi : null;
		var bps = kpi ? ((kpi.total_rx_bps || 0) + (kpi.total_tx_bps || 0)) : 0;
		/* Logarithmic level 0..1 from 10 KB/s to 20 MB/s */
		var lvl = bps > 0 ? fmt.clamp((Math.log10(bps + 1) - 3.5) / 4.2, 0.12, 1) : 0.12;
		return {
			backdrop: (state.settings && state.settings.backdrop) || 'grid',
			level: lvl
		};
	});

	/* Header event listeners */
	var searchEl = header.querySelector('[data-role="topo-search"]');
	searchEl.addEventListener('input', function() {
		state.search = (searchEl.value || '').trim().toLowerCase();
		renderNodes();
	});

	header.querySelectorAll('[data-filter]').forEach(function(btn) {
		btn.addEventListener('click', function() {
			state.filter = btn.getAttribute('data-filter');
			header.querySelectorAll('[data-filter]').forEach(function(b) {
				b.classList.toggle('is-active', b === btn);
			});
			renderNodes();
		});
	});

	var modeBtn = header.querySelector('[data-role="toggle-mode"]');
	modeBtn.addEventListener('click', function() {
		state.forceCanvas = !state.forceCanvas;
		stage.classList.toggle('is-force-canvas', state.forceCanvas);
		modeBtn.textContent = state.forceCanvas ? '纵向视图' : '画布视图';
		requestAnimationFrame(drawWires);
	});

	function isMobileStack() {
		return window.innerWidth <= 720 && !state.forceCanvas;
	}

	function filteredDevices(snap) {
		var list = (snap && snap.devices) ? snap.devices : [];
		var showIdle = !!(state.settings && state.settings.show_idle_devices);
		return list.filter(function(d) {
			if (!showIdle && !d.online && d.conn_count === 0 && (d.rx_bps + d.tx_bps) === 0)
				return false;
			if (state.filter === 'proxy' && d.proxy_conns === 0 && d.proxy_bps === 0)
				return false;
			if (state.filter === 'direct' && d.direct_conns === 0 && d.direct_bps === 0)
				return false;
			if (state.search) {
				var hay = [d.name, d.ip, d.mac, d.hostname].concat(d.top_domains || []).join(' ').toLowerCase();
				if (hay.indexOf(state.search) === -1) return false;
			}
			return true;
		});
	}

	function setHover(target) {
		state.hoverTarget = target;
		applyHighlight();
	}

	function relatedSet(target) {
		if (!target || !state.snapshot) return null;
		var snap = state.snapshot;
		var devs = {}, lanes = {}, outs = {}, wireKeys = {};
		var d2l = (snap.edges && snap.edges.dev_to_lane) || [];
		var l2o = (snap.edges && snap.edges.lane_to_out) || [];

		if (target.type === 'device') {
			devs[target.id] = true;
			wireKeys['d2c:' + target.id] = true;
			d2l.forEach(function(e) {
				if (e.from === target.id) {
					lanes[e.to] = true;
					wireKeys['c2l:' + e.to] = true;
				}
			});
			var devObj = (snap.devices || []).find(function(x) { return x.ip === target.id; });
			if (devObj && devObj.outbounds) {
				devObj.outbounds.forEach(function(ot) {
					outs[ot] = true;
					l2o.forEach(function(e) {
						if (e.to === ot && lanes[e.from])
							wireKeys['l2o:' + e.from + '->' + ot] = true;
					});
				});
			}
		} else if (target.type === 'lane') {
			lanes[target.id] = true;
			wireKeys['c2l:' + target.id] = true;
			d2l.forEach(function(e) {
				if (e.to === target.id) {
					devs[e.from] = true;
					wireKeys['d2c:' + e.from] = true;
				}
			});
			l2o.forEach(function(e) {
				if (e.from === target.id) {
					outs[e.to] = true;
					wireKeys['l2o:' + e.from + '->' + e.to] = true;
				}
			});
		} else if (target.type === 'outbound') {
			outs[target.id] = true;
			l2o.forEach(function(e) {
				if (e.to === target.id) {
					lanes[e.from] = true;
					wireKeys['c2l:' + e.from] = true;
					wireKeys['l2o:' + e.from + '->' + e.to] = true;
				}
			});
			var obObj = (snap.outbounds || []).find(function(x) { return x.tag === target.id; });
			if (obObj && obObj.clients) {
				obObj.clients.forEach(function(ip) {
					devs[ip] = true;
					wireKeys['d2c:' + ip] = true;
				});
			}
		}
		return { devs: devs, lanes: lanes, outs: outs, wireKeys: wireKeys };
	}

	function applyHighlight() {
		var rel = relatedSet(state.hoverTarget);
		grid.querySelectorAll('[data-node-type]').forEach(function(el) {
			var t = el.getAttribute('data-node-type');
			var id = el.getAttribute('data-node-id');
			if (!rel) {
				el.classList.remove('is-dim', 'is-lit');
				return;
			}
			var hit = (t === 'core') ||
				(t === 'device' && rel.devs[id]) ||
				(t === 'lane' && rel.lanes[id]) ||
				(t === 'outbound' && rel.outs[id]);
			el.classList.toggle('is-lit', !!hit);
			el.classList.toggle('is-dim', !hit);
		});
		wireSvg.querySelectorAll('path[data-wire-key]').forEach(function(p) {
			var k = p.getAttribute('data-wire-key');
			if (!rel) {
				p.classList.remove('is-dim', 'is-lit');
			} else {
				p.classList.toggle('is-lit', !!rel.wireKeys[k]);
				p.classList.toggle('is-dim', !rel.wireKeys[k]);
			}
		});
	}

	function renderNodes() {
		var snap = state.snapshot;
		if (!snap) return;

		var unitPref = state.settings.rate_unit || 'auto';
		var devs = filteredDevices(snap);
		var lanes = snap.lanes || [];
		var outbounds = snap.outbounds || [];
		var totalDevs = (snap.devices || []).length;

		var countBadge = header.querySelector('[data-role="topo-count"]');
		countBadge.textContent = devs.length + ' / ' + totalDevs + ' 设备';

		/* Render Desktop 3-Column Topology Grid */
		grid.innerHTML = '';

		/* Column 1: Connected LAN Devices */
		var colDev = document.createElement('div');
		colDev.className = 'hpd-topo-col hpd-col-devices';
		var devHead = document.createElement('div');
		devHead.className = 'hpd-col-label';
		devHead.textContent = '接入设备 · CLIENTS (' + devs.length + ')';
		colDev.appendChild(devHead);

		var visibleDevs = devs.slice(0, 12);
		if (visibleDevs.length === 0) {
			var empty = document.createElement('div');
			empty.className = 'hpd-empty-node';
			empty.textContent = '暂无匹配活跃设备';
			colDev.appendChild(empty);
		} else {
			visibleDevs.forEach(function(d) {
				var card = document.createElement('button');
				card.type = 'button';
				card.className = 'hpd-node hpd-node-device';
				card.setAttribute('data-node-type', 'device');
				card.setAttribute('data-node-id', d.ip);

				var hasProxy = d.proxy_conns > 0 || d.proxy_bps > 0;
				var dotCol = fmt.devicePaletteColor(d.ip);
				var polTone = d.policy ? d.policy.action : 'default';
				var topDom = (d.top_domains && d.top_domains[0]) ? d.top_domains[0] : (d.mac || d.ip);

				card.innerHTML =
					'<div class="hpd-node-top">' +
						'<span class="hpd-dev-badge" style="--dev-col:' + dotCol + '"></span>' +
						'<div class="hpd-node-meta">' +
							'<div class="hpd-node-name">' + esc(d.name) + '</div>' +
							'<div class="hpd-node-sub hpd-mono">' + esc(d.ip) + (hasProxy ? ' · 代理中' : '') + '</div>' +
						'</div>' +
						'<span class="hpd-policy-tag tone-' + esc(polTone) + '">' + esc((d.policy && d.policy.label) || '跟随规则') + '</span>' +
					'</div>' +
					'<div class="hpd-node-foot">' +
						'<span class="hpd-rate hpd-mono">↓ ' + fmt.formatRate(d.rx_bps, unitPref) + ' <em>↑ ' + fmt.formatRate(d.tx_bps, unitPref) + '</em></span>' +
						'<span class="hpd-node-dom" title="' + esc(topDom) + '">' + esc(topDom) + '</span>' +
					'</div>';
				card.querySelector('.hpd-dev-badge').appendChild(fmt.deviceIcon(d.icon));

				card.addEventListener('mouseenter', function() { setHover({ type: 'device', id: d.ip }); });
				card.addEventListener('mouseleave', function() { setHover(null); });
				card.addEventListener('click', function() {
					if (callbacks.onSelectDevice) callbacks.onSelectDevice(d);
				});
				colDev.appendChild(card);
			});
			if (devs.length > visibleDevs.length) {
				var more = document.createElement('div');
				more.className = 'hpd-more-note';
				more.textContent = '+ 其余 ' + (devs.length - visibleDevs.length) + ' 台低流量设备（可在顶部搜索定位）';
				colDev.appendChild(more);
			}
		}

		/* Column 2: HomeProxy Core Engine */
		var colCore = document.createElement('div');
		colCore.className = 'hpd-topo-col hpd-col-core';
		var coreHead = document.createElement('div');
		coreHead.className = 'hpd-col-label';
		coreHead.textContent = '路由引擎 · ENGINE';
		colCore.appendChild(coreHead);

		var coreCard = document.createElement('button');
		coreCard.type = 'button';
		coreCard.className = 'hpd-node hpd-node-core';
		coreCard.setAttribute('data-node-type', 'core');
		coreCard.setAttribute('data-node-id', 'core');
		var rtr = snap.router || {};
		var hp = snap.homeproxy || {};
		coreCard.innerHTML =
			'<div class="hpd-core-brand">' +
				'<div class="hpd-core-tile"></div>' +
				'<div>' +
					'<div class="hpd-core-eyebrow">OPENWRT · HOMEPROXY</div>' +
					'<div class="hpd-node-name">' + esc(rtr.model || rtr.hostname || 'OpenWrt') + '</div>' +
					'<div class="hpd-node-sub hpd-mono">' + esc(rtr.lan_ip || '') + ' · up ' + fmt.formatUptime(rtr.uptime) + '</div>' +
				'</div>' +
			'</div>' +
			'<div class="hpd-core-metrics">' +
				'<span class="hpd-pill hpd-pill-accent">' + esc(fmt.modeLabel(hp.routing_mode)) + '</span>' +
				'<span class="hpd-mono hpd-core-rate">↓ ' + fmt.formatRate(snap.kpi.total_rx_bps, unitPref) + ' · ↑ ' + fmt.formatRate(snap.kpi.total_tx_bps, unitPref) + '</span>' +
			'</div>';
		coreCard.querySelector('.hpd-core-tile').appendChild(fmt.uiIcon('engine'));
		coreCard.addEventListener('click', function() {
			if (callbacks.onSelectCore) callbacks.onSelectCore();
		});
		colCore.appendChild(coreCard);

		/* Column 3: Routing Lanes */
		var colLane = document.createElement('div');
		colLane.className = 'hpd-topo-col hpd-col-lanes';
		var laneHead = document.createElement('div');
		laneHead.className = 'hpd-col-label';
		laneHead.textContent = '分流通道 · LANES';
		colLane.appendChild(laneHead);

		lanes.forEach(function(ln) {
			var card = document.createElement('div');
			card.className = 'hpd-node hpd-node-lane lane-' + esc(ln.kind);
			card.setAttribute('data-node-type', 'lane');
			card.setAttribute('data-node-id', ln.id);
			card.innerHTML =
				'<div class="hpd-lane-top">' +
					'<span class="hpd-lane-chip">' + esc(ln.kind.toUpperCase()) + '</span>' +
					'<span class="hpd-mono hpd-lane-cnt">' + ln.conn_count + ' 连接</span>' +
				'</div>' +
				'<div class="hpd-node-name">' + esc(ln.label) + '</div>' +
				'<div class="hpd-node-sub hpd-mono">↓ ' + fmt.formatRate(ln.rx_bps, unitPref) + ' · ' + ln.device_count + ' 台</div>';
			card.addEventListener('mouseenter', function() { setHover({ type: 'lane', id: ln.id }); });
			card.addEventListener('mouseleave', function() { setHover(null); });
			colLane.appendChild(card);
		});

		/* Column 4: Outbound Nodes */
		var colOut = document.createElement('div');
		colOut.className = 'hpd-topo-col hpd-col-outbounds';
		var outHead = document.createElement('div');
		outHead.className = 'hpd-col-label';
		outHead.textContent = '出站目标 · OUTBOUNDS';
		colOut.appendChild(outHead);

		outbounds.slice(0, 8).forEach(function(ob) {
			var card = document.createElement('button');
			card.type = 'button';
			card.className = 'hpd-node hpd-node-outbound out-' + esc(ob.kind);
			card.setAttribute('data-node-type', 'outbound');
			card.setAttribute('data-node-id', ob.tag);

			var dotsHtml = '';
			var clientList = ob.clients || [];
			var dotLimit = Math.min(clientList.length, 8);
			for (var i = 0; i < dotLimit; i++) {
				dotsHtml += '<i class="hpd-client-dot" style="background:' + fmt.devicePaletteColor(clientList[i]) + '"></i>';
			}

			var delayHtml = (ob.kind === 'proxy')
				? '<span class="hpd-delay tone-' + fmt.delayTone(ob.delay_ms) + '">' + fmt.formatDelay(ob.delay_ms) + '</span>'
				: '<span class="hpd-delay tone-muted">' + esc(ob.type || ob.kind) + '</span>';

			card.innerHTML =
				'<div class="hpd-out-top">' +
					'<span class="hpd-node-name" title="' + esc(ob.label) + '">' + esc(ob.label) + '</span>' +
					delayHtml +
				'</div>' +
				'<div class="hpd-out-clients">' +
					'<span class="hpd-dots-row">' + dotsHtml + '</span>' +
					'<span class="hpd-node-sub">' + clientList.length + ' clients</span>' +
				'</div>' +
				'<div class="hpd-out-foot hpd-mono">' +
					'<span>↓ ' + fmt.formatRate(ob.rx_bps, unitPref) + ' <em>↑ ' + fmt.formatRate(ob.tx_bps, unitPref) + '</em></span>' +
					(ob.kind === 'proxy' ? '<span class="hpd-hot-hint">⚡ 热切</span>' : '') +
				'</div>';

			card.addEventListener('mouseenter', function() { setHover({ type: 'outbound', id: ob.tag }); });
			card.addEventListener('mouseleave', function() { setHover(null); });
			card.addEventListener('click', function() {
				if (callbacks.onSelectOutbound) callbacks.onSelectOutbound(ob);
			});
			colOut.appendChild(card);
		});

		grid.appendChild(colDev);
		grid.appendChild(colCore);
		grid.appendChild(colLane);
		grid.appendChild(colOut);

		/* Render Mobile Vertical Flow Stack */
		renderMobileStack(snap, devs, outbounds, unitPref);

		requestAnimationFrame(drawWires);
		applyHighlight();
	}

	function renderMobileStack(snap, devs, outbounds, unitPref) {
		mobileStack.innerHTML = '';
		var hp = snap.homeproxy || {};

		var coreStrip = document.createElement('div');
		coreStrip.className = 'hpd-m-core';
		coreStrip.innerHTML =
			'<div class="hpd-m-core-left">' +
				'<span class="hpd-core-tile hpd-core-tile-sm"></span>' +
				'<div><strong>' + esc(hp.main_node_label || hp.default_outbound_label || 'HomeProxy') + '</strong>' +
				'<div class="hpd-node-sub">' + esc(fmt.modeLabel(hp.routing_mode)) + ' · ↓ ' + fmt.formatRate(snap.kpi.total_rx_bps, unitPref) + '</div></div>' +
			'</div>' +
			'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-accent">⚡ 热切</button>';
		coreStrip.querySelector('.hpd-core-tile').appendChild(fmt.uiIcon('engine'));
		coreStrip.querySelector('button').addEventListener('click', function() {
			if (callbacks.onSelectOutbound) callbacks.onSelectOutbound(outbounds[0] || { tag: 'main-out', kind: 'proxy' });
		});
		mobileStack.appendChild(coreStrip);

		/* Vertical device flow cards */
		devs.slice(0, 15).forEach(function(d) {
			var total = Math.max(1, d.proxy_bps + d.direct_bps);
			var proxyPct = Math.round((d.proxy_bps / total) * 100);
			var item = document.createElement('button');
			item.type = 'button';
			item.className = 'hpd-m-dev';
			var targetLabel = (d.outbounds && d.outbounds.length) ? d.outbounds.join(' / ') : '直连';
			item.innerHTML =
				'<div class="hpd-m-dev-top">' +
					'<span class="hpd-dev-badge" style="--dev-col:' + fmt.devicePaletteColor(d.ip) + '"></span>' +
					'<div class="hpd-node-meta">' +
						'<div class="hpd-node-name">' + esc(d.name) + '</div>' +
						'<div class="hpd-node-sub hpd-mono">' + esc(d.ip) + ' · ' + d.conn_count + ' 连接</div>' +
					'</div>' +
					'<div class="hpd-m-dev-rate hpd-mono">' +
						'<div>↓ ' + fmt.formatRate(d.rx_bps, unitPref) + '</div>' +
						'<span class="hpd-policy-tag tone-' + esc((d.policy && d.policy.action) || 'default') + '">' + esc((d.policy && d.policy.label) || '跟随规则') + '</span>' +
					'</div>' +
				'</div>' +
				'<div class="hpd-m-bar"><span style="width:' + proxyPct + '%"></span></div>' +
				'<div class="hpd-m-dev-foot">' +
					'<span>代理 ' + proxyPct + '% · 直连 ' + (100 - proxyPct) + '%</span>' +
					'<span class="hpd-mono">' + esc(targetLabel) + '</span>' +
				'</div>';
			item.querySelector('.hpd-dev-badge').appendChild(fmt.deviceIcon(d.icon));
			item.addEventListener('click', function() {
				if (callbacks.onSelectDevice) callbacks.onSelectDevice(d);
			});
			mobileStack.appendChild(item);
		});
	}

	function boxRel(el, parentRect) {
		var r = el.getBoundingClientRect();
		return {
			l: r.left - parentRect.left,
			r: r.right - parentRect.left,
			t: r.top - parentRect.top,
			b: r.bottom - parentRect.top,
			cx: (r.left + r.right) / 2 - parentRect.left,
			cy: (r.top + r.bottom) / 2 - parentRect.top
		};
	}

	function cubicWire(x1, y1, x2, y2) {
		var dx = Math.max(24, (x2 - x1) * 0.48);
		var c1x = x1 + dx, c1y = y1;
		var c2x = x2 - dx, c2y = y2;
		return {
			d: 'M' + x1.toFixed(1) + ',' + y1.toFixed(1) + ' C' + c1x.toFixed(1) + ',' + c1y.toFixed(1) + ' ' + c2x.toFixed(1) + ',' + c2y.toFixed(1) + ' ' + x2.toFixed(1) + ',' + y2.toFixed(1),
			p0: [x1, y1], c1: [c1x, c1y], c2: [c2x, c2y], p3: [x2, y2]
		};
	}

	function evalCubic(w, t) {
		var u = 1 - t;
		var tt = t * t, uu = u * u;
		var uuu = uu * u, ttt = tt * t;
		return [
			uuu * w.p0[0] + 3 * uu * t * w.c1[0] + 3 * u * tt * w.c2[0] + ttt * w.p3[0],
			uuu * w.p0[1] + 3 * uu * t * w.c1[1] + 3 * u * tt * w.c2[1] + ttt * w.p3[1]
		];
	}

	function drawWires() {
		if (!state.snapshot || isMobileStack()) {
			wireSvg.innerHTML = '';
			state.wires = [];
			return;
		}
		var stageRect = stage.getBoundingClientRect();
		if (stageRect.width < 100 || stageRect.height < 60) return;

		wireSvg.setAttribute('viewBox', '0 0 ' + stageRect.width + ' ' + stageRect.height);
		wireSvg.setAttribute('width', stageRect.width);
		wireSvg.setAttribute('height', stageRect.height);

		var dpr = Math.min(window.devicePixelRatio || 1, 2);
		particleCanvas.width = Math.floor(stageRect.width * dpr);
		particleCanvas.height = Math.floor(stageRect.height * dpr);
		particleCanvas.style.width = stageRect.width + 'px';
		particleCanvas.style.height = stageRect.height + 'px';

		var coreEl = grid.querySelector('[data-node-type="core"]');
		if (!coreEl) return;
		var coreBox = boxRel(coreEl, stageRect);

		var devBoxes = {};
		grid.querySelectorAll('[data-node-type="device"]').forEach(function(el) {
			devBoxes[el.getAttribute('data-node-id')] = boxRel(el, stageRect);
		});
		var laneBoxes = {};
		grid.querySelectorAll('[data-node-type="lane"]').forEach(function(el) {
			laneBoxes[el.getAttribute('data-node-id')] = boxRel(el, stageRect);
		});
		var outBoxes = {};
		grid.querySelectorAll('[data-node-type="outbound"]').forEach(function(el) {
			outBoxes[el.getAttribute('data-node-id')] = boxRel(el, stageRect);
		});

		var snap = state.snapshot;
		var d2l = (snap.edges && snap.edges.dev_to_lane) || [];
		var l2o = (snap.edges && snap.edges.lane_to_out) || [];

		var pathsHtml = [];
		var wires = [];

		function pushWire(key, x1, y1, x2, y2, kind, bps) {
			var g = cubicWire(x1, y1, x2, y2);
			var colVar = LANE_COLORS[kind] || '--hpd-accent';
			var sw = bps > 2000000 ? 2.6 : (bps > 200000 ? 2.0 : 1.4);
			var dash = bps > 0 ? '' : ' stroke-dasharray="3 4"';
			pathsHtml.push(
				'<path data-wire-key="' + esc(key) + '" d="' + g.d + '" fill="none" stroke="var(' + colVar + ')" stroke-opacity="' + (bps > 0 ? '0.45' : '0.2') + '" stroke-width="' + sw + '"' + dash + '/>'
			);
			wires.push({ key: key, geom: g, kind: kind, bps: bps, colVar: colVar });
		}

		/* Devices -> Core */
		var devPrimaryKind = {};
		var devTotalBps = {};
		d2l.forEach(function(e) {
			var b = (e.rx_bps || 0) + (e.tx_bps || 0);
			devTotalBps[e.from] = (devTotalBps[e.from] || 0) + b;
			if (!devPrimaryKind[e.from] || e.kind === 'proxy')
				devPrimaryKind[e.from] = e.kind;
		});
		Object.keys(devBoxes).forEach(function(ip) {
			var db = devBoxes[ip];
			var kind = devPrimaryKind[ip] || 'direct';
			var bps = devTotalBps[ip] || 0;
			pushWire('d2c:' + ip, db.r, db.cy, coreBox.l, coreBox.cy, kind, bps);
		});

		/* Core -> Lanes */
		(snap.lanes || []).forEach(function(ln) {
			var lb = laneBoxes[ln.id];
			if (!lb) return;
			pushWire('c2l:' + ln.id, coreBox.r, coreBox.cy, lb.l, lb.cy, ln.kind, (ln.rx_bps || 0) + (ln.tx_bps || 0));
		});

		/* Lanes -> Outbounds */
		var drawnL2O = {};
		l2o.forEach(function(e) {
			var lb = laneBoxes[e.from];
			var ob = outBoxes[e.to];
			if (!lb || !ob) return;
			var k = 'l2o:' + e.from + '->' + e.to;
			drawnL2O[k] = true;
			pushWire(k, lb.r, lb.cy, ob.l, ob.cy, e.kind, (e.rx_bps || 0) + (e.tx_bps || 0));
		});
		/* Ensure every displayed outbound still connects visually to its kind lane */
		(snap.outbounds || []).forEach(function(o) {
			var ob = outBoxes[o.tag];
			var lb = laneBoxes[o.kind];
			var k = 'l2o:' + o.kind + '->' + o.tag;
			if (ob && lb && !drawnL2O[k]) {
				pushWire(k, lb.r, lb.cy, ob.l, ob.cy, o.kind, (o.rx_bps || 0) + (o.tx_bps || 0));
			}
		});

		wireSvg.innerHTML = pathsHtml.join('');
		state.wires = wires;
		syncParticles();
		applyHighlight();
	}

	function syncParticles() {
		var next = [];
		state.wires.forEach(function(w) {
			if (w.bps <= 0 && state.wires.length > 16) return;
			var count = w.bps > 2000000 ? 3 : (w.bps > 50000 ? 2 : 1);
			var spd = w.bps > 2000000 ? 0.55 : (w.bps > 50000 ? 0.34 : 0.16);
			for (var i = 0; i < count; i++) {
				next.push({
					wire: w,
					t: (i / count + Math.random() * 0.25) % 1,
					speed: spd * (0.85 + Math.random() * 0.3)
				});
			}
		});
		state.particles = next;
	}

	/* Particle animation loop (compositor-friendly 24fps) */
	var pCtx = particleCanvas.getContext('2d');
	var pRaf = 0;
	var pLast = 0;
	var destroyed = false;

	function animateParticles(ts) {
		if (destroyed) return;
		pRaf = requestAnimationFrame(animateParticles);
		if (document.hidden || isMobileStack()) return;
		if (ts - pLast < 38) return;
		var dt = Math.min(0.1, (ts - pLast) / 1000 || 0.04);
		pLast = ts;

		var enabled = state.settings.flow_particles !== false;
		var dpr = Math.min(window.devicePixelRatio || 1, 2);
		pCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
		pCtx.clearRect(0, 0, particleCanvas.width / dpr, particleCanvas.height / dpr);

		if (!enabled || !state.particles.length) return;
		if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		var cs = getComputedStyle(stage);
		var palette = {
			proxy:     cs.getPropertyValue('--hpd-accent').trim() || '#c8f031',
			direct:    cs.getPropertyValue('--hpd-ok').trim() || '#2dd4bf',
			tailscale: cs.getPropertyValue('--hpd-info').trim() || '#6cb4ff',
			block:     cs.getPropertyValue('--hpd-err').trim() || '#ff6b6b'
		};
		var rel = relatedSet(state.hoverTarget);

		for (var i = 0; i < state.particles.length; i++) {
			var pt = state.particles[i];
			pt.t = (pt.t + pt.speed * dt) % 1;
			if (rel && !rel.wireKeys[pt.wire.key]) continue;
			var pos = evalCubic(pt.wire.geom, pt.t);
			var col = palette[pt.wire.kind] || palette.proxy;
			pCtx.fillStyle = col;
			pCtx.globalAlpha = pt.wire.bps > 0 ? 0.92 : 0.35;
			pCtx.beginPath();
			pCtx.arc(pos[0], pos[1], pt.wire.bps > 500000 ? 2.7 : 2.1, 0, Math.PI * 2);
			pCtx.fill();
		}
		pCtx.globalAlpha = 1;
	}
	pRaf = requestAnimationFrame(animateParticles);

	var ro = new ResizeObserver(function() {
		requestAnimationFrame(drawWires);
	});
	ro.observe(stage);

	return {
		update: function(snapshot, settings) {
			state.snapshot = snapshot;
			state.settings = settings || state.settings;
			renderNodes();
		},
		destroy: function() {
			destroyed = true;
			cancelAnimationFrame(pRaf);
			ro.disconnect();
			bg.destroy();
		}
	};
}

function esc(s) {
	return String(s ?? '').replace(/[&<>"']/g, function(ch) {
		return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
	});
}

return baseclass.extend({
	create: create
});
