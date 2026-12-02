/*
 * Lightweight LuCI ES module shim for local dev preview and GitHub Pages live demo.
 * Executes the exact same LuCI 'require ...' modules that run on OpenWrt.
 */
(function(global) {
	'use strict';

	function makeExtendable(baseProto) {
		var Cls = function() {};
		Cls.prototype = Object.create(baseProto || {});
		Cls.extend = function(props) {
			var child = Object.assign({}, baseProto || {}, props || {});
			child.extend = makeExtendable(child).extend;
			return child;
		};
		return Cls;
	}

	var builtins = {
		baseclass: makeExtendable({}),
		view: makeExtendable({}),
		rpc: {
			declare: function(opts) {
				return function() {
					return Promise.reject(new Error('RPC not available in static preview: ' + opts.method));
				};
			}
		}
	};

	var cache = {};
	var resBase = global.__HPD_RES_BASE__ || '/luci-static/resources';

	global.L = {
		resource: function(path) {
			return resBase + '/' + String(path || '').replace(/^\/+/, '');
		}
	};

	async function loadModule(modName) {
		if (builtins[modName]) return builtins[modName];
		if (cache[modName]) return cache[modName];

		var url = resBase + '/' + modName.replace(/\./g, '/') + '.js';
		var resp = await fetch(url);
		if (!resp.ok) throw new Error('Failed to load LuCI module: ' + modName + ' (' + url + ')');
		var src = await resp.text();

		var reqRe = /['"]require\s+([a-zA-Z0-9_.-]+)(?:\s+as\s+([a-zA-Z0-9_$]+))?['"]\s*;?/g;
		var deps = [];
		var m;
		while ((m = reqRe.exec(src)) !== null) {
			deps.push({ mod: m[1], alias: m[2] || m[1].split('.').pop() });
		}
		var cleaned = src.replace(reqRe, '');

		var resolved = [];
		for (var i = 0; i < deps.length; i++) {
			resolved.push(await loadModule(deps[i].mod));
		}

		var argNames = deps.map(function(d) { return d.alias; });
		var factory = new Function(argNames.join(','), cleaned);
		var exported = factory.apply(null, resolved);
		cache[modName] = exported;
		return exported;
	}

	global.LuciShim = { loadModule: loadModule };
})(window);
