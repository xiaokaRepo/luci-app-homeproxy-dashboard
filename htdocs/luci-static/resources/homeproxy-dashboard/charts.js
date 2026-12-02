'use strict';
'require baseclass';
'require homeproxy-dashboard.fmt as fmt';

/*
 * Zero-dependency SVG sparklines and 5-minute multi-series throughput area charts,
 * styled after luci-theme-vantage's crisp technical charts.
 */

function renderSparkline(values, colorVar, height) {
	var h = height || 26;
	var w = 160;
	var pts = (values && values.length > 1) ? values : [0, 0];
	var max = Math.max.apply(null, pts.concat([1]));
	var coords = [];
	for (var i = 0; i < pts.length; i++) {
		var x = (i / (pts.length - 1)) * w;
		var y = h - 2 - ((pts[i] / max) * (h - 5));
		coords.push(x.toFixed(1) + ',' + y.toFixed(1));
	}
	var linePath = 'M' + coords.join(' L');
	var areaPath = linePath + ' L' + w + ',' + h + ' L0,' + h + ' Z';
	var col = colorVar || 'var(--hpd-accent)';
	var lastCoord = coords[coords.length - 1].split(',');

	var wrap = document.createElement('div');
	wrap.className = 'hpd-spark-wrap';
	wrap.innerHTML =
		'<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" class="hpd-spark">' +
		'<path d="' + areaPath + '" fill="' + col + '" fill-opacity="0.14"/>' +
		'<path d="' + linePath + '" fill="none" stroke="' + col + '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>' +
		'<circle cx="' + lastCoord[0] + '" cy="' + lastCoord[1] + '" r="2.3" fill="' + col + '"/>' +
		'</svg>';
	return wrap;
}

function buildSmoothPath(points) {
	if (!points.length) return '';
	if (points.length === 1) return 'M' + points[0][0].toFixed(1) + ',' + points[0][1].toFixed(1);
	var d = 'M' + points[0][0].toFixed(1) + ',' + points[0][1].toFixed(1);
	for (var i = 0; i < points.length - 1; i++) {
		var p0 = points[i];
		var p1 = points[i + 1];
		var cx = ((p0[0] + p1[0]) / 2).toFixed(1);
		d += ' C' + cx + ',' + p0[1].toFixed(1) + ' ' + cx + ',' + p1[1].toFixed(1) + ' ' + p1[0].toFixed(1) + ',' + p1[1].toFixed(1);
	}
	return d;
}

function renderThroughputChart(container, history, unitPref, visibleSeries) {
	container.innerHTML = '';
	var data = (history && history.length >= 2) ? history : [
		{ ts: Math.floor(Date.now() / 1000) - 2, proxy_rx: 0, direct_rx: 0, total_tx: 0, total_rx: 0 },
		{ ts: Math.floor(Date.now() / 1000), proxy_rx: 0, direct_rx: 0, total_tx: 0, total_rx: 0 }
	];

	var showProxy = visibleSeries ? visibleSeries.proxy !== false : true;
	var showDirect = visibleSeries ? visibleSeries.direct !== false : true;
	var showUpload = visibleSeries ? visibleSeries.upload !== false : true;

	var rows = [
		{ key: 'proxy_rx',  label: '代理下行', color: 'var(--hpd-accent)', enabled: showProxy },
		{ key: 'direct_rx', label: '直连下行', color: 'var(--hpd-ok)',     enabled: showDirect },
		{ key: 'total_tx',  label: '总上行',   color: 'var(--hpd-purple)', enabled: showUpload }
	];

	var maxVal = 1024; /* minimum 8 kbit/s scale */
	for (var i = 0; i < data.length; i++) {
		if (showProxy && data[i].proxy_rx > maxVal) maxVal = data[i].proxy_rx;
		if (showDirect && data[i].direct_rx > maxVal) maxVal = data[i].direct_rx;
		if (showUpload && data[i].total_tx > maxVal) maxVal = data[i].total_tx;
	}
	/* Nice ceiling */
	maxVal = maxVal * 1.15;

	var w = 640, h = 168, padT = 14, padB = 22, padL = 6, padR = 6;
	var plotW = w - padL - padR;
	var plotH = h - padT - padB;

	function toPoints(key) {
		var pts = [];
		for (var idx = 0; idx < data.length; idx++) {
			var x = padL + (idx / Math.max(1, data.length - 1)) * plotW;
			var v = Math.max(0, Number(data[idx][key]) || 0);
			var y = padT + plotH - (v / maxVal) * plotH;
			pts.push([x, y, v]);
		}
		return pts;
	}

	var svgParts = [];
	/* Horizontal guide lines */
	for (var g = 0; g <= 3; g++) {
		var gy = padT + (plotH * g / 3);
		svgParts.push('<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (w - padR) + '" y2="' + gy.toFixed(1) + '" stroke="var(--hpd-line)" stroke-dasharray="2 4" stroke-width="1"/>');
	}
	/* Ceiling label */
	svgParts.push('<text x="' + (w - padR) + '" y="' + (padT - 3) + '" text-anchor="end" fill="var(--hpd-text-3)" font-size="10" font-family="var(--hpd-mono)">' + fmt.formatRate(maxVal, unitPref) + '</text>');

	rows.forEach(function(r) {
		if (!r.enabled) return;
		var pts = toPoints(r.key);
		var d = buildSmoothPath(pts);
		var area = d + ' L' + pts[pts.length - 1][0].toFixed(1) + ',' + (padT + plotH) + ' L' + pts[0][0].toFixed(1) + ',' + (padT + plotH) + ' Z';
		svgParts.push('<path d="' + area + '" fill="' + r.color + '" fill-opacity="0.11"/>');
		svgParts.push('<path d="' + d + '" fill="none" stroke="' + r.color + '" stroke-width="2" stroke-linecap="round"/>');
		var last = pts[pts.length - 1];
		svgParts.push('<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="3.2" fill="' + r.color + '"/>');
	});

	/* Time axis labels */
	var spanSec = Math.max(60, (data[data.length - 1].ts - data[0].ts) || 300);
	var mins = Math.max(1, Math.round(spanSec / 60));
	svgParts.push('<text x="' + padL + '" y="' + (h - 4) + '" fill="var(--hpd-text-3)" font-size="10" font-family="var(--hpd-mono)">-' + mins + 'm</text>');
	svgParts.push('<text x="' + (w / 2) + '" y="' + (h - 4) + '" text-anchor="middle" fill="var(--hpd-text-3)" font-size="10" font-family="var(--hpd-mono)">-' + Math.max(1, Math.round(mins / 2)) + 'm</text>');
	svgParts.push('<text x="' + (w - padR) + '" y="' + (h - 4) + '" text-anchor="end" fill="var(--hpd-text-3)" font-size="10" font-family="var(--hpd-mono)">now</text>');

	/* Hover crosshair elements */
	svgParts.push('<line class="hpd-chart-cross" x1="0" y1="' + padT + '" x2="0" y2="' + (padT + plotH) + '" stroke="var(--hpd-line-2)" stroke-width="1" style="display:none"/>');

	var chartBox = document.createElement('div');
	chartBox.className = 'hpd-chart-box';
	chartBox.innerHTML = '<svg viewBox="0 0 ' + w + ' ' + h + '" class="hpd-area-svg">' + svgParts.join('') + '</svg>';

	var tooltip = document.createElement('div');
	tooltip.className = 'hpd-chart-tip';
	tooltip.style.display = 'none';
	chartBox.appendChild(tooltip);

	var svg = chartBox.querySelector('svg');
	var cross = chartBox.querySelector('.hpd-chart-cross');

	svg.addEventListener('mousemove', function(ev) {
		var rect = svg.getBoundingClientRect();
		var rx = (ev.clientX - rect.left) / Math.max(1, rect.width);
		var idx = Math.max(0, Math.min(data.length - 1, Math.round(rx * (data.length - 1))));
		var pt = data[idx];
		var xPos = padL + (idx / Math.max(1, data.length - 1)) * plotW;
		cross.setAttribute('x1', xPos.toFixed(1));
		cross.setAttribute('x2', xPos.toFixed(1));
		cross.style.display = '';

		var ago = Math.max(0, (data[data.length - 1].ts - pt.ts));
		tooltip.innerHTML =
			'<div class="hpd-tip-hd">' + (ago === 0 ? '刚刚' : ('-' + ago + 's')) + ' · ' + (pt.conns || 0) + ' 连接</div>' +
			'<div class="hpd-tip-row"><i style="background:var(--hpd-accent)"></i>代理下行 <b>' + fmt.formatRate(pt.proxy_rx, unitPref) + '</b></div>' +
			'<div class="hpd-tip-row"><i style="background:var(--hpd-ok)"></i>直连下行 <b>' + fmt.formatRate(pt.direct_rx, unitPref) + '</b></div>' +
			'<div class="hpd-tip-row"><i style="background:var(--hpd-purple)"></i>总上行 <b>' + fmt.formatRate(pt.total_tx, unitPref) + '</b></div>';
		tooltip.style.display = 'block';
		var leftPct = rx * 100;
		tooltip.style.left = (leftPct > 65 ? (leftPct - 32) : (leftPct + 2)) + '%';
	});

	svg.addEventListener('mouseleave', function() {
		cross.style.display = 'none';
		tooltip.style.display = 'none';
	});

	/* Summary footer stats */
	var lastPt = data[data.length - 1];
	var peakProxy = 0, peakDirect = 0, peakUp = 0;
	for (var p = 0; p < data.length; p++) {
		if (data[p].proxy_rx > peakProxy) peakProxy = data[p].proxy_rx;
		if (data[p].direct_rx > peakDirect) peakDirect = data[p].direct_rx;
		if (data[p].total_tx > peakUp) peakUp = data[p].total_tx;
	}

	var statsBar = document.createElement('div');
	statsBar.className = 'hpd-chart-stats';
	statsBar.innerHTML =
		'<div class="hpd-stat-chip"><span class="hpd-dot" style="background:var(--hpd-accent)"></span><span>代理 ↓ <b>' + fmt.formatRate(lastPt.proxy_rx, unitPref) + '</b></span><em>峰值 ' + fmt.formatRate(peakProxy, unitPref) + '</em></div>' +
		'<div class="hpd-stat-chip"><span class="hpd-dot" style="background:var(--hpd-ok)"></span><span>直连 ↓ <b>' + fmt.formatRate(lastPt.direct_rx, unitPref) + '</b></span><em>峰值 ' + fmt.formatRate(peakDirect, unitPref) + '</em></div>' +
		'<div class="hpd-stat-chip"><span class="hpd-dot" style="background:var(--hpd-purple)"></span><span>上行 ↑ <b>' + fmt.formatRate(lastPt.total_tx, unitPref) + '</b></span><em>峰值 ' + fmt.formatRate(peakUp, unitPref) + '</em></div>';

	container.appendChild(chartBox);
	container.appendChild(statsBar);
}

return baseclass.extend({
	renderSparkline: renderSparkline,
	renderThroughputChart: renderThroughputChart
});
