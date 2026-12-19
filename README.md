# luci-app-usteer-plus

[![Check](https://github.com/ZqinKing/luci-app-usteer-plus/actions/workflows/check.yml/badge.svg)](https://github.com/ZqinKing/luci-app-usteer-plus/actions/workflows/check.yml)
[![Release](https://img.shields.io/github/v/release/ZqinKing/luci-app-usteer-plus)](https://github.com/ZqinKing/luci-app-usteer-plus/releases/latest)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)

在 OpenWrt 的 LuCI 中查看终端连在哪台 AP、其他 AP 能否听到它，以及两者信号相差多少。插件通过 ubus 读取 [usteer](https://github.com/openwrt/usteer) 的状态，不额外安装常驻进程。

An enhanced LuCI interface for usteer with roaming topology, a client hearing matrix and configuration forms.

## 界面导览

打开 **状态 → Usteer 拓扑**。默认每 3 秒刷新状态，浏览器标签页隐藏时暂停轮询。

| 页面 | 能看到什么 |
| --- | --- |
| 漫游拓扑 | 网关、按主机合并的多频 AP 和关联终端。下方可切换「仅已连接」「候选切换」「全部可见」，比较不同 AP 的信号。 |
| 节点与终端 | 各射频的 BSSID、频段、信道、负载和漫游计数。Hearing 矩阵按终端和射频列出 RSSI，关联射频带下划线；点击行可展开测量数据。 |
| 参数配置 | 调整 usteer 策略，或单独设置界面刷新间隔、网关、回程文字、节点别名和射频标注。 |

拓扑连线表示逻辑关系，不探测物理布线。虚线箭头是界面根据同 SSID 的信号差和负值 RSSI 阈值给出的估算，不代表守护进程已发出漫游指令。窄屏会隐藏连线，仍可使用对比表。

参数配置页把七项常用漫游参数置于「核心参数」，其余 usteer 选项仍可在「高级参数」中编辑。四套快捷方案只填入七个核心输入，不会替用户保存；任何字段偏离方案值时显示「自定义」。切换和恢复方案后，仍需由管理员检查并保存。

同页还可为**当前纳管 SSID 对应的已启用 AP 接口**单独启用/关闭 802.11k、802.11v 与受能力检查的 802.11r 快捷项；不会触碰 STA、已关闭接口或未纳管 SSID。802.11r Mobility Domain 必须为四位十六进制。应用无线配置可能短暂重载并断开客户端；多 AP 快速漫游需在各 AP 上统一 SSID、安全模式和 Mobility Domain。拓扑按已知的 5 GHz 主信道和标注频宽估算频宽是否重叠；这不是射频干扰实测。远端 AP 的频宽与功率缺失时只显示“信息不足”，不会将本机射频信息套到远端。

终端页为有权限且仍连接在**本机 AP**的终端提供“踢除重连”。操作前会再次核实 AP 与关联状态并二次确认，然后只调用本机 hostapd 的 `del_client`，阻止 10 秒；终端会暂时断开，但**不保证**其重新连接或漫游到其他 AP。该能力不是远端踢除，也不代表 usteer 自动漫游一定会成功。

**与官方插件的关系：** OpenWrt [24.10](https://github.com/openwrt/luci/blob/openwrt-24.10/applications/luci-app-usteer/root/usr/share/luci/menu.d/luci-app-usteer.json) 和 [25.12](https://github.com/openwrt/luci/blob/openwrt-25.12/applications/luci-app-usteer/root/usr/share/luci/menu.d/luci-app-usteer.json) 的 `luci-app-usteer` 位于「网络 → Usteer」。本插件使用独立菜单和资源目录，无需先卸载官方界面。两个界面操作的是同一份 `/etc/config/usteer`，请勿同时编辑。

## 下载安装

从 [Releases](https://github.com/ZqinKing/luci-app-usteer-plus/releases/latest) 下载对应的安装包和 `SHA256SUMS`。核对文件名及 SHA-256，备份已有的 usteer 配置，再将安装包上传至路由器。**不要将源码 ZIP 当作安装包。**

| 构建目标 | 格式 | 安装方法 |
| --- | --- | --- |
| OpenWrt 24.10 | `.ipk` | 在 LuCI 软件包页面上传，或使用 `opkg install` 加本地包路径。 |
| OpenWrt 25.12 | `.apk` | 使用 `apk add` 加本地包路径。第三方包不由 OpenWrt 官方密钥签名，仅在核对来源与校验值后对本次安装使用 `--allow-untrusted`。 |

两种包均为 `all` 架构，仍需对应固件的软件源提供 `luci-base` 和 `usteer`。构建成功不代表已在具体路由器上实测；ImmortalWrt、LibWrt 及其他衍生固件请先核实 LuCI、包格式和 ubus 接口。安装后确认 usteer 已启动，重新登录 LuCI 并强制刷新页面。

## 配置示例

显示设置写入 `/etc/config/usteer_ui`，不会改变实际无线参数。可在「参数配置」中添加以下节点，`match` 换成现场主机名、IP 或 BSSID。按配置顺序匹配，较具体的规则放在前面。

```uci
config global 'global'
    option refresh_interval '3'
    option gateway_label '主路由'
    option backhaul_label '有线回程'
    option show_unconnected '0'

config node
    option match 'ap-living'
    option label '客厅 AP'
    option location '客厅'
    option wifi_gen 'Wi-Fi 6'
    option htmode 'HE80'
```

- `refresh_interval` 范围为 2–60 秒。`show_unconnected` 设为 `1` 时，对比表默认显示全部可见终端。
- 核心参数另存于 `/etc/config/usteer`。按[上游配置](https://github.com/openwrt/usteer/blob/master/openwrt/usteer/files/etc/config/usteer)，`roam_kick_delay` 单位为毫秒，**10000 才是 10 秒**；`remote_node_timeout` 表示远端更新周期数。若此前按 100 毫秒为单位填写，请自行复核，插件不会自动改写旧值。

## 源码编译与检查

在已准备好 `luci` 和 `packages` feeds 的 OpenWrt 源码树中，将仓库克隆至 `package/luci-app-usteer-plus/`，确保其下直接包含 `Makefile`。在 `make menuconfig` 的 **LuCI → Applications** 中选择本插件为模块，再在源码树根目录执行：

```sh
make -j2 package/luci-app-usteer-plus/compile V=s
```

在本仓库根目录用 Node.js 22 运行 `node tests/check.mjs`。推送到 `main` 或提交 PR 时运行检查；在 [Build](https://github.com/ZqinKing/luci-app-usteer-plus/actions/workflows/build.yml) 手动运行可下载构建产物。与 Makefile 版本一致的 `vX.Y.Z` 标签会在两种包均构建通过后发布安装包和校验文件。

## 常见问题

- **没有节点**：先检查 usteer 是否运行、无线接口是否启用，再查看 `ubus` 的 `usteer.local_info` 和 `usteer.remote_info` 返回值。
- **只有本机**：确认各 AP 在同一二层网络、未开启仅本地模式，并检查可信局域网内 UDP 16720 通信。无需对公网开放端口。
- **权限不足**：重新登录 LuCI，确认 rpcd 已加载本插件的 ACL。插件的 UCI 写权限包括 `usteer`、`usteer_ui` 和整个 `wireless` 配置包。纳管 SSID 和选项限制由页面执行，不是账号权限边界。无法确认 `wireless` 写权限时，页面隐藏无线快捷项；有无线改动时会在保存前复查，复查失败则取消本次保存。终端操作只增加 hostapd `del_client` 方法权限，不授予其他 hostapd 写方法。
- **缺少远端频宽或功率**：插件只读取本机 `iwinfo`，远端同名接口不会套用本机数据。需要时可添加显示标注。

感谢 [OpenWrt](https://openwrt.org/)、[LuCI](https://github.com/openwrt/luci) 和 usteer 社区。插件按 [Apache-2.0](LICENSE) 发布，依赖项目保留各自许可。参见[更新记录](CHANGELOG.md)。
