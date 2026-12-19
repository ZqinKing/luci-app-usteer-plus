'use strict';
'require baseclass';

function channelCenter(channel, width) {
	var groups = {
		40: [[36, 40], [44, 48], [52, 56], [60, 64], [100, 104], [108, 112],
			[116, 120], [124, 128], [132, 136], [140, 144], [149, 153], [157, 161], [165, 169], [173, 177]],
		80: [[36, 48], [52, 64], [100, 112], [116, 128], [132, 144], [149, 161], [165, 177]],
		160: [[36, 64], [100, 128], [149, 177]]
	};
	var group = (groups[width] || []).find(function(range) {
		return channel >= range[0] && channel <= range[1] && (channel - range[0]) % 4 === 0;
	});
	return group ? (group[0] + group[1]) / 2 : null;
}

function diagnoseRadios(nodes, localMode) {
	var radios = nodes.filter(function(node) {
		return node.band === '5GHz' && (!localMode || node.isLocal);
	}).map(function(node) {
		var htmode = String(node.htmode || '');
		var widthMatch = /80\+80/i.test(htmode) ? null :
			(htmode.match(/(?:EHT|HE|VHT|HT)(20|40|80|160)(?:\+|\/|$)/i) ||
				htmode.match(/(?:^|[^0-9])(20|40|80|160)$/));
		var width = widthMatch ? Number(widthMatch[1]) : null;
		var center = width && channelCenter(node.channel, width);
		var powerMatch = String(node.txpower || '').match(/-?\d+(?:\.\d+)?/);
		return {
			node: node,
			width: width,
			center: center,
			power: powerMatch ? Number(powerMatch[0]) : null
		};
	});

	var overlaps = [];
	for (var i = 0; i < radios.length; i++) {
		for (var j = i + 1; j < radios.length; j++) {
			var a = radios[i], b = radios[j];
			if (!a.width || !b.width || !a.center || !b.center) continue;
			if (Math.abs(a.center - b.center) * 5 < (a.width + b.width) / 2) {
				overlaps.push({ a: a.node, b: b.node, center: a.center, widths: [a.width, b.width] });
			}
		}
	}

	var knownPowers = radios.filter(function(radio) { return radio.power !== null; });
	var powerRange = knownPowers.length >= 2
		? Math.max.apply(null, knownPowers.map(function(radio) { return radio.power; })) -
			Math.min.apply(null, knownPowers.map(function(radio) { return radio.power; }))
		: null;

	return {
		fiveGhzRadios: radios,
		overlaps: overlaps,
		powerRange: powerRange,
		localMode: localMode
	};
}

return baseclass.extend({
	diagnoseRadios: diagnoseRadios
});
