<p align="center">
  <img src="resources/icon.svg" width="88" height="88" alt="Starveil icon" />
</p>

# Starveil · 星幕

**A Douyu live companion for Windows.** Connect through a live workbench, display desktop chat, inspect gift inputs and rewards, and search locally saved history.

[简体中文](README.md) · [Download for Windows](https://github.com/qxpdev/Starveil/releases) · [Changelog](CHANGELOG.md) · [Contributing](CONTRIBUTING.md)

[![Windows CI](https://github.com/qxpdev/Starveil/actions/workflows/windows.yml/badge.svg)](https://github.com/qxpdev/Starveil/actions/workflows/windows.yml)
![Platform](https://img.shields.io/badge/Windows-10%20%2F%2011%20x64-0078D4)
[![License: MIT](https://img.shields.io/badge/License-MIT-3d8878)](LICENSE)

Also known as 星幕. Built with Electron and TypeScript for **Windows 10 / 11 x64**. The application interface is currently in Chinese.

## Features

- A live workbench that puts room connection first, followed by daily or session statistics, recent gifts and official gameplay data status. Daily totals roll over at local midnight and restore saved records. Quick switches show their current state, and pending records have a direct review action.
- Independent gift typography, avatar, artwork and animation sizing. Chat, gifts and status share aligned edges; official banners blend into the full card background.
- Consistent page fades, moving selection indicators and short control transitions. Returning to a page preserves its scroll position. The workbench and settings contain no preview cards or demo messages.
- Searchable recent interactions with a review filter and separate explanations for reward association and missing prices. Uses official Three Kingdoms, Exotic Merchant, Dream Bus and seasonal configurations.
- Transparent windows, multiple displays, always on top, mouse passthrough and remembered positions.
- Upward message stream and edge modes with smooth nonlinear motion and adjustable speed. Respects reduced motion.
- Two motion choices, smooth and minimal, with duration, intensity and number animation controls. Chat backgrounds span the full message column and all chat content is left-aligned. Message entrance and stream movement use separate coordinates.
- Edge messages arrive immediately and move upward together. A gift can remain at the top while messages below continue moving.
- Transparent gift rows, clear amounts and value colors. Lottery spending, received rewards and unknown prices remain distinct.
- Douyu gift skins, official banners, VAP and SVGA animations with quality levels and independent controls, matched to the actual event and catalog. Unsupported animation formats fall back to images.
- Diamond fan subscriptions and renewals show the standard price for the announced number of months. Promotional charges depend on the order. The standard price is excluded from spending totals.
- High-energy, moderator, selected-user and keyword chat highlights with separate appearance and animation controls. High-energy messages show the price in Fish Fins when Douyu provides it.
- Standard, diamond fan, meme and room emotes, with plain text fallback.
- An optional persistent statistics bar with independent position, size and opacity.
- Daily records, per-user gifts and recorded spending, optional chat history, and Excel export.
- Configurable cache location and a cleanup confirmation showing what can be removed and what is preserved.

High-energy message text is shown only when a new event is received and Douyu returns its content. Platform responses and supported media formats determine which official effects are available.

## Getting started

1. Download the Windows x64 portable package from [Releases](https://github.com/qxpdev/Starveil/releases). For regular use, extract the complete `.zip` once and run `星慕.exe` inside. The single `.exe` also works, with an extraction step on each launch. Node.js is not required. Older releases may use the Chinese name 星幕.
2. Check or replace the room ID in **直播工作台**, or paste a room URL, then click **开启桌面弹幕** to start the overlay.
3. Use **互动记录** to inspect gifts, and **设置** to customize the app. Appearance sliders update the overlay as you drag; the **已保存** status confirms persistence after release.
4. Closing the main window minimizes the app to the system tray. Use **退出** in the tray menu to quit completely before upgrading.

The initial preset uses the right screen edge, 18px text, 1.0 line height, 14px message corners, 90% gift background opacity and a persistent bottom statistics bar. One background slider controls both official banners and plain backing colors, including full transparency. The overlay starts disabled; daily statistics are enabled and chat text storage is disabled. Existing saved settings take precedence.

Free gifts are excluded from new statistics, recent interactions and gift history by default. Enable **统计并记录免费礼物** under **礼物与连击 → 展示与合并** to include future gifts. Existing history is preserved, and overlay visibility remains independently controlled by **显示免费礼物**.

Enable chat text storage separately if you need to review past messages. Recorded spending covers events received locally in the selected room; it cannot recover offline activity or earlier messages. Lottery rewards are recorded separately from spending.

Recent interactions keep up to 160 complete groups and 5,000 raw gift events. They survive reconnecting to the same room, and clear on a room/source change or app exit. Saved history is separate. Ambiguous rounds remain unassigned. The current seasonal config for 拾月笺 has no verified prize pool, so matching requires an explicit source in the reward event. Interface icons use Lucide; viewer message content remains unchanged.

## Storage and upgrades

Settings and records stay in `%APPDATA%/douyu-danmaku-overlay/`, including after the Starveil rename:

```text
config.json              Settings and manual gift prices
config.json.bak          Previous valid configuration
cache-paths.json          Known cache locations
statistics/              Daily, user and gift records
statistics/danmaku/      Chat text saved after opting in
cache/                   Resource and runtime caches
```

Custom cache locations use an owned `xingmu-cache` subdirectory and take effect after restart. Cleanup asks for confirmation and preserves settings, manual prices, statistics and saved chat. The legacy data and cache identifiers remain stable for compatibility.

See the [usage guide in Chinese](docs/usage.md) for migration, accounting rules and media sources.

## Development and releases

Requires Windows, Node.js 20+ and pnpm 9.15.9. CI uses Node.js 22. The Windows desktop-state helper is compiled with the .NET Framework C# compiler included in Windows.

```powershell
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm test
pnpm dist
pnpm release:notes
```

`pnpm dist` writes the Windows portable EXE and ZIP, their SHA-256 files and license notices to `release/`, verifies packaged dependencies and notices, and removes build intermediates. `pnpm release:notes` generates notes for the package version from the changelog.

The Windows CI workflow checks and builds the app. The separate release workflow is started manually for an existing version tag and creates a **draft** with artifacts for review. See [publishing instructions](docs/PUBLISHING.md).

## Credits and license

Starveil is derived from [qianjiachun/douyu-danmaku-overlay](https://github.com/qianjiachun/douyu-danmaku-overlay) and also references [qianjiachun/douyu-monitor/remix](https://github.com/qianjiachun/douyu-monitor/tree/main/remix). Both projects are by **小淳 (qianjiachun)** and licensed under **MIT**.

Distributed under [MIT](LICENSE). [Third-party notices](THIRD_PARTY_NOTICES.md) retain both upstream copyright notices and full licenses and are included in Windows distributions.
