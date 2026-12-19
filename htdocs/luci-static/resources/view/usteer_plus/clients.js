'use strict';
'require view';
'require poll';
'require dom';
'require usteer_plus.api as api';

function formatAge(ms) {
	if (typeof ms !== 'number' || isNaN(ms) || ms < 0) return '-';
	var sec = Math.floor(ms / 1000);
	if (sec < 60) return sec + 's';
	var min = Math.floor(sec / 60);
	if (min < 60) return min + 'm ' + (sec % 60) + 's';
	var hr = Math.floor(min / 60);
	return hr + 'h ' + (min % 60) + 'm';
}

return view.extend({
	handleSaveApply: null,
	handleSave: null,
	handleReset: null,

	searchText: '',
	onlyConnected: false,
	expandedMac: null,
	pendingKickMac: null,
	kickFeedback: '',
	lastData: null,
	rootEl: null,
	contentEl: null,
	themeDisposer: null,
	themeListener: null,
	themeRoot: null,

	bindTheme: function(root) {
		if (this.themeDisposer) this.themeDisposer();
		if (this.themeListener && this.themeRoot) this.themeRoot.removeEventListener('ustp-themechange', this.themeListener);
		this.themeListener = function() {};
		root.addEventListener('ustp-themechange', this.themeListener);
		this.themeRoot = root;
		this.themeDisposer = api.observeTheme(root);
	},

	load: function() {
		api.ensureCss();
		return api.getStatus();
	},

	buildContent: function(data) {
		var self = this;
		var avgLoad = 0;
		var totalRoamSrc = 0;
		var totalRoamDst = 0;
		data.nodes.forEach(function(n) {
			avgLoad += n.load;
			totalRoamSrc += n.roam_source;
			totalRoamDst += n.roam_target;
		});
		if (data.nodes.length) avgLoad = Math.round(avgLoad / data.nodes.length);
		var connClients = data.clients.filter(function(c) { return c.connected; }).length;

		var kpi = E('div', { 'class': 'ustp-kpi-grid' }, [
			E('div', { 'class': 'ustp-kpi-card' }, [
				E('div', { 'class': 'ustp-kpi-label' }, _('AP 主机 / 射频数')),
				E('div', { 'class': 'ustp-kpi-value' }, data.hosts.length + ' / ' + data.nodes.length),
				E('div', { 'class': 'ustp-kpi-sub' }, _('remote_hosts 发现: ') + data.remoteCount)
			]),
			E('div', { 'class': 'ustp-kpi-card' }, [
				E('div', { 'class': 'ustp-kpi-label' }, _('关联 / 可见终端')),
				E('div', { 'class': 'ustp-kpi-value' }, connClients + ' / ' + data.clients.length),
				E('div', { 'class': 'ustp-kpi-sub' }, _('来自 connected_clients + get_clients'))
			]),
			E('div', { 'class': 'ustp-kpi-card' }, [
				E('div', { 'class': 'ustp-kpi-label' }, _('累计漫游事件')),
				E('div', { 'class': 'ustp-kpi-value' }, totalRoamSrc + ' / ' + totalRoamDst),
				E('div', { 'class': 'ustp-kpi-sub' }, _('源出 / 迁入（重启清零）'))
			]),
			E('div', { 'class': 'ustp-kpi-card' }, [
				E('div', { 'class': 'ustp-kpi-label' }, _('平均信道负载')),
				E('div', { 'class': 'ustp-kpi-value' }, avgLoad + '%'),
				E('div', { 'class': 'ustp-kpi-sub' }, _('同步间隔: ') + data.config.remote_update_interval + ' ms')
			])
		]);

		var nodeRows = data.nodes.length ? data.nodes.map(function(n) {
			var loadGrade = n.load >= 75 ? 'bad' : (n.load >= 45 ? 'warn' : 'good');
			return E('tr', {}, [
				E('td', {}, [
					E('div', { 'style': 'font-weight:500' }, n.displayName),
					E('div', { 'class': 'ustp-ap-host' }, (n.isLocal ? _('本机') : n.hostId) + ' · ' + n.ifname)
				]),
				E('td', { 'class': 'ustp-mono' }, n.bssid ? n.bssid.toUpperCase() : '-'),
				E('td', {}, n.ssid),
				E('td', {}, n.shortBand + ' / ' + (n.channel ? ('CH.' + n.channel) : '-') + (n.freq ? (' (' + n.freq + ' MHz)') : '')),
				E('td', {}, n.n_assoc + (n.max_assoc ? (' / ' + n.max_assoc) : '')),
				E('td', {}, E('div', { 'class': 'ustp-rssi-cell' }, [
					E('div', { 'class': 'ustp-bar-track' }, [
						E('div', { 'class': 'ustp-bar-fill grade-' + loadGrade, 'style': 'width:' + n.load + '%' })
					]),
					E('span', { 'class': 'ustp-rssi-val' }, n.load + '%')
				])),
				E('td', {}, n.noise ? (n.noise + ' dBm') : '-'),
				E('td', {}, '↗' + n.roam_source + ' / ↙' + n.roam_target)
			]);
		}) : [ E('tr', {}, E('td', { 'colspan': '8', 'class': 'ustp-empty-cell', 'style': 'padding:18px' }, _('无射频节点数据'))) ];

		var nodesPanel = E('div', { 'class': 'ustp-panel' }, [
			E('div', { 'class': 'ustp-panel-head' }, [
				E('div', {}, [
					E('h3', { 'class': 'ustp-panel-title' }, _('AP 射频节点明细')),
					E('div', { 'class': 'ustp-panel-desc' }, _('列出本地及远端同步的所有 usteer 管理接口。'))
				])
			]),
			E('div', { 'class': 'ustp-table-wrap' }, [
				E('table', { 'class': 'ustp-table' }, [
					E('thead', {}, E('tr', {}, [
						E('th', {}, _('节点 / 接口')),
						E('th', {}, _('BSSID')),
						E('th', {}, _('SSID')),
						E('th', {}, _('频段 / 信道')),
						E('th', {}, _('关联数')),
						E('th', {}, _('信道负载')),
						E('th', {}, _('底噪')),
						E('th', {}, _('漫游计数'))
					])),
					E('tbody', {}, nodeRows)
				])
			])
		]);

		var kw = this.searchText.trim().toLowerCase();
		var filteredClients = data.clients.filter(function(c) {
			if (self.onlyConnected && !c.connected) return false;
			if (!kw) return true;
			return c.name.toLowerCase().indexOf(kw) !== -1 ||
				c.mac.indexOf(kw) !== -1 ||
				(c.ip && c.ip.indexOf(kw) !== -1) ||
				c.currentHostName.toLowerCase().indexOf(kw) !== -1;
		});

		var hearingHeaders = [
			E('th', {}, _('终端 / MAC')),
			E('th', {}, _('状态')),
			E('th', {}, _('BTM (11v)')),
			E('th', {}, _('链路测量 (11k)')),
			E('th', {}, _('当前归属')),
			E('th', {}, _('操作'))
		];
		data.nodes.forEach(function(n) {
			hearingHeaders.push(E('th', {}, [
					E('div', {}, n.displayName),
					E('div', { 'class': 'ustp-table-caption' }, n.shortBand + (n.channel ? ' CH.' + n.channel : ''))
			]));
		});
		hearingHeaders.push(E('th', {}, _('最近可见')));

		var hearingRows = [];
		filteredClients.forEach(function(c) {
			var maxSeen = null;
			Object.keys(c.nodes).forEach(function(k) {
				var sn = c.nodes[k].seen;
				if (typeof sn === 'number' && (maxSeen === null || sn < maxSeen)) maxSeen = sn;
			});

			var cols = [
				E('td', {}, [
					E('div', { 'style': 'font-weight:500' }, c.name),
					E('div', { 'class': 'ustp-mono ustp-table-caption' }, c.mac.toUpperCase() + (c.ip ? ' · ' + c.ip : ''))
				]),
				E('td', {}, c.connected
					? E('span', { 'class': 'ustp-pill ustp-pill-ok' }, _('已连接'))
					: E('span', { 'class': 'ustp-pill' }, _('探测可见'))),
				E('td', {}, c.btm === true ? _('支持') : (c.btm === false ? _('不支持') : _('未知'))),
				E('td', {}, c.linkMeasurement === true ? _('支持') : (c.linkMeasurement === false ? _('不支持') : _('未知'))),
				E('td', {}, c.connected ? c.currentHostName : '-')
			];

			if (c.localNodeKey && c.kickAllowed) {
				var pending = self.pendingKickMac === c.mac;
				var kickButtonAttrs = {
					'type': 'button',
					'class': 'ustp-btn',
					'click': function(ev) {
						ev.stopPropagation();
						if (self.pendingKickMac) return;

						var prompt = _('确定从本机 AP ') + data.localHostname + '（' + c.localNodeKey +
							_('）踢除终端 ') + c.mac.toUpperCase() +
							_('？终端会断开，约 10 秒无法联网；此操作不保证终端漫游到其他 AP。');
						if (!window.confirm(prompt)) return;

						self.pendingKickMac = c.mac;
						self.kickFeedback = '';
						self.rerender();
						api.kickClient(c.mac, c.localNodeKey).then(function() {
							self.kickFeedback = _('已提交踢除请求。');
						}, function(error) {
							self.kickFeedback = _('操作失败：') +
								(error && error.message ? error.message : _('未知错误'));
						}).then(function() {
							return api.getStatus().then(function(next) {
								self.lastData = next;
							}, function() {
								self.kickFeedback += _(' 状态刷新失败。');
							});
						}).then(function() {
							self.pendingKickMac = null;
							self.rerender();
						});
					}
				};
				if (pending) kickButtonAttrs.disabled = 'disabled';
				cols.push(E('td', {}, E('button', kickButtonAttrs,
					pending ? _('处理中…') : _('踢除重连'))));
			} else {
				cols.push(E('td', {}, '-'));
			}

			data.nodes.forEach(function(n) {
				var info = c.nodes[n.nodeKey] || (n.altKey ? c.nodes[n.altKey] : null);
				if (!info || typeof info.signal !== 'number') {
					cols.push(E('td', { 'class': 'ustp-text-muted' }, '-'));
					return;
				}
				var g = api.signalGrade(info.signal, data.config);
				cols.push(E('td', {}, E('span', {
					'class': 'ustp-rssi-val grade-' + g,
					'style': info.connected ? 'font-weight:700;text-decoration:underline' : ''
				}, info.signal + ' dBm')));
			});

			cols.push(E('td', { 'class': 'ustp-text-muted' }, maxSeen !== null ? formatAge(maxSeen) : '-'));

			hearingRows.push(E('tr', {
				'class': 'is-expandable',
				'click': function() {
					self.expandedMac = (self.expandedMac === c.mac) ? null : c.mac;
					self.rerender();
				}
			}, cols));

			if (self.expandedMac === c.mac) {
				hearingRows.push(E('tr', {}, E('td', { 'colspan': String(hearingHeaders.length) }, [
					E('div', { 'class': 'ustp-detail-box' }, [
						E('div', {}, _('原始节点上报数据（') + c.mac.toUpperCase() + _('）：')),
						E('pre', { 'class': 'ustp-detail-pre' }, JSON.stringify(c.nodes, null, 2))
					])
				])));
			}
		});

		if (!hearingRows.length) {
			hearingRows.push(E('tr', {}, E('td', { 'colspan': String(hearingHeaders.length), 'class': 'ustp-empty-cell', 'style': 'padding:18px' }, _('没有匹配的终端记录'))));
		}

		var clientsPanel = E('div', { 'class': 'ustp-panel' }, [
			E('div', { 'class': 'ustp-panel-head' }, [
				E('div', {}, [
					E('h3', { 'class': 'ustp-panel-title' }, _('终端 Hearing 矩阵')),
					E('div', { 'class': 'ustp-panel-desc' }, _('点击任意行可展开查看各节点上报的原始测量 JSON。加粗下划线表示当前关联射频。')),
					self.kickFeedback ? E('div', { 'class': 'ustp-panel-desc' }, self.kickFeedback) : null
				])
			]),
			E('div', { 'class': 'ustp-table-wrap' }, [
				E('table', { 'class': 'ustp-table' }, [
					E('thead', {}, E('tr', {}, hearingHeaders)),
					E('tbody', {}, hearingRows)
				])
			])
		]);

		return [ kpi, nodesPanel, clientsPanel ];
	},

	rerender: function() {
		if (!this.contentEl || !this.lastData) return;
		dom.content(this.contentEl, this.buildContent(this.lastData));
	},

	render: function(data) {
		var self = this;
		this.lastData = data;

		var searchInput = E('input', {
			'type': 'text',
			'class': 'ustp-input',
			'placeholder': _('搜索设备名 / MAC / IP / AP…'),
			'input': function() {
				self.searchText = searchInput.value;
				self.rerender();
			}
		});

		var onlyBtn = E('button', {
			'type': 'button',
			'class': 'ustp-btn' + (this.onlyConnected ? ' ustp-btn-active' : ''),
			'click': function() {
				self.onlyConnected = !self.onlyConnected;
				onlyBtn.className = 'ustp-btn' + (self.onlyConnected ? ' ustp-btn-active' : '');
				self.rerender();
			}
		}, _('仅显示已连接'));

		var topbar = E('div', { 'class': 'ustp-topbar' }, [
			E('div', { 'class': 'ustp-title-wrap' }, [
				E('h2', { 'class': 'ustp-title' }, _('节点与终端')),
				E('span', { 'class': 'ustp-subtitle' }, _('全网 AP 射频状态与 Hearing 矩阵'))
			]),
			E('div', { 'class': 'ustp-toolbar' }, [ searchInput, onlyBtn ])
		]);

		var content = E('div', {}, this.buildContent(data));
		this.contentEl = content;

		var root = E('div', { 'class': 'ustp-root' }, [ topbar, content ]);
		this.rootEl = root;
		this.bindTheme(root);

		poll.add(function() {
			if (document.hidden) return Promise.resolve();
			return api.getStatus().then(function(next) {
				self.lastData = next;
				self.rerender();
			});
		}, data.uiCfg.refresh_interval || 3);

		return root;
	},

	remove: function() {
		if (this.themeDisposer) this.themeDisposer();
		if (this.themeListener && this.themeRoot) this.themeRoot.removeEventListener('ustp-themechange', this.themeListener);
	}
});
