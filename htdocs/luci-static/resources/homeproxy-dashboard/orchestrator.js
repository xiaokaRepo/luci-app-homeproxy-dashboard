'use strict';
'require baseclass';
'require homeproxy-dashboard.fmt as fmt';
'require homeproxy-dashboard.api as api';
'require homeproxy-dashboard.themes as themes';

/*
 * Interactive Orchestration Engine:
 * - Staged changes queue (preview / discard / atomic apply + HomeProxy reload)
 * - Instant Clash API hot-switch & batch latency testing
 * - Right Slide-Over (Mobile Bottom-Sheet) Drawers for:
 *     1) Device Routing Orchestration & Alias Editor
 *     2) Outbound Node Hot-Switch & Delay Tester
 *     3) Customize Settings (Themes, Menu Position, Layout, Refresh, Clash API)
 * - Bottom Workspace Tabs: Nodes Hot-Switch, Live Connections, Rule Orchestration
 */

var ICON_CHOICES = [
	{ id: 'phone',   label: '手机' },
	{ id: 'laptop',  label: '笔记本' },
	{ id: 'desktop', label: '台式机' },
	{ id: 'tablet',  label: '平板' },
	{ id: 'nas',     label: 'NAS' },
	{ id: 'server',  label: '服务器' },
	{ id: 'tv',      label: '影音/游戏' },
	{ id: 'router',  label: '网络设备' },
	{ id: 'iot',     label: '智能家居' }
];

var SECTION_META = [
	{ id: 'kpi',       label: '核心指标卡 (KPI Strip)' },
	{ id: 'topology',  label: '实时数据流向图 (Traffic Path)' },
	{ id: 'charts',    label: '近 5 分钟吞吐量走势图' },
	{ id: 'workspace', label: '节点热切 / 连接 / 规则工作台' }
];

function createDrawerHost(rootEl) {
	var backdropEl = document.createElement('div');
	backdropEl.className = 'hpd-drawer-scrim';
	backdropEl.hidden = true;

	var panel = document.createElement('aside');
	panel.className = 'hpd-drawer';
	panel.setAttribute('role', 'dialog');
	panel.setAttribute('aria-modal', 'true');
	panel.hidden = true;

	backdropEl.appendChild(panel);
	rootEl.appendChild(backdropEl);

	function close() {
		backdropEl.classList.remove('is-open');
		panel.classList.remove('is-open');
		setTimeout(function() {
			if (!backdropEl.classList.contains('is-open')) {
				backdropEl.hidden = true;
				panel.hidden = true;
			}
		}, 180);
	}

	backdropEl.addEventListener('click', function(ev) {
		if (ev.target === backdropEl) close();
	});
	document.addEventListener('keydown', function(ev) {
		if (ev.key === 'Escape' && backdropEl.classList.contains('is-open')) close();
	});

	function open(title, subtitle, bodyEl, footerEl) {
		panel.innerHTML = '';
		var hd = document.createElement('div');
		hd.className = 'hpd-drawer-hd';
		hd.innerHTML =
			'<div><h3>' + esc(title) + '</h3>' +
			(subtitle ? '<p class="hpd-node-sub">' + esc(subtitle) + '</p>' : '') +
			'</div>' +
			'<button type="button" class="hpd-icon-btn" aria-label="关闭"></button>';
		hd.querySelector('button').appendChild(fmt.uiIcon('close'));
		hd.querySelector('button').addEventListener('click', close);

		var body = document.createElement('div');
		body.className = 'hpd-drawer-body';
		if (bodyEl) body.appendChild(bodyEl);

		panel.appendChild(hd);
		panel.appendChild(body);
		if (footerEl) {
			footerEl.classList.add('hpd-drawer-ft');
			panel.appendChild(footerEl);
		}

		backdropEl.hidden = false;
		panel.hidden = false;
		requestAnimationFrame(function() {
			backdropEl.classList.add('is-open');
			panel.classList.add('is-open');
		});
	}

	return { open: open, close: close };
}

function createStagedStore(onChange) {
	var staged = {
		routing_mode: null,
		main_node: null,
		device_policies: {}, /* ip -> { ip, name, action, target } */
		rule_ops: []
	};

	function count() {
		var n = 0;
		if (staged.routing_mode) n++;
		if (staged.main_node) n++;
		n += Object.keys(staged.device_policies).length;
		n += staged.rule_ops.length;
		return n;
	}

	function notify() {
		if (onChange) onChange(count(), staged);
	}

	return {
		count: count,
		getPayload: function() {
			return {
				routing_mode: staged.routing_mode,
				main_node: staged.main_node,
				device_policies: Object.keys(staged.device_policies).map(function(k) {
					return staged.device_policies[k];
				}),
				rule_ops: staged.rule_ops.slice()
			};
		},
		setRoutingMode: function(mode) {
			staged.routing_mode = mode;
			notify();
		},
		setMainNode: function(id) {
			staged.main_node = id;
			notify();
		},
		setDevicePolicy: function(policy) {
			staged.device_policies[policy.ip] = policy;
			notify();
		},
		addRuleOp: function(op) {
			staged.rule_ops.push(op);
			notify();
		},
		clear: function() {
			staged.routing_mode = null;
			staged.main_node = null;
			staged.device_policies = {};
			staged.rule_ops = [];
			notify();
		}
	};
}

function openDeviceDrawer(drawer, device, ctx) {
	var snap = ctx.snapshot;
	var orch = ctx.orchestration || {};
	var unitPref = (ctx.settings && ctx.settings.rate_unit) || 'auto';
	var mode = (snap && snap.homeproxy && snap.homeproxy.routing_mode) || 'gfwlist';

	var body = document.createElement('div');
	body.className = 'hpd-stack';

	/* 1. Device Identity & Alias Editor */
	var idCard = document.createElement('section');
	idCard.className = 'hpd-subcard';
	var iconHtml = ICON_CHOICES.map(function(ic) {
		var act = (ic.id === (device.icon || 'desktop')) ? ' is-active' : '';
		return '<button type="button" class="hpd-icon-pick' + act + '" data-icon="' + ic.id + '" title="' + ic.label + '">' +
			fmt.DEVICE_ICONS[ic.id] + '</button>';
	}).join('');

	idCard.innerHTML =
		'<div class="hpd-subcard-title">设备信息与自定义名称</div>' +
		'<div class="hpd-kv-row hpd-mono"><span>IP: ' + esc(device.ip) + '</span><span>MAC: ' + esc(device.mac || '未知') + '</span></div>' +
		'<div class="hpd-form-row"><label>自定义别名</label><input type="text" class="hpd-input" data-f="alias" value="' + esc(device.alias || device.name) + '" placeholder="如：客厅 Apple TV"></div>' +
		'<div class="hpd-form-row"><label>设备图标</label><div class="hpd-icon-grid">' + iconHtml + '</div></div>' +
		'<div class="hpd-form-row"><label>备注</label><input type="text" class="hpd-input" data-f="note" value="' + esc(device.note || '') + '" placeholder="可选备注"></div>' +
		'<div class="hpd-row-end"><button type="button" class="hpd-btn hpd-btn-sm" data-act="save-alias">保存设备信息</button></div>';

	var pickedIcon = device.icon || 'desktop';
	idCard.querySelectorAll('.hpd-icon-pick').forEach(function(btn) {
		btn.addEventListener('click', function() {
			pickedIcon = btn.getAttribute('data-icon');
			idCard.querySelectorAll('.hpd-icon-pick').forEach(function(b) { b.classList.toggle('is-active', b === btn); });
		});
	});
	idCard.querySelector('[data-act="save-alias"]').addEventListener('click', function(ev) {
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '保存中…';
		api.saveSettings({
			device_alias: {
				ip: device.ip,
				mac: device.mac || '',
				alias: idCard.querySelector('[data-f="alias"]').value.trim(),
				icon: pickedIcon,
				note: idCard.querySelector('[data-f="note"]').value.trim()
			}
		}).then(function() {
			ctx.toast('已更新设备名称与图标', 'ok');
			ctx.refresh();
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = '保存设备信息';
		});
	});
	body.appendChild(idCard);

	/* 2. Visual Routing Policy Orchestration */
	var polCard = document.createElement('section');
	polCard.className = 'hpd-subcard';
	var curAct = (device.policy && device.policy.action) || 'default';
	var curTarget = (device.policy && device.policy.target) || '';

	var outOpts = '<option value="">选择指定出站节点…</option>';
	(orch.routing_nodes || []).forEach(function(rn) {
		outOpts += '<option value="' + esc(rn.id) + '"' + (curTarget === rn.id ? ' selected' : '') + '>[路由节点] ' + esc(rn.label) + '</option>';
	});
	if (mode !== 'custom') {
		outOpts += '<option value="__switch_custom__">切换到自定义路由模式以支持单设备指定节点…</option>';
	}

	polCard.innerHTML =
		'<div class="hpd-subcard-title">路由策略编排 <span class="hpd-pill hpd-pill-subtle">' + esc(fmt.modeLabel(mode)) + '</span></div>' +
		'<div class="hpd-policy-grid">' +
			'<button type="button" class="hpd-choice' + (curAct === 'default' ? ' is-active' : '') + '" data-pol="default"><strong>跟随规则</strong><span>按全局分流规则</span></button>' +
			'<button type="button" class="hpd-choice' + (curAct === 'direct' ? ' is-active' : '') + '" data-pol="direct"><strong>强制直连</strong><span>绕过所有代理</span></button>' +
			(mode === 'custom'
				? '<button type="button" class="hpd-choice' + (curAct === 'block' ? ' is-active' : '') + '" data-pol="block"><strong>阻断访问</strong><span>拒绝外网连接</span></button>'
				: '<button type="button" class="hpd-choice' + (curAct === 'gaming' ? ' is-active' : '') + '" data-pol="gaming"><strong>游戏模式</strong><span>UDP 全量走代理</span></button>') +
			'<button type="button" class="hpd-choice' + (curAct === 'node' ? ' is-active' : '') + '" data-pol="node"><strong>指定出站</strong><span>绑定专属节点</span></button>' +
		'</div>' +
		'<div class="hpd-form-row" data-role="node-pick-wrap" style="' + (curAct === 'node' ? '' : 'display:none') + '">' +
			'<label>目标出站节点</label>' +
			'<select class="hpd-input" data-f="target-node">' + outOpts + '</select>' +
		'</div>' +
		'<div class="hpd-row-between">' +
			'<button type="button" class="hpd-btn hpd-btn-sm" data-act="stage-pol">加入编排草稿</button>' +
			'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-accent" data-act="apply-pol">立即生效</button>' +
		'</div>';

	var selectedAction = curAct;
	var nodePickWrap = polCard.querySelector('[data-role="node-pick-wrap"]');
	var targetSelect = polCard.querySelector('[data-f="target-node"]');

	polCard.querySelectorAll('[data-pol]').forEach(function(btn) {
		btn.addEventListener('click', function() {
			selectedAction = btn.getAttribute('data-pol');
			polCard.querySelectorAll('[data-pol]').forEach(function(b) { b.classList.toggle('is-active', b === btn); });
			nodePickWrap.style.display = (selectedAction === 'node') ? '' : 'none';
		});
	});

	function buildPolicyChange() {
		var tgt = targetSelect ? targetSelect.value : '';
		if (selectedAction === 'node' && tgt === '__switch_custom__') {
			ctx.staged.setRoutingMode('custom');
			ctx.toast('已将「切换至自定义编排模式」加入草稿，请选择目标节点后应用', 'info');
			return null;
		}
		if (selectedAction === 'node' && !tgt) {
			ctx.toast('请先选择一个目标出站节点', 'warn');
			return null;
		}
		return { ip: device.ip, name: device.name, action: selectedAction, target: tgt };
	}

	polCard.querySelector('[data-act="stage-pol"]').addEventListener('click', function() {
		var ch = buildPolicyChange();
		if (!ch) return;
		ctx.staged.setDevicePolicy(ch);
		ctx.toast('已加入编排草稿：' + device.name + ' → ' + ch.action, 'ok');
	});

	polCard.querySelector('[data-act="apply-pol"]').addEventListener('click', function(ev) {
		var ch = buildPolicyChange();
		if (!ch) return;
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '生效中…';
		api.applyOrchestration({ device_policies: [ch] }).then(function(res) {
			if (res && res.ok) {
				ctx.toast('策略已写入 HomeProxy 并重载生效', 'ok');
				ctx.refresh(true);
				drawer.close();
			} else {
				ctx.toast('应用失败：' + (res && res.error || '未知错误'), 'err');
			}
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = '立即生效';
		});
	});
	body.appendChild(polCard);

	/* 3. Device Active Connections */
	var connCard = document.createElement('section');
	connCard.className = 'hpd-subcard';
	connCard.innerHTML =
		'<div class="hpd-subcard-title">该设备实时连接 <span class="hpd-mono hpd-node-sub">↓ ' + fmt.formatRate(device.rx_bps, unitPref) + ' · ↑ ' + fmt.formatRate(device.tx_bps, unitPref) + '</span></div>' +
		'<div class="hpd-mini-list" data-role="dev-conns"><div class="hpd-loading">加载实时连接中…</div></div>';
	body.appendChild(connCard);

	api.getConnections({ ip: device.ip, limit: 40 }).then(function(res) {
		var listEl = connCard.querySelector('[data-role="dev-conns"]');
		var conns = (res && res.connections) || [];
		if (!conns.length) {
			listEl.innerHTML = '<div class="hpd-empty-inline">当前无活跃连接</div>';
			return;
		}
		listEl.innerHTML = '';
		conns.forEach(function(c) {
			var row = document.createElement('div');
			row.className = 'hpd-conn-mini';
			row.innerHTML =
				'<div class="hpd-conn-mini-main">' +
					'<strong class="hpd-mono">' + esc(c.host) + ':' + esc(c.dst_port) + '</strong>' +
					'<span class="hpd-node-sub">' + esc(c.outbound_label) + ' · ' + esc(c.rule) + ' · ' + fmt.formatBytes(c.download) + '↓</span>' +
				'</div>' +
				(c.source === 'clash'
					? '<button type="button" class="hpd-btn hpd-btn-xs hpd-btn-danger" title="断开该连接">断开</button>'
					: '<span class="hpd-pill hpd-pill-subtle">直连</span>');
			var killBtn = row.querySelector('button');
			if (killBtn) {
				killBtn.addEventListener('click', function() {
					api.closeConnection(c.id).then(function() {
						row.remove();
						ctx.toast('已断开 ' + c.host, 'ok');
					});
				});
			}
			listEl.appendChild(row);
		});
	});

	drawer.open(device.name, device.ip + ' · ' + (device.online ? '在线' : '离线'), body);
}

function openOutboundDrawer(drawer, outbound, ctx) {
	var snap = ctx.snapshot || {};
	var selectors = snap.selectors || {};
	var groupKey = selectors['main-out'] ? 'main-out' : (Object.keys(selectors)[0] || '');
	var group = groupKey ? selectors[groupKey] : null;

	var body = document.createElement('div');
	body.className = 'hpd-stack';

	if (!group) {
		var notice = document.createElement('div');
		notice.className = 'hpd-subcard';
		notice.innerHTML =
			'<div class="hpd-subcard-title">热切提示</div>' +
			'<p class="hpd-node-sub">未检测到活跃的 Clash API Selector 策略组。请确认在「自定义配置」中已开启本机 Clash API 与毫秒级节点热切，且 HomeProxy 已重载。</p>';
		body.appendChild(notice);
		drawer.open(outbound.label || '出站节点', outbound.tag || '', body);
		return;
	}

	var topBar = document.createElement('div');
	topBar.className = 'hpd-row-between';
	topBar.innerHTML =
		'<input type="search" class="hpd-input hpd-input-sm" data-f="search" placeholder="搜索节点名称…">' +
		'<button type="button" class="hpd-btn hpd-btn-sm" data-act="test-all">⚡ 批量测速</button>';
	body.appendChild(topBar);

	var persistRow = document.createElement('label');
	persistRow.className = 'hpd-check-row';
	persistRow.innerHTML = '<input type="checkbox" checked> <span>热切时同步写入 UCI（路由器重启后保持所选节点）</span>';
	body.appendChild(persistRow);

	var listWrap = document.createElement('div');
	listWrap.className = 'hpd-node-pick-list';
	body.appendChild(listWrap);

	var allNodes = (group.all || []).slice();
	var currentNow = group.now;

	function renderList(filterText) {
		listWrap.innerHTML = '';
		var q = (filterText || '').toLowerCase();
		allNodes.forEach(function(n) {
			if (q && (n.label + ' ' + n.tag + ' ' + n.type).toLowerCase().indexOf(q) === -1) return;
			var active = (n.tag === currentNow);
			var row = document.createElement('button');
			row.type = 'button';
			row.className = 'hpd-switch-item' + (active ? ' is-active' : '');
			row.innerHTML =
				'<div class="hpd-switch-left">' +
					'<span class="hpd-live-dot' + (active ? ' is-on' : '') + '"></span>' +
					'<div><div class="hpd-node-name">' + esc(n.label) + '</div>' +
					'<div class="hpd-node-sub hpd-mono">' + esc(n.type || 'Proxy') + (active ? ' · 当前生效' : '') + '</div></div>' +
				'</div>' +
				'<span class="hpd-delay tone-' + fmt.delayTone(n.delay_ms) + '" data-delay-for="' + esc(n.tag) + '">' + fmt.formatDelay(n.delay_ms) + '</span>';

			row.addEventListener('click', function() {
				var persist = persistRow.querySelector('input').checked;
				api.hotSwitch(groupKey, n.tag, persist).then(function(res) {
					if (res && res.ok) {
						currentNow = n.tag;
						renderList(topBar.querySelector('[data-f="search"]').value);
						ctx.toast('已毫秒热切至：' + n.label + (res.persisted ? '（已持久化）' : ''), 'ok');
						ctx.refresh(true);
					} else {
						ctx.toast('热切失败：' + (res && res.error || 'Clash API 不可达'), 'err');
					}
				});
			});
			listWrap.appendChild(row);
		});
	}

	topBar.querySelector('[data-f="search"]').addEventListener('input', function(ev) {
		renderList(ev.target.value);
	});
	topBar.querySelector('[data-act="test-all"]').addEventListener('click', function(ev) {
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '测速中…';
		var tags = allNodes.slice(0, 18).map(function(x) { return x.tag; });
		api.testDelay('', tags).then(function(res) {
			if (res && res.results) {
				allNodes.forEach(function(n) {
					var r = res.results[n.tag];
					if (r) n.delay_ms = r.ok ? r.delay : null;
				});
				allNodes.sort(function(a, b) {
					var da = (a.delay_ms && a.delay_ms > 0) ? a.delay_ms : 99999;
					var db = (b.delay_ms && b.delay_ms > 0) ? b.delay_ms : 99999;
					return da - db;
				});
				renderList(topBar.querySelector('[data-f="search"]').value);
				ctx.toast('批量节点测速完成', 'ok');
			}
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = '⚡ 批量测速';
		});
	});

	renderList('');
	drawer.open('节点毫秒热切 · ' + group.label, '共 ' + allNodes.length + ' 个可用节点 · 切换不断连', body);
}

function openCustomizeDrawer(drawer, ctx) {
	var ui = Object.assign({
		theme: 'vantage-auto',
		accent: '',
		refresh_interval: 2,
		rate_unit: 'auto',
		backdrop: 'grid',
		flow_particles: true,
		menu_position: 'homeproxy_first',
		show_idle_devices: false,
		visible_sections: 'kpi,topology,charts,workspace'
	}, (ctx.settings && ctx.settings.ui) || {});

	var clash = Object.assign({
		enabled: true,
		port: '9099',
		hot_switch: true,
		test_url: 'https://www.gstatic.com/generate_204'
	}, (ctx.settings && ctx.settings.clash) || {});

	var body = document.createElement('div');
	body.className = 'hpd-stack';

	/* 1. Multi-theme gallery */
	var themeSec = document.createElement('section');
	themeSec.className = 'hpd-subcard';
	var themeCards = themes.THEMES.map(function(t) {
		var dots = t.swatches.map(function(c) { return '<i style="background:' + c + '"></i>'; }).join('');
		return '<button type="button" class="hpd-theme-card' + (ui.theme === t.id ? ' is-active' : '') + '" data-theme-id="' + t.id + '">' +
			'<div class="hpd-theme-swatches">' + dots + '</div>' +
			'<strong>' + esc(t.name) + '</strong>' +
			'<span>' + esc(t.desc) + '</span>' +
		'</button>';
	}).join('');

	themeSec.innerHTML =
		'<div class="hpd-subcard-title">主题外观（默认适配 luci-theme-vantage）</div>' +
		'<div class="hpd-theme-grid">' + themeCards + '</div>' +
		'<div class="hpd-form-row hpd-accent-row">' +
			'<label>自定义强调色（留空跟随主题）</label>' +
			'<div class="hpd-inline-pair">' +
				'<input type="color" data-f="accent-picker" value="' + esc(ui.accent || '#c8f031') + '">' +
				'<input type="text" class="hpd-input hpd-input-sm hpd-mono" data-f="accent" value="' + esc(ui.accent || '') + '" placeholder="#c8f031">' +
				'<button type="button" class="hpd-btn hpd-btn-xs" data-act="clear-accent">重置</button>' +
			'</div>' +
		'</div>';

	themeSec.querySelectorAll('[data-theme-id]').forEach(function(btn) {
		btn.addEventListener('click', function() {
			ui.theme = btn.getAttribute('data-theme-id');
			themeSec.querySelectorAll('[data-theme-id]').forEach(function(b) { b.classList.toggle('is-active', b === btn); });
			ctx.previewUi(ui);
		});
	});
	var accPicker = themeSec.querySelector('[data-f="accent-picker"]');
	var accInput = themeSec.querySelector('[data-f="accent"]');
	accPicker.addEventListener('input', function() {
		ui.accent = accPicker.value;
		accInput.value = accPicker.value;
		ctx.previewUi(ui);
	});
	accInput.addEventListener('change', function() {
		ui.accent = accInput.value.trim();
		ctx.previewUi(ui);
	});
	themeSec.querySelector('[data-act="clear-accent"]').addEventListener('click', function() {
		ui.accent = '';
		accInput.value = '';
		ctx.previewUi(ui);
	});
	body.appendChild(themeSec);

	/* 2. Display & Menu Position */
	var prefSec = document.createElement('section');
	prefSec.className = 'hpd-subcard';
	prefSec.innerHTML =
		'<div class="hpd-subcard-title">入口位置与交互偏好</div>' +
		'<div class="hpd-form-grid-2">' +
			'<div class="hpd-form-row"><label>LuCI 菜单位置</label>' +
				'<select class="hpd-input hpd-input-sm" data-f="menu_position">' +
					'<option value="homeproxy_first"' + (ui.menu_position === 'homeproxy_first' ? ' selected' : '') + '>HomeProxy 默认首屏</option>' +
					'<option value="homeproxy_sub"' + (ui.menu_position === 'homeproxy_sub' ? ' selected' : '') + '>HomeProxy 子菜单</option>' +
					'<option value="status"' + (ui.menu_position === 'status' ? ' selected' : '') + '>独立「状态」菜单</option>' +
					'<option value="both"' + (ui.menu_position === 'both' ? ' selected' : '') + '>两处同时显示</option>' +
				'</select></div>' +
			'<div class="hpd-form-row"><label>刷新间隔</label>' +
				'<select class="hpd-input hpd-input-sm" data-f="refresh_interval">' +
					'<option value="1"' + (ui.refresh_interval == 1 ? ' selected' : '') + '>1 秒（极速）</option>' +
					'<option value="2"' + (ui.refresh_interval == 2 ? ' selected' : '') + '>2 秒（推荐）</option>' +
					'<option value="5"' + (ui.refresh_interval == 5 ? ' selected' : '') + '>5 秒（省资源）</option>' +
					'<option value="10"' + (ui.refresh_interval == 10 ? ' selected' : '') + '>10 秒</option>' +
				'</select></div>' +
			'<div class="hpd-form-row"><label>速率单位</label>' +
				'<select class="hpd-input hpd-input-sm" data-f="rate_unit">' +
					'<option value="auto"' + (ui.rate_unit === 'auto' ? ' selected' : '') + '>自动（跟随 Vantage）</option>' +
					'<option value="bits"' + (ui.rate_unit === 'bits' ? ' selected' : '') + '>Mbit/s（比特）</option>' +
					'<option value="bytes"' + (ui.rate_unit === 'bytes' ? ' selected' : '') + '>MB/s（字节）</option>' +
				'</select></div>' +
			'<div class="hpd-form-row"><label>拓扑背景特效</label>' +
				'<select class="hpd-input hpd-input-sm" data-f="backdrop">' +
					'<option value="grid"' + (ui.backdrop === 'grid' ? ' selected' : '') + '>电路脉冲（Vantage）</option>' +
					'<option value="stars"' + (ui.backdrop === 'stars' ? ' selected' : '') + '>流光星场</option>' +
					'<option value="none"' + (ui.backdrop === 'none' ? ' selected' : '') + '>极简纯点阵</option>' +
				'</select></div>' +
		'</div>' +
		'<label class="hpd-check-row"><input type="checkbox" data-f="flow_particles"' + (ui.flow_particles ? ' checked' : '') + '> <span>开启连线流动粒子动画</span></label>' +
		'<label class="hpd-check-row"><input type="checkbox" data-f="show_idle_devices"' + (ui.show_idle_devices ? ' checked' : '') + '> <span>在拓扑中显示离线 / 零流量设备</span></label>';
	body.appendChild(prefSec);

	/* 3. Module Visibility */
	var visList = (ui.visible_sections || 'kpi,topology,charts,workspace').split(',');
	var modSec = document.createElement('section');
	modSec.className = 'hpd-subcard';
	modSec.innerHTML = '<div class="hpd-subcard-title">页面模块显示</div>' +
		SECTION_META.map(function(sec) {
			var chk = visList.indexOf(sec.id) !== -1 ? ' checked' : '';
			return '<label class="hpd-check-row"><input type="checkbox" data-sec="' + sec.id + '"' + chk + '> <span>' + sec.label + '</span></label>';
		}).join('');
	body.appendChild(modSec);

	/* 4. Clash API & Hot Switch */
	var apiSec = document.createElement('section');
	apiSec.className = 'hpd-subcard';
	apiSec.innerHTML =
		'<div class="hpd-subcard-title">本机 Clash API 与节点热切引擎</div>' +
		'<label class="hpd-check-row"><input type="checkbox" data-c="enabled"' + (clash.enabled ? ' checked' : '') + '> <span>启用 127.0.0.1 本机 Clash API（实时域名与规则采集）</span></label>' +
		'<label class="hpd-check-row"><input type="checkbox" data-c="hot_switch"' + (clash.hot_switch ? ' checked' : '') + '> <span>启用 Selector 热切包装（毫秒级无感切节点不断连）</span></label>' +
		'<div class="hpd-form-grid-2">' +
			'<div class="hpd-form-row"><label>本机端口</label><input type="number" class="hpd-input hpd-input-sm hpd-mono" data-c="port" value="' + esc(clash.port) + '"></div>' +
			'<div class="hpd-form-row"><label>测速 URL</label><input type="text" class="hpd-input hpd-input-sm hpd-mono" data-c="test_url" value="' + esc(clash.test_url) + '"></div>' +
		'</div>';
	body.appendChild(apiSec);

	var footer = document.createElement('div');
	footer.innerHTML =
		'<button type="button" class="hpd-btn" data-act="cancel">取消</button>' +
		'<button type="button" class="hpd-btn hpd-btn-accent" data-act="save">保存配置</button>';

	footer.querySelector('[data-act="cancel"]').addEventListener('click', function() {
		ctx.previewUi(ctx.settings.ui);
		drawer.close();
	});
	footer.querySelector('[data-act="save"]').addEventListener('click', function(ev) {
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '保存中…';

		ui.menu_position = prefSec.querySelector('[data-f="menu_position"]').value;
		ui.refresh_interval = Number(prefSec.querySelector('[data-f="refresh_interval"]').value) || 2;
		ui.rate_unit = prefSec.querySelector('[data-f="rate_unit"]').value;
		ui.backdrop = prefSec.querySelector('[data-f="backdrop"]').value;
		ui.flow_particles = prefSec.querySelector('[data-f="flow_particles"]').checked;
		ui.show_idle_devices = prefSec.querySelector('[data-f="show_idle_devices"]').checked;

		var secs = [];
		modSec.querySelectorAll('[data-sec]').forEach(function(cb) {
			if (cb.checked) secs.push(cb.getAttribute('data-sec'));
		});
		ui.visible_sections = secs.length ? secs.join(',') : 'kpi,topology';

		var newClash = {
			enabled: apiSec.querySelector('[data-c="enabled"]').checked,
			hot_switch: apiSec.querySelector('[data-c="hot_switch"]').checked,
			port: apiSec.querySelector('[data-c="port"]').value || '9099',
			test_url: apiSec.querySelector('[data-c="test_url"]').value || 'https://www.gstatic.com/generate_204'
		};

		var clashDirty = (newClash.enabled !== clash.enabled) || (newClash.hot_switch !== clash.hot_switch) || (String(newClash.port) !== String(clash.port)) || (newClash.test_url !== clash.test_url);

		api.saveSettings({
			ui: ui,
			clash: clashDirty ? newClash : undefined
		}).then(function(res) {
			ctx.onSettingsSaved(ui, newClash, res);
			drawer.close();
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = '保存配置';
		});
	});

	drawer.open('自定义仪表盘配置', '偏好保存至 OpenWrt UCI · 跨设备同步', body, footer);
}

function createWorkspace(container, ctxProvider) {
	var state = {
		tab: 'nodes', /* nodes | connections | rules */
		connSearch: '',
		nodeSearch: '',
		conns: [],
		testing: false
	};

	container.innerHTML = '';
	var card = document.createElement('div');
	card.className = 'hpd-card hpd-work-card';
	card.innerHTML =
		'<div class="hpd-card-hd">' +
			'<div class="hpd-tabs" role="tablist">' +
				'<button type="button" class="hpd-tab is-active" data-tab="nodes">⚡ 节点热切</button>' +
				'<button type="button" class="hpd-tab" data-tab="connections">实时连接</button>' +
				'<button type="button" class="hpd-tab" data-tab="rules">路由编排</button>' +
			'</div>' +
			'<div class="hpd-work-actions" data-role="work-actions"></div>' +
		'</div>' +
		'<div class="hpd-work-body" data-role="work-body"></div>';
	container.appendChild(card);

	var actionsEl = card.querySelector('[data-role="work-actions"]');
	var bodyEl = card.querySelector('[data-role="work-body"]');

	card.querySelectorAll('[data-tab]').forEach(function(btn) {
		btn.addEventListener('click', function() {
			state.tab = btn.getAttribute('data-tab');
			card.querySelectorAll('[data-tab]').forEach(function(b) { b.classList.toggle('is-active', b === btn); });
			render();
			if (state.tab === 'connections') loadConnections();
		});
	});

	function loadConnections() {
		api.getConnections({ search: state.connSearch, limit: 80 }).then(function(res) {
			state.conns = (res && res.connections) || [];
			if (state.tab === 'connections') renderConnections();
		});
	}

	function render() {
		if (state.tab === 'nodes') renderNodesTab();
		else if (state.tab === 'connections') renderConnections();
		else renderRulesTab();
	}

	function renderNodesTab() {
		var ctx = ctxProvider();
		var snap = ctx.snapshot || {};
		var selectors = snap.selectors || {};
		var groupKey = selectors['main-out'] ? 'main-out' : (Object.keys(selectors)[0] || '');
		var group = groupKey ? selectors[groupKey] : null;

		actionsEl.innerHTML =
			'<input type="search" class="hpd-input hpd-input-sm" data-f="ns" value="' + esc(state.nodeSearch) + '" placeholder="搜节点…">' +
			'<button type="button" class="hpd-btn hpd-btn-sm" data-act="batch-test"' + (state.testing ? ' disabled' : '') + '>' + (state.testing ? '测速中…' : '⚡ 全部测速') + '</button>';

		actionsEl.querySelector('[data-f="ns"]').addEventListener('input', function(ev) {
			state.nodeSearch = ev.target.value;
			renderNodesTabBody(groupKey, group, ctx);
		});
		actionsEl.querySelector('[data-act="batch-test"]').addEventListener('click', function() {
			if (!group) return;
			state.testing = true;
			renderNodesTab();
			var tags = (group.all || []).slice(0, 20).map(function(x) { return x.tag; });
			api.testDelay('', tags).then(function(res) {
				if (res && res.results && group.all) {
					group.all.forEach(function(n) {
						var r = res.results[n.tag];
						if (r) n.delay_ms = r.ok ? r.delay : null;
					});
					ctx.toast('已完成 ' + tags.length + ' 个节点延迟测试', 'ok');
				}
			}).finally(function() {
				state.testing = false;
				renderNodesTab();
			});
		});

		renderNodesTabBody(groupKey, group, ctx);
	}

	function renderNodesTabBody(groupKey, group, ctx) {
		bodyEl.innerHTML = '';
		if (!group) {
			bodyEl.innerHTML =
				'<div class="hpd-empty-state">' +
					'<strong>热切策略组未就绪</strong>' +
					'<p>点击右上角「自定义配置」确认已启用本机 Clash API 与 Selector 热切，或前往 HomeProxy 检查服务状态。</p>' +
				'</div>';
			return;
		}
		var grid = document.createElement('div');
		grid.className = 'hpd-nodes-grid';
		var q = (state.nodeSearch || '').trim().toLowerCase();
		(group.all || []).forEach(function(n) {
			if (q && (n.label + ' ' + n.type + ' ' + n.tag).toLowerCase().indexOf(q) === -1) return;
			var active = (n.tag === group.now);
			var tile = document.createElement('button');
			tile.type = 'button';
			tile.className = 'hpd-node-tile' + (active ? ' is-active' : '');
			tile.innerHTML =
				'<div class="hpd-node-tile-top">' +
					'<span class="hpd-live-dot' + (active ? ' is-on' : '') + '"></span>' +
					'<span class="hpd-node-tile-type hpd-mono">' + esc(n.type || 'Proxy') + '</span>' +
					'<span class="hpd-delay tone-' + fmt.delayTone(n.delay_ms) + '">' + fmt.formatDelay(n.delay_ms) + '</span>' +
				'</div>' +
				'<div class="hpd-node-tile-name" title="' + esc(n.label) + '">' + esc(n.label) + '</div>';
			tile.addEventListener('click', function() {
				api.hotSwitch(groupKey, n.tag, true).then(function(res) {
					if (res && res.ok) {
						group.now = n.tag;
						ctx.toast('已热切出站至：' + n.label, 'ok');
						ctx.refresh(true);
					} else {
						ctx.toast('热切失败：' + (res && res.error || '未知错误'), 'err');
					}
				});
			});
			grid.appendChild(tile);
		});
		bodyEl.appendChild(grid);
	}

	function renderConnections() {
		var ctx = ctxProvider();
		actionsEl.innerHTML =
			'<input type="search" class="hpd-input hpd-input-sm" data-f="cs" value="' + esc(state.connSearch) + '" placeholder="搜域名 / IP / 规则…">' +
			'<button type="button" class="hpd-btn hpd-btn-sm" data-act="reload-c">刷新</button>' +
			'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-danger" data-act="kill-all">断开全部</button>';

		actionsEl.querySelector('[data-f="cs"]').addEventListener('input', function(ev) {
			state.connSearch = ev.target.value;
			loadConnections();
		});
		actionsEl.querySelector('[data-act="reload-c"]').addEventListener('click', loadConnections);
		actionsEl.querySelector('[data-act="kill-all"]').addEventListener('click', function() {
			api.closeConnection('').then(function() {
				ctx.toast('已断开全部 sing-box 活跃连接', 'ok');
				loadConnections();
			});
		});

		bodyEl.innerHTML = '';
		if (!state.conns.length) {
			bodyEl.innerHTML = '<div class="hpd-empty-state"><strong>暂无匹配连接</strong><p>点击「刷新」获取最新实时连接流。</p></div>';
			return;
		}
		var wrap = document.createElement('div');
		wrap.className = 'hpd-table-wrap';
		var tbl = document.createElement('table');
		tbl.className = 'hpd-table';
		tbl.innerHTML =
			'<thead><tr><th>来源设备</th><th>目标域名 / IP</th><th>命中规则</th><th>出站</th><th>流量 ↓/↑</th><th>操作</th></tr></thead>' +
			'<tbody></tbody>';
		var tb = tbl.querySelector('tbody');
		state.conns.slice(0, 60).forEach(function(c) {
			var tr = document.createElement('tr');
			tr.innerHTML =
				'<td class="hpd-mono">' + esc(c.src_ip) + '</td>' +
				'<td class="hpd-mono hpd-td-host" title="' + esc(c.host) + ':' + esc(c.dst_port) + '">' + esc(c.host) + ':' + esc(c.dst_port) + '</td>' +
				'<td class="hpd-node-sub">' + esc(c.rule) + '</td>' +
				'<td><span class="hpd-pill hpd-pill-subtle">' + esc(c.outbound_label) + '</span></td>' +
				'<td class="hpd-mono">' + fmt.formatBytes(c.download) + ' / ' + fmt.formatBytes(c.upload) + '</td>' +
				'<td class="hpd-td-ops">' +
					(c.host && !/^\d+\.\d+\.\d+\.\d+$/.test(c.host) ? '<button type="button" class="hpd-btn hpd-btn-xs" data-act="mk-rule" title="为该域名建分流规则">+规则</button>' : '') +
					(c.source === 'clash' ? '<button type="button" class="hpd-btn hpd-btn-xs hpd-btn-danger" data-act="kill">×</button>' : '') +
				'</td>';
			var killBtn = tr.querySelector('[data-act="kill"]');
			if (killBtn) {
				killBtn.addEventListener('click', function() {
					api.closeConnection(c.id).then(function() {
						tr.remove();
						ctx.toast('已断开 ' + c.host, 'ok');
					});
				});
			}
			var ruleBtn = tr.querySelector('[data-act="mk-rule"]');
			if (ruleBtn) {
				ruleBtn.addEventListener('click', function() {
					ctx.staged.addRuleOp({
						op: 'create',
						label: '[Dash] ' + c.host,
						domain_suffix: [c.host],
						outbound: 'direct-out'
					});
					ctx.toast('已将域名规则 ' + c.host + ' → 直连 加入草稿', 'ok');
				});
			}
			tb.appendChild(tr);
		});
		wrap.appendChild(tbl);
		bodyEl.appendChild(wrap);
	}

	function renderRulesTab() {
		var ctx = ctxProvider();
		var orch = ctx.orchestration || {};
		var mode = orch.routing_mode || 'gfwlist';
		var rules = orch.routing_rules || [];
		var routingNodes = orch.routing_nodes || [];

		actionsEl.innerHTML =
			'<select class="hpd-input hpd-input-sm" data-f="mode">' +
				'<option value="gfwlist"' + (mode === 'gfwlist' ? ' selected' : '') + '>GFWList 模式</option>' +
				'<option value="bypass_mainland_china"' + (mode === 'bypass_mainland_china' ? ' selected' : '') + '>绕过大陆模式</option>' +
				'<option value="custom"' + (mode === 'custom' ? ' selected' : '') + '>自定义编排模式</option>' +
				'<option value="global"' + (mode === 'global' ? ' selected' : '') + '>全局代理模式</option>' +
			'</select>' +
			'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-accent" data-act="add-rule">+ 新增规则</button>';

		actionsEl.querySelector('[data-f="mode"]').addEventListener('change', function(ev) {
			ctx.staged.setRoutingMode(ev.target.value);
			ctx.toast('已将路由模式切换至「' + fmt.modeLabel(ev.target.value) + '」加入草稿', 'info');
		});

		bodyEl.innerHTML = '';

		/* Inline Quick Rule Creator */
		var creator = document.createElement('div');
		creator.className = 'hpd-rule-creator';
		creator.hidden = true;
		var outOptions = '<option value="direct-out">直连 Direct</option><option value="block-out">阻断 Block</option>' +
			routingNodes.map(function(rn) {
				return '<option value="' + esc(rn.id) + '">' + esc(rn.label) + '</option>';
			}).join('');
		creator.innerHTML =
			'<input type="text" class="hpd-input hpd-input-sm" data-f="label" placeholder="规则名（如：Apple TV 直连）">' +
			'<input type="text" class="hpd-input hpd-input-sm hpd-mono" data-f="match" placeholder="域名后缀或设备 IP（如 openai.com 或 192.168.5.111）">' +
			'<select class="hpd-input hpd-input-sm" data-f="out">' + outOptions + '</select>' +
			'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-accent" data-act="commit-new">加入草稿</button>';
		creator.querySelector('[data-act="commit-new"]').addEventListener('click', function() {
			var matchVal = creator.querySelector('[data-f="match"]').value.trim();
			var lbl = creator.querySelector('[data-f="label"]').value.trim() || ('[Dash] ' + matchVal);
			var ob = creator.querySelector('[data-f="out"]').value;
			if (!matchVal) { ctx.toast('请输入域名或设备 IP', 'warn'); return; }
			var isIp = /^\d+\.\d+\.\d+\.\d+(\/\d+)?$/.test(matchVal);
			var op = { op: 'create', label: lbl, outbound: ob };
			if (isIp) op.source_ip_cidr = [matchVal];
			else op.domain_suffix = [matchVal];
			ctx.staged.addRuleOp(op);
			creator.hidden = true;
			creator.querySelector('[data-f="match"]').value = '';
			creator.querySelector('[data-f="label"]').value = '';
			ctx.toast('规则已加入编排草稿', 'ok');
		});
		actionsEl.querySelector('[data-act="add-rule"]').addEventListener('click', function() {
			creator.hidden = !creator.hidden;
		});
		bodyEl.appendChild(creator);

		if (mode !== 'custom') {
			var banner = document.createElement('div');
			banner.className = 'hpd-info-strip';
			banner.textContent = '当前处于「' + fmt.modeLabel(mode) + '」模式，以下 ' + rules.length + ' 条自定义路由规则将在切到「自定义编排模式」后生效；设备级直连/游戏模式可直接点击拓扑中的设备卡片编排。';
			bodyEl.appendChild(banner);
		}

		var list = document.createElement('div');
		list.className = 'hpd-rules-list';
		rules.forEach(function(r) {
			var row = document.createElement('div');
			row.className = 'hpd-rule-row' + (r.enabled ? '' : ' is-off');
			var conds = [].concat(r.source_ip_cidr || [], r.domain_suffix || [], r.domain || [], r.rule_set || []).slice(0, 3).join(', ') || '默认匹配';
			row.innerHTML =
				'<label class="hpd-switch"><input type="checkbox"' + (r.enabled ? ' checked' : '') + '><i></i></label>' +
				'<div class="hpd-rule-main">' +
					'<div class="hpd-node-name">' + esc(r.label) + (r.managed ? ' <span class="hpd-pill hpd-pill-accent">仪表盘</span>' : '') + '</div>' +
					'<div class="hpd-node-sub hpd-mono">' + esc(conds) + '</div>' +
				'</div>' +
				'<select class="hpd-input hpd-input-xs">' + outOptions + '</select>' +
				(r.managed ? '<button type="button" class="hpd-btn hpd-btn-xs hpd-btn-danger">删</button>' : '');

			var sel = row.querySelector('select');
			if (sel) {
				sel.value = r.outbound;
				sel.addEventListener('change', function() {
					ctx.staged.addRuleOp({ op: 'set_outbound', id: r.id, outbound: sel.value });
					ctx.toast('已暂存规则出站修改：' + r.label, 'info');
				});
			}
			row.querySelector('input[type="checkbox"]').addEventListener('change', function(ev) {
				ctx.staged.addRuleOp({ op: 'toggle', id: r.id, enabled: ev.target.checked });
				row.classList.toggle('is-off', !ev.target.checked);
				ctx.toast('已暂存规则开关：' + r.label, 'info');
			});
			var del = row.querySelector('.hpd-btn-danger');
			if (del) {
				del.addEventListener('click', function() {
					ctx.staged.addRuleOp({ op: 'delete', id: r.id });
					row.remove();
					ctx.toast('已暂存删除规则：' + r.label, 'warn');
				});
			}
			list.appendChild(row);
		});
		bodyEl.appendChild(list);
	}

	return {
		update: function() {
			if (state.tab === 'nodes') renderNodesTab();
			else if (state.tab === 'rules') renderRulesTab();
			else if (state.tab === 'connections' && !state.conns.length) loadConnections();
		},
		refreshConnections: loadConnections
	};
}

function esc(s) {
	return String(s ?? '').replace(/[&<>"']/g, function(ch) {
		return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
	});
}

return baseclass.extend({
	createDrawerHost: createDrawerHost,
	createStagedStore: createStagedStore,
	openDeviceDrawer: openDeviceDrawer,
	openOutboundDrawer: openOutboundDrawer,
	openCustomizeDrawer: openCustomizeDrawer,
	createWorkspace: createWorkspace
});
