'use strict';
'require baseclass';
'require uci';

var FEATURES = [
	{ key: 'k', option: 'ieee80211k', label: '802.11k 邻居报告' },
	{ key: 'v', option: 'bss_transition', label: '802.11v BSS 转换' },
	{ key: 'r', option: 'ieee80211r', label: '802.11r 快速漫游' }
];

function makeElement(tag, className, text) {
	var element = document.createElement(tag);
	if (className) element.className = className;
	if (text !== undefined) element.textContent = text;
	return element;
}

function sidOf(section) {
	return section['.name'] || section.name || null;
}

function isPsk2(encryption) {
	return typeof encryption == 'string' && encryption.split('+')[0] == 'psk2';
}

function validDomain(value) {
	return /^[0-9a-fA-F]{4}$/.test(value);
}

function managedSsids(ssidArray) {
	if (!Array.isArray(ssidArray))
		throw new TypeError('SSID targets must be an array of exact SSID strings');

	var ssids = new Set();
	ssidArray.forEach(function(ssid) {
		if (typeof ssid != 'string')
			throw new TypeError('SSID targets must contain only strings');
		if (ssid.length)
			ssids.add(ssid);
	});
	return ssids;
}

function enabledAccessPoints() {
	var devices = Object.create(null);

	uci.sections('wireless', 'wifi-device').forEach(function(device) {
		var sid = sidOf(device);
		if (sid) devices[sid] = device;
	});

	return uci.sections('wireless', 'wifi-iface').filter(function(iface) {
		var sid = sidOf(iface);
		var device = devices[iface.device];
		return sid && iface.mode == 'ap' && iface.disabled != '1' &&
			typeof iface.ssid == 'string' && iface.ssid.length > 0 &&
			device && device.disabled != '1';
	}).map(function(iface) {
		return { iface: iface, device: devices[iface.device] };
	});
}

function bandForDevice(device) {
	if (!device) return '';
	if (device.band == '2g') return '2.4G';
	if (device.band == '5g') return '5G';
	if (device.band == '6g') return '6G';
	return '';
}

function ssidChoices(remoteNodes, savedSsids, includeLocal) {
	var choices = [];

	function add(ssid, band) {
		if (typeof ssid != 'string' || !ssid.length) return;

		var choice = choices.find(function(item) {
			return item.value === ssid;
		});

		if (!choice) {
			choice = { value: ssid, bands: [] };
			choices.push(choice);
		}

		if (typeof band == 'string' && band.length && choice.bands.indexOf(band) == -1)
			choice.bands.push(band);
	}

	if (includeLocal !== false)
		enabledAccessPoints().forEach(function(accessPoint) {
			add(accessPoint.iface.ssid, bandForDevice(accessPoint.device));
		});

	if (Array.isArray(remoteNodes))
		remoteNodes.forEach(function(node) {
			if (node) add(node.ssid, node.band);
		});

	if (Array.isArray(savedSsids))
		savedSsids.forEach(function(ssid) {
			add(ssid, '');
		});

	return choices.map(function(choice) {
		return {
			value: choice.value,
			label: choice.bands.length
				? choice.value + ' (' + choice.bands.join(', ') + ')'
				: choice.value
		};
	});
}

return baseclass.extend({
	ssidChoices: ssidChoices,
	create: function() {
		/* LuCI getFeatures does not report 11k/11v as hostapd subfeatures.
		 * Do not treat an unknown subfeature as an unsupported capability. */
		var support = {
			k: true,
			v: true,
			r: L.hasSystemFeature('hostapd', '11r') === true
		};
		var controls = Object.create(null);

		var root = makeElement('div', 'ustp-wireless');
		root.appendChild(makeElement('p', 'ustp-wireless-warning',
			'应用后无线配置可能重载，客户端会短暂断开并重新连接。多 AP 漫游时，请在所有 AP 上使用相同 SSID、加密方式和 Mobility Domain。'));
		root.appendChild(makeElement('p', 'ustp-wireless-note',
			'选择要启用或关闭的功能。802.11r 快捷设置仅支持 WPA2-PSK；其他加密方式需单独确认 hostapd 的快速漫游支持。'));

		var list = makeElement('div', 'ustp-wireless-list');
		root.appendChild(list);

		function currentTargets(ssidArray) {
			var ssids = managedSsids(ssidArray);
			return enabledAccessPoints().filter(function(accessPoint) {
				return ssids.has(accessPoint.iface.ssid);
			}).map(function(accessPoint) {
				return accessPoint.iface;
			});
		}

		function update(ssidArray) {
			var targets = currentTargets(ssidArray);
			var nextControls = Object.create(null);
			var rows = [];

			targets.forEach(function(iface) {
				var sid = sidOf(iface);
				var previous = controls[sid];
				var row = makeElement('div', 'ustp-wireless-row');
				row.setAttribute('data-sid', sid);
				row.appendChild(makeElement('strong', 'ustp-wireless-iface',
					iface.ssid + ' · ' + sid + ' (' + iface.device + ')'));

				var toggles = {};
				FEATURES.forEach(function(item) {
					var current = uci.get('wireless', sid, item.option);
					var enabled = previous
						? previous.toggles[item.key].checked
						: current == '1';
					var label = makeElement('label', 'ustp-wireless-toggle ustp-wireless-toggle-' + item.key);
					var input = makeElement('input', 'ustp-wireless-checkbox');
					input.type = 'checkbox';
					input.checked = enabled;
					input.disabled = !support[item.key] || (item.key == 'r' && !isPsk2(iface.encryption));
					label.appendChild(input);
					label.appendChild(makeElement('span', null, item.label));
					row.appendChild(label);
					toggles[item.key] = input;
				});

				var domainLabel = makeElement('label', 'ustp-wireless-domain-label',
					'802.11r Mobility Domain（4 位十六进制）');
				var domain = makeElement('input', 'ustp-wireless-domain');
				domain.type = 'text';
				domain.maxLength = 4;
				domain.autocomplete = 'off';
				domain.value = previous
					? previous.domain.value
					: uci.get('wireless', sid, 'mobility_domain') || '';
				domainLabel.appendChild(domain);
				row.appendChild(domainLabel);

				var notes = [];
				FEATURES.forEach(function(item) {
					if (!support[item.key])
						notes.push(item.label + '：当前 hostapd 不支持');
					else if (item.key == 'r' && !isPsk2(iface.encryption))
						notes.push(item.label + '：快捷设置仅支持 WPA2-PSK');
				});
				if (notes.length)
					row.appendChild(makeElement('p', 'ustp-wireless-limitation', notes.join('；')));

				nextControls[sid] = { toggles: toggles, domain: domain };
				rows.push(row);
			});

			if (!rows.length)
				rows.push(makeElement('p', 'ustp-wireless-empty', '没有匹配的已启用 AP 接口。请检查 SSID、接口模式和无线设备状态。'));

			controls = nextControls;
			list.replaceChildren.apply(list, rows);
			return root;
		}

		function changes(ssidArray) {
			var targets = currentTargets(ssidArray);
			var result = [];

			targets.forEach(function(iface) {
				var sid = sidOf(iface);
				var selected = controls[sid];
				if (!selected) return;

				var values = {};
				var wasRoamingEnabled = uci.get('wireless', sid, 'ieee80211r') == '1';
				var enableRoaming = false;

				FEATURES.forEach(function(item) {
					if (!support[item.key] || (item.key == 'r' && !isPsk2(iface.encryption)))
						return;

					var current = uci.get('wireless', sid, item.option);
					var wanted = selected.toggles[item.key].checked ? '1' : '0';
					if (current != wanted && (current != null || wanted == '1'))
						values[item.option] = wanted;

					if (item.key == 'r' && wanted == '1')
						enableRoaming = true;
				});

				if (enableRoaming) {
					var domain = selected.domain.value;
					if (!validDomain(domain))
						throw new Error('802.11r Mobility Domain must be exactly four hexadecimal digits');

					domain = domain.toLowerCase();
					if (uci.get('wireless', sid, 'mobility_domain') != domain)
						values.mobility_domain = domain;

					if (!wasRoamingEnabled) {
						if (uci.get('wireless', sid, 'ft_over_ds') == null)
							values.ft_over_ds = '0';
						if (uci.get('wireless', sid, 'ft_psk_generate_local') == null)
							values.ft_psk_generate_local = '1';
						if (uci.get('wireless', sid, 'reassociation_deadline') == null)
							values.reassociation_deadline = '20000';
					}
				}

				if (Object.keys(values).length)
					result.push({ sid: sid, values: values });
			});

			return result;
		}

		return { element: root, update: update, changes: changes };
	}
});
