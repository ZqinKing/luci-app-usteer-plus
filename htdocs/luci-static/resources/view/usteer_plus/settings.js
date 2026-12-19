'use strict';
'require view';
'require form';
'require uci';
'require tools.widgets as widgets';
'require usteer_plus.api as api';

return view.extend({
	m1: null,
	m2: null,
	rootEl: null,
	themeDisposer: null,
	themeListener: null,
	themeRoot: null,

	load: function() {
		api.ensureCss();
		return Promise.all([
			uci.load('usteer'),
			uci.load('usteer_ui').catch(function() { return null; })
		]);
	},

	bindTheme: function(root) {
		if (this.themeDisposer) this.themeDisposer();
		if (this.themeListener && this.themeRoot) this.themeRoot.removeEventListener('ustp-themechange', this.themeListener);
		this.themeListener = function() {};
		root.addEventListener('ustp-themechange', this.themeListener);
		this.themeRoot = root;
		this.themeDisposer = api.observeTheme(root);
	},

	render: function() {
		var self = this;
		var m1 = new form.Map('usteer', _('Usteer 核心参数配置'),
			_('直接读写 /etc/config/usteer。信号阈值为负时表示 RSSI（dBm），正值表示信噪比（dB）。'));

		var s = m1.section(form.TypedSection, 'usteer');
		s.anonymous = true;
		s.addremove = false;

		s.tab('basic', _('基础与网络'));
		s.tab('roam', _('漫游与防乒乓'));
		s.tab('steer', _('频段引导与负载'));
		s.tab('sync', _('同步与邻居报告'));

		var o;

		/* Tab 1: 基础与网络 */
		o = s.taboption('basic', widgets.NetworkSelect, 'network', _('监听网络接口'),
			_('AP 间通过该二层接口的 UDP 16720 端口同步状态，通常为 lan。'));
		o.nocreate = true;
		o.default = 'lan';

		o = s.taboption('basic', form.Flag, 'local_mode', _('仅本地模式 (local_mode)'),
			_('启用后不与其他 AP 协同，仅做本机频段引导。'));
		o.default = '0';

		o = s.taboption('basic', form.Flag, 'ipv6', _('启用 IPv6 同步'),
			_('允许在 IPv6 链路本地地址上通信。'));
		o.default = '0';

		o = s.taboption('basic', form.Flag, 'syslog', _('输出到系统日志 (syslog)'),
			_('开启后可通过 logread -e usteer 实时排查引导过程。'));
		o.default = '1';

		o = s.taboption('basic', form.ListValue, 'debug_level', _('调试级别 (debug_level)'));
		o.value('0', '0 - 致命错误 (Fatal)');
		o.value('1', '1 - 基础信息 (Info)');
		o.value('2', '2 - 调试 (Verbose)');
		o.value('3', '3 - 详细 (Some debug)');
		o.value('4', '4 - 全量 (Network messages)');
		o.value('5', '5 - 追踪 (All debug)');
		o.default = '2';

		o = s.taboption('basic', form.DynamicList, 'ssid_list', _('纳管 SSID 列表 (ssid_list)'),
			_('留空则不按 SSID 过滤。可指定需要管理的 SSID，例如 Home-5G。'));

		o = s.taboption('basic', form.DynamicList, 'event_log_types', _('事件日志类型'),
			_('可选过滤 usteer 上报的事件类型。'));

		o = s.taboption('basic', form.Value, 'node_up_script', _('节点上线脚本'),
			_('可选：节点就绪时触发的外部脚本路径。'));
		o.optional = true;

		/* Tab 2: 漫游与防乒乓 */
		o = s.taboption('roam', form.Value, 'signal_diff_threshold', _('信号差触发阈值 (dB)'),
			_('核心防乒乓参数：目标 AP 信号必须比当前强至少该值才建议切换，推荐 8–12。'));
		o.datatype = 'uinteger';
		o.placeholder = '8';

		o = s.taboption('roam', form.Value, 'roam_scan_snr', _('触发扫描信号阈值 (dBm)'),
			_('终端信号低于该值时开始让其扫描候选 AP（填负值如 -65，填 0 禁用）。'));
		o.datatype = 'integer';
		o.placeholder = '-65';

		o = s.taboption('roam', form.Value, 'roam_trigger_snr', _('触发漫游信号阈值 (dBm)'),
			_('核心参数：信号低于该值且存在更优 AP 时下发 802.11v BTM 建议（通常比 scan 低 5 dB，如 -70；0 表示禁用）。'));
		o.datatype = 'integer';
		o.placeholder = '-70';

		o = s.taboption('roam', form.Value, 'roam_kick_delay', _('漫游请求超时 (ms)'),
			_('单位为毫秒：10000 = 10 秒。是否强制断开由 usteer 策略决定。'));
		o.datatype = 'uinteger';
		o.placeholder = '10000';

		o = s.taboption('roam', form.Value, 'roam_scan_tries', _('扫描尝试次数'));
		o.datatype = 'uinteger';
		o.placeholder = '3';

		o = s.taboption('roam', form.Value, 'roam_scan_timeout', _('扫描超时 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '30000';

		o = s.taboption('roam', form.Value, 'roam_scan_interval', _('扫描间隔 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '10000';

		o = s.taboption('roam', form.Value, 'roam_trigger_interval', _('漫游触发间隔 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '60000';

		o = s.taboption('roam', form.Value, 'roam_process_timeout', _('漫游流程超时 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '5000';

		o = s.taboption('roam', form.Value, 'min_connect_snr', _('最低允许连接信号 (dBm)'),
			_('0 表示禁用；弱信号死角较多时建议保持 0。'));
		o.datatype = 'integer';
		o.placeholder = '0';

		o = s.taboption('roam', form.Value, 'min_snr', _('最低维持信号硬踢线 (dBm)'),
			_('低于此值会强制断开。单 AP 覆盖边缘易导致无限掉线，通常建议保持 0（关闭）。'));
		o.datatype = 'integer';
		o.placeholder = '0';

		o = s.taboption('roam', form.Value, 'min_snr_kick_delay', _('低信号硬踢延迟 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '5000';

		o = s.taboption('roam', form.Value, 'steer_reject_timeout', _('引导拒绝退避时间 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '60000';

		o = s.taboption('roam', form.Value, 'initial_connect_delay', _('首次连接延迟 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '0';

		/* Tab 3: 频段引导与负载 */
		o = s.taboption('steer', form.Flag, 'assoc_steering', _('关联阶段引导 (assoc_steering)'));
		o.default = '0';

		o = s.taboption('steer', form.Flag, 'probe_steering', _('探测阶段引导 (probe_steering)'));
		o.default = '0';

		o = s.taboption('steer', form.Value, 'band_steering_threshold', _('频段引导连接差阈值'));
		o.datatype = 'uinteger';
		o.placeholder = '5';

		o = s.taboption('steer', form.Value, 'band_steering_interval', _('频段引导间隔 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '120000';

		o = s.taboption('steer', form.Value, 'band_steering_min_snr', _('频段引导最低 5G 信号 (dBm)'));
		o.datatype = 'integer';
		o.placeholder = '-60';

		o = s.taboption('steer', form.Value, 'load_balancing_threshold', _('负载均衡连接差阈值'));
		o.datatype = 'uinteger';
		o.placeholder = '0';

		o = s.taboption('steer', form.Flag, 'load_kick_enabled', _('开启高负载踢出'),
			_('家用多 AP 场景通常建议关闭。'));
		o.default = '0';

		o = s.taboption('steer', form.Value, 'load_kick_threshold', _('负载踢出阈值 (%)'));
		o.datatype = 'range(0,100)';
		o.placeholder = '75';

		o = s.taboption('steer', form.Value, 'load_kick_delay', _('负载踢出延迟 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '10000';

		o = s.taboption('steer', form.Value, 'load_kick_min_clients', _('负载踢出最少终端数'));
		o.datatype = 'uinteger';
		o.placeholder = '10';

		o = s.taboption('steer', form.Value, 'load_kick_reason_code', _('负载踢出原因码'));
		o.datatype = 'uinteger';
		o.placeholder = '5';

		/* Tab 4: 同步与邻居报告 */
		o = s.taboption('sync', form.Value, 'max_neighbor_reports', _('最大 802.11k 邻居报告数'),
			_('默认 8；AP 超过 8 台射频节点时可按需调大。'));
		o.datatype = 'uinteger';
		o.placeholder = '8';

		o = s.taboption('sync', form.Value, 'remote_update_interval', _('远端状态广播间隔 (ms)'),
			_('默认 1000ms。AP 数量较多时可适度调大以降低广播开销。'));
		o.datatype = 'uinteger';
		o.placeholder = '1000';

		o = s.taboption('sync', form.Value, 'remote_node_timeout', _('远端节点超时（更新周期数）'));
		o.datatype = 'uinteger';
		o.placeholder = '10';

		o = s.taboption('sync', form.Value, 'local_sta_timeout', _('本地终端超时 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '120000';

		o = s.taboption('sync', form.Value, 'local_sta_update', _('本地终端状态更新间隔 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '1000';

		o = s.taboption('sync', form.Value, 'sta_block_timeout', _('终端阻止超时 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '30000';

		o = s.taboption('sync', form.Value, 'seen_policy_timeout', _('探测策略缓存超时 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '30000';

		o = s.taboption('sync', form.Value, 'measurement_report_timeout', _('测量报告超时 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '120000';

		o = s.taboption('sync', form.Value, 'link_measurement_interval', _('链路测量间隔 (ms)'));
		o.datatype = 'uinteger';
		o.placeholder = '30000';

		o = s.taboption('sync', form.Value, 'max_retry_band', _('频段重试上限'));
		o.datatype = 'uinteger';
		o.placeholder = '5';

		/* 第二张表单：纯 UI 显示配置 (/etc/config/usteer_ui) */
		var m2 = new form.Map('usteer_ui', _('拓扑显示与节点别名'),
			_('独立存储在 /etc/config/usteer_ui，不影响 usteer 守护进程。可为每台 AP 补全位置、Wi-Fi 代际、频宽与功率等展示信息。'));

		var sg = m2.section(form.NamedSection, 'global', 'global', _('全局显示选项'));
		sg.addremove = false;

		o = sg.option(form.Value, 'refresh_interval', _('自动刷新间隔 (秒)'));
		o.datatype = 'range(2,60)';
		o.default = '3';
		o.placeholder = '3';

		o = sg.option(form.Value, 'gateway_label', _('主路由节点标题'));
		o.default = '主路由';
		o.placeholder = '主路由';

		o = sg.option(form.Value, 'gateway_ip', _('主路由 IP 覆盖（可选）'),
			_('留空则自动读取 LAN 默认网关。'));
		o.datatype = 'ipaddr';
		o.optional = true;

		o = sg.option(form.Value, 'backhaul_label', _('回程连线文案'));
		o.default = '有线回程';
		o.placeholder = '有线回程';

		o = sg.option(form.Flag, 'show_unconnected', _('拓扑对比表默认显示未关联终端'));
		o.default = '0';

		var sn = m2.section(form.GridSection, 'node', _('AP 节点别名与射频标注'));
		sn.anonymous = true;
		sn.addremove = true;
		sn.sortable = true;

		o = sn.option(form.Value, 'match', _('匹配关键字'));
		o.rmempty = false;
		o.placeholder = '如 192.168.1.2 或 ap-bedroom';

		o = sn.option(form.Value, 'label', _('卡片标题'));
		o.placeholder = '如 卧室 AP';

		o = sn.option(form.Value, 'location', _('位置'));
		o.placeholder = '卧室';

		o = sn.option(form.ListValue, 'wifi_gen', _('Wi-Fi 代际'));
		o.value('', '自动识别');
		o.value('Wi-Fi 4', 'Wi-Fi 4');
		o.value('Wi-Fi 5', 'Wi-Fi 5');
		o.value('Wi-Fi 6', 'Wi-Fi 6');
		o.value('Wi-Fi 6E', 'Wi-Fi 6E');
		o.value('Wi-Fi 7', 'Wi-Fi 7');

		o = sn.option(form.Value, 'htmode', _('频宽标注'));
		o.placeholder = 'EHT160';

		o = sn.option(form.Value, 'txpower', _('功率标注'));
		o.placeholder = '19 dBm';

		this.m1 = m1;
		this.m2 = m2;

		return Promise.all([ m1.render(), m2.render() ]).then(function(nodes) {
			var root = E('div', { 'class': 'ustp-root ustp-settings' }, [
				nodes[0],
				nodes[1]
			]);
			self.rootEl = root;
			self.bindTheme(root);
			return root;
		});
	},

	remove: function() {
		if (this.themeDisposer) this.themeDisposer();
		if (this.themeListener && this.themeRoot) this.themeRoot.removeEventListener('ustp-themechange', this.themeListener);
	},

	handleSave: function() {
		return Promise.all([ this.m1.save(), this.m2.save() ]);
	},

	handleReset: function() {
		return Promise.all([
			this.m1 ? this.m1.reset() : Promise.resolve(),
			this.m2 ? this.m2.reset() : Promise.resolve()
		]);
	}
});
