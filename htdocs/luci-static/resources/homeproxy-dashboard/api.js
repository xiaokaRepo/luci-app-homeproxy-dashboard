'use strict';
'require baseclass';
'require rpc';

/*
 * RPC client layer for luci.hp_dashboard v1.1.
 * Automatically delegates to window.__HP_DASH_MOCK__ in local preview / GitHub Pages demo mode.
 */

var callSnapshot = rpc.declare({ object: 'luci.hp_dashboard', method: 'get_snapshot' });
var callUsage = rpc.declare({ object: 'luci.hp_dashboard', method: 'get_usage' });
var callResetUsage = rpc.declare({ object: 'luci.hp_dashboard', method: 'reset_usage', params: ['scope'] });
var callConnections = rpc.declare({ object: 'luci.hp_dashboard', method: 'get_connections', params: ['ip', 'search', 'outbound', 'limit'] });
var callCloseConnection = rpc.declare({ object: 'luci.hp_dashboard', method: 'close_connection', params: ['id'] });
var callOrchestration = rpc.declare({ object: 'luci.hp_dashboard', method: 'get_orchestration' });
var callDiagnoseRoute = rpc.declare({ object: 'luci.hp_dashboard', method: 'diagnose_route', params: ['domain', 'ip'] });
var callHotSwitch = rpc.declare({ object: 'luci.hp_dashboard', method: 'hot_switch', params: ['group', 'target', 'persist'] });
var callTestDelay = rpc.declare({ object: 'luci.hp_dashboard', method: 'test_delay', params: ['tag', 'tags'] });
var callUpdateSubs = rpc.declare({ object: 'luci.hp_dashboard', method: 'update_subscriptions' });
var callApplyScene = rpc.declare({ object: 'luci.hp_dashboard', method: 'apply_scene', params: ['scene'] });
var callApplyOrchestration = rpc.declare({ object: 'luci.hp_dashboard', method: 'apply_orchestration', params: ['changes'] });
var callGetSettings = rpc.declare({ object: 'luci.hp_dashboard', method: 'get_settings' });
var callSaveSettings = rpc.declare({ object: 'luci.hp_dashboard', method: 'save_settings', params: ['ui', 'clash', 'device_alias'] });

function mock() {
	return (typeof window !== 'undefined' && window.__HP_DASH_MOCK__) ? window.__HP_DASH_MOCK__ : null;
}

return baseclass.extend({
	isMock: function() { return !!mock(); },
	getSnapshot: function() {
		var m = mock();
		return m ? Promise.resolve(m.getSnapshot()) : callSnapshot();
	},
	getUsage: function() {
		var m = mock();
		return m ? Promise.resolve(m.getUsage()) : callUsage();
	},
	resetUsage: function(scope) {
		var m = mock();
		return m ? Promise.resolve(m.resetUsage(scope || 'day')) : callResetUsage(scope || 'day');
	},
	getConnections: function(opts) {
		opts = opts || {};
		var m = mock();
		return m
			? Promise.resolve(m.getConnections(opts))
			: callConnections(opts.ip || '', opts.search || '', opts.outbound || '', opts.limit || 120);
	},
	closeConnection: function(id) {
		var m = mock();
		return m ? Promise.resolve(m.closeConnection(id || '')) : callCloseConnection(id || '');
	},
	getOrchestration: function() {
		var m = mock();
		return m ? Promise.resolve(m.getOrchestration()) : callOrchestration();
	},
	diagnoseRoute: function(domain, ip) {
		var m = mock();
		return m ? Promise.resolve(m.diagnoseRoute(domain || '', ip || '')) : callDiagnoseRoute(domain || '', ip || '');
	},
	hotSwitch: function(group, target, persist) {
		var m = mock();
		return m
			? Promise.resolve(m.hotSwitch(group, target, persist !== false))
			: callHotSwitch(group, target, persist !== false);
	},
	testDelay: function(tag, tags) {
		var m = mock();
		return m ? Promise.resolve(m.testDelay(tag || '', tags || [])) : callTestDelay(tag || '', tags || []);
	},
	updateSubscriptions: function() {
		var m = mock();
		return m ? Promise.resolve(m.updateSubscriptions()) : callUpdateSubs();
	},
	applyScene: function(scene) {
		var m = mock();
		return m ? Promise.resolve(m.applyScene(scene)) : callApplyScene(scene);
	},
	applyOrchestration: function(changes) {
		var m = mock();
		return m ? Promise.resolve(m.applyOrchestration(changes)) : callApplyOrchestration(changes);
	},
	getSettings: function() {
		var m = mock();
		return m ? Promise.resolve(m.getSettings()) : callGetSettings();
	},
	saveSettings: function(payload) {
		payload = payload || {};
		var m = mock();
		return m
			? Promise.resolve(m.saveSettings(payload))
			: callSaveSettings(payload.ui || {}, payload.clash || {}, payload.device_alias || {});
	}
});
