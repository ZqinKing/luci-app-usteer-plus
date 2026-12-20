import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
const apiSource = await read('../htdocs/luci-static/resources/usteer_plus/api.js');
const themeSource = await read('../htdocs/luci-static/resources/usteer_plus/theme.js');
const rpcCalls = new Map();
const rpcRequests = [];
const uiConfig = { global: { refresh_interval: '7', gateway_label: 'Home', show_unconnected: '1' } };
const computedStyles = new Map();
const themeDocument = {
	documentElement: { parentElement: null },
	body: null,
	head: { appendChild: () => {} },
	defaultView: {
		getComputedStyle: (element) => computedStyles.get(element) ?? {
			backgroundColor: 'transparent',
			color: 'rgb(20, 23, 26)'
		},
		matchMedia: () => ({ matches: false })
	},
	getElementById: () => null,
	createElement: (tagName) => ({
		tagName: tagName.toUpperCase(),
		style: {},
		parentElement: null
	}),
	querySelectorAll: () => [],
	createEvent: () => ({
		initEvent: () => {}
	})
};
themeDocument.body = {
	parentElement: themeDocument.documentElement,
	appendChild: (element) => {
		element.parentElement = themeDocument.body;
		computedStyles.set(element, {
			backgroundColor: 'transparent',
			color: 'rgb(75, 102, 0)'
		});
	},
	removeChild: (element) => {
		element.parentElement = null;
	}
};
computedStyles.set(themeDocument.documentElement, {
	backgroundColor: 'rgb(233, 236, 239)',
	color: 'rgb(20, 23, 26)'
});
computedStyles.set(themeDocument.body, {
	backgroundColor: 'rgb(233, 236, 239)',
	color: 'rgb(20, 23, 26)'
});
const themeRoot = {
	parentElement: themeDocument.body,
	style: {
		values: {},
		setProperty: (name, value) => {
			themeRoot.style.values[name] = value;
		}
	},
	attributes: {},
	contains: () => false,
	getAttribute: (name) => themeRoot.attributes[name] ?? null,
	setAttribute: (name, value) => {
		themeRoot.attributes[name] = value;
	},
	dispatchCount: 0,
	dispatchEvent: () => {
		themeRoot.dispatchCount++;
	}
};
const theme = new Function('baseclass', 'document', themeSource)(
	{ extend: (methods) => methods },
	themeDocument
);
const api = new Function(
	'baseclass', 'rpc', 'uci', 'document', 'L', 'theme', 'profiles',
	apiSource,
)({
		extend: (module) => module
	}, {
		declare: (spec) => (...args) => {
			rpcRequests.push({ object: spec.object, method: spec.method, args });
			let response = rpcCalls.get(`${spec.object}.${spec.method}`)?.(...args) ?? {};
			if (spec.expect) {
				const key = Object.keys(spec.expect)[0];
				if (key !== '')
					response = response?.[key] ?? spec.expect[key];
			}
			return response;
		}
	}, {
		load: async () => {},
		get: (_config, section, option) => option === undefined
			? uiConfig[section] ?? null
			: uiConfig[section]?.[option] ?? null,
		sections: (_config, type) => type === 'node' ? [] : []
	},
	themeDocument, {
		resource: (path) => path
	},
	theme,
	{
		match: () => ({ id: 'custom', label: '自定义' })
	}
);

const lightTheme = api.applyTheme(themeRoot);
assert.equal(lightTheme.dark, false);
assert.equal(themeRoot.attributes['data-ustp-theme'], 'light');
assert.equal(themeRoot.style.values['--ustp-bg'], 'rgb(233, 236, 239)');
assert.equal(themeRoot.style.values['--ustp-accent'], 'rgb(75, 102, 0)');
assert.equal(themeRoot.style.values['--ustp-accent-text'], 'rgb(28, 35, 22)');
assert.equal(themeRoot.dispatchCount, 1);
api.applyTheme(themeRoot);
assert.equal(themeRoot.dispatchCount, 1, 'unchanged host colors do not emit duplicate theme events');

computedStyles.set(themeDocument.body, {
	backgroundColor: 'rgb(13, 14, 16)',
	color: 'rgb(232, 234, 237)'
});
const darkTheme = api.applyTheme(themeRoot);
assert.equal(darkTheme.dark, true);
assert.equal(themeRoot.attributes['data-ustp-theme'], 'dark');
assert.equal(themeRoot.style.values['--ustp-bg'], 'rgb(13, 14, 16)');
assert.equal(themeRoot.dispatchCount, 2, 'host color changes emit a theme event');

assert.deepEqual(api.freqToBandAndChannel(2412), { band: '2.4GHz', shortBand: '2.4G', channel: 1 });
assert.equal(api.freqToBandAndChannel(5955).channel, 1);
assert.equal(api.signalGrade(-64, { roam_scan_snr: -65, roam_trigger_snr: -70 }), 'good');
assert.equal(api.signalGrade(-67, { roam_scan_snr: -65, roam_trigger_snr: -70 }), 'warn');
assert.equal(api.signalGrade(-73, { roam_scan_snr: -65, roam_trigger_snr: -70 }), 'bad');
assert.equal(api.signalPercent(-95), 4);
assert.equal(api.signalPercent(-35), 100);

const board = { hostname: 'router' };
const iwInfo = {
	'02:00:00:00:00:01': { bssid: '02:00:00:00:00:01', ssid: 'Mesh', channel: 1, hwmodes: ['ax'], htmode: 'HE80', txpower: 20 },
	'02:00:00:00:00:02': { bssid: '02:00:00:00:00:02', ssid: 'Mesh', channel: 36, hwmodes: ['ax'], htmode: 'HE80', txpower: 20 }
};
const clients = {
	'AA:BB:CC:00:00:01': {
		'hostapd.phy0-ap0': { signal: -70, connected: true, seen: 20 },
		'192.168.1.2#hostapd.ap0': { signal: -62, connected: false, seen: 10 }
	},
	'AA:BB:CC:00:00:02': {
		'hostapd.phy0-ap0': { signal: -60, connected: true, seen: 15 }
	},
	'AA:BB:CC:00:00:03': {
		'hostapd.phy0-ap0': { signal: -55, connected: true, seen: 12 }
	}
};
let connectedClients = {
	'hostapd.phy0-ap0': {
		'AA:BB:CC:00:00:01': {
			signal: -70,
			'bss-transition-management': true,
			'link-measurement': true
		},
		'AA:BB:CC:00:00:02': {
			signal: -60,
			'bss-transition-management': false,
			'link-measurement': false
		},
		'AA:BB:CC:00:00:03': { signal: -55 }
	}
};

rpcCalls.set('usteer.get_config', () => ({
	signal_diff_threshold: 8, roam_trigger_snr: -70, roam_scan_snr: -65,
	roam_kick_delay: 10000, roam_scan_timeout: 0, min_snr: 0, min_snr_kick_delay: 5000
}));
rpcCalls.set('usteer.local_info', () => ({ 'hostapd.phy0-ap0': { bssid: '02:00:00:00:00:01', freq: 2412, ssid: 'Mesh' } }));
rpcCalls.set('usteer.remote_hosts', () => ({ '192.168.1.2': { hostname: 'remote-ap' } }));
rpcCalls.set('usteer.remote_info', () => ({ '192.168.1.2#hostapd.ap0': { bssid: '02:00:00:00:00:02', freq: 5180, ssid: 'Mesh' } }));
rpcCalls.set('usteer.get_clients', () => clients);
rpcCalls.set('usteer.connected_clients', () => connectedClients);
rpcCalls.set('system.board', () => board);
rpcCalls.set('network.interface.lan.status', () => ({}));
rpcCalls.set('luci-rpc.getHostHints', () => ({}));
rpcCalls.set('iwinfo.devices', () => ['ap0']);
rpcCalls.set('iwinfo.info', (device) => device === 'ap0' ? iwInfo['02:00:00:00:00:01'] : {});
rpcCalls.set('session.access', (scope, object, method) =>
	({ access: scope === 'ubus' && object === 'hostapd.phy0-ap0' && method === 'del_client' }));

const status = await api.getStatus();
assert.deepEqual(status.hosts.map((host) => host.hostname), ['router', 'remote-ap']);
assert.equal(status.nodes[1].htmode, '');
assert.equal(status.nodes[1].txpower, '');
assert.equal(status.clients[0].connected, true);
assert.equal(status.clients[0].currentHostName, 'router');
assert.equal(status.clients[0].bestOther.signal, -62);
assert.notEqual(status.clients[0].roamStatus, 'steering', 'disabled roaming thresholds never imply steering');
assert.equal(status.config.roam_kick_delay, 10000, 'the upstream timeout stays in milliseconds');
assert.equal(status.config.roam_scan_timeout, 0);
assert.equal(status.config.min_snr, 0);
assert.equal(status.config.min_snr_kick_delay, 5000);
assert.equal(status.uiCfg.refresh_interval, 7);
assert.equal(status.uiCfg.gateway_label, 'Home');
assert.equal(status.uiCfg.show_unconnected, true);

const requestCountBeforeSsidNodes = rpcRequests.length;
rpcCalls.set('usteer.local_info', () => ({
	'hostapd.ap0': { ssid: 'Kitchen Wifi', freq: 2412 },
	'hostapd.empty': { ssid: '', freq: 5180 }
}));
rpcCalls.set('usteer.remote_info', () => ({
	'192.168.1.2#hostapd.flat': { ssid: 'Remote Flat', freq: 5180 },
	'192.168.1.3': {
		'hostapd.nested': { ssid: 'Guest Mesh', freq: 2412 }
	}
}));

const ssidNodes = await api.getSsidNodes();
assert.deepEqual(ssidNodes, [
	{ ssid: 'Kitchen Wifi', band: '2.4G' },
	{ ssid: 'Remote Flat', band: '5G' },
	{ ssid: 'Guest Mesh', band: '2.4G' }
]);
assert.deepEqual(
	rpcRequests.slice(requestCountBeforeSsidNodes).map(({ object, method, args }) => ({ object, method, args })),
	[
		{ object: 'usteer', method: 'local_info', args: [] },
		{ object: 'usteer', method: 'remote_info', args: [] }
	]
);

rpcCalls.set('usteer.local_info', () => Promise.reject(new Error('local_info unavailable')));
rpcCalls.set('usteer.remote_info', () => ({
	'192.168.1.4#hostapd.remote': { ssid: 'Remote Fallback', freq: 5180 }
}));
assert.deepEqual(await api.getSsidNodes(), [
	{ ssid: 'Remote Fallback', band: '5G' }
]);

rpcCalls.set('usteer.local_info', () => ({
	'hostapd.ap0': { ssid: 'Local Fallback', freq: 2412 }
}));
rpcCalls.set('usteer.remote_info', () => { throw new Error('remote_info unavailable'); });
assert.deepEqual(await api.getSsidNodes(), [
	{ ssid: 'Local Fallback', band: '2.4G' }
]);

rpcCalls.set('usteer.local_info', () => ({
	'hostapd.phy0-ap0': { bssid: '02:00:00:00:00:01', freq: 2412, ssid: 'Mesh' }
}));
rpcCalls.set('usteer.remote_info', () => ({
	'192.168.1.2#hostapd.ap0': { bssid: '02:00:00:00:00:02', freq: 5180, ssid: 'Mesh' }
}));

const clientsByMac = new Map(status.clients.map((client) => [client.mac, client]));
assert.equal(clientsByMac.get('aa:bb:cc:00:00:01').btm, true);
assert.equal(clientsByMac.get('aa:bb:cc:00:00:01').linkMeasurement, true);
assert.equal(clientsByMac.get('aa:bb:cc:00:00:02').btm, false);
assert.equal(clientsByMac.get('aa:bb:cc:00:00:02').linkMeasurement, false);
assert.equal(clientsByMac.get('aa:bb:cc:00:00:03').btm, null);
assert.equal(clientsByMac.get('aa:bb:cc:00:00:03').linkMeasurement, null);
assert.equal(clientsByMac.get('aa:bb:cc:00:00:01').localNodeKey, 'hostapd.phy0-ap0');
assert.equal(clientsByMac.get('aa:bb:cc:00:00:01').kickAllowed, true);

const firstMac = 'aa:bb:cc:00:00:01';
const localNode = 'hostapd.phy0-ap0';
rpcCalls.set(`${localNode}.del_client`, () => ({}));
rpcRequests.length = 0;
await api.kickClient(firstMac, localNode);
assert.deepEqual(
	rpcRequests.find((request) => request.object === localNode && request.method === 'del_client'),
	{ object: localNode, method: 'del_client', args: [firstMac, 5, true, 10000] }
);

rpcCalls.set(`${localNode}.del_client`, () => Promise.reject(new Error('hostapd refused')));
await assert.rejects(api.kickClient(firstMac, localNode), /hostapd refused/);

rpcCalls.set(`${localNode}.del_client`, () => ({}));
const delClientCallCount = () => rpcRequests.filter((request) => request.method === 'del_client').length;
const callsBeforeAccessDenial = delClientCallCount();
rpcCalls.set('session.access', () => ({ access: false }));
await assert.rejects(api.kickClient(firstMac, localNode), /没有踢除终端的权限/);
assert.equal(delClientCallCount(), callsBeforeAccessDenial);
rpcCalls.set('session.access', (scope, object, method) =>
	({ access: scope === 'ubus' && object === localNode && method === 'del_client' }));

const remoteNode = '192.168.1.2#hostapd.ap0';
const callsBeforeRemote = delClientCallCount();
await assert.rejects(api.kickClient(firstMac, remoteNode));
assert.equal(delClientCallCount(), callsBeforeRemote);

connectedClients = { [remoteNode]: { [firstMac]: {} } };
await assert.rejects(api.kickClient(firstMac, localNode));
assert.equal(delClientCallCount(), callsBeforeRemote, 'a migrated station is never removed from its former AP');

connectedClients = {
	[localNode]: { [firstMac]: {} },
	[remoteNode]: { [firstMac]: {} }
};
await assert.rejects(api.kickClient(firstMac, localNode));
assert.equal(delClientCallCount(), callsBeforeRemote, 'ambiguous associations do not invoke hostapd');

const viewDir = new URL('../htdocs/luci-static/resources/view/usteer_plus/', import.meta.url);
for (const file of ['topology.js', 'clients.js', 'settings.js']) {
	const source = await readFile(new URL(file, viewDir), 'utf8');
	new Function('view', 'poll', 'dom', 'api', 'form', 'uci', 'widgets', source);
}

const menu = JSON.parse(await read('../root/usr/share/luci/menu.d/luci-app-usteer-plus.json'));
const acl = JSON.parse(await read('../root/usr/share/rpcd/acl.d/luci-app-usteer-plus.json'));
assert.equal(menu['admin/status/usteer/topology'].action.path, 'usteer_plus/topology');
assert.deepEqual(acl['luci-app-usteer-plus'].write.uci, ['wireless', 'usteer', 'usteer_ui']);
assert.deepEqual(acl['luci-app-usteer-plus'].write.ubus, { 'hostapd.*': ['del_client'] });
assert.match(await read('../Makefile'), /PKG_LICENSE:=Apache-2\.0/);
assert.match(await read('../Makefile'), /\/etc\/config\/usteer_ui/);

const css = await read('../htdocs/luci-static/resources/usteer_plus/usteer_plus.css');
let depth = 0;
for (const char of css) {
	if (char === '{') depth++;
	if (char === '}' && --depth < 0) throw new Error('Unexpected CSS closing brace');
}
assert.equal(depth, 0, 'CSS blocks are balanced');

console.log('Source syntax, JSON, CSS structure, ACL and usteer data normalization passed.');
