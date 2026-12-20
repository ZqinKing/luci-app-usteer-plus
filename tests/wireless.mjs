import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(new URL('../htdocs/luci-static/resources/usteer_plus/wireless.js', import.meta.url), 'utf8');
const settingsSource = await readFile(new URL('../htdocs/luci-static/resources/view/usteer_plus/settings.js', import.meta.url), 'utf8');

class TestElement {
	constructor(tagName) {
		this.tagName = tagName.toUpperCase();
		this.className = '';
		this.children = [];
		this.attributes = {};
		this.textContent = '';
		this.value = '';
		this.checked = false;
		this.disabled = false;
	}

	appendChild(child) {
		this.children.push(child);
		return child;
	}

	replaceChildren(...children) {
		this.children = children;
	}

	setAttribute(name, value) {
		this.attributes[name] = value;
	}

	getAttribute(name) {
		return this.attributes[name] ?? null;
	}
}

function findAll(node, predicate) {
	return [
		...(predicate(node) ? [node] : []),
		...node.children.flatMap((child) => findAll(child, predicate))
	];
}

function findClass(node, name) {
	return findAll(node, (candidate) => candidate.className.split(/\s+/).includes(name))[0] ?? null;
}

function rowFor(node, sid) {
	return findAll(node, (candidate) => candidate.getAttribute('data-sid') === sid)[0] ?? null;
}

function fixture(sections, supported = ['11k', '11v', '11r']) {
	const config = sections;
	const document = { createElement: (tagName) => new TestElement(tagName) };
	const uci = {
		sections: (_config, type) => config.filter((section) => section['.type'] === type),
		get: (_config, sid, option) => {
			const section = config.find((candidate) => (candidate['.name'] || candidate.name) === sid);
			return option === undefined ? section ?? null : section?.[option] ?? null;
		}
	};
	const baseclass = { extend: (module) => module };
	const L = { hasSystemFeature: (packageName, feature) => packageName === 'hostapd' && supported.includes(feature) };
	const wireless = new Function('baseclass', 'uci', 'L', 'document', '_', source)(
		baseclass, uci, L, document, (text) => text
	);
	return { config, module: wireless, wireless: wireless.create() };
}

function iface(sid, ssid, device, extra = {}) {
	return { '.name': sid, '.type': 'wifi-iface', ssid, device, mode: 'ap', ...extra };
}

test('shows only current enabled APs with exact nonempty SSIDs', () => {
	const { wireless } = fixture([
		{ '.name': 'radio0', '.type': 'wifi-device' },
		{ '.name': 'radio-off', '.type': 'wifi-device', disabled: '1' },
		iface('mesh', 'Mesh', 'radio0'),
		iface('sta', 'Mesh', 'radio0', { mode: 'sta' }),
		iface('iface-off', 'Mesh', 'radio0', { disabled: '1' }),
		iface('device-off', 'Mesh', 'radio-off'),
		iface('stale', 'Mesh', 'missing-radio'),
		iface('prefix', 'MeshGuest', 'radio0'),
		iface('literal-star', 'Mesh*', 'radio0'),
		iface('markup', '<img src=x onerror=alert(1)>', 'radio0'),
		iface('empty-ssid', '', 'radio0')
	]);

	wireless.update(['Mesh*', 'MeshGuest', '<img src=x onerror=alert(1)>', '']);
	const rows = findAll(wireless.element, (node) => node.className === 'ustp-wireless-row');
	assert.deepEqual(rows.map((row) => row.getAttribute('data-sid')), ['prefix', 'literal-star', 'markup']);
	assert.equal(rowFor(wireless.element, 'mesh'), null, 'a wildcard-looking target matches only the identical SSID');
	assert.equal(
		findClass(rowFor(wireless.element, 'markup'), 'ustp-wireless-iface').textContent,
		'<img src=x onerror=alert(1)> · markup (radio0)'
	);

	wireless.update(['Mesh']);
	assert.deepEqual(
		findAll(wireless.element, (node) => node.className === 'ustp-wireless-row')
			.map((row) => row.getAttribute('data-sid')),
		['mesh']
	);
	assert.equal(findClass(rowFor(wireless.element, 'mesh'), 'ustp-wireless-iface').textContent, 'Mesh · mesh (radio0)');
});

test('suggests exact local, remote, and saved SSIDs without broadening AP targets', () => {
	const { module, wireless } = fixture([
		{ '.name': 'radio-2g', '.type': 'wifi-device', band: '2g' },
		{ '.name': 'radio-5g', '.type': 'wifi-device', band: '5g' },
		iface('local', 'Kitchen Wifi', 'radio-2g'),
		iface('disabled', 'Hidden', 'radio-5g', { disabled: '1' }),
		iface('station', 'Client Network', 'radio-5g', { mode: 'sta' })
	]);

	assert.deepEqual(module.ssidChoices([
		{ ssid: 'Kitchen Wifi', band: '5G' },
		{ ssid: 'Remote Only', band: '5G' },
		{ ssid: 'remote only', band: '2.4G' }
	], ['Kitchen Wifi', 'Saved Net', 'kitchen wifi', '  Manual Guest  ', '']), [
		{ value: 'Kitchen Wifi', label: 'Kitchen Wifi (2.4G, 5G)' },
		{ value: 'Remote Only', label: 'Remote Only (5G)' },
		{ value: 'remote only', label: 'remote only (2.4G)' },
		{ value: 'Saved Net', label: 'Saved Net' },
		{ value: 'kitchen wifi', label: 'kitchen wifi' },
		{ value: '  Manual Guest  ', label: '  Manual Guest  ' }
	]);

	wireless.update(['Remote Only']);
	assert.deepEqual(
		findAll(wireless.element, (node) => node.className === 'ustp-wireless-row'),
		[]
	);
	wireless.update(['Kitchen Wifi']);
	assert.deepEqual(
		findAll(wireless.element, (node) => node.className === 'ustp-wireless-row')
			.map((row) => row.getAttribute('data-sid')),
		['local']
	);
	wireless.update(['Hidden']);
	assert.deepEqual(
		findAll(wireless.element, (node) => node.className === 'ustp-wireless-row'),
		[]
	);
});

test('keeps remote and saved choices when wireless config did not load', () => {
	const { module } = fixture([
		{ '.name': 'radio0', '.type': 'wifi-device', band: '2g' },
		iface('local', 'Local Wifi', 'radio0')
	]);

	assert.deepEqual(module.ssidChoices([
		{ ssid: 'Remote Only', band: '5G' }
	], ['Saved Net'], false), [
		{ value: 'Remote Only', label: 'Remote Only (5G)' },
		{ value: 'Saved Net', label: 'Saved Net' }
	]);
});

test('returns only changed supported fields and adds absent PSK2 roam defaults', () => {
	const { wireless } = fixture([
		{ '.name': 'radio0', '.type': 'wifi-device' },
		iface('new-psk2', 'Mesh', 'radio0', {
			encryption: 'psk2+ccmp',
			ieee80211k: '0',
			bss_transition: '1',
			ieee80211r: '0',
			mobility_domain: 'ABCD'
		}),
		iface('already-ready', 'Mesh', 'radio0', {
			encryption: 'psk2',
			ieee80211k: '1',
			bss_transition: '1',
			ieee80211r: '1',
			mobility_domain: 'abcd',
			ft_over_ds: '1',
			ft_psk_generate_local: '0',
			reassociation_deadline: '1234',
			ft_r0_key_holder: 'custom-r0',
			ft_r1_key_holder: 'custom-r1'
		}),
		iface('mixed', 'Mesh', 'radio0', { encryption: 'psk-mixed' })
	]);

	wireless.update(['Mesh']);
	const newRow = rowFor(wireless.element, 'new-psk2');
	findClass(newRow, 'ustp-wireless-toggle-k').children[0].checked = true;
	findClass(newRow, 'ustp-wireless-toggle-v').children[0].checked = true;
	findClass(newRow, 'ustp-wireless-toggle-r').children[0].checked = true;
	findClass(newRow, 'ustp-wireless-domain').value = 'a1B2';

	const mixedRow = rowFor(wireless.element, 'mixed');
	findClass(mixedRow, 'ustp-wireless-toggle-k').children[0].checked = true;
	findClass(mixedRow, 'ustp-wireless-toggle-v').children[0].checked = true;
	assert.match(findClass(mixedRow, 'ustp-wireless-limitation').textContent, /仅支持 WPA2-PSK/);

	assert.deepEqual(wireless.changes(['Mesh']), [
		{
			sid: 'new-psk2',
			values: {
				ieee80211k: '1',
				ieee80211r: '1',
				mobility_domain: 'a1b2',
				ft_over_ds: '0',
				ft_psk_generate_local: '1',
				reassociation_deadline: '20000'
			}
		},
		{
			sid: 'mixed',
			values: { ieee80211k: '1', bss_transition: '1' }
		}
	]);
	assert.equal(wireless.changes([]).length, 0, 'a changed target list does not reuse stale interfaces');
});

test('preserves existing custom FT values when enabling 802.11r', () => {
	const { wireless } = fixture([
		{ '.name': 'radio0', '.type': 'wifi-device' },
		iface('custom-ft', 'Mesh', 'radio0', {
			encryption: 'psk2',
			ieee80211r: '0',
			mobility_domain: 'abcd',
			ft_over_ds: '1',
			ft_psk_generate_local: '0',
			reassociation_deadline: '15000',
			ft_r0_key_holder: 'keep-r0',
			ft_r1_key_holder: 'keep-r1'
		})
	]);

	wireless.update(['Mesh']);
	const row = rowFor(wireless.element, 'custom-ft');
	findClass(row, 'ustp-wireless-toggle-r').children[0].checked = true;
	assert.deepEqual(wireless.changes(['Mesh']), [
		{ sid: 'custom-ft', values: { ieee80211r: '1' } }
	]);
});

test('turns off selected roaming options without changing FT values', () => {
	const { wireless } = fixture([
		{ '.name': 'radio0', '.type': 'wifi-device' },
		iface('disable-roaming', 'Mesh', 'radio0', {
			encryption: 'psk2',
			ieee80211k: '1',
			bss_transition: '1',
			ieee80211r: '1',
			mobility_domain: 'abcd',
			ft_over_ds: '1',
			ft_psk_generate_local: '0',
			reassociation_deadline: '12000'
		})
	]);

	wireless.update(['Mesh']);
	const row = rowFor(wireless.element, 'disable-roaming');
	findClass(row, 'ustp-wireless-toggle-k').children[0].checked = false;
	findClass(row, 'ustp-wireless-toggle-v').children[0].checked = false;
	findClass(row, 'ustp-wireless-toggle-r').children[0].checked = false;
	assert.deepEqual(wireless.changes(['Mesh']), [
		{
			sid: 'disable-roaming',
			values: { ieee80211k: '0', bss_transition: '0', ieee80211r: '0' }
		}
	]);
});

test('rejects an invalid mobility domain when enabling 802.11r', () => {
	const { wireless } = fixture([
		{ '.name': 'radio0', '.type': 'wifi-device' },
		iface('new-roaming', 'Mesh', 'radio0', { encryption: 'psk2' })
	]);

	wireless.update(['Mesh']);
	const row = rowFor(wireless.element, 'new-roaming');
	findClass(row, 'ustp-wireless-toggle-r').children[0].checked = true;
	findClass(row, 'ustp-wireless-domain').value = 'xyz';
	assert.throws(() => wireless.changes(['Mesh']), /exactly four hexadecimal digits/);
});

test('keeps unreported 11k/v options available but gates unsupported 11r', () => {
	const { wireless } = fixture([
		{ '.name': 'radio0', '.type': 'wifi-device' },
		iface('ap', 'Mesh', 'radio0', { encryption: 'psk2' })
	], []);

	wireless.update(['Mesh']);
	const row = rowFor(wireless.element, 'ap');
	const k = findClass(row, 'ustp-wireless-toggle-k').children[0];
	const v = findClass(row, 'ustp-wireless-toggle-v').children[0];
	const r = findClass(row, 'ustp-wireless-toggle-r').children[0];
	k.checked = true;
	v.checked = true;
	r.checked = true;
	assert.equal(k.disabled, false);
	assert.equal(v.disabled, false);
	assert.equal(r.disabled, true);
	assert.deepEqual(wireless.changes(['Mesh']), [
		{ sid: 'ap', values: { ieee80211k: '1', bss_transition: '1' } }
	]);
});

async function settingsFixture() {
	const state = { access: true, valid: true, pending: {}, saved: false };
	const rpc = {
		declare: () => async (scope, config, action) =>
			scope === 'uci' && config === 'wireless' && action === 'write' && state.access
	};
	const uci = {
		load: async () => {},
		set: (config, sid, key, value) => { state.pending[`${config}.${sid}.${key}`] = value; }
	};
	const settings = new Function('view', 'rpc', 'uci', 'api', '_', settingsSource)(
		{ extend: methods => methods }, rpc, uci, { ensureCss() {}, getSsidNodes: async () => [] }, text => text
	);
	await settings.load();
	settings.wirelessControls = {
		changes: () => [{ sid: 'mesh', values: { ieee80211k: '1' } }]
	};
	settings.m1 = {
		async save(afterParse) {
			if (!state.valid) throw new Error('invalid form');
			await afterParse?.();
			state.saved = true;
		}
	};
	settings.m2 = { save: async () => {} };
	return { settings, state };
}

test('does not stage wireless changes if access was revoked after loading', async () => {
	const { settings, state } = await settingsFixture();
	assert.equal(settings.wirelessWritable, true);
	state.access = false;
	await assert.rejects(settings.handleSave(), /wireless/);
	assert.equal(settings.wirelessWritable, false);
	assert.deepEqual(state.pending, {});
	assert.equal(state.saved, false);
});

test('stages wireless changes only after the core form passes validation', async () => {
	const { settings, state } = await settingsFixture();
	state.valid = false;
	await assert.rejects(settings.handleSave(), /invalid form/);
	assert.deepEqual(state.pending, {});
	state.valid = true;
	await settings.handleSave();
	assert.deepEqual(state.pending, { 'wireless.mesh.ieee80211k': '1' });
	assert.equal(state.saved, true);
});
