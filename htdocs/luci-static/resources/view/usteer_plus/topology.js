'use strict';
'require view';
'require poll';
'require dom';
'require usteer_plus.api as api';

function svgEl(tag, attrs) {
	var el = document.createElementNS('http://www.w3.org/2000/svg', tag);
	if (attrs) {
		Object.keys(attrs).forEach(function(k) {
			el.setAttribute(k, String(attrs[k]));
		});
	}
	return el;
}

function makeIconSvg(kind) {
	var svg = svgEl('svg', { viewBox: '0 0 24 24', width: '18', height: '18', fill: 'none', stroke: 'currentColor', 'stroke-width': '1.8', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
	if (kind === 'router') {
		svg.appendChild(svgEl('rect', { x: '3', y: '13', width: '18', height: '7', rx: '2' }));
		svg.appendChild(svgEl('circle', { cx: '7.5', cy: '16.5', r: '0.8', fill: 'currentColor' }));
		svg.appendChild(svgEl('circle', { cx: '11', cy: '16.5', r: '0.8', fill: 'currentColor' }));
		svg.appendChild(svgEl('path', { d: 'M8 13V9M16 13V9M5.5 6.5a9.2 9.2 0 0 1 13 0M8.5 9a5 5 0 0 1 7 0' }));
	} else if (kind === 'tablet') {
		svg.appendChild(svgEl('rect', { x: '4', y: '3', width: '16', height: '18', rx: '2' }));
		svg.appendChild(svgEl('circle', { cx: '12', cy: '18', r: '0.7', fill: 'currentColor' }));
	} else if (kind === 'tv') {
		svg.appendChild(svgEl('rect', { x: '2', y: '5', width: '20', height: '12', rx: '2' }));
		svg.appendChild(svgEl('path', { d: 'M8 20h8M12 17v3' }));
	} else if (kind === 'laptop') {
		svg.appendChild(svgEl('rect', { x: '4', y: '5', width: '16', height: '11', rx: '1.5' }));
		svg.appendChild(svgEl('path', { d: 'M2 19h20' }));
	} else if (kind === 'phone') {
		svg.appendChild(svgEl('rect', { x: '7', y: '2.5', width: '10', height: '19', rx: '2' }));
		svg.appendChild(svgEl('circle', { cx: '12', cy: '18.5', r: '0.7', fill: 'currentColor' }));
	} else {
		svg.appendChild(svgEl('circle', { cx: '12', cy: '12', r: '4' }));
		svg.appendChild(svgEl('path', { d: 'M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2' }));
	}
	return svg;
}

function thresholdLabel(value) {
	return value ? value + (value < 0 ? ' dBm' : ' dB SNR') : _('关闭');
}

function statusBadge(status) {
	if (status === 'steering') {
		return E('span', { 'class': 'ustp-pill ustp-pill-warn' }, _('满足切换条件'));
	}
	if (status === 'watching') {
		return E('span', { 'class': 'ustp-pill ustp-pill-cyan' }, _('接近阈值'));
	}
	if (status === 'stable') {
		return E('span', { 'class': 'ustp-pill ustp-pill-ok' }, _('稳定'));
	}
	return E('span', { 'class': 'ustp-pill' }, _('未关联'));
}

function themeColors(root) {
	var style = root && getComputedStyle(root);
	function value(name, fallback) {
		return style ? (style.getPropertyValue(name).trim() || fallback) : fallback;
	}
	return {
		accent: value('--ustp-accent', '#4b6600'),
		green: value('--ustp-green', '#0b7f6c'),
		amber: value('--ustp-amber', '#875000'),
		red: value('--ustp-red', '#b02525'),
		muted: value('--ustp-muted', '#5f666f')
	};
}

function signalColor(grade, colors) {
	if (grade === 'good') return colors.green;
	if (grade === 'warn') return colors.amber;
	if (grade === 'bad') return colors.red;
	return colors.muted;
}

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

	var pairs = [];
	for (var i = 0; i < radios.length; i++) {
		for (var j = i + 1; j < radios.length; j++) {
			var a = radios[i], b = radios[j];
			if (!a.width || !b.width || !a.center || !b.center) continue;
			if (Math.abs(a.center - b.center) * 5 < (a.width + b.width) / 2) {
				pairs.push({ a: a.node, b: b.node, center: a.center, widths: [a.width, b.width] });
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
		overlaps: pairs,
		powerRange: powerRange,
		localMode: localMode
	};
}

function drawBadgeLabel(svg, x, y, text, isSteer) {
	var padX = 8;
	var approxW = Math.max(48, text.length * 9.5 + padX * 2);
	var h = 19;
	var g = svgEl('g');
	g.appendChild(svgEl('rect', {
		x: (x - approxW / 2).toFixed(1),
		y: (y - h / 2).toFixed(1),
		width: approxW.toFixed(1),
		height: h,
		rx: 9.5,
		'class': 'ustp-svg-label-bg' + (isSteer ? ' is-steer' : '')
	}));
	var t = svgEl('text', {
		x: x.toFixed(1),
		y: (y + 3.5).toFixed(1),
		'text-anchor': 'middle',
		'class': 'ustp-svg-label-text' + (isSteer ? ' is-steer' : '')
	});
	t.textContent = text;
	g.appendChild(t);
	svg.appendChild(g);
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	filterMode: 'connected',
	lastData: null,
	resizeObserver: null,
	rafId: null,
	refs: {},
	themeDisposer: null,
	themeListener: null,
	themeRoot: null,

	bindTheme: function(root) {
		var self = this;
		if (this.themeDisposer) this.themeDisposer();
		if (this.themeListener && this.themeRoot) this.themeRoot.removeEventListener('ustp-themechange', this.themeListener);
		this.themeListener = function() {
			self.scheduleDraw();
		};
		root.addEventListener('ustp-themechange', this.themeListener);
		this.themeRoot = root;
		this.themeDisposer = api.observeTheme(root);
	},

	load: function() {
		api.ensureCss();
		return api.getStatus();
	},

	scheduleDraw: function() {
		var self = this;
		if (this.rafId) cancelAnimationFrame(this.rafId);
		this.rafId = requestAnimationFrame(function() {
			self.rafId = null;
			self.drawLines();
		});
	},

	drawLines: function() {
		var canvas = this.refs.canvas;
		var svg = this.refs.svg;
		var data = this.lastData;
		if (!canvas || !svg || !data) return;
		if (!document.body.contains(canvas)) {
			if (this.resizeObserver) this.resizeObserver.disconnect();
			return;
		}

		var cRect = canvas.getBoundingClientRect();
		if (cRect.width < 10 || cRect.height < 10) return;
		var colors = themeColors(this.refs.root);

		svg.setAttribute('viewBox', '0 0 ' + cRect.width + ' ' + cRect.height);
		while (svg.firstChild) svg.removeChild(svg.firstChild);

		/* 窄屏跳过复杂交叉连线，避免文字遮挡 */
		if (cRect.width < 680) return;

		var defs = svgEl('defs');
		var marker = svgEl('marker', {
			id: 'ustp-arrow-amber',
			viewBox: '0 0 10 10',
			refX: '8.5',
			refY: '5',
			markerWidth: '6.5',
			markerHeight: '6.5',
			orient: 'auto-start-reverse'
		});
		marker.appendChild(svgEl('path', { d: 'M 0 1 L 9 5 L 0 9 z', fill: colors.amber }));
		defs.appendChild(marker);
		svg.appendChild(defs);

		function anchor(el, side) {
			var r = el.getBoundingClientRect();
			var x = r.left - cRect.left + r.width / 2;
			var y = r.top - cRect.top + r.height / 2;
			if (side === 'top') y = r.top - cRect.top;
			if (side === 'bottom') y = r.bottom - cRect.top;
			if (side === 'left') x = r.left - cRect.left;
			if (side === 'right') x = r.right - cRect.left;
			return { x: x, y: y };
		}

		/* 1. 主路由 -> 各 AP 连线 */
		var gwEl = this.refs.gwEl;
		var apEls = this.refs.apEls || {};
		if (gwEl) {
			var gp = anchor(gwEl, 'bottom');
			data.hosts.forEach(function(h) {
				var apEl = apEls[h.hostId];
				if (!apEl) return;
				var apTop = anchor(apEl, 'top');
				var midY = gp.y + (apTop.y - gp.y) * 0.52;
				var d = 'M ' + gp.x + ' ' + gp.y +
					' C ' + gp.x + ' ' + midY + ', ' + apTop.x + ' ' + midY + ', ' + apTop.x + ' ' + apTop.y;
				svg.appendChild(svgEl('path', {
					d: d,
					fill: 'none',
					stroke: colors.accent,
					'stroke-width': '2',
					'stroke-opacity': '0.78'
				}));
				svg.appendChild(svgEl('circle', { cx: apTop.x, cy: apTop.y, r: '3.2', fill: colors.accent }));
			});
			svg.appendChild(svgEl('circle', { cx: gp.x, cy: gp.y, r: '3.2', fill: colors.accent }));
		}

		/* 2. 相邻 AP 间水平有线回程标识线 */
		for (var i = 0; i < data.hosts.length - 1; i++) {
			var aEl = apEls[data.hosts[i].hostId];
			var bEl = apEls[data.hosts[i + 1].hostId];
			if (!aEl || !bEl) continue;
			var rA = aEl.getBoundingClientRect();
			var rB = bEl.getBoundingClientRect();
			if (Math.abs(rA.top - rB.top) < 60 && rB.left > rA.right + 20) {
				var p1 = anchor(aEl, 'right');
				var p2 = anchor(bEl, 'left');
				svg.appendChild(svgEl('line', {
					x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y,
					stroke: colors.accent,
					'stroke-width': '1.6',
					'stroke-opacity': '0.55'
				}));
				svg.appendChild(svgEl('circle', { cx: p1.x, cy: p1.y, r: '2.8', fill: colors.accent }));
				svg.appendChild(svgEl('circle', { cx: p2.x, cy: p2.y, r: '2.8', fill: colors.accent }));
				drawBadgeLabel(svg, (p1.x + p2.x) / 2, (p1.y + p2.y) / 2 - 14, data.uiCfg.backhaul_label || '有线回程', false);
			}
		}

		/* 3. AP -> 终端信号连线 */
		var clientEls = this.refs.clientEls || {};
		data.hosts.forEach(function(h) {
			var apEl = apEls[h.hostId];
			if (!apEl) return;
			var apBot = anchor(apEl, 'bottom');
			h.clients.forEach(function(c) {
				var cEl = clientEls[c.mac];
				if (!cEl) return;
				var cTop = anchor(cEl, 'top');
				var grade = api.signalGrade(c.currentSignal, data.config);
				var color = signalColor(grade, colors);
				var midY = apBot.y + (cTop.y - apBot.y) * 0.55;
				var d = 'M ' + apBot.x + ' ' + apBot.y +
					' C ' + apBot.x + ' ' + midY + ', ' + cTop.x + ' ' + midY + ', ' + cTop.x + ' ' + cTop.y;
				svg.appendChild(svgEl('path', {
					d: d,
					fill: 'none',
					stroke: color,
					'stroke-width': '2',
					'stroke-opacity': '0.88'
				}));
				svg.appendChild(svgEl('circle', { cx: cTop.x, cy: cTop.y, r: '2.8', fill: color }));
			});
		});

		/* 4. 满足切换条件的虚线漫游引导箭头 */
		var steerIdx = 0;
		data.clients.forEach(function(c) {
			if (c.roamStatus !== 'steering' || !c.bestOther) return;
			var cEl = clientEls[c.mac];
			var tEl = apEls[c.bestOther.hostId];
			if (!cEl || !tEl) return;
			var from = anchor(cEl, 'top');
			var to = anchor(tEl, 'bottom');
			var cpX = (from.x + to.x) / 2;
			var lift = Math.min(72, 26 + steerIdx * 18);
			var cpY = Math.min(from.y, to.y) + Math.abs(from.y - to.y) * 0.35 - lift;
			var d = 'M ' + from.x + ' ' + (from.y - 2) +
				' Q ' + cpX + ' ' + cpY + ' ' + to.x + ' ' + (to.y + 4);
			svg.appendChild(svgEl('path', {
				d: d,
				fill: 'none',
				stroke: colors.amber,
				'stroke-width': '2.1',
				'stroke-dasharray': '6 6',
				'marker-end': 'url(#ustp-arrow-amber)',
				'class': 'ustp-steer-line'
			}));
			var lx = 0.25 * from.x + 0.5 * cpX + 0.25 * to.x;
			var ly = 0.25 * from.y + 0.5 * cpY + 0.25 * to.y;
			drawBadgeLabel(svg, lx, ly - 10, '建议漫游 +' + c.diff + ' dB', true);
			steerIdx++;
		});
	},

	buildTopologyContent: function(data) {
		var self = this;
		this.refs.apEls = {};
		this.refs.clientEls = {};

		var syncPill = data.synced
			? E('span', { 'class': 'ustp-pill ustp-pill-ok' }, [ E('span', { 'class': 'ustp-dot' }), _('同步正常') + ' (' + data.hosts.length + ' AP)' ])
			: E('span', { 'class': 'ustp-pill ustp-pill-err' }, [ E('span', { 'class': 'ustp-dot' }), _('未检测到 usteer 节点') ]);

		var refreshBtn = E('button', {
			'class': 'ustp-btn',
			'type': 'button',
			'click': function() {
				refreshBtn.disabled = true;
				refreshBtn.textContent = _('刷新中…');
				api.getStatus().then(function(next) {
					self.updateView(next);
				}).finally(function() {
					refreshBtn.disabled = false;
					refreshBtn.textContent = _('立即刷新');
				});
			}
		}, _('立即刷新'));

		var topbar = E('div', { 'class': 'ustp-topbar' }, [
			E('div', { 'class': 'ustp-title-wrap' }, [
				E('h2', { 'class': 'ustp-title' }, _('Usteer 拓扑')),
				E('span', { 'class': 'ustp-subtitle' }, _('更新于 ') + data.updatedAt.toLocaleTimeString())
			]),
			E('div', { 'class': 'ustp-status-group' }, [
				syncPill,
				E('span', { 'class': 'ustp-pill ustp-pill-cyan' }, _('自动刷新 ') + data.uiCfg.refresh_interval + 's'),
				refreshBtn
			])
		]);

		var cfg = data.config;
		var connectedCount = data.clients.filter(function(c) { return c.connected; }).length;
		var steeringCount = data.clients.filter(function(c) { return c.roamStatus === 'steering'; }).length;

		var policyBar = E('div', { 'class': 'ustp-policy-bar' }, [
			E('span', { 'class': 'ustp-policy-chip' }, [
				_('快捷方案: '), E('strong', {}, cfg.profile.label)
			]),
			E('span', { 'class': 'ustp-policy-chip' }, [ 'roam_scan: ', E('strong', {}, thresholdLabel(cfg.roam_scan_snr)) ]),
			E('span', { 'class': 'ustp-policy-chip' }, [ 'roam_trigger: ', E('strong', {}, thresholdLabel(cfg.roam_trigger_snr)) ]),
			E('span', { 'class': 'ustp-policy-chip' }, [ 'signal_diff: ', E('strong', {}, cfg.signal_diff_threshold + ' dB') ]),
			E('span', { 'class': 'ustp-policy-chip' }, [ 'kick_delay: ', E('strong', {}, cfg.roam_kick_delay === null ? '-' : (cfg.roam_kick_delay / 1000) + 's') ]),
			E('span', { 'class': 'ustp-policy-chip' }, [
				_('扫描冷却: '), E('strong', {}, cfg.roam_scan_timeout ? (cfg.roam_scan_timeout / 1000) + 's' : _('关闭'))
			]),
			E('span', { 'class': 'ustp-policy-chip' }, [
				_('最低维持信号: '), E('strong', {}, thresholdLabel(cfg.min_snr))
			]),
			E('span', { 'class': 'ustp-policy-chip' }, [ _('模式: '), E('strong', {}, cfg.local_mode ? _('单机频段引导') : _('跨 AP 协同')) ]),
			E('span', { 'class': 'ustp-policy-chip' }, [ _('已关联终端: '), E('strong', {}, String(connectedCount)) ]),
			steeringCount > 0 ? E('span', { 'class': 'ustp-policy-chip' }, [ _('建议漫游: '), E('strong', { 'class': 'ustp-text-warn' }, String(steeringCount)) ]) : ''
		]);
		var diagnosis = diagnoseRadios(data.nodes, cfg.local_mode);
		var diagnosisItems = [];
		if (cfg.local_mode) {
			diagnosisItems.push(E('li', { 'class': 'ustp-health-note' },
				_('当前为本地模式，不使用远端 AP 数据判定覆盖或频谱重叠。')));
		} else if (diagnosis.overlaps.length) {
			diagnosis.overlaps.forEach(function(pair) {
				diagnosisItems.push(E('li', { 'class': 'ustp-health-warning' },
					_('5 GHz 频宽重叠：') + pair.a.displayName + ' CH.' + pair.a.channel + ' / ' +
					pair.b.displayName + ' CH.' + pair.b.channel + ' (' + pair.widths.join('/') +
					' MHz)，中心 CH.' + pair.center + '。'));
			});
		} else if (diagnosis.fiveGhzRadios.length >= 2 &&
			diagnosis.fiveGhzRadios.every(function(radio) { return radio.center !== null; })) {
			diagnosisItems.push(E('li', { 'class': 'ustp-health-ok' }, _('已知 5 GHz 频段间未发现频宽重叠。')));
		} else {
			diagnosisItems.push(E('li', { 'class': 'ustp-health-note' },
				_('5 GHz 重叠：信息不足（远端频宽或信道未知），不作健康/异常推断。')));
		}
		diagnosisItems.push(E('li', {
			'class': cfg.min_snr ? 'ustp-health-warning' : 'ustp-health-note'
		}, cfg.min_snr
			? _('最低维持信号门槛 ') + thresholdLabel(cfg.min_snr) +
				_(' 会触发硬断开；若没有更优 AP，终端可能掉线且无法回连。延迟 ') +
				(cfg.min_snr_kick_delay / 1000) + 's。'
			: _('最低维持信号硬踢已关闭（min_snr = 0）。')));
		diagnosisItems.push(E('li', { 'class': 'ustp-health-note' },
			_('扫描超时是扫描冷却计时，不等同于保证踢除；漫游行为取决于候选 AP 与 usteer 状态机。')));
		diagnosisItems.push(E('li', { 'class': 'ustp-health-note' },
			_('频宽重叠按 5 GHz 主信道与标注频宽估算；不等同于实测射频干扰。')));
		diagnosisItems.push(E('li', {
			'class': diagnosis.powerRange !== null && diagnosis.powerRange >= 5
				? 'ustp-health-warning' : 'ustp-health-note'
		}, diagnosis.powerRange === null
			? _('发射功率差：信息不足，至少需要两个节点的功率数据。')
			: _('已知节点发射功率差：') + diagnosis.powerRange + ' dB' +
				(diagnosis.fiveGhzRadios.some(function(radio) {
					return radio.node.txpowerSource === 'manual';
				}) ? _('（含手动标注值）') : '')));
		var healthPanel = E('section', { 'class': 'ustp-health-panel', 'aria-label': _('只读无线体检') }, [
			E('h3', { 'class': 'ustp-panel-title' }, _('只读无线体检')),
			E('ul', { 'class': 'ustp-health-list' }, diagnosisItems)
		]);

		var gwText = data.uiCfg.gateway_label || '主路由';
		var gwSub = data.gateway.ip ? ('IP: ' + data.gateway.ip + (data.gateway.isLocal ? ' (' + _('本机') + ')' : '')) : _('自动探测网关');
		var gwEl = E('div', { 'class': 'ustp-gw-card' }, [
			E('div', { 'class': 'ustp-node-icon' }, makeIconSvg('router')),
			E('div', {}, [
				E('div', { 'class': 'ustp-gw-title' }, gwText),
				E('div', { 'class': 'ustp-gw-sub' }, gwSub)
			])
		]);
		this.refs.gwEl = gwEl;

		var apClusters = data.hosts.map(function(h) {
			var apCard = E('div', { 'class': 'ustp-ap-card' + (h.isLocal ? ' is-local' : '') }, [
				E('div', { 'class': 'ustp-ap-head' }, [
					E('div', { 'class': 'ustp-ap-title-row' }, [
						E('div', { 'class': 'ustp-node-icon' }, makeIconSvg('router')),
						E('div', { 'style': 'min-width:0' }, [
							E('div', { 'class': 'ustp-ap-name' }, h.displayName),
							E('div', { 'class': 'ustp-ap-host' }, (h.isLocal ? _('本机') : h.hostId) + (h.location ? ' · ' + h.location : ''))
						])
					]),
					h.wifi_gen ? E('span', { 'class': 'ustp-gen-badge' }, h.wifi_gen) : ''
				]),
				E('div', { 'class': 'ustp-radio-list' }, h.nodes.map(function(n) {
					var parts = [
						E('strong', {}, n.ssid),
						n.shortBand !== '-' ? n.shortBand : '',
						n.channel ? ('CH.' + n.channel) : '',
						n.htmode || '',
						n.txpower || ''
					].filter(function(p) { return p !== ''; });

					var lineChildren = [];
					parts.forEach(function(p, idx) {
						if (idx > 0) lineChildren.push(' | ');
						lineChildren.push(p);
					});
					return E('div', { 'class': 'ustp-radio-item' }, lineChildren);
				})),
				E('div', { 'class': 'ustp-ap-meta' }, [
					E('span', {}, _('终端: ') + h.totalAssoc + '  |  ' + _('负载: ') + h.maxLoad + '%'),
					E('span', {}, _('漫游 ↗') + h.roamSource + ' ↙' + h.roamTarget)
				])
			]);
			self.refs.apEls[h.hostId] = apCard;

			var clientRow = h.clients.length
				? E('div', { 'class': 'ustp-client-row' }, h.clients.map(function(c) {
					var grade = api.signalGrade(c.currentSignal, data.config);
					var tagEl = '';
					if (c.roamStatus === 'steering') {
						tagEl = E('span', { 'class': 'ustp-client-tag ustp-tag-steering' }, _('建议漫游'));
					} else if (c.roamStatus === 'watching') {
						tagEl = E('span', { 'class': 'ustp-client-tag ustp-tag-watching' }, _('接近阈值'));
					}
					var cCard = E('div', { 'class': 'ustp-client-card grade-' + grade }, [
						tagEl,
						E('div', { 'class': 'ustp-client-icon' }, makeIconSvg(c.deviceType)),
						E('div', { 'class': 'ustp-client-body' }, [
							E('div', { 'class': 'ustp-client-name', 'title': c.mac.toUpperCase() }, c.name),
							E('div', { 'class': 'ustp-client-sub' },
								c.currentShortBand + ' · ' + (c.currentSignal !== null ? (c.currentSignal + ' dBm') : _('无信号'))
							)
						])
					]);
					self.refs.clientEls[c.mac] = cCard;
					return cCard;
				}))
				: E('div', { 'class': 'ustp-empty-clients' }, _('暂无关联终端'));

			return E('div', { 'class': 'ustp-ap-cluster' }, [ apCard, clientRow ]);
		});

		var svgLayer = svgEl('svg', { 'class': 'ustp-svg-layer' });
		this.refs.svg = svgLayer;

		var canvas = E('div', { 'class': 'ustp-canvas' }, [
			svgLayer,
			E('div', { 'class': 'ustp-flow-content' }, [
				E('div', { 'class': 'ustp-tier-gw' }, gwEl),
				data.hosts.length
					? E('div', { 'class': 'ustp-tier-aps' }, apClusters)
					: E('div', { 'class': 'ustp-empty-clients', 'style': 'text-align:center' }, _('暂未从 usteer 读取到 AP 节点，请确认服务已启动且 firewall 放行了局域网 UDP 16720 端口。'))
			])
		]);
		this.refs.canvas = canvas;

		var filtered = data.clients.filter(function(c) {
			if (self.filterMode === 'connected') return c.connected;
			if (self.filterMode === 'steering') return c.roamStatus === 'steering' || c.roamStatus === 'watching';
			return true;
		});

		var filterButtons = E('div', { 'class': 'ustp-toolbar' }, [
			[ 'connected', _('仅已连接') ],
			[ 'steering', _('候选切换') ],
			[ 'all', _('全部可见') ]
		].map(function(item) {
			return E('button', {
				'type': 'button',
				'class': 'ustp-btn' + (self.filterMode === item[0] ? ' ustp-btn-active' : ''),
				'click': function() {
					self.filterMode = item[0];
					self.updateView(self.lastData);
				}
			}, item[1]);
		}));

		var headerCols = [
			E('th', {}, _('设备名称')),
			E('th', {}, _('MAC 地址')),
			E('th', {}, _('当前 AP'))
		];
		data.hosts.forEach(function(h) {
			headerCols.push(E('th', {}, h.displayName + ' ' + _('信号')));
		});
		headerCols.push(E('th', {}, _('信号差值 (Diff)')));
		headerCols.push(E('th', {}, _('漫游状态')));

		var rows = filtered.length ? filtered.map(function(c) {
			var tds = [
				E('td', {}, [
					E('div', { 'style': 'font-weight:500' }, c.name),
					c.ip ? E('div', { 'class': 'ustp-ap-host' }, c.ip) : ''
				]),
				E('td', { 'class': 'ustp-mono' }, c.mac.toUpperCase()),
				E('td', {}, c.connected ? c.currentHostName : E('span', { 'class': 'ustp-text-muted' }, '-'))
			];

			data.hosts.forEach(function(h) {
				var hs = c.hostSignals[h.hostId];
				var sig = hs ? hs.signal : null;
				var g = sig !== null ? api.signalGrade(sig, data.config) : 'none';
				var pct = sig !== null ? api.signalPercent(sig) : 0;
				tds.push(E('td', {}, E('div', { 'class': 'ustp-rssi-cell' }, [
					E('div', { 'class': 'ustp-bar-track' }, [
						E('div', { 'class': 'ustp-bar-fill grade-' + g, 'style': 'width:' + pct + '%' })
					]),
					E('span', { 'class': 'ustp-rssi-val grade-' + g }, sig !== null ? (sig + ' dBm') : '-')
				])));
			});

			var diffText = '-';
			var diffClass = 'ustp-text-muted';
			if (c.diff !== null && c.bestOther) {
				diffText = (c.diff >= 0 ? '+' : '') + c.diff + ' dB' + (c.roamStatus === 'steering' ? ' → ' + c.bestOther.hostName : '');
				if (c.roamStatus === 'steering') diffClass = 'ustp-text-warn ustp-text-strong';
				else if (c.diff > 0) diffClass = 'ustp-text-accent';
			}
			tds.push(E('td', { 'class': diffClass }, diffText));
			tds.push(E('td', {}, statusBadge(c.roamStatus)));

			return E('tr', {}, tds);
		}) : [ E('tr', {}, E('td', { 'colspan': String(headerCols.length), 'class': 'ustp-empty-cell', 'style': 'padding:22px' }, _('当前筛选条件下无终端数据'))) ];

		var panel = E('div', { 'class': 'ustp-panel' }, [
			E('div', { 'class': 'ustp-panel-head' }, [
				E('div', {}, [
					E('h3', { 'class': 'ustp-panel-title' }, _('多 AP 信号对比')),
					E('div', { 'class': 'ustp-panel-desc' }, _('根据 RSSI 与信号差估算，仅适用于负值触发阈值；不代表实际漫游指令。'))
				]),
				filterButtons
			]),
			E('div', { 'class': 'ustp-table-wrap' }, [
				E('table', { 'class': 'ustp-table' }, [
					E('thead', {}, E('tr', {}, headerCols)),
					E('tbody', {}, rows)
				])
			])
		]);

		return [ topbar, policyBar, healthPanel, canvas, panel ];
	},

	updateView: function(data) {
		this.lastData = data;
		var root = this.refs.root;
		if (!root) return;
		dom.content(root, this.buildTopologyContent(data));

		if (this.resizeObserver) this.resizeObserver.disconnect();
		if (typeof ResizeObserver !== 'undefined' && this.refs.canvas) {
			var self = this;
			this.resizeObserver = new ResizeObserver(function() {
				self.scheduleDraw();
			});
			this.resizeObserver.observe(this.refs.canvas);
		}
		this.scheduleDraw();
	},

	render: function(data) {
		var self = this;
		var root = E('div', { 'class': 'ustp-root' });
		this.refs.root = root;
		this.lastData = data;
		this.filterMode = data.uiCfg.show_unconnected ? 'all' : 'connected';
		this.bindTheme(root);

		dom.content(root, this.buildTopologyContent(data));

		setTimeout(function() {
			if (typeof ResizeObserver !== 'undefined' && self.refs.canvas) {
				self.resizeObserver = new ResizeObserver(function() {
					self.scheduleDraw();
				});
				self.resizeObserver.observe(self.refs.canvas);
			}
			self.scheduleDraw();
		}, 40);

		poll.add(function() {
			if (document.hidden) return Promise.resolve();
			return api.getStatus().then(function(next) {
				self.updateView(next);
			});
		}, data.uiCfg.refresh_interval || 3);

		return root;
	},

	remove: function() {
		if (this.themeDisposer) this.themeDisposer();
		if (this.themeListener && this.themeRoot) this.themeRoot.removeEventListener('ustp-themechange', this.themeListener);
		if (this.resizeObserver) this.resizeObserver.disconnect();
		if (this.rafId) cancelAnimationFrame(this.rafId);
	}
});
