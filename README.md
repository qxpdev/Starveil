<p align="center">
  <img src="resources/icon.svg" width="88" height="88" alt="Starveil 图标" />
</p>

# Starveil · 星幕

**Windows 下的斗鱼直播伴侣。** 在工作台连接直播间，展示桌面弹幕，核对礼物投入与奖励，查询本机保存的历史。

[English](README.en.md) · [下载 Windows 版](https://github.com/qxpdev/Starveil/releases) · [使用指南](docs/usage.md) · [更新记录](CHANGELOG.md)

[![Windows CI](https://github.com/qxpdev/Starveil/actions/workflows/windows.yml/badge.svg)](https://github.com/qxpdev/Starveil/actions/workflows/windows.yml)
![Platform](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D4)
[![License: MIT](https://img.shields.io/badge/License-MIT-3d8878)](LICENSE)

中文名“星幕”，使用 Electron + TypeScript 开发，支持 **Windows 10 / 11 x64**。

## 主要功能

| 功能 | 说明 |
| --- | --- |
| 直播工作台 | 先连接直播间，再查看真实统计与近期互动；常用开关直接操作，待核对记录集中处理 |
| 界面交互 | 页面快速淡入、选中背景连续移动、弹层和展开收起统一节奏；返回时保留滚动位置 |
| 互动记录 | 搜索观众、玩法或礼物；筛选需核对的记录，分别解释投入、奖励、来源与价格 |
| 透明弹幕窗口 | 多显示器、置顶、鼠标穿透、位置记忆；支持由下向上的消息流与边缘沉浸显示 |
| 边缘沉浸 | 新消息从底部侧边进入，已有消息按序平滑上移；空闲时消息自动退出 |
| 消息动效 | 平滑、克制两种节奏；短距离淡入、连续位移与数字更新，支持减少动态效果 |
| 礼物连击 | 跟随斗鱼官方冷却或自定义时间，连击更新原卡片，显示可追加倒计时 |
| 版本更新 | 直接检查 Starveil 公开仓库，自动 / 手动检查、更新说明、新版提醒与忽略 |
| 礼物与玩法 | 透明礼物栏、醒目金额、价值分色；大话三国、异域商人、梦想巴士和当期活动读取官方配置 |
| 官方礼物素材 | 按广播匹配专属皮肤、礼物条、VAP 和 SVGA 动画；支持画质分档、数量档位与独立开关 |
| 钻粉开通与续费 | 记录月数与常规标价，促销实付以订单为准。标价不计入消费。礼物卡使用官方素材和支持的动效 |
| 重点弹幕 | 高能、房管、指定 UID 与关键词分别识别，静态强调与动画可独立关闭。高能弹幕显示该条记录的鱼翅价格 |
| 斗鱼表情 | 普通表情、钻粉梗、钻粉及房间表情，失败时回退原文 |
| 独立统计栏 | 默认今日统计，零点切换；可选本次运行累计，位置、字号和透明度独立调整 |
| 礼物独立排版 | 字号、头像、昵称、礼物信息、金额与动画大小分别调整，官方条融合完整卡片 |
| 记录与查证 | 按日期、房间和用户查看礼物、已记录消费及开启保存后的弹幕，支持 Excel 导出 |
| 存储管理 | 缓存路径可选，清理前列出删除范围，保留配置、手动补价和已保存记录 |

边缘消息流即时接收新消息，满屏时让最旧消息退出；礼物到顶部可额外停留，下方消息继续上移。高能弹幕仅在实际收到新增广播且平台返回正文时显示。

## 开始使用

1. 在 [Releases](https://github.com/qxpdev/Starveil/releases) 下载 Windows x64 便携包，无需安装 Node.js。经常使用建议选择 `.zip`，完整解压后运行其中的 `星慕.exe`；单文件 `.exe` 可直接运行，但每次启动需要先解包。历史版本可能仍使用“星幕”文件名。
2. 在 **直播工作台** 确认或修改房间号，也可粘贴直播间链接，然后点击 **开启桌面弹幕**。
3. 在 **互动记录** 查看礼物和对应关系；通过 **设置** 调整外观与规则。外观滑杆拖动时实时生效，松开后保存；顶部出现“已保存”表示写入成功。
4. 关闭主面板会收进托盘。完全退出或更新程序时，请使用托盘菜单中的 **退出**。

首次启动使用内置设置：右侧边缘沉浸、18px 字号、1.0 行高、14px 消息圆角、90% 礼物背景不透明度和底部常驻统计栏。礼物背景滑杆同时控制官方礼物条与普通底色，可调至完全透明。桌面弹幕默认关闭，每日统计默认开启，弹幕正文保存默认关闭；已有配置始终优先读取。

免费礼物默认不统计、不新增近期互动和礼物历史；可在“礼物与连击 → 展示与合并”开启“统计并记录免费礼物”。只影响之后收到的礼物，已有历史保留，悬浮显示由“显示免费礼物”独立控制。

保存正文需在设置中单独开启。用户消费汇总仅覆盖本机实际接收并记录的送礼和抽奖投入，不包含离线期间或开启前的记录。抽奖奖励单列，不重复计入投入。

互动记录保留当前房间最近 160 组（最多 5,000 条原始礼物事件，超限按整组移出），同房间重连保留，换房间或退出后清空；长期记录在 **历史统计** 中查看。多轮投入、缺少身份或来源不明时，奖励单独保留并说明原因。拾月笺当前官方配置没有提供可靠奖池，需要奖励消息携带明确来源才能关联。

界面采用统一的 Lucide 图标，系统文案与观众原文分别处理。产品取舍与资料依据见[产品方向](docs/product-direction.md)。

## 配置与缓存

数据保存在 `%APPDATA%/douyu-danmaku-overlay/`。Starveil 更名后继续使用这个目录，更新 EXE 会沿用已有设置和记录。

- `config.json`：设置和手动礼物价格；`config.json.bak` 是上一份有效配置。
- `statistics/`：每日统计和用户礼物记录；`statistics/danmaku/` 保存已开启记录的弹幕正文。
- `cache/`：可清理的图片、表情目录及运行缓存；自定义位置继续使用专用 `xingmu-cache` 子目录。

缓存位置更改后重启生效，清理前会显示当前与旧缓存位置、可删类别和保留数据。完整目录、迁移步骤和统计口径见 [使用指南](docs/usage.md)。

## 开发与发布

需要 Windows、Node.js 20+ 和 pnpm 9.15.9。CI 使用 Node.js 22；Windows 自带的 .NET Framework C# 编译器用于构建桌面状态辅助程序。

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm test
pnpm dist
pnpm release:notes
```

`pnpm dist` 在 `release/` 生成 Windows 便携 EXE、ZIP、各自的 SHA-256 校验文件和开源许可声明，并核验程序中的生产依赖与许可文件。`pnpm release:notes` 从更新记录生成当前版本的发布说明。构建过程只生成本地文件。

[参与开发](CONTRIBUTING.md) · [GitHub 上传与发布流程](docs/PUBLISHING.md) · [启动性能与技术选择](docs/performance.md)

## 来源与许可

Starveil 是 [qianjiachun/douyu-danmaku-overlay](https://github.com/qianjiachun/douyu-danmaku-overlay) 的衍生项目，并参考 [qianjiachun/douyu-monitor 的 remix 目录](https://github.com/qianjiachun/douyu-monitor/tree/main/remix)。两个项目原作者均为 **小淳**，均采用 **MIT** 许可证。

本项目采用 [MIT](LICENSE) 许可证。两个上游的版权声明、完整许可和引用说明见 [第三方来源与许可](THIRD_PARTY_NOTICES.md)，同时随 Windows 程序分发。
