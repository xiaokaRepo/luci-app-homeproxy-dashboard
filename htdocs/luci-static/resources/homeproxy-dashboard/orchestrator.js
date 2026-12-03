'use strict';
'require baseclass';
'require homeproxy-dashboard.fmt as fmt';
'require homeproxy-dashboard.api as api';
'require homeproxy-dashboard.themes as themes';

/*
 * Interactive Orchestration Engine v1.1:
 * - Full Rule Editor Drawer (label, online devices, domains, rulesets, outbound, reorder, delete)
 * - Strategy Group (URLTest) Editor Drawer (live selected node, member delays, checklist editor)
 * - Built-in Route Hit Diagnostic Tool (Route Tester)
 * - Mobile-friendly Flow Card layout for rules & groups
 * - Node Hot-Switch with Subscription Update & Hide-Timeout filter
 * - Customize Drawer (Themes, Menu Position, Layout, Clash API)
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
	{ id: 'usage',     label: '每日/每月流量与 DMIT 监控' },
	{ id: 'charts',    label: '近 5 分钟吞吐量走势图' },
	{ id: 'workspace', label: '节点热切 / 路由编排 / 实时连接' }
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
		device_policies: {},
		rule_ops: [],
		group_ops: []
	};

	function count() {
		var n = 0;
		if (staged.routing_mode) n++;
		if (staged.main_node) n++;
		n += Object.keys(staged.device_policies).length;
		n += staged.rule_ops.length;
		n += staged.group_ops.length;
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
				device_policies: Object.keys(staged.device_policies).map(function(k) { return staged.device_policies[k]; }),
				rule_ops: staged.rule_ops.slice(),
				group_ops: staged.group_ops.slice()
			};
		},
		setRoutingMode: function(mode) { staged.routing_mode = mode; notify(); },
		setMainNode: function(id) { staged.main_node = id; notify(); },
		setDevicePolicy: function(policy) { staged.device_policies[policy.ip] = policy; notify(); },
		addRuleOp: function(op) { staged.rule_ops.push(op); notify(); },
		addGroupOp: function(op) { staged.group_ops.push(op); notify(); },
		clear: function() {
			staged.routing_mode = null;
			staged.main_node = null;
			staged.device_policies = {};
			staged.rule_ops = [];
			staged.group_ops = [];
			notify();
		}
	};
}

function parseLines(text) {
	return String(text || '')
		.split(/[\n,;]+/)
		.map(function(s) { return s.trim(); })
		.filter(Boolean);
}

function openRuleDrawer(drawer, rule, ctx) {
	var isNew = !rule;
	var orch = ctx.orchestration || {};
	var snap = ctx.snapshot || {};
	var routingNodes = orch.routing_nodes || [];
	var rulesets = orch.rulesets || [];
	var onlineDevs = (snap.devices || []).filter(function(d) { return d.online; });

	var cur = rule ? Object.assign({}, rule) : {
		id: '', label: '', enabled: true, outbound: 'direct-out',
		source_ip_cidr: [], domain_suffix: [], domain: [], rule_set: []
	};

	var body = document.createElement('div');
	body.className = 'hpd-stack';

	var outOptions =
		'<option value="direct-out"' + (cur.outbound === 'direct-out' ? ' selected' : '') + '>直连 Direct</option>' +
		'<option value="block-out"' + (cur.outbound === 'block-out' ? ' selected' : '') + '>阻断 Block</option>' +
		routingNodes.map(function(rn) {
			return '<option value="' + esc(rn.id) + '"' + (cur.outbound === rn.id ? ' selected' : '') + '>' + esc(rn.label) + '</option>';
		}).join('');

	/* Basic section */
	var baseCard = document.createElement('section');
	baseCard.className = 'hpd-subcard';
	baseCard.innerHTML =
		'<div class="hpd-subcard-title">基础信息与目标出站</div>' +
		'<div class="hpd-form-row"><label>规则名称</label><input type="text" class="hpd-input" data-f="label" value="' + esc(cur.label) + '" placeholder="例如：🎬 Emby 流媒体优选"></div>' +
		'<div class="hpd-form-row"><label>目标出站节点 / 策略组</label><select class="hpd-input" data-f="outbound">' + outOptions + '</select></div>' +
		'<label class="hpd-check-row"><input type="checkbox" data-f="enabled"' + (cur.enabled ? ' checked' : '') + '> <span>启用此规则</span></label>';
	body.appendChild(baseCard);

	/* Source devices section */
	var pickedIps = {};
	(cur.source_ip_cidr || []).forEach(function(ip) { pickedIps[ip.replace(/\/32$/, '')] = true; });

	var devCard = document.createElement('section');
	devCard.className = 'hpd-subcard';
	var devChipsHtml = onlineDevs.map(function(d) {
		var act = pickedIps[d.ip] ? ' is-active' : '';
		return '<button type="button" class="hpd-chip-pick' + act + '" data-dev-ip="' + esc(d.ip) + '">' + esc(d.name) + ' <em>' + esc(d.ip) + '</em></button>';
	}).join('') || '<span class="hpd-node-sub">暂无在线设备</span>';

	devCard.innerHTML =
		'<div class="hpd-subcard-title">限定来源设备（留空表示全网设备生效）</div>' +
		'<div class="hpd-chip-wrap">' + devChipsHtml + '</div>' +
		'<div class="hpd-form-row"><label>来源 IP / CIDR（逗号或换行分隔）</label>' +
		'<input type="text" class="hpd-input hpd-mono" data-f="source_ip_cidr" value="' + esc((cur.source_ip_cidr || []).join(', ')) + '" placeholder="例如：192.168.5.211"></div>';

	var ipInput = devCard.querySelector('[data-f="source_ip_cidr"]');
	devCard.querySelectorAll('[data-dev-ip]').forEach(function(btn) {
		btn.addEventListener('click', function() {
			var ip = btn.getAttribute('data-dev-ip');
			var list = parseLines(ipInput.value);
			var idx = list.indexOf(ip);
			if (idx >= 0) {
				list.splice(idx, 1);
				btn.classList.remove('is-active');
			} else {
				list.push(ip);
				btn.classList.add('is-active');
			}
			ipInput.value = list.join(', ');
		});
	});
	body.appendChild(devCard);

	/* Domain & Ruleset section */
	var domCard = document.createElement('section');
	domCard.className = 'hpd-subcard';
	var rsSelected = {};
	(cur.rule_set || []).forEach(function(r) { rsSelected[r] = true; });
	var rsHtml = rulesets.map(function(rs) {
		var act = rsSelected[rs.id] ? ' is-active' : '';
		return '<button type="button" class="hpd-chip-pick' + act + '" data-rs="' + esc(rs.id) + '">' + esc(rs.label) + '</button>';
	}).join('');

	domCard.innerHTML =
		'<div class="hpd-subcard-title">域名与规则集匹配</div>' +
		'<div class="hpd-form-row"><label>域名后缀（domain_suffix，每行或逗号分隔）</label>' +
		'<textarea class="hpd-textarea hpd-mono" rows="3" data-f="domain_suffix" placeholder="lite.cn2gias.uk\nopenai.com">' + esc((cur.domain_suffix || []).join('\n')) + '</textarea></div>' +
		'<div class="hpd-form-row"><label>完整域名（domain，可选）</label>' +
		'<textarea class="hpd-textarea hpd-mono" rows="2" data-f="domain" placeholder="精确匹配完整域名">' + esc((cur.domain || []).join('\n')) + '</textarea></div>' +
		(rulesets.length ? '<div class="hpd-form-row"><label>关联规则集（rule_set）</label><div class="hpd-chip-wrap">' + rsHtml + '</div></div>' : '');

	domCard.querySelectorAll('[data-rs]').forEach(function(btn) {
		btn.addEventListener('click', function() { btn.classList.toggle('is-active'); });
	});
	body.appendChild(domCard);

	function collectRuleOp() {
		var label = baseCard.querySelector('[data-f="label"]').value.trim();
		var outbound = baseCard.querySelector('[data-f="outbound"]').value;
		var enabled = baseCard.querySelector('[data-f="enabled"]').checked;
		var srcIps = parseLines(ipInput.value);
		var domSuf = parseLines(domCard.querySelector('[data-f="domain_suffix"]').value);
		var domFull = parseLines(domCard.querySelector('[data-f="domain"]').value);
		var rsList = [];
		domCard.querySelectorAll('[data-rs].is-active').forEach(function(b) { rsList.push(b.getAttribute('data-rs')); });

		if (!label) label = domSuf[0] || srcIps[0] || rsList[0] || '自定义规则';
		return {
			op: isNew ? 'create' : 'update',
			id: cur.id,
			label: label,
			enabled: enabled,
			outbound: outbound,
			source_ip_cidr: srcIps,
			domain_suffix: domSuf,
			domain: domFull,
			rule_set: rsList
		};
	}

	var footer = document.createElement('div');
	footer.innerHTML =
		(!isNew ? '<button type="button" class="hpd-btn hpd-btn-danger" data-act="del" style="margin-right:auto">删除</button>' : '') +
		'<button type="button" class="hpd-btn" data-act="stage">加入草稿</button>' +
		'<button type="button" class="hpd-btn hpd-btn-accent" data-act="apply">立即生效</button>';

	var delBtn = footer.querySelector('[data-act="del"]');
	if (delBtn) {
		delBtn.addEventListener('click', function() {
			if (!confirm('确认删除规则「' + cur.label + '」？')) return;
			api.applyOrchestration({ rule_ops: [{ op: 'delete', id: cur.id }] }).then(function(res) {
				if (res && res.ok) {
					ctx.toast('已删除规则：' + cur.label, 'ok');
					ctx.refresh(true);
					drawer.close();
				}
			});
		});
	}
	footer.querySelector('[data-act="stage"]').addEventListener('click', function() {
		var op = collectRuleOp();
		ctx.staged.addRuleOp(op);
		ctx.toast('已暂存规则：' + op.label, 'ok');
		drawer.close();
	});
	footer.querySelector('[data-act="apply"]').addEventListener('click', function(ev) {
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '生效中…';
		var op = collectRuleOp();
		api.applyOrchestration({ rule_ops: [op] }).then(function(res) {
			if (res && res.ok) {
				ctx.toast('规则已保存并重载生效', 'ok');
				ctx.refresh(true);
				drawer.close();
			} else {
				ctx.toast('保存失败：' + (res && res.error || '未知错误'), 'err');
			}
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = '立即生效';
		});
	});

	drawer.open(isNew ? '新建路由规则' : ('编辑规则 · #' + (cur.order || '')), isNew ? '新规则将自动插入国内直连规则之前' : cur.id, body, footer);
}

function openGroupDrawer(drawer, group, ctx) {
	var isNew = !group;
	var orch = ctx.orchestration || {};
	var allNodes = orch.nodes || [];
	var cur = group ? Object.assign({}, group) : {
		id: '', label: '', enabled: true, node: 'urltest',
		urltest_nodes: [], urltest_url: 'https://www.gstatic.com/generate_204',
		urltest_interval: 600, urltest_tolerance: 150
	};

	var selectedMap = {};
	(cur.urltest_nodes || []).forEach(function(id) { selectedMap[id] = true; });
	var delayMap = {};
	(cur.members || []).forEach(function(m) { if (m.delay_ms) delayMap[m.id] = m.delay_ms; });

	var body = document.createElement('div');
	body.className = 'hpd-stack';

	var metaCard = document.createElement('section');
	metaCard.className = 'hpd-subcard';
	metaCard.innerHTML =
		'<div class="hpd-subcard-title">策略组参数（URLTest 自动测速优选）</div>' +
		'<div class="hpd-form-row"><label>策略组名称</label><input type="text" class="hpd-input" data-f="label" value="' + esc(cur.label) + '" placeholder="如：🎬 Emby优选 (Top9+DMIT兜底)"></div>' +
		'<div class="hpd-form-row"><label>测速 URL（请勿填 Emby 域名，避免触发风控）</label><input type="text" class="hpd-input hpd-mono" data-f="url" value="' + esc(cur.urltest_url || 'https://www.gstatic.com/generate_204') + '"></div>' +
		'<div class="hpd-form-grid-2">' +
			'<div class="hpd-form-row"><label>测速间隔 (秒)</label><input type="number" class="hpd-input hpd-mono" data-f="interval" value="' + esc(cur.urltest_interval || 600) + '"></div>' +
			'<div class="hpd-form-row"><label>防抖容差 (ms)</label><input type="number" class="hpd-input hpd-mono" data-f="tolerance" value="' + esc(cur.urltest_tolerance || 150) + '"></div>' +
		'</div>';
	body.appendChild(metaCard);

	var memCard = document.createElement('section');
	memCard.className = 'hpd-subcard';
	memCard.innerHTML =
		'<div class="hpd-subcard-title">成员节点（已选 <span data-role="sel-cnt">0</span> 个）<input type="search" class="hpd-input hpd-input-xs" data-f="ns" placeholder="搜节点…" style="width:140px"></div>' +
		'<div class="hpd-member-list" data-role="mem-list"></div>';

	var memListEl = memCard.querySelector('[data-role="mem-list"]');
	var cntEl = memCard.querySelector('[data-role="sel-cnt"]');

	function renderMembers(q) {
		memListEl.innerHTML = '';
		var lq = (q || '').toLowerCase();
		var count = 0;
		allNodes.forEach(function(n) { if (selectedMap[n.id]) count++; });
		cntEl.textContent = count;

		allNodes.forEach(function(n) {
			if (lq && (n.label + ' ' + n.type + ' ' + n.id).toLowerCase().indexOf(lq) === -1) return;
			var chk = !!selectedMap[n.id];
			var row = document.createElement('label');
			row.className = 'hpd-member-item' + (chk ? ' is-active' : '');
			var d = delayMap[n.id] || null;
			row.innerHTML =
				'<input type="checkbox"' + (chk ? ' checked' : '') + '>' +
				'<span class="hpd-member-name">' + esc(n.label) + '</span>' +
				'<span class="hpd-node-tile-type hpd-mono">' + esc(n.type) + '</span>' +
				(d ? '<span class="hpd-delay tone-' + fmt.delayTone(d) + '">' + fmt.formatDelay(d) + '</span>' : '');
			row.querySelector('input').addEventListener('change', function(ev) {
				if (ev.target.checked) selectedMap[n.id] = true;
				else delete selectedMap[n.id];
				row.classList.toggle('is-active', ev.target.checked);
				cntEl.textContent = Object.keys(selectedMap).length;
			});
			memListEl.appendChild(row);
		});
	}
	memCard.querySelector('[data-f="ns"]').addEventListener('input', function(ev) { renderMembers(ev.target.value); });
	renderMembers('');
	body.appendChild(memCard);

	function collectGroupOp() {
		var picked = allNodes.filter(function(n) { return selectedMap[n.id]; }).map(function(n) { return n.id; });
		return {
			op: isNew ? 'create' : 'update',
			id: cur.id,
			label: metaCard.querySelector('[data-f="label"]').value.trim() || '自定义策略组',
			enabled: true,
			node: 'urltest',
			urltest_url: metaCard.querySelector('[data-f="url"]').value.trim() || 'https://www.gstatic.com/generate_204',
			urltest_interval: Number(metaCard.querySelector('[data-f="interval"]').value) || 600,
			urltest_tolerance: Number(metaCard.querySelector('[data-f="tolerance"]').value) || 150,
			urltest_nodes: picked
		};
	}

	var footer = document.createElement('div');
	footer.innerHTML =
		'<button type="button" class="hpd-btn" data-act="stage">加入草稿</button>' +
		'<button type="button" class="hpd-btn hpd-btn-accent" data-act="apply">立即生效</button>';

	footer.querySelector('[data-act="stage"]').addEventListener('click', function() {
		var op = collectGroupOp();
		if (!op.urltest_nodes.length) { ctx.toast('请至少勾选 1 个成员节点', 'warn'); return; }
		ctx.staged.addGroupOp(op);
		ctx.toast('已暂存策略组：' + op.label, 'ok');
		drawer.close();
	});
	footer.querySelector('[data-act="apply"]').addEventListener('click', function(ev) {
		var op = collectGroupOp();
		if (!op.urltest_nodes.length) { ctx.toast('请至少勾选 1 个成员节点', 'warn'); return; }
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '生效中…';
		api.applyOrchestration({ group_ops: [op] }).then(function(res) {
			if (res && res.ok) {
				ctx.toast('策略组已更新并重载生效', 'ok');
				ctx.refresh(true);
				drawer.close();
			} else {
				ctx.toast('更新失败：' + (res && res.error || '未知错误'), 'err');
			}
		}).finally(function() {
			btn.disabled = false;
			btn.textContent = '立即生效';
		});
	});

	drawer.open(isNew ? '新建 URLTest 策略组' : ('编辑策略组 · ' + cur.label), cur.active_now_label ? ('当前自动选中：' + cur.active_now_label) : cur.id, body, footer);
}

function openDeviceDrawer(drawer, device, ctx) {
	var snap = ctx.snapshot;
	var orch = ctx.orchestration || {};
	var unitPref = (ctx.settings && ctx.settings.rate_unit) || 'auto';
	var mode = (snap && snap.homeproxy && snap.homeproxy.routing_mode) || 'gfwlist';

	var body = document.createElement('div');
	body.className = 'hpd-stack';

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
				ip: device.ip, mac: device.mac || '',
				alias: idCard.querySelector('[data-f="alias"]').value.trim(),
				icon: pickedIcon, note: idCard.querySelector('[data-f="note"]').value.trim()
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

	var polCard = document.createElement('section');
	polCard.className = 'hpd-subcard';
	var curAct = (device.policy && device.policy.action) || 'default';
	var curTarget = (device.policy && device.policy.target) || '';

	var outOpts = '<option value="">选择指定出站节点…</option>';
	(orch.routing_nodes || []).forEach(function(rn) {
		outOpts += '<option value="' + esc(rn.id) + '"' + (curTarget === rn.id ? ' selected' : '') + '>' + esc(rn.label) + '</option>';
	});

	polCard.innerHTML =
		'<div class="hpd-subcard-title">路由策略编排 <span class="hpd-pill hpd-pill-subtle">' + esc(fmt.modeLabel(mode)) + '</span></div>' +
		'<div class="hpd-policy-grid">' +
			'<button type="button" class="hpd-choice' + (curAct === 'default' ? ' is-active' : '') + '" data-pol="default"><strong>跟随规则</strong><span>按全局分流规则</span></button>' +
			'<button type="button" class="hpd-choice' + (curAct === 'direct' ? ' is-active' : '') + '" data-pol="direct"><strong>强制直连</strong><span>绕过所有代理</span></button>' +
			(mode === 'custom'
				? '<button type="button" class="hpd-choice' + (curAct === 'block' ? ' is-active' : '') + '" data-pol="block"><strong>阻断访问</strong><span>拒绝外网连接</span></button>'
				: '<button type="button" class="hpd-choice' + (curAct === 'gaming' ? ' is-active' : '') + '" data-pol="gaming"><strong>游戏模式</strong><span>UDP 全量走代理</span></button>') +
			'<button type="button" class="hpd-choice' + (curAct === 'node' ? ' is-active' : '') + '" data-pol="node"><strong>指定出站</strong><span>绑定专属策略组</span></button>' +
		'</div>' +
		'<div class="hpd-form-row" data-role="node-pick-wrap" style="' + (curAct === 'node' ? '' : 'display:none') + '">' +
			'<label>目标出站策略组</label><select class="hpd-input" data-f="target-node">' + outOpts + '</select>' +
		'</div>' +
		'<div class="hpd-row-between">' +
			'<button type="button" class="hpd-btn hpd-btn-sm" data-act="stage-pol">加入草稿</button>' +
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
	function buildPol() {
		var tgt = targetSelect ? targetSelect.value : '';
		if (selectedAction === 'node' && !tgt) { ctx.toast('请先选择目标出站策略组', 'warn'); return null; }
		return { ip: device.ip, name: device.name, action: selectedAction, target: tgt };
	}
	polCard.querySelector('[data-act="stage-pol"]').addEventListener('click', function() {
		var ch = buildPol();
		if (!ch) return;
		ctx.staged.setDevicePolicy(ch);
		ctx.toast('已加入草稿：' + device.name, 'ok');
	});
	polCard.querySelector('[data-act="apply-pol"]').addEventListener('click', function(ev) {
		var ch = buildPol();
		if (!ch) return;
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '生效中…';
		api.applyOrchestration({ device_policies: [ch] }).then(function(res) {
			if (res && res.ok) {
				ctx.toast('策略已写入并重载生效', 'ok');
				ctx.refresh(true);
				drawer.close();
			}
		}).finally(function() { btn.disabled = false; btn.textContent = '立即生效'; });
	});
	body.appendChild(polCard);

	var connCard = document.createElement('section');
	connCard.className = 'hpd-subcard';
	connCard.innerHTML =
		'<div class="hpd-subcard-title">该设备实时连接 <span class="hpd-mono hpd-node-sub">↓ ' + fmt.formatRate(device.rx_bps, unitPref) + '</span></div>' +
		'<div class="hpd-mini-list" data-role="dev-conns"><div class="hpd-loading">加载实时连接中…</div></div>';
	body.appendChild(connCard);

	api.getConnections({ ip: device.ip, limit: 40 }).then(function(res) {
		var listEl = connCard.querySelector('[data-role="dev-conns"]');
		var conns = (res && res.connections) || [];
		if (!conns.length) { listEl.innerHTML = '<div class="hpd-empty-inline">当前无活跃连接</div>'; return; }
		listEl.innerHTML = '';
		conns.forEach(function(c) {
			var row = document.createElement('div');
			row.className = 'hpd-conn-mini';
			row.innerHTML =
				'<div class="hpd-conn-mini-main">' +
					'<strong class="hpd-mono">' + esc(c.host) + ':' + esc(c.dst_port) + '</strong>' +
					'<span class="hpd-node-sub">' + esc(c.outbound_label) + ' · ' + esc(c.rule) + ' · ' + fmt.formatBytes(c.download) + '↓</span>' +
				'</div>' +
				(c.source === 'clash' ? '<button type="button" class="hpd-btn hpd-btn-xs hpd-btn-danger">断开</button>' : '<span class="hpd-pill hpd-pill-subtle">直连</span>');
			var killBtn = row.querySelector('button');
			if (killBtn) {
				killBtn.addEventListener('click', function() {
					api.closeConnection(c.id).then(function() { row.remove(); ctx.toast('已断开 ' + c.host, 'ok'); });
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
		body.innerHTML = '<div class="hpd-subcard"><div class="hpd-subcard-title">热切提示</div><p class="hpd-node-sub">未检测到 Clash API Selector 策略组。</p></div>';
		drawer.open(outbound.label || '出站节点', outbound.tag || '', body);
		return;
	}

	var topBar = document.createElement('div');
	topBar.className = 'hpd-row-between';
	topBar.innerHTML =
		'<input type="search" class="hpd-input hpd-input-sm" data-f="search" placeholder="搜索节点…">' +
		'<button type="button" class="hpd-btn hpd-btn-sm" data-act="test-all">⚡ 批量测速</button>';
	body.appendChild(topBar);

	var persistRow = document.createElement('label');
	persistRow.className = 'hpd-check-row';
	persistRow.innerHTML = '<input type="checkbox" checked> <span>热切时同步写入 UCI（重启后保持所选节点）</span>';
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
				'<span class="hpd-delay tone-' + fmt.delayTone(n.delay_ms) + '">' + fmt.formatDelay(n.delay_ms) + '</span>';
			row.addEventListener('click', function() {
				api.hotSwitch(groupKey, n.tag, persistRow.querySelector('input').checked).then(function(res) {
					if (res && res.ok) {
						currentNow = n.tag;
						renderList(topBar.querySelector('[data-f="search"]').value);
						ctx.toast('已热切至：' + n.label, 'ok');
						ctx.refresh(true);
					}
				});
			});
			listWrap.appendChild(row);
		});
	}

	topBar.querySelector('[data-f="search"]').addEventListener('input', function(ev) { renderList(ev.target.value); });
	topBar.querySelector('[data-act="test-all"]').addEventListener('click', function(ev) {
		var btn = ev.currentTarget;
		btn.disabled = true;
		btn.textContent = '测速中…';
		api.testDelay('', allNodes.slice(0, 20).map(function(x) { return x.tag; })).then(function(res) {
			if (res && res.results) {
				allNodes.forEach(function(n) { var r = res.results[n.tag]; if (r) n.delay_ms = r.ok ? r.delay : null; });
				allNodes.sort(function(a, b) { return ((a.delay_ms || 99999) - (b.delay_ms || 99999)); });
				renderList(topBar.querySelector('[data-f="search"]').value);
				ctx.toast('批量测速完成', 'ok');
			}
		}).finally(function() { btn.disabled = false; btn.textContent = '⚡ 批量测速'; });
	});

	renderList('');
	drawer.open('节点毫秒热切 · ' + group.label, '共 ' + allNodes.length + ' 个节点 · 切换不断连', body);
}

function openCustomizeDrawer(drawer, ctx) {
	var ui = Object.assign({
		theme: 'vantage-auto', accent: '', refresh_interval: 2, rate_unit: 'auto',
		backdrop: 'grid', flow_particles: true, menu_position: 'homeproxy_first',
		show_idle_devices: false, visible_sections: 'kpi,topology,usage,charts,workspace'
	}, (ctx.settings && ctx.settings.ui) || {});

	var clash = Object.assign({
		enabled: true, port: '9099', hot_switch: true, test_url: 'https://www.gstatic.com/generate_204'
	}, (ctx.settings && ctx.settings.clash) || {});

	var body = document.createElement('div');
	body.className = 'hpd-stack';

	var themeSec = document.createElement('section');
	themeSec.className = 'hpd-subcard';
	themeSec.innerHTML =
		'<div class="hpd-subcard-title">主题外观（默认适配 luci-theme-vantage）</div>' +
		'<div class="hpd-theme-grid">' + themes.THEMES.map(function(t) {
			var dots = t.swatches.map(function(c) { return '<i style="background:' + c + '"></i>'; }).join('');
			return '<button type="button" class="hpd-theme-card' + (ui.theme === t.id ? ' is-active' : '') + '" data-theme-id="' + t.id + '">' +
				'<div class="hpd-theme-swatches">' + dots + '</div><strong>' + esc(t.name) + '</strong><span>' + esc(t.desc) + '</span></button>';
		}).join('') + '</div>' +
		'<div class="hpd-form-row"><label>自定义强调色（留空跟随主题）</label>' +
			'<div class="hpd-inline-pair"><input type="color" data-f="accent-picker" value="' + esc(ui.accent || '#c8f031') + '">' +
			'<input type="text" class="hpd-input hpd-input-sm hpd-mono" data-f="accent" value="' + esc(ui.accent || '') + '" placeholder="#c8f031">' +
			'<button type="button" class="hpd-btn hpd-btn-xs" data-act="clear-accent">重置</button></div></div>';

	themeSec.querySelectorAll('[data-theme-id]').forEach(function(btn) {
		btn.addEventListener('click', function() {
			ui.theme = btn.getAttribute('data-theme-id');
			themeSec.querySelectorAll('[data-theme-id]').forEach(function(b) { b.classList.toggle('is-active', b === btn); });
			ctx.previewUi(ui);
		});
	});
	var accPicker = themeSec.querySelector('[data-f="accent-picker"]');
	var accInput = themeSec.querySelector('[data-f="accent"]');
	accPicker.addEventListener('input', function() { ui.accent = accPicker.value; accInput.value = accPicker.value; ctx.previewUi(ui); });
	accInput.addEventListener('change', function() { ui.accent = accInput.value.trim(); ctx.previewUi(ui); });
	themeSec.querySelector('[data-act="clear-accent"]').addEventListener('click', function() { ui.accent = ''; accInput.value = ''; ctx.previewUi(ui); });
	body.appendChild(themeSec);

	var prefSec = document.createElement('section');
	prefSec.className = 'hpd-subcard';
	prefSec.innerHTML =
		'<div class="hpd-subcard-title">入口位置与交互偏好</div>' +
		'<div class="hpd-form-grid-2">' +
			'<div class="hpd-form-row"><label>LuCI 菜单位置</label><select class="hpd-input hpd-input-sm" data-f="menu_position">' +
				'<option value="homeproxy_first"' + (ui.menu_position === 'homeproxy_first' ? ' selected' : '') + '>HomeProxy 默认首屏</option>' +
				'<option value="homeproxy_sub"' + (ui.menu_position === 'homeproxy_sub' ? ' selected' : '') + '>HomeProxy 子菜单</option>' +
				'<option value="status"' + (ui.menu_position === 'status' ? ' selected' : '') + '>独立「状态」菜单</option>' +
				'<option value="both"' + (ui.menu_position === 'both' ? ' selected' : '') + '>两处同时显示</option></select></div>' +
			'<div class="hpd-form-row"><label>刷新间隔</label><select class="hpd-input hpd-input-sm" data-f="refresh_interval">' +
				'<option value="1"' + (ui.refresh_interval == 1 ? ' selected' : '') + '>1 秒</option>' +
				'<option value="2"' + (ui.refresh_interval == 2 ? ' selected' : '') + '>2 秒（推荐）</option>' +
				'<option value="5"' + (ui.refresh_interval == 5 ? ' selected' : '') + '>5 秒</option>' +
				'<option value="10"' + (ui.refresh_interval == 10 ? ' selected' : '') + '>10 秒</option></select></div>' +
			'<div class="hpd-form-row"><label>速率单位</label><select class="hpd-input hpd-input-sm" data-f="rate_unit">' +
				'<option value="auto"' + (ui.rate_unit === 'auto' ? ' selected' : '') + '>自动（跟随 Vantage）</option>' +
				'<option value="bits"' + (ui.rate_unit === 'bits' ? ' selected' : '') + '>Mbit/s（比特）</option>' +
				'<option value="bytes"' + (ui.rate_unit === 'bytes' ? ' selected' : '') + '>MB/s（字节）</option></select></div>' +
			'<div class="hpd-form-row"><label>拓扑背景特效</label><select class="hpd-input hpd-input-sm" data-f="backdrop">' +
				'<option value="grid"' + (ui.backdrop === 'grid' ? ' selected' : '') + '>电路脉冲（Vantage）</option>' +
				'<option value="stars"' + (ui.backdrop === 'stars' ? ' selected' : '') + '>流光星场</option>' +
				'<option value="none"' + (ui.backdrop === 'none' ? ' selected' : '') + '>极简纯点阵</option></select></div>' +
		'</div>' +
		'<label class="hpd-check-row"><input type="checkbox" data-f="flow_particles"' + (ui.flow_particles ? ' checked' : '') + '> <span>开启连线流动粒子动画</span></label>' +
		'<label class="hpd-check-row"><input type="checkbox" data-f="show_idle_devices"' + (ui.show_idle_devices ? ' checked' : '') + '> <span>显示离线设备（默认关闭，仅显示在线设备）</span></label>';
	body.appendChild(prefSec);

	var visList = (ui.visible_sections || 'kpi,topology,usage,charts,workspace').split(',');
	var modSec = document.createElement('section');
	modSec.className = 'hpd-subcard';
	modSec.innerHTML = '<div class="hpd-subcard-title">页面模块显示</div>' +
		SECTION_META.map(function(sec) {
			return '<label class="hpd-check-row"><input type="checkbox" data-sec="' + sec.id + '"' + (visList.indexOf(sec.id) !== -1 ? ' checked' : '') + '> <span>' + sec.label + '</span></label>';
		}).join('');
	body.appendChild(modSec);

	var apiSec = document.createElement('section');
	apiSec.className = 'hpd-subcard';
	apiSec.innerHTML =
		'<div class="hpd-subcard-title">本机 Clash API 与节点热切引擎</div>' +
		'<label class="hpd-check-row"><input type="checkbox" data-c="enabled"' + (clash.enabled ? ' checked' : '') + '> <span>启用 127.0.0.1 本机 Clash API</span></label>' +
		'<label class="hpd-check-row"><input type="checkbox" data-c="hot_switch"' + (clash.hot_switch ? ' checked' : '') + '> <span>启用 Selector 毫秒热切包装</span></label>' +
		'<div class="hpd-form-grid-2">' +
			'<div class="hpd-form-row"><label>本机端口</label><input type="number" class="hpd-input hpd-input-sm hpd-mono" data-c="port" value="' + esc(clash.port) + '"></div>' +
			'<div class="hpd-form-row"><label>测速 URL</label><input type="text" class="hpd-input hpd-input-sm hpd-mono" data-c="test_url" value="' + esc(clash.test_url) + '"></div>' +
		'</div>';
	body.appendChild(apiSec);

	var footer = document.createElement('div');
	footer.innerHTML = '<button type="button" class="hpd-btn" data-act="cancel">取消</button><button type="button" class="hpd-btn hpd-btn-accent" data-act="save">保存配置</button>';
	footer.querySelector('[data-act="cancel"]').addEventListener('click', function() { ctx.previewUi(ctx.settings.ui); drawer.close(); });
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
		modSec.querySelectorAll('[data-sec]').forEach(function(cb) { if (cb.checked) secs.push(cb.getAttribute('data-sec')); });
		ui.visible_sections = secs.length ? secs.join(',') : 'kpi,topology';
		var newClash = {
			enabled: apiSec.querySelector('[data-c="enabled"]').checked,
			hot_switch: apiSec.querySelector('[data-c="hot_switch"]').checked,
			port: apiSec.querySelector('[data-c="port"]').value || '9099',
			test_url: apiSec.querySelector('[data-c="test_url"]').value || 'https://www.gstatic.com/generate_204'
		};
		var clashDirty = (newClash.enabled !== clash.enabled) || (newClash.hot_switch !== clash.hot_switch) || (String(newClash.port) !== String(clash.port)) || (newClash.test_url !== clash.test_url);
		api.saveSettings({ ui: ui, clash: clashDirty ? newClash : undefined }).then(function(res) {
			ctx.onSettingsSaved(ui, newClash, res);
			drawer.close();
		}).finally(function() { btn.disabled = false; btn.textContent = '保存配置'; });
	});

	drawer.open('自定义仪表盘配置', '偏好保存至 OpenWrt UCI · 跨设备同步', body, footer);
}

function createWorkspace(container, drawer, ctxProvider) {
	var state = {
		tab: 'rules',       /* rules | nodes | connections */
		orchView: 'rules',  /* rules | groups */
		connSearch: '',
		nodeSearch: '',
		hideTimeout: false,
		diagDomain: '',
		diagIp: '',
		diagResult: null,
		conns: [],
		testing: false,
		updatingSub: false
	};

	container.innerHTML = '';
	var card = document.createElement('div');
	card.className = 'hpd-card hpd-work-card';
	card.innerHTML =
		'<div class="hpd-card-hd">' +
			'<div class="hpd-tabs" role="tablist">' +
				'<button type="button" class="hpd-tab is-active" data-tab="rules">路由编排</button>' +
				'<button type="button" class="hpd-tab" data-tab="nodes">⚡ 节点热切</button>' +
				'<button type="button" class="hpd-tab" data-tab="connections">实时连接</button>' +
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
			actionsEl.innerHTML = '';
			bodyEl.innerHTML = '';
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
		else renderRulesAndGroupsTab();
	}

	function renderNodesTab() {
		var ctx = ctxProvider();
		var snap = ctx.snapshot || {};
		var selectors = snap.selectors || {};
		var groupKey = selectors['main-out'] ? 'main-out' : (Object.keys(selectors)[0] || '');
		var group = groupKey ? selectors[groupKey] : null;

		var nsInput = actionsEl.querySelector('[data-f="ns"]');
		if (!nsInput) {
			actionsEl.innerHTML =
				'<input type="search" class="hpd-input hpd-input-sm" data-f="ns" value="' + esc(state.nodeSearch) + '" placeholder="搜节点…" style="width:120px">' +
				'<button type="button" class="hpd-btn hpd-btn-sm' + (state.hideTimeout ? ' hpd-btn-accent' : '') + '" data-act="toggle-to">' + (state.hideTimeout ? '仅看可用' : '隐藏超时') + '</button>' +
				'<button type="button" class="hpd-btn hpd-btn-sm" data-act="batch-test"' + (state.testing ? ' disabled' : '') + '>' + (state.testing ? '测速中…' : '⚡ 测速') + '</button>' +
				'<button type="button" class="hpd-btn hpd-btn-sm" data-act="update-sub"' + (state.updatingSub ? ' disabled' : '') + '>' + (state.updatingSub ? '更新中…' : '更新订阅') + '</button>';

			actionsEl.querySelector('[data-f="ns"]').addEventListener('input', function(ev) {
				state.nodeSearch = ev.target.value;
				renderNodesTabBody(groupKey, group, ctx);
			});
			actionsEl.querySelector('[data-act="toggle-to"]').addEventListener('click', function() {
				state.hideTimeout = !state.hideTimeout;
				actionsEl.innerHTML = '';
				renderNodesTab();
			});
			actionsEl.querySelector('[data-act="batch-test"]').addEventListener('click', function() {
				if (!group) return;
				state.testing = true;
				actionsEl.innerHTML = '';
				renderNodesTab();
				var tags = (group.all || []).slice(0, 24).map(function(x) { return x.tag; });
				api.testDelay('', tags).then(function(res) {
					if (res && res.results && group.all) {
						group.all.forEach(function(n) {
							var r = res.results[n.tag];
							if (r) n.delay_ms = r.ok ? r.delay : -1;
						});
						ctx.toast('已完成 ' + tags.length + ' 个节点测速', 'ok');
					}
				}).finally(function() { state.testing = false; actionsEl.innerHTML = ''; renderNodesTab(); });
			});
			actionsEl.querySelector('[data-act="update-sub"]').addEventListener('click', function() {
				state.updatingSub = true;
				actionsEl.innerHTML = '';
				renderNodesTab();
				api.updateSubscriptions().then(function(res) {
					if (res && res.ok) {
						ctx.toast('订阅更新完成（节点数：' + res.before + ' → ' + res.after + '）', 'ok');
						ctx.refresh(true);
					} else {
						ctx.toast('订阅更新失败：' + (res && res.error || '未知错误'), 'err');
					}
				}).finally(function() { state.updatingSub = false; actionsEl.innerHTML = ''; renderNodesTab(); });
			});
		}

		renderNodesTabBody(groupKey, group, ctx);
	}

	function renderNodesTabBody(groupKey, group, ctx) {
		bodyEl.innerHTML = '';
		if (!group) {
			bodyEl.innerHTML = '<div class="hpd-empty-state"><strong>热切策略组未就绪</strong><p>点击右上角「自定义」确认已启用本机 Clash API 与 Selector 热切。</p></div>';
			return;
		}
		var grid = document.createElement('div');
		grid.className = 'hpd-nodes-grid';
		var q = (state.nodeSearch || '').trim().toLowerCase();
		var hiddenCount = 0;

		(group.all || []).forEach(function(n) {
			if (q && (n.label + ' ' + n.type + ' ' + n.tag).toLowerCase().indexOf(q) === -1) return;
			var isTimeout = (n.delay_ms === -1 || n.delay_ms === 0);
			if (state.hideTimeout && (isTimeout || n.delay_ms === null)) {
				hiddenCount++;
				return;
			}
			var active = (n.tag === group.now);
			var tile = document.createElement('button');
			tile.type = 'button';
			tile.className = 'hpd-node-tile' + (active ? ' is-active' : '') + (isTimeout ? ' is-timeout' : '');
			tile.innerHTML =
				'<div class="hpd-node-tile-top">' +
					'<span class="hpd-live-dot' + (active ? ' is-on' : '') + '"></span>' +
					'<span class="hpd-node-tile-type hpd-mono">' + esc(n.type || 'Proxy') + '</span>' +
					'<span class="hpd-delay tone-' + (isTimeout ? 'err' : fmt.delayTone(n.delay_ms)) + '">' + (isTimeout ? 'TIMEOUT' : fmt.formatDelay(n.delay_ms)) + '</span>' +
				'</div>' +
				'<div class="hpd-node-tile-name" title="' + esc(n.label) + '">' + esc(n.label) + '</div>';
			tile.addEventListener('click', function() {
				api.hotSwitch(groupKey, n.tag, true).then(function(res) {
					if (res && res.ok) {
						group.now = n.tag;
						ctx.toast('已热切出站至：' + n.label, 'ok');
						ctx.refresh(true);
					}
				});
			});
			grid.appendChild(tile);
		});
		bodyEl.appendChild(grid);
		if (hiddenCount > 0) {
			var note = document.createElement('div');
			note.className = 'hpd-more-note';
			note.style.marginTop = '8px';
			note.textContent = '已折叠 ' + hiddenCount + ' 个超时或未测速节点';
			bodyEl.appendChild(note);
		}
	}

	function renderConnections() {
		var ctx = ctxProvider();
		if (!actionsEl.querySelector('[data-f="cs"]')) {
			actionsEl.innerHTML =
				'<input type="search" class="hpd-input hpd-input-sm" data-f="cs" value="' + esc(state.connSearch) + '" placeholder="搜域名 / IP / 规则…">' +
				'<button type="button" class="hpd-btn hpd-btn-sm" data-act="reload-c">刷新</button>' +
				'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-danger" data-act="kill-all">断开全部</button>';

			actionsEl.querySelector('[data-f="cs"]').addEventListener('input', function(ev) { state.connSearch = ev.target.value; loadConnections(); });
			actionsEl.querySelector('[data-act="reload-c"]').addEventListener('click', loadConnections);
			actionsEl.querySelector('[data-act="kill-all"]').addEventListener('click', function() {
				api.closeConnection('').then(function() { ctx.toast('已断开全部活跃连接', 'ok'); loadConnections(); });
			});
		}

		bodyEl.innerHTML = '';
		if (!state.conns.length) {
			bodyEl.innerHTML = '<div class="hpd-empty-state"><strong>暂无匹配连接</strong><p>点击「刷新」获取最新实时连接。</p></div>';
			return;
		}
		var wrap = document.createElement('div');
		wrap.className = 'hpd-table-wrap';
		var tbl = document.createElement('table');
		tbl.className = 'hpd-table';
		tbl.innerHTML = '<thead><tr><th>来源设备</th><th>目标域名 / IP</th><th>命中规则</th><th>出站</th><th>流量 ↓/↑</th><th>操作</th></tr></thead><tbody></tbody>';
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
					(c.host && !/^\d+\.\d+\.\d+\.\d+$/.test(c.host) ? '<button type="button" class="hpd-btn hpd-btn-xs" data-act="mk-rule">+规则</button>' : '') +
					(c.source === 'clash' ? '<button type="button" class="hpd-btn hpd-btn-xs hpd-btn-danger" data-act="kill">×</button>' : '') +
				'</td>';
			var killBtn = tr.querySelector('[data-act="kill"]');
			if (killBtn) killBtn.addEventListener('click', function() { api.closeConnection(c.id).then(function() { tr.remove(); ctx.toast('已断开 ' + c.host, 'ok'); }); });
			var ruleBtn = tr.querySelector('[data-act="mk-rule"]');
			if (ruleBtn) ruleBtn.addEventListener('click', function() {
				openRuleDrawer(drawer, {
					id: '', label: c.host, enabled: true, outbound: 'direct-out',
					source_ip_cidr: [], domain_suffix: [c.host], domain: [], rule_set: []
				}, ctx);
			});
			tb.appendChild(tr);
		});
		wrap.appendChild(tbl);
		bodyEl.appendChild(wrap);
	}

	function renderRulesAndGroupsTab() {
		var ctx = ctxProvider();
		var orch = ctx.orchestration || {};
		var snap = ctx.snapshot || {};
		var mode = orch.routing_mode || 'custom';
		var rules = orch.routing_rules || [];
		var groups = orch.routing_nodes || [];
		var onlineDevs = (snap.devices || []).filter(function(d) { return d.online; });

		actionsEl.innerHTML =
			'<div class="hpd-seg">' +
				'<button type="button" class="hpd-seg-btn' + (state.orchView === 'rules' ? ' is-active' : '') + '" data-ov="rules">规则 (' + rules.length + ')</button>' +
				'<button type="button" class="hpd-seg-btn' + (state.orchView === 'groups' ? ' is-active' : '') + '" data-ov="groups">策略组 (' + groups.length + ')</button>' +
			'</div>' +
			'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-accent" data-act="add-item">' + (state.orchView === 'rules' ? '+ 新建规则' : '+ 新建策略组') + '</button>';

		actionsEl.querySelectorAll('[data-ov]').forEach(function(btn) {
			btn.addEventListener('click', function() {
				state.orchView = btn.getAttribute('data-ov');
				renderRulesAndGroupsTab();
			});
		});
		actionsEl.querySelector('[data-act="add-item"]').addEventListener('click', function() {
			if (state.orchView === 'rules') openRuleDrawer(drawer, null, ctx);
			else openGroupDrawer(drawer, null, ctx);
		});

		/* Persistent Route Hit Diagnostic Bar (never recreated while user interacts) */
		var diagBar = bodyEl.querySelector('.hpd-diag-box');
		var listMount = bodyEl.querySelector('[data-role="orch-list-mount"]');
		if (!diagBar || !listMount) {
			bodyEl.innerHTML = '';
			diagBar = document.createElement('div');
			diagBar.className = 'hpd-diag-box';
			diagBar.innerHTML =
				'<div class="hpd-diag-form">' +
					'<select class="hpd-input hpd-input-sm" data-f="dip"></select>' +
					'<input type="text" class="hpd-input hpd-input-sm hpd-mono" data-f="ddom" value="' + esc(state.diagDomain) + '" placeholder="输入域名诊断，如 lite.cn2gias.uk">' +
					'<button type="button" class="hpd-btn hpd-btn-sm" data-act="run-diag">路由诊断</button>' +
				'</div>' +
				'<div class="hpd-diag-res" data-role="diag-res"></div>';

			var dipSel = diagBar.querySelector('[data-f="dip"]');
			var ddomInput = diagBar.querySelector('[data-f="ddom"]');
			dipSel.addEventListener('change', function() { state.diagIp = dipSel.value; });
			ddomInput.addEventListener('input', function() { state.diagDomain = ddomInput.value; });
			ddomInput.addEventListener('keydown', function(ev) {
				if (ev.key === 'Enter') {
					ev.preventDefault();
					diagBar.querySelector('[data-act="run-diag"]').click();
				}
			});
			diagBar.querySelector('[data-act="run-diag"]').addEventListener('click', function() {
				state.diagIp = dipSel.value;
				state.diagDomain = ddomInput.value.trim();
				api.diagnoseRoute(state.diagDomain, state.diagIp).then(function(res) {
					state.diagResult = res;
					renderDiagResult();
				});
			});

			listMount = document.createElement('div');
			listMount.setAttribute('data-role', 'orch-list-mount');
			bodyEl.appendChild(diagBar);
			bodyEl.appendChild(listMount);
		}

		/* Sync device select options only when select is not focused and options changed */
		var dipEl = diagBar.querySelector('[data-f="dip"]');
		if (dipEl && document.activeElement !== dipEl) {
			var optSig = onlineDevs.map(function(d) { return d.ip + ':' + d.name; }).join('|');
			if (dipEl.getAttribute('data-sig') !== optSig) {
				dipEl.innerHTML = '<option value="">任意设备</option>' + onlineDevs.map(function(d) {
					return '<option value="' + esc(d.ip) + '"' + (state.diagIp === d.ip ? ' selected' : '') + '>' + esc(d.name) + ' (' + esc(d.ip) + ')</option>';
				}).join('');
				dipEl.setAttribute('data-sig', optSig);
				dipEl.value = state.diagIp || '';
			}
		}

		var diagResEl = diagBar.querySelector('[data-role="diag-res"]');
		function renderDiagResult() {
			if (!state.diagResult) { diagResEl.innerHTML = ''; return; }
			var r = state.diagResult;
			var ch = r.chain || {};
			diagResEl.innerHTML =
				'<div class="hpd-diag-chain">' +
					'<span class="hpd-pill hpd-pill-subtle">' + esc(r.matched_rule || '') + '</span>' +
					'<span class="hpd-flow-arrow">──▶</span>' +
					'<span class="hpd-pill hpd-pill-accent">' + esc(ch.label || ch.outbound || '') + '</span>' +
					(ch.leaf_label && ch.leaf_label !== ch.label
						? '<span class="hpd-flow-arrow">──▶</span><span class="hpd-pill hpd-pill-ok">' + esc(ch.leaf_label) + (ch.delay_ms ? ' · ' + ch.delay_ms + 'ms' : '') + '</span>'
						: '') +
				'</div>' +
				'<div class="hpd-node-sub" style="margin-top:4px">匹配依据：' + esc(r.match_reason || '') + '</div>';
		}
		renderDiagResult();

		listMount.innerHTML = '';

		if (state.orchView === 'groups') {
			/* Strategy Groups (URLTest) Cards */
			var gList = document.createElement('div');
			gList.className = 'hpd-cards-stack';
			groups.forEach(function(g) {
				var isUrltest = (g.node === 'urltest');
				var gCard = document.createElement('div');
				gCard.className = 'hpd-orch-card' + (g.enabled ? '' : ' is-off');
				gCard.innerHTML =
					'<div class="hpd-orch-hd">' +
						'<div class="hpd-orch-title">' +
							'<span class="hpd-pill ' + (isUrltest ? 'hpd-pill-accent' : 'hpd-pill-subtle') + '">' + (isUrltest ? 'URLTest' : '单节点') + '</span>' +
							'<strong>' + esc(g.label) + '</strong>' +
						'</div>' +
						'<div class="hpd-orch-ops">' +
							(isUrltest ? '<button type="button" class="hpd-btn hpd-btn-xs" data-act="test-g">测速</button>' : '') +
							(isUrltest ? '<button type="button" class="hpd-btn hpd-btn-xs hpd-btn-accent" data-act="edit-g">编辑成员</button>' : '') +
						'</div>' +
					'</div>' +
					'<div class="hpd-orch-flow">' +
						'<span class="hpd-node-sub">' + (isUrltest ? ('当前自动选中：') : '固定节点：') + '</span>' +
						'<span class="hpd-pill hpd-pill-ok">' + esc(g.active_now_label || g.node_label || g.node) + '</span>' +
						(g.active_delay_ms ? '<span class="hpd-delay tone-' + fmt.delayTone(g.active_delay_ms) + '">' + g.active_delay_ms + ' ms</span>' : '') +
					'</div>' +
					(isUrltest ? '<div class="hpd-orch-meta hpd-mono">共 ' + (g.members || []).length + ' 个成员 · 间隔 ' + g.urltest_interval + 's · 容差 ' + g.urltest_tolerance + 'ms</div>' : '');

				var editBtn = gCard.querySelector('[data-act="edit-g"]');
				if (editBtn) editBtn.addEventListener('click', function() { openGroupDrawer(drawer, g, ctx); });
				var testBtn = gCard.querySelector('[data-act="test-g"]');
				if (testBtn) testBtn.addEventListener('click', function(ev) {
					var b = ev.currentTarget;
					b.disabled = true; b.textContent = '测速中…';
					var tags = (g.members || []).slice(0, 15).map(function(m) { return m.tag; });
					api.testDelay('', tags).then(function() {
						ctx.toast('策略组「' + g.label + '」测速完成', 'ok');
						ctx.refresh(true);
					}).finally(function() { b.disabled = false; b.textContent = '测速'; });
				});
				gList.appendChild(gCard);
			});
			listMount.appendChild(gList);
			return;
		}

		/* Mobile-first Flow Rule Cards */
		if (mode !== 'custom') {
			var banner = document.createElement('div');
			banner.className = 'hpd-info-strip';
			banner.textContent = '当前处于「' + fmt.modeLabel(mode) + '」模式，切换到「日常分流 / 自定义编排」后以下规则生效。';
			listMount.appendChild(banner);
		}

		var rList = document.createElement('div');
		rList.className = 'hpd-cards-stack';
		rules.forEach(function(r, idx) {
			var condChips = [];
			(r.source_ip_cidr || []).forEach(function(x) { condChips.push('设备: ' + x); });
			(r.domain_suffix || []).slice(0, 2).forEach(function(x) { condChips.push(x); });
			if ((r.domain_suffix || []).length > 2) condChips.push('+' + ((r.domain_suffix || []).length - 2) + ' 域名');
			(r.domain || []).slice(0, 1).forEach(function(x) { condChips.push(x); });
			(r.rule_set || []).slice(0, 2).forEach(function(x) { condChips.push('规则集: ' + x); });
			if (!condChips.length) condChips.push('默认/全局条件');

			var rCard = document.createElement('div');
			rCard.className = 'hpd-orch-card' + (r.enabled ? '' : ' is-off');
			rCard.innerHTML =
				'<div class="hpd-orch-hd">' +
					'<div class="hpd-orch-title">' +
						'<span class="hpd-order-num hpd-mono">#' + (idx + 1) + '</span>' +
						'<strong>' + esc(r.label) + '</strong>' +
					'</div>' +
					'<label class="hpd-switch"><input type="checkbox"' + (r.enabled ? ' checked' : '') + '><i></i></label>' +
				'</div>' +
				'<div class="hpd-orch-flow">' +
					'<div class="hpd-cond-chips">' + condChips.map(function(c) { return '<span class="hpd-cond-chip hpd-mono">' + esc(c) + '</span>'; }).join('') + '</div>' +
					'<span class="hpd-flow-arrow">──▶</span>' +
					'<span class="hpd-pill ' + (r.outbound === 'direct-out' ? 'hpd-pill-ok' : (r.outbound === 'block-out' ? 'hpd-pill-err' : 'hpd-pill-accent')) + '">' + esc(r.outbound_label || r.outbound) + '</span>' +
				'</div>' +
				'<div class="hpd-orch-ft">' +
					'<button type="button" class="hpd-btn hpd-btn-xs" data-act="edit">✎ 编辑规则</button>' +
					'<div class="hpd-orch-ops">' +
						'<button type="button" class="hpd-btn hpd-btn-xs" data-act="up"' + (idx === 0 ? ' disabled' : '') + '>↑ 上移</button>' +
						'<button type="button" class="hpd-btn hpd-btn-xs" data-act="down"' + (idx === rules.length - 1 ? ' disabled' : '') + '>↓ 下移</button>' +
					'</div>' +
				'</div>';

			rCard.querySelector('input[type="checkbox"]').addEventListener('change', function(ev) {
				ctx.staged.addRuleOp({ op: 'toggle', id: r.id, enabled: ev.target.checked });
				rCard.classList.toggle('is-off', !ev.target.checked);
				ctx.toast('已暂存规则开关：' + r.label, 'info');
			});
			rCard.querySelector('[data-act="edit"]').addEventListener('click', function() { openRuleDrawer(drawer, r, ctx); });
			rCard.querySelector('[data-act="up"]').addEventListener('click', function() {
				ctx.staged.addRuleOp({ op: 'move', id: r.id, dir: 'up' });
				ctx.toast('已暂存上移规则：' + r.label, 'info');
			});
			rCard.querySelector('[data-act="down"]').addEventListener('click', function() {
				ctx.staged.addRuleOp({ op: 'move', id: r.id, dir: 'down' });
				ctx.toast('已暂存下移规则：' + r.label, 'info');
			});
			rList.appendChild(rCard);
		});
		listMount.appendChild(rList);
	}

	return {
		update: function() {
			var activeEl = document.activeElement;
			if (activeEl && card.contains(activeEl) && /^(INPUT|SELECT|TEXTAREA)$/.test(activeEl.tagName))
				return;
			if (state.tab === 'nodes') renderNodesTab();
			else if (state.tab === 'rules') renderRulesAndGroupsTab();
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
	openRuleDrawer: openRuleDrawer,
	openGroupDrawer: openGroupDrawer,
	openCustomizeDrawer: openCustomizeDrawer,
	createWorkspace: createWorkspace
});
