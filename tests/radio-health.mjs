import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../htdocs/luci-static/resources/usteer_plus/radio_health.js', import.meta.url), 'utf8');
const health = new Function('baseclass', source)({ extend: module => module });

const radio = (name, channel, htmode, txpower, isLocal = false) => ({
	displayName: name,
	hostId: name,
	ifname: `hostapd.${name}`,
	band: '5GHz',
	channel,
	htmode,
	txpower: txpower == null ? '' : `${txpower} dBm`,
	isLocal
});

const local = radio('local', 44, 'EHT160', 22, true);
const remote = radio('remote', 36, 'HE160', 18);

const fourDbOverlap = health.diagnoseRadios([local, remote], false);
assert.equal(fourDbOverlap.overlaps.length, 1);
assert.equal(fourDbOverlap.overlaps[0].center, 50);
assert.deepEqual(fourDbOverlap.overlaps[0].widths, [160, 160]);
assert.equal(fourDbOverlap.powerRange, 4);

const nonoverlap = health.diagnoseRadios([
	local,
	radio('remote', 149, 'HE80', 18)
], false);
assert.equal(nonoverlap.overlaps.length, 0);

const missingRemoteMetadata = health.diagnoseRadios([
	local,
	radio('remote', 36, '', null)
], false);
assert.equal(missingRemoteMetadata.overlaps.length, 0);
assert.equal(missingRemoteMetadata.powerRange, null);

const eightyPlusEighty = health.diagnoseRadios([
	local,
	radio('remote', 36, 'HE80+80', 18)
], false);
assert.equal(eightyPlusEighty.overlaps.length, 0);

const localMode = health.diagnoseRadios([local, remote], true);
assert.equal(localMode.fiveGhzRadios.length, 1);
assert.equal(localMode.overlaps.length, 0);
assert.equal(localMode.powerRange, null);
