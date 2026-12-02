'use strict';
'require baseclass';

/*
 * Ambient circuit-grid / starfield canvas backdrop behind the Traffic Flow Path.
 * Inspired by luci-theme-vantage's dot-grid packet backdrop; throttles gracefully
 * when idle, unfocused, or under prefers-reduced-motion.
 */

var GRID = 26;

function reducedMotion() {
	return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function resolveStyle(pref) {
	if (pref && pref !== 'auto') return pref;
	var vt = document.documentElement.getAttribute('data-vt-backdrop');
	if (vt === 'none' || vt === 'stars' || vt === 'grid') return vt;
	return 'grid';
}

function mount(container, getOptions) {
	var canvas = document.createElement('canvas');
	canvas.className = 'hpd-backdrop-canvas';
	canvas.setAttribute('aria-hidden', 'true');
	container.insertBefore(canvas, container.firstChild);

	var ctx = canvas.getContext('2d');
	var width = 0, height = 0, dpr = 1;
	var packets = [];
	var stars = [];
	var rafId = 0;
	var lastTs = 0;
	var destroyed = false;

	function resize() {
		var rect = container.getBoundingClientRect();
		width = Math.max(1, Math.floor(rect.width));
		height = Math.max(1, Math.floor(rect.height));
		dpr = Math.min(window.devicePixelRatio || 1, 2);
		canvas.width = Math.floor(width * dpr);
		canvas.height = Math.floor(height * dpr);
		canvas.style.width = width + 'px';
		canvas.style.height = height + 'px';
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	function spawnPacket(anywhere) {
		var cols = Math.max(2, Math.floor(width / GRID));
		var rows = Math.max(2, Math.floor(height / GRID));
		var horizontal = Math.random() < 0.72;
		var dir = horizontal ? (Math.random() < 0.75 ? [1, 0] : [-1, 0]) : (Math.random() < 0.5 ? [0, 1] : [0, -1]);
		var gx = anywhere ? Math.floor(Math.random() * cols) : (dir[0] > 0 ? 0 : (dir[0] < 0 ? cols : Math.floor(Math.random() * cols)));
		var gy = anywhere ? Math.floor(Math.random() * rows) : (dir[1] > 0 ? 0 : (dir[1] < 0 ? rows : Math.floor(Math.random() * rows)));
		return {
			x: gx * GRID + GRID * 0.5,
			y: gy * GRID + GRID * 0.5,
			dx: dir[0],
			dy: dir[1],
			trail: [],
			len: 6 + Math.floor(Math.random() * 8),
			tone: Math.random() < 0.65 ? 'accent' : 'ok',
			turnAt: GRID * (2 + Math.floor(Math.random() * 5)),
			moved: 0
		};
	}

	function spawnStar() {
		return {
			x: (Math.random() - 0.5) * 2,
			y: (Math.random() - 0.5) * 2,
			z: 0.15 + Math.random() * 0.85
		};
	}

	function readColors() {
		var cs = getComputedStyle(container);
		return {
			dot: cs.getPropertyValue('--hpd-grid-dot').trim() || 'rgba(150,160,175,0.14)',
			accent: cs.getPropertyValue('--hpd-accent').trim() || '#c8f031',
			ok: cs.getPropertyValue('--hpd-ok').trim() || '#2dd4bf'
		};
	}

	function drawDotGrid(col) {
		ctx.fillStyle = col.dot;
		for (var y = GRID * 0.5; y < height; y += GRID) {
			for (var x = GRID * 0.5; x < width; x += GRID) {
				ctx.fillRect(x - 0.75, y - 0.75, 1.5, 1.5);
			}
		}
	}

	function step(ts) {
		if (destroyed) return;
		rafId = requestAnimationFrame(step);

		var opts = getOptions() || {};
		var style = resolveStyle(opts.backdrop);
		if (document.hidden || width < 40 || height < 40) return;

		var level = Math.max(0, Math.min(1, opts.level || 0.2));
		var frameInterval = reducedMotion() ? 400 : Math.round(48 - 18 * level);
		if (ts - lastTs < frameInterval) return;
		var dt = Math.min(0.1, (ts - lastTs) / 1000 || 0.033);
		lastTs = ts;

		ctx.clearRect(0, 0, width, height);
		var col = readColors();
		drawDotGrid(col);

		if (style === 'none' || reducedMotion()) return;

		if (style === 'stars') {
			var targetStars = 28;
			while (stars.length < targetStars) stars.push(spawnStar());
			var cx = width * 0.5, cy = height * 0.5;
			var speed = 0.08 + 0.28 * level;
			for (var i = 0; i < stars.length; i++) {
				var st = stars[i];
				st.z -= speed * dt;
				if (st.z <= 0.05) {
					stars[i] = spawnStar();
					stars[i].z = 1;
					continue;
				}
				var px = cx + (st.x / st.z) * cx * 0.7;
				var py = cy + (st.y / st.z) * cy * 0.7;
				if (px < 0 || px > width || py < 0 || py > height) {
					stars[i] = spawnStar();
					continue;
				}
				var alpha = (1 - st.z) * 0.55;
				ctx.fillStyle = (i % 3 === 0) ? col.ok : col.accent;
				ctx.globalAlpha = alpha;
				var r = 1 + (1 - st.z) * 1.4;
				ctx.fillRect(px - r * 0.5, py - r * 0.5, r, r);
			}
			ctx.globalAlpha = 1;
			return;
		}

		/* Default: Vantage-inspired circuit trace packets on the dot lattice */
		var targetCount = Math.max(4, Math.min(22, Math.round((width * height) / 28000 * (0.4 + level * 0.9))));
		while (packets.length < targetCount) packets.push(spawnPacket(true));
		if (packets.length > targetCount) packets.length = targetCount;

		var spd = 48 + 145 * level;
		for (var j = 0; j < packets.length; j++) {
			var p = packets[j];
			var dist = spd * dt;
			p.x += p.dx * dist;
			p.y += p.dy * dist;
			p.moved += dist;

			/* Snap subtle 90-degree turns along lattice lines */
			if (p.moved >= p.turnAt) {
				p.moved = 0;
				p.turnAt = GRID * (2 + Math.floor(Math.random() * 5));
				p.x = Math.round((p.x - GRID * 0.5) / GRID) * GRID + GRID * 0.5;
				p.y = Math.round((p.y - GRID * 0.5) / GRID) * GRID + GRID * 0.5;
				if (p.dx !== 0) {
					p.dx = 0;
					p.dy = Math.random() < 0.5 ? 1 : -1;
				} else {
					p.dy = 0;
					p.dx = Math.random() < 0.75 ? 1 : -1;
				}
			}

			p.trail.unshift([p.x, p.y]);
			if (p.trail.length > p.len) p.trail.pop();

			if (p.x < -GRID || p.x > width + GRID || p.y < -GRID || p.y > height + GRID) {
				packets[j] = spawnPacket(false);
				continue;
			}

			var strokeCol = (p.tone === 'ok') ? col.ok : col.accent;
			if (p.trail.length > 1) {
				ctx.lineWidth = 1.25;
				for (var k = 0; k < p.trail.length - 1; k++) {
					ctx.strokeStyle = strokeCol;
					ctx.globalAlpha = (1 - k / p.trail.length) * 0.36;
					ctx.beginPath();
					ctx.moveTo(p.trail[k][0], p.trail[k][1]);
					ctx.lineTo(p.trail[k + 1][0], p.trail[k + 1][1]);
					ctx.stroke();
				}
			}
			ctx.fillStyle = strokeCol;
			ctx.globalAlpha = 0.65;
			ctx.fillRect(p.x - 1.4, p.y - 1.4, 2.8, 2.8);
		}
		ctx.globalAlpha = 1;
	}

	var ro = new ResizeObserver(resize);
	ro.observe(container);
	resize();
	rafId = requestAnimationFrame(step);

	return {
		resize: resize,
		destroy: function() {
			destroyed = true;
			cancelAnimationFrame(rafId);
			ro.disconnect();
			if (canvas.parentNode) canvas.parentNode.removeChild(canvas);
		}
	};
}

return baseclass.extend({
	mount: mount
});
