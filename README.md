<div align="center">
  <img src="resources/logo.png" alt="Antigravity Relay Logo" width="112" height="112" />
  <h1>Antigravity Relay</h1>
  <p><strong>Zero-downtime multi-account hot switching and unified Gemini &amp; Claude quota dashboard for Antigravity IDE.</strong></p>

  <p>
    <a href="https://github.com/losbancos/antigravity-relay/releases">
      <img src="https://img.shields.io/github/v/release/losbancos/antigravity-relay?style=flat-square&label=Release&color=8b5cf6" alt="GitHub Release" />
    </a>
    <a href="https://github.com/losbancos/antigravity-relay/stargazers">
      <img src="https://img.shields.io/github/stars/losbancos/antigravity-relay?style=flat-square&color=3b82f6" alt="GitHub Stars" />
    </a>
    <a href="LICENSE">
      <img src="https://img.shields.io/badge/License-MIT-f59e0b?style=flat-square" alt="MIT License" />
    </a>
  </p>

  <p>
    <a href="#installation">Installation</a> ·
    <a href="#option-2-install-from-github-source">AI Auto-Install Prompt</a> ·
    <a href="https://github.com/losbancos/antigravity-relay/releases">Download VSIX</a> ·
    <a href="#dashboard-preview">Preview</a> ·
    <a href="#configuration">Configuration</a> ·
    <a href="https://github.com/losbancos/antigravity-relay/issues">Report Issue</a>
  </p>
</div>

---

## Overview

**Antigravity Relay** is an extension for **Antigravity IDE** and VS Code-compatible editors that keeps your AI coding sessions running uninterrupted across multiple Google Antigravity accounts. It monitors all saved accounts together in a unified **Gemini & Claude** quota dashboard (tracking both **5-hour sliding** and **7-day weekly** windows), and hot-swaps active credentials via internal IPC without restarting your IDE window.

| Capability | What It Does |
| --- | --- |
| **Unified Multi-Account Dashboard** | View all accounts side-by-side in **Dashboard** (card grid) or **Table** view with a live summary bar (**Accounts Pool**, **Active Account**, **Best Gemini**, **Best Claude**), instant search, status filters, and sorting. |
| **Consolidated Gemini & Claude Bars** | Merges per-model variants into two clean quota rows (**Gemini** and **Claude**) with color-coded progress bars, effective percentages, reset countdowns, and full per-model breakdown on hover. |
| **Zero-Downtime Hot Switch** | Injects credentials + fires `antigravity.handleAuthRefresh` IPC while preserving open tabs, terminals, and editor state (`hot` mode), with `safe` and `advanced` fallbacks. |
| **Optional Task-Aware Auto-Rotate** | Disabled by default (`antigravityRelay.autoRotateQuota: false`); when enabled in **Tools & Settings**, watches live `trajectorySummaries` (`RUNNING`/`BUSY`) and switches only on `IDLE`. |
| **Local Token Analytics** | Incrementally scans local `~/.gemini/antigravity` logs with zero network overhead to chart gross vs. billed tokens, cache hit rates, and per-model usage. |

---

## Dashboard Preview

<div align="center">
  <p><strong>Unified Multi-Account Dashboard (Card Grid)</strong></p>
  <img src="resources/dashboard-overview.png" alt="Antigravity Relay Unified Dashboard" width="900" />
</div>

<br />

<div align="center">
  <p><strong>Compact Multi-Account Table View</strong></p>
  <img src="resources/dashboard-table.png" alt="Antigravity Relay Table View" width="900" />
</div>

---

## Installation

Choose either of the two installation methods below:

### Option 1: Install from GitHub Releases (`.vsix` — Fastest)

1. Download the latest `antigravity-relay-*.vsix` package from **[GitHub Releases](https://github.com/losbancos/antigravity-relay/releases)**.
2. Install via CLI:

```powershell
antigravity-ide --install-extension antigravity-relay-1.1.5.vsix
```

Or in Antigravity IDE: open **Extensions** (`Ctrl+Shift+X`) → click `...` (Views and More Actions) → **Install from VSIX...** → select the downloaded `.vsix` file, then reload the window.

---

### Option 2: Install from GitHub Source

#### A. One-Click AI Agent Install (Copy & Paste Prompt into Antigravity IDE)

Copy the prompt below and paste it directly into **Antigravity IDE** (or your AI coding assistant) to automatically clone, build, and install the extension:

```text
Install the Antigravity Relay VS Code/Antigravity IDE extension from GitHub repo https://github.com/losbancos/antigravity-relay.git:
1. Clone https://github.com/losbancos/antigravity-relay.git into a temporary directory (e.g. ~/.cache/antigravity-relay-src or %TEMP%\antigravity-relay-src; remove/update any existing temp clone first).
2. Inside the cloned folder, run `npm install --omit=dev` and verify syntax with `npm run check`.
3. Package the extension into a `.vsix` file using `npx --yes @vscode/vsce package`.
4. Install the generated `.vsix` into Antigravity IDE by running `antigravity-ide --install-extension <generated-vsix-path>` (if `antigravity-ide` is not in PATH, locate the Antigravity IDE CLI binary on Windows/macOS/Linux, or as a fallback extract the extension into `~/.antigravity-ide/extensions/` and remove any older version folder).
5. Verify the installation succeeded and tell me to run `Developer: Reload Window` in Antigravity IDE to activate it.
```

#### B. Manual Build from Source

```bash
git clone https://github.com/losbancos/antigravity-relay.git
cd antigravity-relay
npm install --omit=dev
npm run check
npx --yes @vscode/vsce package
antigravity-ide --install-extension antigravity-relay-1.1.5.vsix
```

> **Note:** After installing or updating, run **`Developer: Reload Window`** (`Ctrl+Shift+P`) in Antigravity IDE.

---

## How It Works

```mermaid
flowchart LR
    A["Active Account Poll (default 45s)"] --> B{"Quota <= Threshold\nor 0% / 429?"}
    B -- "No" --> A
    B -- "Yes" --> C{"Agent Task Running?\n(trajectorySummaries)"}
    C -- "Busy" --> D["Show Waiting Indicator\nListen for IDLE"]
    D --> C
    C -- "Idle" --> E["Pick Highest-Quota\nValid Backup Account"]
    E --> F["Hot Switch (DB + CLI + IPC)\n& Show IDE Notification"]
```

---

## Key Features

- **Unified Gemini & Claude Quota Tracking**: Combines 5-hour sliding and 7-day weekly windows into clean **Gemini** and **Claude** pool bars across both **Dashboard** (card grid) and **Table** views, with full model-level details on hover.
- **One-Click Best Account Switching**: The summary strip highlights **Best Gemini** and **Best Claude** across your pool so you can jump to the highest-quota account immediately.
- **Collapsible Tools & Settings Drawer**: Keeps secondary actions (**Token Login**, **Batch Export/Import**, **Import Folder...**, **Model Grouping**, **Target Clients**, **Auto-refresh**, and optional **Auto-Rotate Relay**) neatly tucked away until needed.
- **Anti-Crash & Anti-Bounce Guardrails**: Rate-limits backend subprocess restarts, enforces cooldowns between optional automatic rotations (`4m`) and exhausted/error candidates (`5m` / `15m`), and skips disabled accounts.
- **Cross-Platform Diagnostics**: Windows, macOS, and Linux support with environment checks and rotating switch logs (`%TEMP%/agy_relay_switch_*.log`).

---

## Configuration

Core settings can be edited directly in **Dashboard → Tools & Settings → Auto-Rotate Relay** or in VS Code / Antigravity `settings.json`:

| Setting | Description | Default |
| --- | --- | --- |
| `antigravityRelay.autoRotateQuota` | Automatically hot-switch when active quota drops to or below threshold. | `false` |
| `antigravityRelay.autoRotateThreshold` | Percentage threshold (`0`–`50%`) that triggers auto-rotation. | `5` |
| `antigravityRelay.autoRotateGroup` | Monitored model group (`auto`, `claude`, `gemini`). | `"auto"` |
| `antigravityRelay.autoRotatePollSeconds` | Lightweight active-account poll interval in seconds (`15`–`300`). | `45` |
| `antigravityRelay.maxAutoRotatesPerHour` | Maximum automatic account rotations allowed per hour (`0` for unlimited). | `6` |
| `antigravityRelay.switchMode` | Switching strategy: `hot`, `safe`, or `advanced`. | `"hot"` |

<details>
<summary><strong>All Settings & Commands Reference</strong></summary>

### Additional Settings

| Setting | Description | Default |
| --- | --- | --- |
| `antigravityRelay.autoRefreshInterval` | Full quota refresh interval in minutes (`1`–`60`). | `5` |
| `antigravityRelay.hotRestartLanguageServer` | Restart background language server / hub subprocess during `hot` switches. | `true` |
| `antigravityRelay.targetClient` | Target database(s) to sync (`all`, `ide`, `app_cli`). | `"all"` |
| `antigravityRelay.databasePathOverride` | Custom path to Antigravity IDE `state.vscdb`. | `""` |
| `antigravityRelay.antigravityExecutablePath` | Per-OS executable path overrides (`win32`, `darwin`, `linux`). | `{}` |
| `antigravityRelay.processWaitSeconds` | Process stop/start wait timeout in seconds (`5`–`60`). | `10` |

### Commands (`Ctrl+Shift+P`)

| Command | Description |
| --- | --- |
| `antigravityRelay.openDashboard` | Open the Antigravity Relay dashboard |
| `antigravityRelay.addAccount` | Add a new account via OAuth |
| `antigravityRelay.switchAccount` | Switch to a saved account |
| `antigravityRelay.refreshAccounts` | Refresh account list |
| `antigravityRelay.refreshAccount` | Refresh quota for a specific account |
| `antigravityRelay.refreshAllAccounts` | Refresh quotas for all saved accounts |
| `antigravityRelay.loginWithToken` | Login directly using a Refresh Token |
| `antigravityRelay.exportToken` | Export a single account's Refresh Token |
| `antigravityRelay.batchExportTokens` | Export all saved account tokens as JSON |
| `antigravityRelay.batchImportTokens` | Import multiple account tokens from JSON |
| `antigravityRelay.importAccountsFromFolder` | Import saved accounts from a local backup folder |
| `antigravityRelay.refreshTokenStats` | Rescan local logs and refresh token usage stats |
| `antigravityRelay.diagnoseEnvironment` | Run environment, DB, and executable diagnostics |
| `antigravityRelay.openSwitchLogs` | Open the account switching logs directory |

</details>

---

## Data & Privacy

- Account index, cached quotas, and group preferences are stored locally in `~/.antigravity_relay` (override with `ANTIGRAVITY_RELAY_DATA_DIR`).
- Switch logs are stored locally in your system temp directory (`agy_relay_switch_*.log`).
- No telemetry or third-party analytics endpoints are used—requests communicate strictly with official Google OAuth / Cloud Code endpoints.

---

## Changelog

- **v1.1.5**: Redesigned the Dashboard into a unified multi-account grid & table view with consolidated **Gemini** and **Claude** quota bars, summary strip (**Accounts Pool**, **Active Account**, **Best Gemini**, **Best Claude**), search/filter/sort controls, collapsible **Tools & Settings** drawer, production quota endpoint priority with 403 fallback, and `antigravityRelay.autoRotateQuota` disabled by default (`false`).
- **v1.1.4**: Added `onWebviewPanel:antigravityRelayDashboard` activation event, `switchAck`/`switchDone` handshake with `3.5s` stale-tab auto-recovery notice and `25s` timeout safety, duplicate-panel guard in `DashboardProvider.revive`, and a built-in `Antigravity Relay` OutputChannel.
- **v1.1.3**: Registered `WebviewPanelSerializer` (`DashboardProvider.revive`) so open Dashboard tabs stay responsive across Extension Host restarts, added instant `⏳ Switching...` button feedback, hardened `switchAccount` argument/error handling, and added explicit reload warning when backend restarts hit the safety rate limit.
- **v1.1.2**: Added reset-aware cache sorting (tracking 5h & weekly resets, skipping accounts still waiting for reset, and moving exhausted accounts to the end of the queue), early-stop single-probe candidate validation, randomized poll jitter (±20%), hourly rotation cap (`antigravityRelay.maxAutoRotatesPerHour`), and staggered sequential `refreshAllAccounts`.
- **v1.1.1**: Published to Open VSX (`phuonghuster7.antigravity-relay`), added active `agentModelSorts` filtering and thinking-level variant compaction (`-low`/`-medium`/`-high`/`-xhigh`) across fetcher and Dashboard views.
- **v1.1.0**: Added in-Dashboard **Auto-Rotate Relay** controls, live `Waiting for task` status + last rotation history, and **Import Folder...** backup account merger.
- **v1.0.0**: Standalone release with zero-downtime `hot` switch, task-aware auto-rotation, dual-window quota bars, and local token analytics.

---

## License

[MIT](LICENSE) © Antigravity Relay Contributors
