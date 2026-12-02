/*
 * SPDX-License-Identifier: GPL-3.0-or-later
 * Non-invasive runtime hook for HomeProxy generate_client.uc
 * Adds localhost-only Clash API and optional hot-switch selector outbounds.
 */
'use strict';

(function() {
	if (type(config) !== 'object' || !uci)
		return;

	const enabled = uci.get('hp_dashboard', 'clash', 'enabled');
	if (enabled !== '1')
		return;

	const listen = uci.get('hp_dashboard', 'clash', 'listen') || '127.0.0.1';
	const port = uci.get('hp_dashboard', 'clash', 'port') || '9099';
	const secret = uci.get('hp_dashboard', 'clash', 'secret') || '';
	const hot_switch = uci.get('hp_dashboard', 'clash', 'hot_switch') === '1';

	if (!config.experimental)
		config.experimental = {};

	config.experimental.clash_api = {
		external_controller: `${listen}:${port}`,
		secret: secret,
		default_mode: routing_mode || 'gfwlist'
	};

	if (!hot_switch || type(config.outbounds) !== 'array')
		return;

	const supported_types = [
		'vless', 'vmess', 'trojan', 'shadowsocks',
		'hysteria2', 'hysteria', 'tuic', 'anytls',
		'socks', 'http', 'shadowtls'
	];

	function existing_tags() {
		const tags = {};
		for (let o in config.outbounds) {
			if (o && o.tag)
				tags[o.tag] = true;
		}
		if (type(config.endpoints) === 'array') {
			for (let ep in config.endpoints) {
				if (ep && ep.tag)
					tags[ep.tag] = true;
			}
		}
		return tags;
	}

	function build_candidate_outbounds(primary_tag, primary_node_id) {
		const tags_map = existing_tags();
		const candidates = [];
		if (primary_tag)
			push(candidates, primary_tag);

		let count = 0;
		uci.foreach(uciconfig, 'node', (cfg) => {
			if (count >= 80)
				return;
			const id = cfg['.name'];
			if (!id || id === primary_node_id)
				return;
			if (index(supported_types, cfg.type) === -1)
				return;
			if (!cfg.address || !cfg.port)
				return;

			const tag = `hp-node-${id}`;
			if (tags_map[tag]) {
				push(candidates, tag);
				return;
			}

			try {
				const ob = generate_outbound(cfg);
				if (ob && ob.type) {
					ob.tag = tag;
					push(config.outbounds, ob);
					tags_map[tag] = true;
					push(candidates, tag);
					count++;
				}
			} catch (e) {}
		});

		if (tags_map['direct-out'] && index(candidates, 'direct-out') === -1)
			push(candidates, 'direct-out');

		return candidates;
	}

	/* Mode A: non-custom routing_mode with single main_node -> wrap main-out in selector */
	if (routing_mode !== 'custom' && main_node && main_node !== 'urltest' && main_node !== 'nil') {
		let main_idx = -1;
		for (let i = 0; i < length(config.outbounds); i++) {
			if (config.outbounds[i]?.tag === 'main-out') {
				main_idx = i;
				break;
			}
		}
		if (main_idx >= 0) {
			const raw_tag = `hp-node-${main_node}`;
			config.outbounds[main_idx].tag = raw_tag;
			const candidates = build_candidate_outbounds(raw_tag, main_node);
			if (length(candidates) >= 1) {
				push(config.outbounds, {
					type: 'selector',
					tag: 'main-out',
					outbounds: candidates,
					default: raw_tag,
					interrupt_exist_connections: false
				});
			} else {
				config.outbounds[main_idx].tag = 'main-out';
			}
		}
	}
	/* Mode B: custom routing_mode -> wrap default_outbound if it is a single node outbound */
	else if (routing_mode === 'custom' && config.route?.final) {
		const final_tag = config.route.final;
		if (final_tag !== 'direct-out' && final_tag !== 'block-out') {
			let idx = -1;
			for (let i = 0; i < length(config.outbounds); i++) {
				if (config.outbounds[i]?.tag === final_tag) {
					idx = i;
					break;
				}
			}
			if (idx >= 0 && config.outbounds[idx].type !== 'selector') {
				const raw_tag = `${final_tag}-raw`;
				config.outbounds[idx].tag = raw_tag;
				const candidates = build_candidate_outbounds(raw_tag, '');
				push(config.outbounds, {
					type: 'selector',
					tag: final_tag,
					outbounds: candidates,
					default: raw_tag,
					interrupt_exist_connections: false
				});
			}
		}
	}
})();
