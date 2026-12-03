'use strict';
'require view';
'require homeproxy-dashboard.fmt as fmt';
'require homeproxy-dashboard.api as api';
'require homeproxy-dashboard.themes as themes';
'require homeproxy-dashboard.charts as charts';
'require homeproxy-dashboard.topology as topology';
'require homeproxy-dashboard.orchestrator as orchestrator';

/*
 * luci-app-homeproxy-dashboard v1.1
 * Live device traffic flow visualization, millisecond node hot-switching,
 * full rule & strategy-group orchestration, route diagnosis, daily/monthly
 * usage & DMIT monitor, quick scenes, multi-theme & Vantage adaptation.
 */

var SCENES = [
	{ id: 'daily',          label: '🏠 日常分流',      desc: '自定义精细规则' },
	{ id: 'media',          label: '🎬 观影防跳',      desc: '确保 Emby 优选生效' },
	{ id: 'direct',         label: '⚡ 全员直连',      desc: '绕过代理 / 排障游戏' },
	{ id: 'dmit_emergency', label: '🛡️ 紧急全切 DMIT', desc: '全局走 DMIT 保障' }
];

function loadStylesheet() {
	if (document.getElementById('hpd-stylesheet')) return;
	var link = document.createElement('link');
	link.id = 'hpd-stylesheet';
	link.rel = 'stylesheet';
	var base = (typeof L !== 'undefined' && L.resource)
		? L.resource('homeproxy-dashboard/dashboard.css')
		: '/luci-static/resources/homeproxy-dashboard/dashboard.css';
	link.href = base + '?v=1.1.1';
	document.head.appendChild(link);
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	load: function() {
		loadStylesheet();
		return Promise.all([
			api.getSettings().catch(function() { return { ui: {}, clash: {} }; }),
			api.getSnapshot().catch(function() { return null; }),
			api.getOrchestration().catch(function() { return null; })
		]);
	},

	render: function(initial) {
		var settings = initial[0] || { ui: {}, clash: {} };
		settings.ui = Object.assign({
			theme: 'vantage-auto',
			accent: '',
			refresh_interval: 2,
			rate_unit: 'auto',
			backdrop: 'grid',
			flow_particles: true,
			menu_position: 'homeproxy_first',
			show_idle_devices: false,
			visible_sections: 'kpi,topology,usage,charts,workspace'
		}, settings.ui || {});

		var appState = {
			settings: settings,
			snapshot: initial[1] || null,
			orchestration: initial[2] || null,
			paused: false,
			timerId: null,
			inFlight: false,
			usagePeriod: 'today',
			seriesVisible: { proxy: true, direct: true, upload: true }
		};

		var root = document.createElement('div');
		root.className = 'hp-dash-root';
		themes.apply(root, settings.ui.theme, settings.ui.accent);

		var toastHost = document.createElement('div');
		toastHost.className = 'hpd-toast-host';
		root.appendChild(toastHost);

		function toast(msg, tone) {
			var el = document.createElement('div');
			el.className = 'hpd-toast tone-' + (tone || 'info');
			el.textContent = msg;
			toastHost.appendChild(el);
			requestAnimationFrame(function() { el.classList.add('is-in'); });
			setTimeout(function() {
				el.classList.remove('is-in');
				setTimeout(function() { el.remove(); }, 220);
			}, 3000);
		}

		var drawer = orchestrator.createDrawerHost(root);
		var stagedBar = document.createElement('div');
		stagedBar.className = 'hpd-staged-bar';
		stagedBar.hidden = true;

		var staged = orchestrator.createStagedStore(function(cnt) {
			if (cnt <= 0) { stagedBar.hidden = true; return; }
			stagedBar.hidden = false;
			stagedBar.querySelector('[data-role="staged-text"]').textContent = '有 ' + cnt + ' 项路由/策略组编排待应用（预览中）';
		});

		stagedBar.innerHTML =
			'<div class="hpd-staged-left"><span class="hpd-live-dot is-warn"></span><span data-role="staged-text"></span></div>' +
			'<div class="hpd-staged-actions">' +
				'<button type="button" class="hpd-btn hpd-btn-sm" data-act="discard">撤销草稿</button>' +
				'<button type="button" class="hpd-btn hpd-btn-sm hpd-btn-accent" data-act="apply-all">应用并重载 HomeProxy</button>' +
			'</div>';

		stagedBar.querySelector('[data-act="discard"]').addEventListener('click', function() {
			staged.clear();
			toast('已撤销全部暂存草稿', 'info');
			refresh(true);
		});
		stagedBar.querySelector('[data-act="apply-all"]').addEventListener('click', function(ev) {
			var btn = ev.currentTarget;
			btn.disabled = true;
			btn.textContent = '正在应用并重载…';
			api.applyOrchestration(staged.getPayload()).then(function(res) {
				if (res && res.ok) {
					staged.clear();
					toast('编排变更已应用并重载 HomeProxy', 'ok');
					refresh(true);
				} else {
					toast('应用失败：' + (res && res.error || '未知错误'), 'err');
				}
			}).finally(function() {
				btn.disabled = false;
				btn.textContent = '应用并重载 HomeProxy';
			});
		});

		/* 1. Hero Health Header */
		var hero = document.createElement('header');
		hero.className = 'hpd-hero';
		hero.innerHTML =
			'<div class="hpd-hero-left">' +
				'<span class="hpd-radar" data-role="health-dot"><i></i></span>' +
				'<div>' +
					'<h2 class="hpd-hero-title" data-role="health-title">HomeProxy 正在初始化…</h2>' +
					'<div class="hpd-hero-sub" data-role="health-sub">正在连接 OpenWrt 实时流向引擎</div>' +
				'</div>' +
			'</div>' +
			'<div class="hpd-hero-actions">' +
				'<button type="button" class="hpd-pill-btn" data-act="toggle-poll" title="暂停/恢复刷新">' +
					'<span class="hpd-live-dot is-on" data-role="poll-dot"></span>' +
					'<span data-role="poll-label">实时 2s</span>' +
				'</button>' +
				'<button type="button" class="hpd-pill-btn" data-act="cycle-theme" title="切换主题">' +
					'<span data-role="theme-ico"></span>' +
					'<span data-role="theme-label">主题</span>' +
				'</button>' +
				'<button type="button" class="hpd-btn hpd-btn-sm" data-act="customize">' +
					'<span data-role="cust-ico"></span>' +
					'<span>自定义</span>' +
				'</button>' +
			'</div>';
		hero.querySelector('[data-role="theme-ico"]').appendChild(fmt.uiIcon('palette'));
		hero.querySelector('[data-role="cust-ico"]').appendChild(fmt.uiIcon('sliders'));

		/* 1.5 Quick Scenes Strip */
		var sceneBar = document.createElement('div');
		sceneBar.className = 'hpd-scene-bar';
		sceneBar.innerHTML = '<span class="hpd-scene-label">快捷场景</span><div class="hpd-scene-pills">' +
			SCENES.map(function(s) {
				return '<button type="button" class="hpd-scene-pill" data-scene="' + s.id + '" title="' + esc(s.desc) + '">' + s.label + '</button>';
			}).join('') + '</div>';

		sceneBar.querySelectorAll('[data-scene]').forEach(function(btn) {
			btn.addEventListener('click', function() {
				var sid = btn.getAttribute('data-scene');
				if ((sid === 'direct' || sid === 'dmit_emergency') && !confirm('确认切换到「' + btn.textContent + '」场景？这将重新加载 HomeProxy。'))
					return;
				btn.disabled = true;
				api.applyScene(sid).then(function(res) {
					if (res && res.ok) {
						toast('已切换场景：' + btn.textContent, 'ok');
						refresh(true);
					} else {
						toast('场景切换失败：' + (res && res.error || '未知错误'), 'err');
					}
				}).finally(function() { btn.disabled = false; });
			});
		});

		/* 2. Sections Containers */
		var secKpi = document.createElement('section');
		secKpi.className = 'hpd-kpi-grid';
		secKpi.setAttribute('data-section', 'kpi');

		var secTopo = document.createElement('section');
		secTopo.className = 'hpd-section';
		secTopo.setAttribute('data-section', 'topology');

		var secUsage = document.createElement('section');
		secUsage.className = 'hpd-card hpd-usage-card';
		secUsage.setAttribute('data-section', 'usage');
		secUsage.innerHTML =
			'<div class="hpd-card-hd">' +
				'<div class="hpd-card-title"><span class="hpd-card-ico" data-role="usg-ico"></span><span>流量统计 & DMIT 监控</span><span class="hpd-pill hpd-pill-subtle hpd-mono" data-role="usg-date">--</span></div>' +
				'<div class="hpd-topo-controls">' +
					'<div class="hpd-seg">' +
						'<button type="button" class="hpd-seg-btn is-active" data-up="today">今日</button>' +
						'<button type="button" class="hpd-seg-btn" data-up="month">本月</button>' +
					'</div>' +
					'<button type="button" class="hpd-btn hpd-btn-xs" data-act="reset-usg">重置</button>' +
				'</div>' +
			'</div>' +
			'<div class="hpd-usage-body" data-role="usage-body"></div>';
		secUsage.querySelector('[data-role="usg-ico"]').appendChild(fmt.uiIcon('shield'));
		secUsage.querySelectorAll('[data-up]').forEach(function(btn) {
			btn.addEventListener('click', function() {
				appState.usagePeriod = btn.getAttribute('data-up');
				secUsage.querySelectorAll('[data-up]').forEach(function(b) { b.classList.toggle('is-active', b === btn); });
				renderUsage();
			});
		});
		secUsage.querySelector('[data-act="reset-usg"]').addEventListener('click', function() {
			var sc = appState.usagePeriod === 'month' ? 'month' : 'day';
			if (!confirm('确认清空' + (sc === 'month' ? '本月' : '今日') + '流量统计？')) return;
			api.resetUsage(sc).then(function(res) {
				if (res && res.usage && appState.snapshot) {
					appState.snapshot.usage = res.usage;
					renderUsage();
				}
				toast('已重置流量统计', 'ok');
			});
		});

		var bottomGrid = document.createElement('div');
		bottomGrid.className = 'hpd-bottom-grid';

		var secCharts = document.createElement('section');
		secCharts.className = 'hpd-card hpd-chart-card';
		secCharts.setAttribute('data-section', 'charts');
		secCharts.innerHTML =
			'<div class="hpd-card-hd">' +
				'<div class="hpd-card-title"><span class="hpd-card-ico" data-role="ch-ico"></span><span>吞吐量走势 · last 5 min</span></div>' +
				'<div class="hpd-series-toggles">' +
					'<button type="button" class="hpd-series-btn is-active" data-series="proxy"><i style="background:var(--hpd-accent)"></i>代理</button>' +
					'<button type="button" class="hpd-series-btn is-active" data-series="direct"><i style="background:var(--hpd-ok)"></i>直连</button>' +
					'<button type="button" class="hpd-series-btn is-active" data-series="upload"><i style="background:var(--hpd-purple)"></i>上行</button>' +
				'</div>' +
			'</div>' +
			'<div class="hpd-chart-mount" data-role="chart-mount"></div>';
		secCharts.querySelector('[data-role="ch-ico"]').appendChild(fmt.uiIcon('pulse'));
		secCharts.querySelectorAll('[data-series]').forEach(function(btn) {
			btn.addEventListener('click', function() {
				var k = btn.getAttribute('data-series');
				appState.seriesVisible[k] = !appState.seriesVisible[k];
				btn.classList.toggle('is-active', appState.seriesVisible[k]);
				renderChart();
			});
		});

		var secWork = document.createElement('section');
		secWork.className = 'hpd-work-wrap';
		secWork.setAttribute('data-section', 'workspace');

		bottomGrid.appendChild(secCharts);
		bottomGrid.appendChild(secWork);

		root.appendChild(hero);
		root.appendChild(sceneBar);
		root.appendChild(stagedBar);
		root.appendChild(secKpi);
		root.appendChild(secTopo);
		root.appendChild(secUsage);
		root.appendChild(bottomGrid);

		function getCtx() {
			return {
				snapshot: appState.snapshot,
				orchestration: appState.orchestration,
				settings: appState.settings,
				staged: staged,
				toast: toast,
				refresh: refresh,
				previewUi: function(nextUi) {
					themes.apply(root, nextUi.theme, nextUi.accent);
					updateThemeLabel(nextUi.theme);
				},
				onSettingsSaved: function(newUi, newClash, res) {
					appState.settings.ui = newUi;
					appState.settings.clash = newClash;
					themes.apply(root, newUi.theme, newUi.accent);
					updateThemeLabel(newUi.theme);
					applySectionVisibility();
					restartTimer();
					toast(res && res.menu_changed ? '配置已保存，菜单入口已更新（刷新页面生效）' : '自定义配置已保存', 'ok');
					refresh(true);
				}
			};
		}

		var topo = topology.create(secTopo, {
			onSelectDevice: function(dev) { orchestrator.openDeviceDrawer(drawer, dev, getCtx()); },
			onSelectOutbound: function(ob) { orchestrator.openOutboundDrawer(drawer, ob, getCtx()); },
			onSelectCore: function() {
				var rulesTab = secWork.querySelector('[data-tab="rules"]');
				if (rulesTab) rulesTab.click();
				secWork.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
			}
		});

		var workspace = orchestrator.createWorkspace(secWork, drawer, getCtx);

		function applySectionVisibility() {
			var vis = (appState.settings.ui.visible_sections || 'kpi,topology,usage,charts,workspace').split(',');
			secKpi.hidden = vis.indexOf('kpi') === -1;
			secTopo.hidden = vis.indexOf('topology') === -1;
			secUsage.hidden = vis.indexOf('usage') === -1;
			secCharts.hidden = vis.indexOf('charts') === -1;
			secWork.hidden = vis.indexOf('workspace') === -1;
			bottomGrid.classList.toggle('is-single', secCharts.hidden !== secWork.hidden);
			bottomGrid.hidden = secCharts.hidden && secWork.hidden;
		}

		function updateThemeLabel(tid) {
			var found = themes.THEMES.find(function(t) { return t.id === tid; }) || themes.THEMES[0];
			hero.querySelector('[data-role="theme-label"]').textContent = found.name;
		}

		function renderHero() {
			var snap = appState.snapshot;
			if (!snap) return;
			var rtr = snap.router || {};
			var hp = snap.homeproxy || {};
			var kpi = snap.kpi || {};
			var ca = snap.clash_api || {};

			var dot = hero.querySelector('[data-role="health-dot"]');
			var title = hero.querySelector('[data-role="health-title"]');
			var sub = hero.querySelector('[data-role="health-sub"]');

			if (!rtr.sb_running) {
				dot.className = 'hpd-radar tone-err';
				title.textContent = 'HomeProxy 核心未运行';
			} else if (ca.enabled && !ca.reachable) {
				dot.className = 'hpd-radar tone-warn';
				title.textContent = '运行中 · 仅 Conntrack 降级模式';
			} else {
				dot.className = 'hpd-radar tone-ok';
				title.textContent = 'HomeProxy 运行健康 · 一切正常';
			}

			sub.textContent = [
				rtr.model || rtr.hostname || 'OpenWrt',
				rtr.sb_ver ? ('sing-box ' + rtr.sb_ver) : '',
				fmt.modeLabel(hp.routing_mode),
				kpi.active_devices + ' 台在线设备',
				ca.reachable ? (ca.hot_switch ? '热切就绪' : 'Clash API 已连接') : '未连 Clash API'
			].filter(Boolean).join(' · ');

			var pollDot = hero.querySelector('[data-role="poll-dot"]');
			var pollLbl = hero.querySelector('[data-role="poll-label"]');
			pollDot.classList.toggle('is-on', !appState.paused);
			pollLbl.textContent = appState.paused ? '已暂停' : ('实时 ' + (appState.settings.ui.refresh_interval || 2) + 's');

			var activeScene = hp.active_scene || 'daily';
			sceneBar.querySelectorAll('[data-scene]').forEach(function(btn) {
				btn.classList.toggle('is-active', btn.getAttribute('data-scene') === activeScene);
			});
		}

		function renderKpis() {
			var snap = appState.snapshot;
			if (!snap) return;
			var kpi = snap.kpi || {};
			var rtr = snap.router || {};
			var hp = snap.homeproxy || {};
			var hist = snap.history || [];
			var unit = appState.settings.ui.rate_unit || 'auto';

			var totalBps = (kpi.total_rx_bps || 0) + (kpi.total_tx_bps || 0);
			var proxyRatio = totalBps > 0 ? Math.round(((kpi.proxy_rx_bps + kpi.proxy_tx_bps) / totalBps) * 100) : 0;

			var mainSel = (snap.selectors && (snap.selectors['main-out'] || snap.selectors[Object.keys(snap.selectors)[0]])) || null;
			var activeOutLabel = (mainSel && mainSel.now_label) || hp.main_node_label || hp.default_outbound_label || '--';
			var activeDelay = null;
			if (mainSel && mainSel.all) {
				var hit = mainSel.all.find(function(x) { return x.tag === mainSel.now; });
				if (hit) activeDelay = hit.delay_ms;
			}

			var memUsedPct = rtr.mem_total_kb > 0 ? Math.round(((rtr.mem_total_kb - rtr.mem_avail_kb) / rtr.mem_total_kb) * 100) : 0;
			var totalSeries = hist.slice(-30).map(function(h) { return (h.total_rx || 0) + (h.total_tx || 0); });
			var connSeries = hist.slice(-30).map(function(h) { return h.conns || 0; });
			var directDevs = Math.max(0, (kpi.active_devices || 0) - (kpi.proxy_devices || 0));

			secKpi.innerHTML = '';

			var c1 = makeKpiCard('TOTAL UPLINK', '↓ ' + fmt.formatRate(kpi.total_rx_bps, unit),
				'↑ ' + fmt.formatRate(kpi.total_tx_bps, unit) + ' · 代理占比 ' + proxyRatio + '%', 'accent');
			c1.appendChild(charts.renderSparkline(totalSeries, 'var(--hpd-accent)', 26));
			secKpi.appendChild(c1);

			var c2 = makeKpiCard('ONLINE DEVICES', kpi.active_devices + ' 台在线',
				kpi.proxy_devices + ' 台走代理 · ' + directDevs + ' 台直连', 'ok');
			c2.appendChild(makeRatioBar((kpi.proxy_devices / Math.max(1, kpi.active_devices)) * 100, 'var(--hpd-accent)', 'var(--hpd-ok)'));
			secKpi.appendChild(c2);

			var c3 = makeKpiCard('ACTIVE OUTBOUND', activeOutLabel,
				'延迟 ' + fmt.formatDelay(activeDelay) + ' · 点击热切 ⚡', fmt.delayTone(activeDelay) === 'err' ? 'err' : 'accent', true);
			c3.appendChild(makeRatioBar(100, 'var(--hpd-accent)', 'var(--hpd-line)'));
			c3.addEventListener('click', function() {
				orchestrator.openOutboundDrawer(drawer, { tag: 'main-out', label: activeOutLabel, kind: 'proxy' }, getCtx());
			});
			secKpi.appendChild(c3);

			var c4 = makeKpiCard('CONNECTIONS', kpi.total_conns + ' 条活跃',
				'代理 ' + kpi.proxy_conns + ' · 直连 ' + kpi.direct_conns, 'info');
			c4.appendChild(charts.renderSparkline(connSeries, 'var(--hpd-info)', 26));
			secKpi.appendChild(c4);

			var c5 = makeKpiCard('SING-BOX CORE', fmt.formatMemKB(rtr.sb_rss_kb),
				'CPU ' + (rtr.cpu_pct || 0) + '% · 负载 ' + ((rtr.load && rtr.load[0] !== undefined) ? rtr.load[0].toFixed(2) : '0.00'), 'purple');
			c5.appendChild(makeRatioBar(memUsedPct, 'var(--hpd-purple)', 'var(--hpd-line)'));
			secKpi.appendChild(c5);

			var c6 = makeKpiCard('ROUTING MODE', fmt.modeLabel(hp.routing_mode),
				hp.node_count + ' 节点 · ' + hp.rule_count + ' 规则 · 点击编排', 'ok', true);
			c6.appendChild(makeRatioBar(hp.routing_mode === 'custom' ? 100 : 60, 'var(--hpd-ok)', 'var(--hpd-line)'));
			c6.addEventListener('click', function() {
				var rulesTab = secWork.querySelector('[data-tab="rules"]');
				if (rulesTab) rulesTab.click();
				secWork.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
			});
			secKpi.appendChild(c6);
		}

		function renderUsage() {
			var snap = appState.snapshot;
			var body = secUsage.querySelector('[data-role="usage-body"]');
			if (!snap || !snap.usage) {
				body.innerHTML = '<div class="hpd-empty-inline">正在累计流量统计…</div>';
				return;
			}
			var u = snap.usage;
			var isMonth = (appState.usagePeriod === 'month');
			var bucket = isMonth ? u.month : u.today;
			secUsage.querySelector('[data-role="usg-date"]').textContent = isMonth ? u.month_key : u.day_key;

			var totalBytes = Math.max(1, bucket.total || 0);
			var dmitPct = bucket.total > 0 ? ((bucket.dmit_total / totalBytes) * 100).toFixed(1) : '0.0';

			var obs = (bucket.outbounds || []).slice(0, 6);
			var devs = (bucket.devices || []).slice(0, 6);

			function renderBars(items, isOb) {
				if (!items.length) return '<div class="hpd-empty-inline">暂无统计记录</div>';
				var maxB = Math.max(1, items[0].total || 1);
				return items.map(function(it) {
					var pct = Math.max(2, Math.round((it.total / maxB) * 100));
					var isDmit = isOb && (String(it.tag + ' ' + it.label).toLowerCase().indexOf('dmit') !== -1);
					var barCol = isDmit ? 'var(--hpd-warn)' : (isOb && it.kind === 'direct' ? 'var(--hpd-ok)' : 'var(--hpd-accent)');
					return '<div class="hpd-rank-row">' +
						'<div class="hpd-rank-top">' +
							'<span class="hpd-rank-name">' + esc(isOb ? it.label : it.name) + (isDmit ? ' <em class="hpd-pill hpd-pill-warn">DMIT</em>' : '') + '</span>' +
							'<span class="hpd-mono hpd-rank-val">' + fmt.formatBytes(it.total) + ' <em>(↓' + fmt.formatBytes(it.rx) + ' ↑' + fmt.formatBytes(it.tx) + ')</em></span>' +
						'</div>' +
						'<div class="hpd-rank-bar"><span style="width:' + pct + '%;background:' + barCol + '"></span></div>' +
					'</div>';
				}).join('');
			}

			body.innerHTML =
				'<div class="hpd-usage-summary">' +
					'<div class="hpd-usage-metric">' +
						'<span class="hpd-kpi-label">' + (isMonth ? '本月' : '今日') + '总流量</span>' +
						'<strong class="hpd-mono">' + fmt.formatBytes(bucket.total || 0) + '</strong>' +
						'<small class="hpd-mono">↓ ' + fmt.formatBytes(bucket.total_rx || 0) + ' · ↑ ' + fmt.formatBytes(bucket.total_tx || 0) + '</small>' +
					'</div>' +
					'<div class="hpd-usage-metric is-dmit">' +
						'<span class="hpd-kpi-label">🇺🇸 DMIT 专线 / 兜底已用</span>' +
						'<strong class="hpd-mono">' + fmt.formatBytes(bucket.dmit_total || 0) + '</strong>' +
						'<small class="hpd-mono">占比 ' + dmitPct + '% · ↓ ' + fmt.formatBytes(bucket.dmit_rx || 0) + ' · ↑ ' + fmt.formatBytes(bucket.dmit_tx || 0) + '</small>' +
					'</div>' +
				'</div>' +
				'<div class="hpd-usage-cols">' +
					'<div class="hpd-usage-col"><div class="hpd-col-label">出站节点流量排行</div>' + renderBars(obs, true) + '</div>' +
					'<div class="hpd-usage-col"><div class="hpd-col-label">设备流量排行</div>' + renderBars(devs, false) + '</div>' +
				'</div>';
		}

		function makeKpiCard(label, value, sub, tone, clickable) {
			var el = document.createElement(clickable ? 'button' : 'div');
			if (clickable) el.type = 'button';
			el.className = 'hpd-kpi-card tone-' + (tone || 'accent') + (clickable ? ' is-clickable' : '');
			el.innerHTML =
				'<div class="hpd-kpi-label">' + label + '</div>' +
				'<div class="hpd-kpi-val hpd-mono" title="' + esc(value) + '">' + esc(value) + '</div>' +
				'<div class="hpd-kpi-sub">' + esc(sub) + '</div>';
			return el;
		}

		function makeRatioBar(pct, colA, colB) {
			var p = fmt.clamp(Math.round(pct || 0), 0, 100);
			var bar = document.createElement('div');
			bar.className = 'hpd-kpi-bar';
			bar.style.background = colB || 'var(--hpd-line)';
			bar.innerHTML = '<span style="width:' + p + '%;background:' + (colA || 'var(--hpd-accent)') + '"></span>';
			return bar;
		}

		function renderChart() {
			if (!appState.snapshot) return;
			var mount = secCharts.querySelector('[data-role="chart-mount"]');
			charts.renderThroughputChart(mount, appState.snapshot.history || [], appState.settings.ui.rate_unit || 'auto', appState.seriesVisible);
		}

		function renderAll() {
			renderHero();
			renderKpis();
			topo.update(appState.snapshot, appState.settings.ui);
			renderUsage();
			renderChart();
			workspace.update();
		}

		function refresh(withOrch) {
			if (appState.inFlight) return;
			appState.inFlight = true;
			var tasks = [api.getSnapshot()];
			if (withOrch) tasks.push(api.getOrchestration());
			Promise.all(tasks).then(function(res) {
				if (res[0]) appState.snapshot = res[0];
				if (withOrch && res[1]) appState.orchestration = res[1];
				renderAll();
			}).catch(function() {}).finally(function() { appState.inFlight = false; });
		}

		function restartTimer() {
			if (appState.timerId) clearInterval(appState.timerId);
			var sec = Math.max(1, Number(appState.settings.ui.refresh_interval) || 2);
			appState.timerId = setInterval(function() {
				if (appState.paused || document.hidden) return;
				refresh(false);
			}, sec * 1000);
		}

		hero.querySelector('[data-act="toggle-poll"]').addEventListener('click', function() {
			appState.paused = !appState.paused;
			renderHero();
			if (!appState.paused) refresh(false);
		});
		hero.querySelector('[data-act="cycle-theme"]').addEventListener('click', function() {
			var list = themes.THEMES;
			var idx = list.findIndex(function(t) { return t.id === appState.settings.ui.theme; });
			var next = list[(idx + 1) % list.length];
			appState.settings.ui.theme = next.id;
			themes.apply(root, next.id, appState.settings.ui.accent);
			updateThemeLabel(next.id);
			api.saveSettings({ ui: { theme: next.id } }).catch(function() {});
			toast('已切换主题：' + next.name, 'info');
		});
		hero.querySelector('[data-act="customize"]').addEventListener('click', function() {
			orchestrator.openCustomizeDrawer(drawer, getCtx());
		});

		var disconnectVantage = themes.observeVantage(function() {
			themes.apply(root, appState.settings.ui.theme, appState.settings.ui.accent);
			renderAll();
		});

		window.addEventListener('pagehide', function() {
			if (appState.timerId) clearInterval(appState.timerId);
			disconnectVantage();
			topo.destroy();
		}, { once: true });

		updateThemeLabel(appState.settings.ui.theme);
		applySectionVisibility();
		if (appState.snapshot) renderAll();
		else refresh(true);
		restartTimer();

		return root;
	}
});

function esc(s) {
	return String(s ?? '').replace(/[&<>"']/g, function(ch) {
		return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
	});
}
