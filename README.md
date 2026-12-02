# luci-app-homeproxy-dashboard

> 专为 OpenWrt / ImmortalWrt **HomeProxy** 打造的可视化实时流量与路由编排 LuCI 仪表盘，深度适配 [`luci-theme-vantage`](https://anothadev.github.io/luci-theme-vantage/)。

- 项目站点与文档：<https://xiaokaRepo.github.io/luci-app-homeproxy-dashboard/>
- 在线交互演示（Mock 实时模拟）：<https://xiaokaRepo.github.io/luci-app-homeproxy-dashboard/demo.html>

## 核心功能

- **全设备实时数据流向拓扑（Traffic Path）**：融合 `sing-box` Clash API（精确域名、规则、出站节点）与 Linux 内核 `nf_conntrack` + `ip neigh` + `Tailscale`，在单臂旁路由与主路由场景下均可完整可视化所有接入设备的代理、直连绕行与组网流量路径。
- **毫秒级无感热切节点**：通过可逆脚本启用仅监听 `127.0.0.1` 的 Clash API 与 `selector` 策略组，支持批量延迟测速、毫秒热切出站不断连，并可选同步持久化至 UCI。
- **可视化路由编排控制**：点击设备卡片即可重命名、更换图标、编排路由策略（跟随规则 / 强制直连 / 游戏 UDP / 指定出站节点 / 阻断）以及管理单设备实时连接；支持草稿暂存与一键重载，也支持从实时连接一键创建域名分流规则。
- **深度适配 `luci-theme-vantage` + 6 套内置主题**：默认自动同步 Vantage 的 CSS Token、JetBrains Mono 字体与顶栏深浅色切换；内置 `Vantage 跟随`、`Vantage 暗黑`、`Vantage 浅白`、`Cyber 赛博青`、`Nordic 柔雾`、`Amber 暖琥珀` 6 套主题及自定义强调色。
- **自由定制配置**：支持自定义 LuCI 菜单位置（HomeProxy 首屏 / 子菜单 / 状态菜单 / 双入口）、刷新周期、速率单位、电路背景特效与模块显隐，全部持久化到 `/etc/config/hp_dashboard`。
- **移动端深度适配**：手机端自动切换纵向流向视图与底部上滑编排抽屉，并可一键切换至可滚动完整画布。

## 安装方式

### 1. 一键安装脚本（自动适配 `apk` / `opkg` / 自定义内核固件）

```sh
wget -O - https://raw.githubusercontent.com/xiaokaRepo/luci-app-homeproxy-dashboard/main/scripts/install.sh | sh
```

大陆网络可附加加速前缀：

```sh
GH_PROXY=https://ghfast.top/ wget -O - https://raw.githubusercontent.com/xiaokaRepo/luci-app-homeproxy-dashboard/main/scripts/install.sh | sh
```

### 2. 通过 `.apk`（OpenWrt / ImmortalWrt 25.12+）

从 [Releases](https://github.com/xiaokaRepo/luci-app-homeproxy-dashboard/releases) 下载 `luci-app-homeproxy-dashboard-*.apk`：

```sh
apk add --allow-untrusted ./luci-app-homeproxy-dashboard-*.apk
```

### 3. 通过 `.ipk`（OpenWrt / ImmortalWrt 24.10）

从 [Releases](https://github.com/xiaokaRepo/luci-app-homeproxy-dashboard/releases) 下载 `luci-app-homeproxy-dashboard_*_all.ipk`：

```sh
opkg update && opkg install ./luci-app-homeproxy-dashboard_*_all.ipk
```

### 4. 集成到 OpenWrt SDK / 固件源码编译

```conf
src-git homeproxy_dashboard https://github.com/xiaokaRepo/luci-app-homeproxy-dashboard.git
```

```sh
./scripts/feeds update homeproxy_dashboard
./scripts/feeds install -a -p homeproxy_dashboard
make package/luci-app-homeproxy-dashboard/compile V=s
```

### 5. 卸载与无损还原

```sh
wget -O - https://raw.githubusercontent.com/xiaokaRepo/luci-app-homeproxy-dashboard/main/scripts/uninstall.sh | sh
```

## 本地开发与预览

无需 OpenWrt 硬件即可在本地预览全部交互（使用与路由器完全一致的前端模块）：

```sh
node dev/server.mjs
# 访问 http://127.0.0.1:4173/

# 运行单元测试与语法检查
node --test tests/dashboard.test.mjs

# 直接部署到你的 OpenWrt（通过 ~/.ssh/config 中的别名）
./scripts/deploy.sh openwrt
```

## 许可证

SPDX-License-Identifier: `GPL-3.0-or-later`
