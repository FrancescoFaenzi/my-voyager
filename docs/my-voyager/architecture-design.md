# Specifiche, Ingegnerizzazione e Design (`my-voyager`)

## 1. Obiettivo e Requisiti del Sistema

**`my-voyager`** trasforma upstream Voyager in una piattaforma di produttività **Single-Vendor / Zero-Third-Party-Egress** confinata all'ecosistema Google.

### Requisiti funzionali (cosa fa)

- **Google Gemini (`gemini.google.com`):** cartelle, timeline conversazione, esportazione chat (Markdown, JSON, PDF/stampa senza screenshot `<all_urls>`), copia formule LaTeX, quote reply, diagrammi (Mermaid, ECharts, WaveDrom), larghezza/tipografia di lettura, modalità Vim/invio personalizzato, bozze locali, eliminazione batch, effetti visivi, Prompt Library, esportazione Deep Research, rimozione watermark immagini, fork conversazioni, blocco modello predefinito, contatore utilizzo, fix Markdown, plugin JSON locali e sync opzionale su Google Drive.
- **Gemini for Enterprise (`business.gemini.google`):** sola Prompt Library.
- **Google AI Studio (`aistudio.google.com`, `aistudio.google.cn`):** cartelle, copia formule, tasto invio, eliminazione batch, effetti visivi, Prompt Library, plugin JSON locali.
- **Siti non-Google:** l'estensione resta **completamente cieca e inerte**; il popup mostra esclusivamente l'avviso statico `geminiOnlyNotice`.

### Requisiti non funzionali di sicurezza (cosa NON deve mai fare)

1. **Zero egress verso domini di terze parti:** nessuna chiamata verso `voyager.nagi.fun` (annunci remoti, catalogo dinamico, relay OAuth), `api.github.com` (controllo release) o altri endpoint esterni.
2. **Zero traffico loopback (`127.0.0.1` / `localhost`):** nessun bridge locale verso IDE o agent esterni.
3. **Zero permessi ampi o opzionali su host non-Google:** rimossi `optional_host_permissions`, `declarativeContent` e registrazione dinamica di content script (`chrome.scripting.registerContentScripts`).
4. **Zero attività cross-site:** nessun supporto/osservatore su ChatGPT, Claude, DeepSeek, Kimi o siti custom dell'utente; nessun handoff cross-tab da Research Pack.
5. **Preservazione dei dati locali:** nessuna distruzione silenziosa dei dati preesistenti in `localStorage` / `chrome.storage`; mantenuta la pulizia one-time di eventuali permessi legacy (`<all_urls>`, custom websites).

---

## 2. Architettura a 4 Layer (High-Level Design)

```mermaid
flowchart LR
  subgraph Host["Pagine Browser"]
    G["Google Gemini & AI Studio"]
    NG["Qualsiasi Sito Non-Google"]
  end

  subgraph Ext["Estensione Chrome (my-voyager)"]
    CS["Content Script Entry<br/>isStaticallyInjectedHost()"]
    BG["Background Service Worker<br/>OAuth / Storage / Lifecycle"]
    PU["Popup React UI"]
    ST["chrome.storage + localStorage"]
  end

  subgraph Google["Servizi Google"]
    ID["chrome.identity.getAuthToken"]
    GD["Google Drive API"]
  end

  G -->|"Match statico manifest"| CS
  NG -.->|"Nessun match / Uscita immediata"| CS
  NG -.->|"Solo geminiOnlyNotice"| PU
  CS <--> BG
  CS <--> ST
  PU <--> BG
  BG -->|"OAuth nativo"| ID --> GD
```

### Principi architetturali

- **Defense-in-Depth su due livelli:** anche se un URL non-Google raggiungesse il codice per errore, i guard runtime (`isStaticallyInjectedHost(location.hostname)` in `src/pages/content/index.tsx` e `isPluginSite` in `src/pages/popup/Popup.tsx`) terminano subito l'esecuzione.
- **Stub sicuri invece di rimozioni fragili sui contratti interni:** le interfacce di messaggistica background (`runtimeMessageRouting.ts`, `researchPackHandoff.ts`, `bridgeOwnerStart.ts`) rispondono in modo deterministico (`false`, `{ ok: false, reason: 'unavailable' }`, `{ feed: null }`) evitando errori non gestiti nei chiamanti e nei test.
- **Pulizia difensiva legacy:** `cleanupLegacyGeneratedUiCapturePermission()` revoca eventuali grant `<all_urls>` rimasti da versioni precedenti senza mai richiederne di nuovi.

---

## 3. Ingegnerizzazione Low-Level per Componente

### 3.1 Manifest e Build Configs

| File                                 | Modifica Low-Level                                                                                                                                                              | Garanzia risultante                                           |
| :----------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :------------------------------------------------------------ |
| `manifest.json`, `manifest.dev.json` | Rimossi `optional_host_permissions`, `claude-usage-observer.js`, `host_permissions` di terze parti in dev; `web_accessible_resources[0].matches` ristretto ai 4 host Google AI. | Zero fingerprinting e zero accesso esteso anche in dev build. |
| `vite.config.chrome.ts`              | Rimosso `'declarativeContent'` da `permissions`.                                                                                                                                | Nessun rule engine passivo su URL esterni.                    |
| `vite.config.firefox.ts`             | `FIREFOX_SAKURA_RENDERER_MATCHES` ristretto ai 4 host Google AI.                                                                                                                | Parità di isolamento su Firefox.                              |
| `vite.config.safari.ts`              | `enableSafariUpdateCheck = false`; rimosso override `optional_host_permissions`.                                                                                                | Nessun check esterno su Safari.                               |

### 3.2 Background Service Worker (`src/pages/background/`)

- **`siteAccessRegistration.ts`**: `doSyncCustomContentScripts()` e `doSyncPluginContentScripts()` deregistrano gli script dinamici/custom/observer esistenti e sincronizzano `syncShadowKeyGuardRegistration` con lista vuota; `permissionAdded()` non salva `gvPromptCustomWebsites`.
- **`promptNudgeRegistration.ts`**: `syncPromptNudgeIcon()` svuota esclusivamente eventuali regole `chrome.declarativeContent.onPageChanged`.
- **`generatedUiCapture.ts`**: `ensureGeneratedUiCapturePermission()` ritorna `false`; `gv.generatedUi.captureVisibleTab` ritorna `{ ok: false, error: 'capture_unavailable' }`.
- **`bridge/bridgeOwnerStart.ts`**: `startBridgeOwner()` cancella l'alarm `'gv-bridge-wake'` e passa `null` a `createBridgeRuntimeMessageHandler`.
- **`pageRuntimeMessages.ts` & `runtimeMessageRouting.ts`**: rimossi `gv.syncToIDE`, `gv.checkSyncStatus` e chiamate `fetch` verso `127.0.0.1`.
- **`researchPackHandoff.ts`**: `isHandoffReceiverReady()` ritorna `false`; `handleResearchPackHandoffMessage()` restituisce `unavailable`; no-op per apertura tab e timer.

### 3.3 Core Network, Sync & Telemetry (`src/core/`, `src/features/`)

- **`src/features/announcements/background.ts`**: disabilitato fetch remoto annunci (`{ feed: null, state }`).
- **`src/features/plugins/remote/hostCatalogRefresh.ts`**: disabilitato fetch verso `https://voyager.nagi.fun/catalog` (`status: 'skipped'`).
- **`src/core/services/googleOAuthWebFlow.ts`**: rimosso `GOOGLE_OAUTH_RELAY_URL` (`https://voyager.nagi.fun/oauth/callback/`); su Chromium il flusso web ritorna `null`, usando esclusivamente `chrome.identity.getAuthToken`.
- **`src/features/contextSync/services/SyncService.ts`**: rimosse URL/probe `127.0.0.1`; `checkServerStatus()` ritorna `false`.
- **`src/core/utils/browser.ts`**: `shouldShowSafariUpdateReminder()` ritorna `false`.

### 3.4 Content Script & Popup (`src/pages/content/`, `src/pages/popup/`)

- **`src/pages/content/index.tsx`**: `startDevSettingsBridge()`, `initializeFeatures()` e entrypoint IIFE escono immediatamente se `!isStaticallyInjectedHost(location.hostname)`.
- **`src/pages/content/prompt/promptManagerEngine.ts`**: `readPromptCoverage()` ritorna `false`; `followCoverage()` è no-op.
- **`src/pages/content/export/generatedUiScreenshots.ts`**: rimossi `ensureGeneratedUiScreenshotPermission` e catture tab, mantenuta la pulizia dei placeholder.
- **`src/pages/content/researchPack/panel.ts`**: omessi i pulsanti `"Continue in ChatGPT / Claude"`.
- **`src/pages/popup/Popup.tsx`**: su `isPluginSite` mostra solo un `<Card>` con `t('geminiOnlyNotice')` e imposta `allowPluginSite: false` su `cloudSync` e `keyboardShortcuts`.
- **`usePopupReleaseInfo.ts`**, **`useCustomWebsites.ts`**, **`PromptManagerSettingsCard.tsx`**, **`ContextSyncPanel.tsx`**, **`officialPluginEntries.ts`**, **`nativeSiteCapabilities.ts`**, **`popupSettingsSearchIndex.ts`**: eliminato polling GitHub Releases (`api.github.com`), nascosto `geminiContextSync` (`eligible: () => false`) e disabilitate aggiunta/toggle di siti custom.
