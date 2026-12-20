# 更新记录

## 1.2.0 — 2026-12-20

### [#4](https://github.com/ZqinKing/luci-app-usteer-plus/issues/4) SSID 候选与漫游快捷设置

- 纳管 SSID 列表可选择当前启用的本机 AP、usteer 本机及远端节点和已保存值；按 SSID 精确合并，仍可手动输入。
- 远端及已保存 SSID 只作为候选，不扩大 802.11k/v/r 无线写入范围；无线配置不可用时仍保留远端和已保存候选。

### [#5](https://github.com/ZqinKing/luci-app-usteer-plus/issues/5) 保留设置默认值

- 防止 master LuCI 清除 `network`、`debug_level` 等必需默认值；显式写入用户切换到默认值的 Flag。
- `syslog` 缺少 UCI 值时按 usteer 守护进程的关闭默认值处理，并保留可清空的可选标签。

## 1.1.0 — 2026-12-19

### [#2](https://github.com/ZqinKing/luci-app-usteer-plus/issues/2) 终端能力与踢除重连

- 展示终端的 802.11v BTM 与 802.11k 链路测量支持状态；增加仅针对本机当前关联终端的二次确认踢除重连，并在操作前重新核验关联与权限。
- 将 `roam_kick_delay` 按毫秒配置和显示。

### [#3](https://github.com/ZqinKing/luci-app-usteer-plus/issues/3) 漫游预设、无线快捷设置与空口体检

- 将常用漫游参数收拢到核心页，新增四套快捷方案和手动自定义状态；高级参数继续保留。
- 增加纳管 AP 的 802.11k/v/r 快捷设置、Mobility Domain 校验及写入范围保护。
- 插件写权限新增整个 `wireless` 配置包；无线快捷项载入时和提交改动前均核验权限，未获授权时仍可单独保存有权限的漫游设置。
- 拓扑显示当前生效方案、扫描冷却及最低维持信号；新增只读频宽重叠和已知发射功率差提示，缺失数据不作猜测，且不自动修改无线配置。

## 1.0.0

首个公开版本，依赖已有的 usteer 服务，不增加常驻进程。

- 在「状态 → Usteer 拓扑」提供漫游拓扑、节点与终端、参数配置三个页面。
- 按 AP 聚合射频，展示终端关联、跨 AP 信号差和逐射频 Hearing 矩阵。
- 支持独立配置节点别名、刷新间隔、网关标题及默认终端筛选。
- 按上游毫秒单位显示漫游请求超时；关闭触发阈值时不再提示已满足切换条件。
- 提供面向 OpenWrt 24.10 和 25.12 的 IPK、APK 构建与 SHA256SUMS。
