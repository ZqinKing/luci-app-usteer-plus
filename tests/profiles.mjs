import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(new URL('../htdocs/luci-static/resources/usteer_plus/profiles.js', import.meta.url), 'utf8');
const profiles = new Function('baseclass', '_', source)({ extend: x => x }, s => s);
const live = {
	signal_diff_threshold: 8, roam_scan_snr: -65, roam_trigger_snr: -70,
	roam_scan_timeout: 0, roam_kick_delay: 5000, min_snr: -80, min_snr_kick_delay: 5000,
	network: 'lan', debug_level: 0, seen_policy_timeout: 12345, ssid_list: ['Mesh']
};
assert.equal(profiles.match(live).id, 'aggressive');
assert.equal(profiles.match({ ...live, min_snr: 0, roam_kick_delay: 10000 }).id, 'balanced');
for (const preset of profiles.presets) {
	const draft = { ...live, ...preset.values };
	assert.equal(profiles.match(draft).id, preset.id);
	assert.deepEqual([draft.network, draft.debug_level, draft.seen_policy_timeout, draft.ssid_list],
		['lan', 0, 12345, ['Mesh']]);
	for (const key of profiles.fields) {
		assert.equal(profiles.match({ ...draft, [key]: '' }).id, 'custom');
		assert.equal(profiles.match({ ...draft, [key]: Number(draft[key]) + 1 }).id, 'custom');
	}
}
