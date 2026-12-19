'use strict';
'require baseclass';

/* The same seven fields drive the editor and the running-policy display. */
var fields = [
	'signal_diff_threshold', 'roam_scan_snr', 'roam_trigger_snr',
	'roam_scan_timeout', 'roam_kick_delay', 'min_snr', 'min_snr_kick_delay'
];

function profile(id, label, hint, values) {
	var settings = {};
	fields.forEach(function(key, i) { settings[key] = String(values[i]); });
	return { id: id, label: label, hint: hint, values: settings };
}

var presets = [
	profile('gentle', _('温和防掉线'), _('侧重连接稳定，扫描耗尽后等待 30 秒再试。'),
		[10, -68, -75, 30000, 10000, 0, 5000]),
	profile('balanced', _('均衡家用'), _('适合日常双 AP 覆盖，不启用低信号硬踢。'),
		[8, -65, -70, 0, 10000, 0, 5000]),
	profile('aggressive', _('积极防粘连'), _('仅适合覆盖充分的环境。低于 −80 dBm 可能断连且无法回连。'),
		[8, -65, -70, 0, 5000, -80, 5000]),
	profile('large_home', _('大户型 / 穿墙'), _('放宽弱信号门槛，低于 −84 dBm 仍有断连风险。'),
		[10, -70, -78, 0, 10000, -84, 8000])
];

return baseclass.extend({
	fields: fields,
	presets: presets,
	match: function(values) {
		return presets.find(function(preset) {
			return fields.every(function(key) {
				return String(values[key]) === preset.values[key];
			});
		}) || { id: 'custom', label: _('自定义') };
	}
});
