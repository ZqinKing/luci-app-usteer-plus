'use strict';
'require baseclass';
'require rpc';
'require uci';
'require usteer_plus.theme as theme';
'require usteer_plus.profiles as profiles';

var MAC_RE = /^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i;

var callLocalInfo = rpc.declare({
	object: 'usteer',
	method: 'local_info',
	expect: { '': {} }
});

var callRemoteHosts = rpc.declare({
	object: 'usteer',
	method: 'remote_hosts',
	expect: { '': {} }
});

var callRemoteInfo = rpc.declare({
	object: 'usteer',
	method: 'remote_info',
	expect: { '': {} }
});

var callConnectedClients = rpc.declare({
	object: 'usteer',
	method: 'connected_clients',
	expect: { '': {} }
});

var callGetClients = rpc.declare({
	object: 'usteer',
	method: 'get_clients',
	expect: { '': {} }
});

var callGetConfig = rpc.declare({
	object: 'usteer',
	method: 'get_config',
	expect: { '': {} }
});

var callBoard = rpc.declare({
	object: 'system',
	method: 'board',
	expect: { '': {} }
});

var callLanStatus = rpc.declare({
	object: 'network.interface.lan',
	method: 'status',
	expect: { '': {} }
});

var callHostHints = rpc.declare({
	object: 'luci-rpc',
	method: 'getHostHints',
	expect: { '': {} }
});

var callIwDevices = rpc.declare({
	object: 'iwinfo',
	method: 'devices',
	expect: { devices: [] }
});

var callIwInfo = rpc.declare({
	object: 'iwinfo',
	method: 'info',
	params: [ 'device' ],
	expect: { '': {} }
});

var callSessionAccess = rpc.declare({
	object: 'session',
	method: 'access',
	params: [ 'scope', 'object', 'function' ],
	expect: { access: false }
});

function isPlainObject(v) {
	return v !== null && typeof v === 'object' && !Array.isArray(v);
}

function toInt(v, fallback) {
	var n = parseInt(v, 10);
	return isNaN(n) ? fallback : n;
}

function normMac(mac) {
	return (mac || '').toString().trim().toLowerCase();
}

function hostapdObject(nodeKey) {
	return nodeKey.indexOf('hostapd.') === 0 ? nodeKey : 'hostapd.' + nodeKey;
}

function connectedNodeKeys(rawClients, mac) {
	var matches = [];
	if (!isPlainObject(rawClients)) return matches;

	Object.keys(rawClients).forEach(function(key) {
		var val = rawClients[key];
		if (!isPlainObject(val)) return;

		if (MAC_RE.test(key) && normMac(key) === mac) {
			Object.keys(val).forEach(function(nodeKey) {
				if (isPlainObject(val[nodeKey])) matches.push(nodeKey);
			});
			return;
		}

		Object.keys(val).forEach(function(clientMac) {
			if (MAC_RE.test(clientMac) && normMac(clientMac) === mac && isPlainObject(val[clientMac])) {
				matches.push(key);
			}
		});
	});

	return matches;
}

function freqToBandAndChannel(freq) {
	var f = toInt(freq, 0);
	if (f >= 2412 && f <= 2472) {
		return { band: '2.4GHz', shortBand: '2.4G', channel: Math.round((f - 2407) / 5) };
	}
	if (f === 2484) {
		return { band: '2.4GHz', shortBand: '2.4G', channel: 14 };
	}
	if (f >= 5160 && f <= 5885) {
		return { band: '5GHz', shortBand: '5G', channel: Math.round((f - 5000) / 5) };
	}
	if (f === 5935) {
		return { band: '6GHz', shortBand: '6G', channel: 2 };
	}
	if (f >= 5955 && f <= 7115) {
		return { band: '6GHz', shortBand: '6G', channel: Math.round((f - 5950) / 5) };
	}
	return { band: '-', shortBand: '-', channel: 0 };
}

function inferWifiGen(info) {
	if (!info || !Array.isArray(info.hwmodes)) return '';
	var modes = info.hwmodes;
	if (modes.indexOf('be') !== -1 || modes.indexOf('eht') !== -1) return 'Wi-Fi 7';
	if (modes.indexOf('ax') !== -1 || modes.indexOf('he') !== -1) return 'Wi-Fi 6';
	if (modes.indexOf('ac') !== -1 || modes.indexOf('vht') !== -1) return 'Wi-Fi 5';
	if (modes.indexOf('n') !== -1 || modes.indexOf('ht') !== -1) return 'Wi-Fi 4';
	return '';
}

function signalGrade(rssi, config) {
	if (typeof rssi !== 'number' || isNaN(rssi) || rssi === 0) return 'none';
	var scanSnr = (config && config.roam_scan_snr && config.roam_scan_snr < 0) ? config.roam_scan_snr : -65;
	var triggerSnr = (config && config.roam_trigger_snr && config.roam_trigger_snr < 0) ? config.roam_trigger_snr : -70;
	if (rssi >= scanSnr) return 'good';
	if (rssi >= triggerSnr) return 'warn';
	return 'bad';
}

function signalPercent(rssi) {
	if (typeof rssi !== 'number' || isNaN(rssi) || rssi === 0) return 0;
	var pct = Math.round(((rssi + 95) / 60) * 100);
	return Math.max(4, Math.min(100, pct));
}

function safeCall(fn, fallback) {
	try {
		return Promise.resolve(fn()).then(function(res) {
			return (res === null || res === undefined) ? fallback : res;
		}).catch(function() {
			return fallback;
		});
	} catch (e) {
		return Promise.resolve(fallback);
	}
}

function ensureCss() {
	if (document.getElementById('usteer-plus-css')) return;
	var link = document.createElement('link');
	link.id = 'usteer-plus-css';
	link.rel = 'stylesheet';
	link.type = 'text/css';
	link.href = L.resource('usteer_plus/usteer_plus.css');
	document.head.appendChild(link);
}

function loadUiConfig() {
	return uci.load('usteer_ui').then(function() {
		var g = uci.get('usteer_ui', 'global') || {};
		var nodes = uci.sections('usteer_ui', 'node') || [];
		return {
			refresh_interval: Math.max(2, Math.min(60, toInt(g.refresh_interval, 3))),
			gateway_label: g.gateway_label || '主路由',
			gateway_ip: g.gateway_ip || '',
			backhaul_label: g.backhaul_label || '有线回程',
			show_unconnected: g.show_unconnected === '1',
			nodes: nodes
		};
	}).catch(function() {
		return {
			refresh_interval: 3,
			gateway_label: '主路由',
			gateway_ip: '',
			backhaul_label: '有线回程',
			show_unconnected: false,
			nodes: []
		};
	});
}

function matchUiNode(uiNodes, candidates) {
	var lowerCands = candidates.filter(Boolean).map(function(c) {
		return c.toString().trim().toLowerCase();
	});
	for (var i = 0; i < uiNodes.length; i++) {
		var n = uiNodes[i];
		if (!n.match) continue;
		var needle = n.match.toString().trim().toLowerCase();
		if (lowerCands.indexOf(needle) !== -1) return n;
		for (var j = 0; j < lowerCands.length; j++) {
			if (lowerCands[j].indexOf(needle) !== -1) return n;
		}
	}
	return null;
}

function parseRemoteInfo(rawRemote, rawHosts) {
	var out = [];
	if (!isPlainObject(rawRemote)) return out;

	Object.keys(rawRemote).forEach(function(key) {
		var val = rawRemote[key];
		if (!isPlainObject(val)) return;

		/* 格式 A: "192.168.1.2#hostapd.phy1-ap0": { bssid, freq, ... } */
		if (key.indexOf('#') !== -1 || val.bssid !== undefined || val.freq !== undefined || val.n_assoc !== undefined) {
			var parts = key.split('#');
			var host = parts.length > 1 ? parts[0] : 'remote';
			var ifname = parts.length > 1 ? parts.slice(1).join('#') : key;
			var hostMeta = isPlainObject(rawHosts) && isPlainObject(rawHosts[host]) ? rawHosts[host] : {};
			out.push({
				nodeKey: key,
				hostId: host,
				ifname: ifname,
				hostname: (val.node_info && val.node_info.hostname) ||
					(val.host_info && val.host_info.hostname) ||
					hostMeta.hostname || host,
				raw: val
			});
		} else {
			/* 格式 B: "192.168.1.2": { "hostapd.phy1-ap0": { bssid, freq, ... } } */
			var hostMetaB = isPlainObject(rawHosts) && isPlainObject(rawHosts[key]) ? rawHosts[key] : {};
			Object.keys(val).forEach(function(subKey) {
				var subVal = val[subKey];
				if (!isPlainObject(subVal)) return;
				var combined = key + '#' + subKey;
				out.push({
					nodeKey: combined,
					altKey: subKey,
					hostId: key,
					ifname: subKey,
					hostname: (subVal.node_info && subVal.node_info.hostname) ||
						(subVal.host_info && subVal.host_info.hostname) ||
						hostMetaB.hostname || key,
					raw: subVal
				});
			});
		}
	});

	return out;
}

function normalizeClientMap(rawMap, targetMap, forceConnected) {
	if (!isPlainObject(rawMap)) return;

	Object.keys(rawMap).forEach(function(topKey) {
		var topVal = rawMap[topKey];
		if (!isPlainObject(topVal)) return;

		if (MAC_RE.test(topKey)) {
			/* 格式 A: mac -> nodeKey -> info */
			var macA = normMac(topKey);
			if (!targetMap[macA]) targetMap[macA] = { mac: macA, nodes: {} };
			Object.keys(topVal).forEach(function(nodeKey) {
				var infoA = topVal[nodeKey];
				if (!isPlainObject(infoA)) return;
				mergeClientNode(targetMap[macA].nodes, nodeKey, infoA, forceConnected);
			});
		} else {
			/* 格式 B: nodeKey -> mac -> info */
			Object.keys(topVal).forEach(function(subKey) {
				if (!MAC_RE.test(subKey)) return;
				var infoB = topVal[subKey];
				if (!isPlainObject(infoB)) return;
				var macB = normMac(subKey);
				if (!targetMap[macB]) targetMap[macB] = { mac: macB, nodes: {} };
				mergeClientNode(targetMap[macB].nodes, topKey, infoB, forceConnected);
			});
		}
	});
}

function mergeClientNode(nodeDict, nodeKey, info, forceConnected) {
	var prev = nodeDict[nodeKey] || {};
	var sig = (typeof info.signal === 'number') ? info.signal : prev.signal;
	if (sig === 0) sig = undefined;
	var connected = forceConnected ? true : Boolean(info.connected || prev.connected);
	var rrm = isPlainObject(info.rrm) ? info.rrm : {};
	var reportedBtm = Object.prototype.hasOwnProperty.call(info, 'btm')
		? (typeof info.btm === 'boolean' ? info.btm : null)
		: (Object.prototype.hasOwnProperty.call(info, 'bss_transition')
			? (typeof info.bss_transition === 'boolean' ? info.bss_transition : null)
			: (Object.prototype.hasOwnProperty.call(info, 'bss-transition-management')
				? (typeof info['bss-transition-management'] === 'boolean' ? info['bss-transition-management'] : null)
				: undefined));
	var reportedLinkMeasurement = Object.prototype.hasOwnProperty.call(info, 'link_measurement')
		? (typeof info.link_measurement === 'boolean' ? info.link_measurement : null)
		: (Object.prototype.hasOwnProperty.call(info, 'link-measurement')
			? (typeof info['link-measurement'] === 'boolean' ? info['link-measurement'] : null)
			: (Object.prototype.hasOwnProperty.call(rrm, 'link_measurement')
				? (typeof rrm.link_measurement === 'boolean' ? rrm.link_measurement : null)
				: (Object.prototype.hasOwnProperty.call(rrm, 'link-measurement')
					? (typeof rrm['link-measurement'] === 'boolean' ? rrm['link-measurement'] : null)
					: undefined)));

	nodeDict[nodeKey] = {
		connected: connected,
		signal: sig,
		seen: info.seen !== undefined ? info.seen : prev.seen,
		created: info.created !== undefined ? info.created : prev.created,
		last_connected: info.last_connected !== undefined ? info.last_connected : prev.last_connected,
		btm: reportedBtm !== undefined ? reportedBtm : prev.btm,
		linkMeasurement: reportedLinkMeasurement !== undefined ? reportedLinkMeasurement : prev.linkMeasurement,
		roam_events: info.roam_events || prev.roam_events || null,
		measurements: info.measurements || prev.measurements || null,
		raw: info
	};
}

function guessDeviceType(name) {
	var s = (name || '').toLowerCase();
	if (/ipad|tablet|pad|matepad/.test(s)) return 'tablet';
	if (/tv|sony|lg|bravia|appletv|mitv|电视/.test(s)) return 'tv';
	if (/macbook|laptop|thinkpad|pc|desktop|win-|ubuntu|workstation/.test(s)) return 'laptop';
	if (/iphone|android|pixel|xiaomi|redmi|huawei|honor|oppo|vivo|oneplus|phone|手机|mate|mi-/.test(s)) return 'phone';
	return 'device';
}

function extractGatewayIp(lanStatus, uiCfg) {
	if (uiCfg && uiCfg.gateway_ip) return { ip: uiCfg.gateway_ip, isLocal: false };
	if (isPlainObject(lanStatus)) {
		if (Array.isArray(lanStatus.route)) {
			for (var i = 0; i < lanStatus.route.length; i++) {
				var r = lanStatus.route[i];
				if (r && r.target === '0.0.0.0' && r.mask === 0 && r.nexthop) {
					return { ip: r.nexthop, isLocal: false };
				}
			}
		}
		if (Array.isArray(lanStatus['ipv4-address']) && lanStatus['ipv4-address'][0]) {
			return { ip: lanStatus['ipv4-address'][0].address || '', isLocal: true };
		}
	}
	return { ip: '', isLocal: false };
}

function loadIwInfoMap() {
	return safeCall(callIwDevices, []).then(function(devs) {
		if (!Array.isArray(devs) || !devs.length) return {};
		return Promise.all(devs.map(function(d) {
			return safeCall(function() { return callIwInfo(d); }, {}).then(function(info) {
				return { dev: d, info: info };
			});
		})).then(function(list) {
			var map = {};
			list.forEach(function(item) {
				if (item.info && item.info.bssid) {
					map[normMac(item.info.bssid)] = item.info;
				}
				map[item.dev] = item.info;
			});
			return map;
		});
	});
}

function getStatus() {
	return Promise.all([
		safeCall(callGetConfig, {}),
		safeCall(callLocalInfo, {}),
		safeCall(callRemoteHosts, {}),
		safeCall(callRemoteInfo, {}),
		safeCall(callGetClients, {}),
		safeCall(callConnectedClients, {}),
		safeCall(callBoard, {}),
		safeCall(callLanStatus, {}),
		safeCall(callHostHints, {}),
		loadIwInfoMap(),
		loadUiConfig()
	]).then(function(res) {
		var rawCfg = res[0];
		var rawLocal = res[1];
		var rawRemoteHosts = res[2];
		var rawRemoteInfo = res[3];
		var rawGetClients = res[4];
		var rawConnClients = res[5];
		var board = res[6];
		var lanStatus = res[7];
		var rawHints = res[8];
		var iwMap = res[9];
		var uiCfg = res[10];

		var localHostname = (board && board.hostname) || '本机 AP';
		var gateway = extractGatewayIp(lanStatus, uiCfg);

		/* 标准化配置 */
		var config = {
			local_mode: rawCfg.local_mode === true || rawCfg.local_mode === 1 || rawCfg.local_mode === '1',
			roam_scan_timeout: toInt(rawCfg.roam_scan_timeout, 0),
			roam_kick_delay: toInt(rawCfg.roam_kick_delay, 10000),
			min_snr: toInt(rawCfg.min_snr, 0),
			min_snr_kick_delay: toInt(rawCfg.min_snr_kick_delay, 5000),
			roam_scan_snr: toInt(rawCfg.roam_scan_snr, 0),
			roam_trigger_snr: toInt(rawCfg.roam_trigger_snr, 0),
			signal_diff_threshold: toInt(rawCfg.signal_diff_threshold, 8),
			band_steering_min_snr: toInt(rawCfg.band_steering_min_snr, 0),
			remote_update_interval: toInt(rawCfg.remote_update_interval, 1000),
			ssid_list: Array.isArray(rawCfg.ssid_list) ? rawCfg.ssid_list : (rawCfg.ssid_list ? [ rawCfg.ssid_list ] : []),
			raw: rawCfg
		};
		config.profile = profiles.match(config);

		/* 标准化 HostHints */
		var hints = {};
		if (isPlainObject(rawHints)) {
			Object.keys(rawHints).forEach(function(m) {
				hints[normMac(m)] = rawHints[m] || {};
			});
		}

		/* 标准化射频节点列表 */
		var nodes = [];
		var nodeByKey = {};

		function pushNode(entry, isLocal) {
			var r = entry.raw || {};
			var bc = freqToBandAndChannel(r.freq);
			var bssid = normMac(r.bssid);
			/* 仅对本机节点使用本机 iwinfo，避免远端同名接口误读取本机频宽/功率 */
			var iw = isLocal ? ((bssid && iwMap[bssid]) || iwMap[entry.ifname.replace(/^hostapd\./, '')] || {}) : {};
			var uiOverride = matchUiNode(uiCfg.nodes, [ entry.hostId, entry.hostname, bssid, entry.ifname, entry.nodeKey ]);
			var roamSrc = (r.roam_events && toInt(r.roam_events.source, 0)) || 0;
			var roamDst = (r.roam_events && toInt(r.roam_events.target, 0)) || 0;

			var node = {
				nodeKey: entry.nodeKey,
				altKey: entry.altKey || '',
				hostId: entry.hostId,
				hostname: entry.hostname,
				displayName: (uiOverride && uiOverride.label) || entry.hostname,
				location: (uiOverride && uiOverride.location) || '',
				ifname: entry.ifname,
				isLocal: isLocal,
				bssid: bssid,
				ssid: r.ssid || iw.ssid || '-',
				freq: toInt(r.freq, 0),
				channel: bc.channel || toInt(iw.channel, 0),
				band: bc.band,
				shortBand: bc.shortBand,
				load: Math.max(0, Math.min(100, toInt(r.load, 0))),
				noise: toInt(r.noise, 0),
				n_assoc: toInt(r.n_assoc, 0),
				max_assoc: toInt(r.max_assoc, 0),
				roam_source: roamSrc,
				roam_target: roamDst,
				wifi_gen: (uiOverride && uiOverride.wifi_gen) || inferWifiGen(iw),
				htmode: (uiOverride && uiOverride.htmode) || (iw.htmode || ''),
				txpower: (uiOverride && uiOverride.txpower) || (iw.txpower !== undefined ? iw.txpower + ' dBm' : ''),
				txpowerSource: (uiOverride && uiOverride.txpower) ? 'manual' : (iw.txpower !== undefined ? 'live' : 'unknown')
			};
			nodes.push(node);
			nodeByKey[node.nodeKey] = node;
			if (node.altKey && !nodeByKey[node.altKey]) nodeByKey[node.altKey] = node;
		}

		if (isPlainObject(rawLocal)) {
			Object.keys(rawLocal).forEach(function(k) {
				if (!isPlainObject(rawLocal[k])) return;
				pushNode({
					nodeKey: k,
					hostId: 'local',
					hostname: localHostname,
					ifname: k,
					raw: rawLocal[k]
				}, true);
			});
		}

		parseRemoteInfo(rawRemoteInfo, rawRemoteHosts).forEach(function(entry) {
			pushNode(entry, false);
		});

		/* 按物理 AP 主机聚合（双频同一台 AP 合并为一张卡片） */
		var hosts = [];
		var hostById = {};
		nodes.forEach(function(n) {
			if (!hostById[n.hostId]) {
				var uiHost = matchUiNode(uiCfg.nodes, [ n.hostId, n.hostname, n.bssid ]);
				var h = {
					hostId: n.hostId,
					hostname: n.hostname,
					displayName: (uiHost && uiHost.label) || n.displayName || n.hostname,
					location: (uiHost && uiHost.location) || n.location || '',
					isLocal: n.isLocal,
					wifi_gen: n.wifi_gen || '',
					nodes: [],
					totalAssoc: 0,
					maxLoad: 0,
					roamSource: 0,
					roamTarget: 0,
					clients: []
				};
				hostById[n.hostId] = h;
				hosts.push(h);
			}
			var host = hostById[n.hostId];
			host.nodes.push(n);
			host.totalAssoc += n.n_assoc;
			host.maxLoad = Math.max(host.maxLoad, n.load);
			host.roamSource += n.roam_source;
			host.roamTarget += n.roam_target;
			if (!host.wifi_gen && n.wifi_gen) host.wifi_gen = n.wifi_gen;
		});

		/* 标准化终端并合并信号 */
		var clientDict = {};
		normalizeClientMap(rawGetClients, clientDict, false);
		normalizeClientMap(rawConnClients, clientDict, true);

		var clients = [];
		Object.keys(clientDict).forEach(function(mac) {
			var c = clientDict[mac];
			var hint = hints[mac] || {};
			var name = hint.name || (Array.isArray(hint.ipaddrs) && hint.ipaddrs[0]) || mac.toUpperCase();
			var isNamed = Boolean(hint.name);

			var hostSignals = {};
			var connectedNode = null;
			var connectedHost = null;

			Object.keys(c.nodes).forEach(function(nKey) {
				var info = c.nodes[nKey];
				var node = nodeByKey[nKey];
				if (!node) {
					var matched = nodes.find(function(cand) {
						return cand.ifname === nKey || cand.nodeKey.endsWith('#' + nKey);
					});
					node = matched || null;
				}
				if (!node) return;

				if (typeof info.signal === 'number') {
					var prev = hostSignals[node.hostId];
					if (!prev || (info.connected && !prev.connected) ||
						(info.connected === prev.connected && info.signal > prev.signal)) {
						hostSignals[node.hostId] = {
							signal: info.signal,
							nodeKey: node.nodeKey,
							ssid: node.ssid,
							band: node.band,
							shortBand: node.shortBand,
							channel: node.channel,
							connected: info.connected
						};
					}
				}
				if (info.connected) {
					if (!connectedNode || (typeof info.signal === 'number' && (!connectedNode.info.signal || info.signal > connectedNode.info.signal))) {
						connectedNode = { node: node, info: info };
						connectedHost = hostById[node.hostId];
					}
				}
			});

			var currentSignal = null;
			var bestOther = null;
			if (connectedNode && connectedHost) {
				currentSignal = (typeof connectedNode.info.signal === 'number') ? connectedNode.info.signal :
					(hostSignals[connectedHost.hostId] ? hostSignals[connectedHost.hostId].signal : null);

				Object.keys(hostSignals).forEach(function(hid) {
					if (hid === connectedHost.hostId) return;
					var hs = hostSignals[hid];
					if (connectedNode.node.ssid && hs.ssid && connectedNode.node.ssid !== hs.ssid) return;
					if (!bestOther || hs.signal > bestOther.signal) {
						bestOther = {
							hostId: hid,
							hostName: hostById[hid] ? hostById[hid].displayName : hid,
							signal: hs.signal,
							nodeKey: hs.nodeKey
						};
					}
				});
			}

			var diff = (currentSignal !== null && bestOther) ? (bestOther.signal - currentSignal) : null;
			var diffThreshold = config.signal_diff_threshold > 0 ? config.signal_diff_threshold : 8;
			var triggerSnr = config.roam_trigger_snr;
			var scanSnr = config.roam_scan_snr;
			var connectedNodes = connectedNodeKeys(rawConnClients, mac);
			var localNodeKey = connectedNodes.length === 1 && isPlainObject(rawLocal[connectedNodes[0]])
				? connectedNodes[0] : null;

			var roamStatus = 'idle';
			if (connectedHost) {
				// Only compare absolute RSSI thresholds. Zero disables the trigger;
				// positive SNR thresholds are not directly comparable to dBm.
				if (diff !== null && diff >= diffThreshold && triggerSnr < 0 && currentSignal < triggerSnr) {
					roamStatus = 'steering';
				} else if ((diff !== null && diff >= Math.max(3, diffThreshold - 3)) ||
					(scanSnr < 0 && currentSignal !== null && currentSignal <= scanSnr)) {
					roamStatus = 'watching';
				} else {
					roamStatus = 'stable';
				}
			}

			var clientObj = {
				mac: mac,
				name: name,
				isNamed: isNamed,
				ip: (Array.isArray(hint.ipaddrs) && hint.ipaddrs[0]) || '',
				deviceType: guessDeviceType(name),
				connected: Boolean(connectedHost),
				btm: connectedNode && typeof connectedNode.info.btm === 'boolean' ? connectedNode.info.btm : null,
				linkMeasurement: connectedNode && typeof connectedNode.info.linkMeasurement === 'boolean' ? connectedNode.info.linkMeasurement : null,
				currentHostId: connectedHost ? connectedHost.hostId : null,
				currentHostName: connectedHost ? connectedHost.displayName : '-',
				currentNodeKey: connectedNode ? connectedNode.node.nodeKey : null,
				localNodeKey: localNodeKey,
				kickAllowed: false,
				currentBand: connectedNode ? connectedNode.node.band : '-',
				currentShortBand: connectedNode ? connectedNode.node.shortBand : '-',
				currentSsid: connectedNode ? connectedNode.node.ssid : '-',
				currentSignal: currentSignal,
				hostSignals: hostSignals,
				bestOther: bestOther,
				diff: diff,
				roamStatus: roamStatus,
				nodes: c.nodes
			};

			if (connectedHost) {
				connectedHost.clients.push(clientObj);
			}
			clients.push(clientObj);
		});

		/* 排序：优先已连接且满足切换条件的终端 */
		var rank = { steering: 0, watching: 1, stable: 2, idle: 3 };
		clients.sort(function(a, b) {
			if (rank[a.roamStatus] !== rank[b.roamStatus]) return rank[a.roamStatus] - rank[b.roamStatus];
			return a.name.localeCompare(b.name);
		});

		hosts.sort(function(a, b) {
			if (a.isLocal !== b.isLocal) return a.isLocal ? -1 : 1;
			return a.displayName.localeCompare(b.displayName);
		});

		var synced = Object.keys(rawLocal).length > 0;
		var remoteCount = isPlainObject(rawRemoteHosts) ? Object.keys(rawRemoteHosts).length :
			(Array.isArray(rawRemoteHosts) ? rawRemoteHosts.length : Math.max(0, hosts.length - 1));

		var localNodeKeys = [];
		clients.forEach(function(client) {
			if (client.localNodeKey && localNodeKeys.indexOf(client.localNodeKey) === -1) {
				localNodeKeys.push(client.localNodeKey);
			}
		});

		return Promise.all(localNodeKeys.map(function(nodeKey) {
			return safeCall(function() {
				return callSessionAccess('ubus', hostapdObject(nodeKey), 'del_client');
			}, false).then(function(allowed) {
				return { nodeKey: nodeKey, allowed: allowed === true };
			});
		})).then(function(access) {
			var allowedByNode = {};
			access.forEach(function(entry) {
				allowedByNode[entry.nodeKey] = entry.allowed;
			});
			clients.forEach(function(client) {
				client.kickAllowed = client.localNodeKey ? allowedByNode[client.localNodeKey] === true : false;
			});

			return {
				synced: synced,
				remoteCount: remoteCount,
				localHostname: localHostname,
				gateway: gateway,
				config: config,
				uiCfg: uiCfg,
				hosts: hosts,
				nodes: nodes,
				clients: clients,
				updatedAt: new Date()
			};
		});
	});
}

function getSsidNodes() {
	return Promise.all([
		safeCall(callLocalInfo, {}),
		safeCall(callRemoteInfo, {})
	]).then(function(res) {
		var nodes = [];

		function addNode(raw) {
			if (!isPlainObject(raw) || typeof raw.ssid != 'string' || !raw.ssid.length)
				return;

			nodes.push({
				ssid: raw.ssid,
				band: freqToBandAndChannel(raw.freq).shortBand
			});
		}

		if (isPlainObject(res[0]))
			Object.keys(res[0]).forEach(function(key) {
				addNode(res[0][key]);
			});

		parseRemoteInfo(res[1], {}).forEach(function(entry) {
			addNode(entry.raw);
		});

		return nodes;
	});
}

function kickClient(mac, nodeKey) {
	if (typeof mac !== 'string' || !MAC_RE.test(normMac(mac)) ||
		typeof nodeKey !== 'string' || !nodeKey || nodeKey.indexOf('#') !== -1) {
		return Promise.reject(new Error('终端或本机 AP 信息无效。'));
	}

	var clientMac = normMac(mac);
	return Promise.all([ callLocalInfo(), callConnectedClients() ]).then(function(state) {
		var localInfo = state[0];
		var connectedClients = state[1];
		if (!isPlainObject(localInfo) || !isPlainObject(localInfo[nodeKey])) {
			throw new Error('本机 AP 状态已变化，请刷新后重试。');
		}

		var connectedNodes = connectedNodeKeys(connectedClients, clientMac);
		if (connectedNodes.length !== 1 || connectedNodes[0] !== nodeKey) {
			throw new Error('终端已离开本机 AP 或关联状态不明确，请刷新后重试。');
		}

		var object = hostapdObject(nodeKey);
		return Promise.resolve(callSessionAccess('ubus', object, 'del_client')).then(function(allowed) {
			if (allowed !== true) throw new Error('当前会话没有踢除终端的权限。');

			return rpc.declare({
				object: object,
				method: 'del_client',
				params: [ 'addr', 'reason', 'deauth', 'ban_time' ],
				expect: { '': {} }
			})(clientMac, 5, true, 10000);
		}).then(function(result) {
			if (isPlainObject(result) && result.error) {
				throw new Error(typeof result.error === 'string' ? result.error : 'hostapd del_client failed');
			}
			return result;
		});
	});
}

return baseclass.extend({
	ensureCss: ensureCss,
	applyTheme: theme.applyTheme,
	observeTheme: theme.observeTheme,
	getStatus: getStatus,
	getSsidNodes: getSsidNodes,
	kickClient: kickClient,
	signalGrade: signalGrade,
	signalPercent: signalPercent,
	freqToBandAndChannel: freqToBandAndChannel
});
