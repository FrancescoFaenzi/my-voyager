<div align="center">
  <img src="docs/public/logo.png" alt="Voyager logo" width="112" height="112">
  <h1>my-voyager (Hardened Privacy Edition)</h1>
  <p><b>Make Google Gemini &amp; AI Studio yours — with zero non-Google egress or cross-site activity.</b></p>
  <p>A security-hardened, strictly Google-scoped fork of <a href="https://github.com/voyager-crew/voyager">Voyager</a> for <b>Google Gemini</b> and <b>Google AI Studio</b>.<br>Completely inert outside Google AI hosts. All third-party AI site adapters, custom-site injection, optional/broad host permissions, remote polling, and localhost bridges have been removed.</p>

  <p>
    <img src="https://img.shields.io/badge/License-GPL--3.0-blue?style=flat-square" alt="License: GPL-3.0">
    <img src="https://img.shields.io/badge/Scope-Google%20Ecosystem%20Only-2ea44f?style=flat-square" alt="Scope: Google Ecosystem Only">
    <img src="https://img.shields.io/badge/Privacy-Zero%20Third--Party%20Egress-2ea44f?style=flat-square" alt="Privacy: Zero Third-Party Egress">
    <img src="https://img.shields.io/badge/Build-GitHub%20Actions%20Cloud%20CI-2088FF?style=flat-square&logo=githubactions&logoColor=white" alt="Build: GitHub Actions">
    <img src="https://img.shields.io/badge/Runtime-Chrome%20Unpacked-4285F4?style=flat-square&logo=googlechrome&logoColor=white" alt="Chrome Unpacked">
  </p>

  <p>
    <a href="#security--privacy-hardening">Security &amp; Privacy Hardening</a> ·
    <a href="#what-you-get">Features</a> ·
    <a href="#install-zero-local-toolchain">Install</a> ·
    <a href="#verification">Verify</a> ·
    <a href="#credits--license">License</a>
  </p>
</div>

---

## Why This Fork Exists

Upstream **Voyager** is a comprehensive open-source productivity suite for web-based AI platforms, but its default architecture includes mechanisms incompatible with a strict zero-trust, single-vendor browser policy: background polling to external domains, dynamic remote plugin catalog refreshes, GitHub release update polling, a third-party OAuth web-flow relay, optional `<all_urls>` capture and non-Google host permissions, arbitrary custom-website script injection, and an unauthenticated localhost HTTP bridge (`127.0.0.1`) to desktop tools.

**`my-voyager`** eliminates all non-Google network egress, host permissions, and third-party site behaviors at the source and manifest levels, and compiles cleanly in the cloud via GitHub Actions—so you never need local JavaScript build tools to inspect or verify what runs in your browser.

---

## Security &amp; Privacy Hardening

This fork builds on the initial egress removals (PR `#1`, merge commit `2d4074c` / `24532f4`, and audit `44a06d9`) with complete **Google-ecosystem-only containment**:

| Risk Vector                                                | Upstream Behavior                                                                                                                                                                                                                                           | Hardening Applied in `my-voyager`                                                                                                                                                                                                                                                                                                                                                                                                           | Security Impact                                                                                                                                |
| :--------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------- |
| **Non-Google Sites &amp; Optional Host Permissions**       | Supported ChatGPT, Claude, DeepSeek, Kimi, and arbitrary user-added websites via `optional_host_permissions` (`chatgpt.com`, `<all_urls>`, `127.0.0.1`), `declarativeContent`, and dynamic script registration (`chrome.scripting.registerContentScripts`). | Removed `optional_host_permissions`, `declarativeContent`, non-Google dev `host_permissions`, `claude-usage-observer.js`, dynamic/custom site script registration (`siteAccessRegistration.ts`, `promptNudgeRegistration.ts`, `promptManagerEngine.ts`), and custom-website UI (`PromptManagerSettingsCard.tsx`, `useCustomWebsites.ts`). Content script entrypoints exit immediately outside Google AI hosts (`isStaticallyInjectedHost`). | Extension is completely blind and inert on all non-Google tabs and websites; zero broad or optional host permissions exist in built manifests. |
| **Web Accessible Resources &amp; Popup Exposure**          | Exposed internal extension bundles/locales to non-Google sites in `web_accessible_resources` (and Firefox `sakuraRenderer`), and rendered plugin/settings controls on third-party AI sites.                                                                 | Scoped `web_accessible_resources` (and Firefox `sakuraRenderer`) strictly to the four Google AI origins; non-Google tabs show only a static Google-only notice in `Popup.tsx`.                                                                                                                                                                                                                                                              | Prevents web fingerprinting via extension resource URLs on non-Google sites and removes cross-site popup interactions.                         |
| **`<all_urls>` Generated UI Tab Capture**                  | Requested `<all_urls>` permission at runtime and captured visible tab screenshots during Generated UI export.                                                                                                                                               | Disabled `<all_urls>` permission requests and `captureVisibleTab` capture (`generatedUiCapture.ts`, `generatedUiScreenshots.ts`) while keeping one-time cleanup revocation for any legacy `<all_urls>` grant.                                                                                                                                                                                                                               | Eliminates blanket `<all_urls>` read/screenshot access across tabs.                                                                            |
| **Localhost Bridges (`127.0.0.1`) &amp; IDE Context Sync** | Probed/dispatched conversation data to `http://127.0.0.1` via Local Bridge (`bridgeOwnerStart.ts`), `SyncService.ts`, `ContextSyncPanel.tsx`, and `gv.syncToIDE` / `gv.checkSyncStatus`.                                                                    | Removed `127.0.0.1` permission and localhost fetches, disabled `startBridgeOwner`, removed `gv.syncToIDE` / `gv.checkSyncStatus` background message handlers, and hid the Context Sync popup entry.                                                                                                                                                                                                                                         | Closes browser-to-localhost sandbox bypasses and eliminates unauthenticated loopback traffic.                                                  |
| **Remote Announcements &amp; Catalog Polling**             | `announcements/background.ts` and `hostCatalogRefresh.ts` fetched announcement feeds and live plugin manifests from `voyager.nagi.fun`.                                                                                                                     | Replaced announcement fetch/retry logic with `{ feed: null, state }` and disabled outbound catalog fetches.                                                                                                                                                                                                                                                                                                                                 | Eliminates background telemetry pings and post-install remote manifest changes.                                                                |
| **Third-Party OAuth Relay**                                | `googleOAuthWebFlow.ts` fell back to redirecting Google OAuth flows through `https://voyager.nagi.fun/oauth/callback/` on Chromium.                                                                                                                         | Removed the `voyager.nagi.fun` Chromium relay fallback; Chromium Google Drive auth uses native `chrome.identity.getAuthToken` directly with Google.                                                                                                                                                                                                                                                                                         | Prevents OAuth redirect exposure to a third-party domain.                                                                                      |
| **GitHub Release &amp; Safari Update Polling**             | `usePopupReleaseInfo.ts` polled `https://api.github.com/repos/voyager-crew/voyager/releases/latest` when opening the popup; Safari builds checked update reminders.                                                                                         | Removed the GitHub Releases `fetch` and caching in `usePopupReleaseInfo.ts`; disabled `enableSafariUpdateCheck` and `shouldShowSafariUpdateReminder()`.                                                                                                                                                                                                                                                                                     | Eliminates popup-triggered third-party version telemetry calls.                                                                                |
| **Cross-Site Research Pack Handoff**                       | Research Pack panel included `"Continue in ChatGPT"` and `"Continue in Claude"` tab-opening/clipboard handoff (`panel.ts`, `researchPackHandoff.ts`).                                                                                                       | Removed the third-party handoff buttons and disabled background handoff routing (`isHandoffReceiverReady` returns `false`).                                                                                                                                                                                                                                                                                                                 | Prevents outbound cross-site tab spawning and prompt handoff outside Google.                                                                   |

### Built Chrome Manifest Footprint

After running `bun run build:chrome`, `dist_chrome/manifest.json` contains:

- **`permissions`:** `storage`, `identity`, `scripting`, `alarms`, `activeTab`, `unlimitedStorage` (`declarativeContent` removed)
- **`optional_permissions`:** `notifications`
- **`optional_host_permissions`:** **None**
- **`host_permissions`:** Strictly Google-owned origins (`gemini.google.com`, `business.gemini.google`, `aistudio.google.com`, `aistudio.google.cn`, `*.googleapis.com`, `accounts.google.com`, `*.googleusercontent.com`, `lh3.google.com`, `*.ggpht.com`)
- **`content_scripts` &amp; `web_accessible_resources`:** Restricted strictly to `https://gemini.google.com/*`, `https://business.gemini.google/*`, `https://aistudio.google.com/*`, and `https://aistudio.google.cn/*`

### What Is Preserved vs. Intentionally Disabled

- **Preserved (Google AI hosts &amp; Google OAuth/Drive only):** Folders, conversation timeline, chat export (Markdown, JSON, PDF/print), LaTeX formula copy, quote reply, Mermaid/ECharts/WaveDrom diagrams, reading width &amp; typography, Vim input keys, send-key behavior (`Ctrl+Enter` / `Enter`), draft auto-save, batch delete, visual effects, Prompt Library, Deep Research export, watermark-free image refinement, chat forks, default model lock, Markdown fix, local declarative JSON plugins, and user-initiated Google Drive sync (only when you explicitly sign in via `chrome.identity`).
- **Intentionally Disabled:** All non-Google AI sites (ChatGPT, Claude, DeepSeek, Kimi), custom user-added websites, Local Bridge / IDE Context Sync (`127.0.0.1`), remote announcements, remote plugin catalog updates (`voyager.nagi.fun`), Chromium OAuth web-flow relay (`voyager.nagi.fun`), GitHub update polling (`api.github.com`), Safari update reminders, `<all_urls>` Generated UI tab screenshots, and Research Pack `"Continue in ChatGPT / Claude"` handoff.

---

## How It Works

Voyager separates three layers across Google Gemini and Google AI Studio:

- **Sites:** Definitions mapping semantic page regions (sidebar, messages, composer) on Google Gemini (`gemini.google.com`, `business.gemini.google`) and Google AI Studio (`aistudio.google.com`, `aistudio.google.cn`).
- **Primitives:** Built-in local capabilities (timeline, folders, formula copy, diagrams, export).
- **Plugins:** Declarative JSON definitions applying primitives and CSS to semantic targets—stored strictly in local browser storage, with zero remote catalog execution.

> **Fork note:** Because automatic remote catalog updates are disabled in `my-voyager`, site-selector updates after Gemini or AI Studio UI changes are applied explicitly by syncing from upstream, auditing the diff, and rebuilding via GitHub Actions.

---

## What You Get

● enabled out of the box · ○ toggleable in the extension popup

| Feature                               | Gemini | AI Studio |
| :------------------------------------ | :----: | :-------: |
| Folders                               |   ●    |     ●     |
| Timeline                              |   ●    |           |
| Export                                |   ●    |           |
| Formula copy                          |   ●    |     ●     |
| Quote reply                           |   ●    |           |
| Diagrams (Mermaid, ECharts, WaveDrom) |   ●    |           |
| Reading width &amp; typography        |   ○    |           |
| Vim keys in input box                 |   ○    |           |
| Send key behavior                     |   ○    |     ○     |
| Draft auto-save                       |   ○    |           |
| Batch delete                          |   ●    |     ●     |
| Visual effects (snow, rain, sakura)   |   ○    |     ○     |
| Prompt Library                        |   ●    |     ●     |
| Local JSON plugins                    |   ○    |     ○     |

**Gemini-specific extras:**

- Deep Research export, watermark-free image refinement, conversation forks, default model selection, usage counter, and Markdown rendering fixes.

> [!NOTE]
> On `business.gemini.google` (Gemini for Enterprise), only the Prompt Library runs. All non-Google websites are intentionally unsupported and show only a Google-only notice in the popup.

---

## Install (Zero Local Toolchain)

You do **not** need to install Bun, Node.js, or any build tools locally, and **no GitHub login is required**. Every push to `main` automatically compiles the extension via `.github/workflows/build-extension.yml` and publishes a ready-to-use ZIP under GitHub Releases.

1. Open the **[Releases](https://github.com/FrancescoFaenzi/my-voyager/releases/latest)** page and download **`voyager-chrome-extension.zip`** under **Assets** _(no login required)_.
2. Extract the ZIP archive into a permanent local folder (do not delete this folder after loading).
3. Open Chrome and navigate to `chrome://extensions/`.
4. Enable **Developer mode** (toggle in the top-right corner).
5. Click **Load unpacked** (top-left) and select the extracted folder containing `manifest.json`.

<details>
<summary>Optional: Local Build Instructions (Requires Bun)</summary>

If you prefer to compile locally instead of downloading the pre-built Release asset:

```bash
# Clone with full Git history (required by vite.config.base.ts for catalog revision metadata)
git clone https://github.com/FrancescoFaenzi/my-voyager.git
cd my-voyager

# Install dependencies and build for Chrome (or use build:all for Chrome, Firefox, and Safari)
bun install
bun run build:chrome
```

The compiled unpacked extension is emitted to `dist_chrome/`. Load `dist_chrome/` via `chrome://extensions/` → **Load unpacked**.

</details>

---

## Verification

To independently confirm the integrity and containment of your build:

1. **Manifest Audit:** Inspect `dist_chrome/manifest.json` and confirm `optional_host_permissions` is absent, `declarativeContent` is not in `permissions`, and `host_permissions` / `content_scripts` / `web_accessible_resources` contain only Google domains.
2. **Build Provenance:** Inspect `.github/workflows/build-extension.yml` to verify the cloud runner checks out the full repository (`fetch-depth: 0`), installs dependencies via `oven-sh/setup-bun@v2`, executes `bun run build:chrome`, and packages `dist_chrome/`.
3. **Runtime Network &amp; Page Check:**
   - In `chrome://extensions/`, click **Inspect views → service worker** on the loaded extension and open the **Network** tab. Confirm zero outbound requests to `voyager.nagi.fun`, `api.github.com`, `127.0.0.1`, or any non-Google host.
   - Open any non-Google website and click the Voyager toolbar icon: the popup displays only the Google-only notice, and DevTools confirms zero Voyager DOM injections or listeners on the page.

---

## Credits &amp; License

This repository is a privacy-hardened derivative of **[voyager-crew/voyager](https://github.com/voyager-crew/voyager)**, originally created by **Jesse Zhang** and the Voyager contributors.

Upstream inspirations and third-party components:

- **[ChatGPT Conversation Timeline](https://github.com/Reborn14/chatgpt-conversation-timeline)** — Original timeline navigation concept.
- **[gemini-watermark-remover](https://github.com/journey-ad/gemini-watermark-remover)** / **[GeminiWatermarkTool](https://github.com/allenk/GeminiWatermarkTool)** — Image refinement logic (MIT notices retained in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)).
- **[Gemini Helper](https://greasyfork.org/scripts/558318-gemini-helper)** — Default-model locking interaction concepts.
- **[cordis](https://github.com/cordiverse/cordis)** — Fiber-style effect/disposal lifecycle design (`PluginScope`).

### License

Licensed under **GPL-3.0**, in full compliance with the upstream Voyager license. Third-party MIT notices are retained in [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md).

Gemini and Google AI Studio are trademarks of Google LLC. Claude is a trademark of Anthropic, PBC. ChatGPT is a trademark of OpenAI, Inc. This project is independent and is not affiliated with, endorsed by, or sponsored by any of these companies.
