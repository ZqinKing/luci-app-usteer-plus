import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const source = await readFile(
	new URL('../htdocs/luci-static/resources/view/usteer_plus/settings.js', import.meta.url),
	'utf8'
);

class FixtureElement {
	constructor(tag, attributes, children) {
		this.tagName = tag;
		this.attributes = attributes || {};
		this.children = [];
		this.classList = {
			add() {},
			remove() {},
			contains() { return false; }
		};

		if (Array.isArray(children))
			this.children.push(...children);
		else if (children != null)
			this.children.push(children);
	}

	appendChild(child) {
		this.children.push(child);
		return child;
	}

	addEventListener() {}
	querySelector() { return null; }
	querySelectorAll() { return []; }
}

function makeSettingsOptions({ remoteNodes = [], savedSsids = [], wirelessLoaded = true } = {}) {
	const maps = [];
	const ssidChoiceSources = [];

	function flagParse(sectionId) {
		const configured = this.cfgvalue(sectionId);
		const entered = this.formvalue(sectionId);

		if (configured != null && String(configured) === String(entered))
			return Promise.resolve();

		if (String(entered) === String(this.default))
			return this.remove(sectionId);

		return this.write(sectionId, entered);
	}

	function createOption(map, type, name, title) {
		const option = {
			map,
			type,
			name,
			title,
			default: null,
			rmempty: true,
			values: [],
			calls: [],
			value(value, label) {
				this.values.push([String(value), label == null ? String(value) : String(label)]);
			},
			depends() { return this; },
			isActive() { return true; },
			cfgvalue() { return this.configured; },
			formvalue() { return this.entered; },
			write(sectionId, value) {
				this.calls.push(['write', sectionId, String(value)]);
				return Promise.resolve();
			},
			remove(sectionId) {
				this.calls.push(['remove', sectionId]);
				return Promise.resolve();
			},
			parse() { return Promise.resolve(); }
		};

		if (type === form.Flag)
			option.parse = flagParse;

		map.options.push(option);
		return option;
	}

	class FixtureSection {
		constructor(map) {
			this.map = map;
		}

		tab() {}
		taboption(_tab, type, name, title) {
			return createOption(this.map, type, name, title);
		}
		option(type, name, title) {
			return createOption(this.map, type, name, title);
		}
	}

	class FixtureMap {
		constructor(config) {
			this.config = config;
			this.options = [];
			maps.push(this);
		}

		section() {
			return new FixtureSection(this);
		}

		render() {
			this.ssidValuesAtRender = this.options.find(option => option.name === 'ssid_list')?.values ?? [];
			return Promise.resolve(new FixtureElement('section'));
		}

		save(afterParse) {
			return Promise.resolve().then(() => afterParse && afterParse());
		}
	}

	function FixtureType() {}

	const form = {
		Map: FixtureMap,
		TypedSection: FixtureType,
		NamedSection: FixtureType,
		GridSection: FixtureType,
		Value: FixtureType,
		DynamicList: FixtureType,
		Flag: FixtureType,
		ListValue: FixtureType,
		Button: FixtureType
	};

	const uci = {
		load: config => config === 'wireless' && !wirelessLoaded
			? Promise.reject(new Error('wireless config unavailable'))
			: Promise.resolve(),
		sections: (config, type) => config === 'usteer' && type === 'usteer'
			? [{ '.name': 'cfg01ef5d', ssid_list: savedSsids }]
			: [],
		get: () => null,
		set() {},
		unset() {}
	};
	const rpc = { declare: () => () => Promise.resolve(true) };
	const api = {
		ensureCss: () => Promise.resolve(),
		observeTheme: () => () => {},
		getSsidNodes: () => Promise.resolve(remoteNodes)
	};
	const profiles = {
		fields: [],
		presets: [],
		match: () => ({ id: 'custom' }),
		defaultId: 'custom'
	};
	const wireless = {
		ssidChoices: (nodes, saved, includeLocal) => {
			ssidChoiceSources.push({ nodes, savedSsids: saved, includeLocal });
			return [
				{ value: 'Kitchen Wifi', label: 'Kitchen Wifi (5G)' },
				{ value: 'Saved Net', label: 'Saved Net' }
			];
		},
		create: () => ({
			update() {},
			changes: () => []
		})
	};
	const widgets = { NetworkSelect: FixtureType };
	const view = { extend: value => value };
	const E = (tag, attributes, children) =>
		new FixtureElement(tag, attributes, children);
	const L = { hasSystemFeature: () => true };
	const document = { createElement: tag => new FixtureElement(tag) };
	const dependencies = [
		'view', 'form', 'uci', 'rpc', 'widgets', 'api', 'profiles', 'wireless',
		'_', 'E', 'L', 'document', 'dom', 'ui', 'fs'
	];
	const values = [
		view, form, uci, rpc, widgets, api, profiles, wireless,
		value => value, E, L, document, {}, {}, {}
	];
	const settings = new Function(...dependencies, source)(...values);

	return Promise.resolve(settings.load())
		.then(() => settings.render())
		.then(() => {
			const options = Object.fromEntries(
				maps.flatMap(map => map.options).map(option => [option.name, option])
			);
			options.ssidChoiceSources = ssidChoiceSources;
			options.ssidValuesAtRender = maps.find(map => map.config === 'usteer')?.ssidValuesAtRender ?? [];
			return options;
		});
}

test('network keeps the required lan default', async () => {
	const options = await makeSettingsOptions();

	assert.equal(options.network.default, 'lan');
	assert.equal(options.network.rmempty, false);
});

test('debug_level keeps the required level 2 default', async () => {
	const options = await makeSettingsOptions();

	assert.equal(options.debug_level.default, '2');
	assert.equal(options.debug_level.rmempty, false);
});

test('refresh interval keeps a valid required default', async () => {
	const options = await makeSettingsOptions();

	assert.equal(options.refresh_interval.default, '3');
	assert.equal(options.refresh_interval.rmempty, false);
	assert.equal(options.gateway_label.rmempty, true);
	assert.equal(options.backhaul_label.rmempty, true);
});

test('loads live and saved SSID choices before the dynamic list renders', async () => {
	const remoteNodes = [{ ssid: 'Kitchen Wifi', band: '5G' }];
	const savedSsids = ['Saved Net'];
	const options = await makeSettingsOptions({ remoteNodes, savedSsids });

	assert.deepEqual(options.ssidChoiceSources, [{ nodes: remoteNodes, savedSsids, includeLocal: true }]);
	assert.deepEqual(options.ssidValuesAtRender, [
		['Kitchen Wifi', 'Kitchen Wifi (5G)'],
		['Saved Net', 'Saved Net']
	]);
});

test('keeps remote and saved choices when the wireless UCI package is unavailable', async () => {
	const remoteNodes = [{ ssid: 'Kitchen Wifi', band: '5G' }];
	const savedSsids = ['Saved Net'];
	const options = await makeSettingsOptions({ remoteNodes, savedSsids, wirelessLoaded: false });

	assert.deepEqual(options.ssidChoiceSources, [{ nodes: remoteNodes, savedSsids, includeLocal: false }]);
	assert.deepEqual(options.ssidValuesAtRender, [
		['Kitchen Wifi', 'Kitchen Wifi (5G)'],
		['Saved Net', 'Saved Net']
	]);
});

test('syslog uses the daemon default when its UCI option is absent', async () => {
	const options = await makeSettingsOptions();

	assert.equal(options.syslog.default, '0');
});

test('changing a Flag to its default writes the selected value', async () => {
	const options = await makeSettingsOptions();
	const option = options.local_mode;
	option.configured = '1';
	option.entered = option.default;

	await option.parse('cfg01ef5d');

	assert.deepEqual(option.calls, [['write', 'cfg01ef5d', '0']]);
});
