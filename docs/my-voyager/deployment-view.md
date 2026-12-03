# Deployment View (High-Level & Low-Level)

Questo documento descrive come sono disposti, compilati, distribuiti, monitorati e eseguiti tutti i componenti di **`my-voyager`**.

---

## 1. High-Level Deployment View

L'ecosistema completo si articola in quattro nodi logici indipendenti:

```mermaid
flowchart TB
  subgraph Client["1. Postazione Utente"]
    BR["Browser Chrome / Edge / Firefox / Safari<br/>Unpacked Extension o ZIP Release"]
    MBL["GitHub Mobile App<br/>Notifiche Push VOYAGER"]
  end

  subgraph GoogleCloud["2. Ecosistema Google (Unico Esterno Autorizzato)"]
    GAI["gemini.google.com / business.gemini.google<br/>aistudio.google.com / aistudio.google.cn"]
    GOA["accounts.google.com & *.googleapis.com<br/>Google Drive Sync (opt-in)"]
  end

  subgraph GitHub["3. GitHub (FrancescoFaenzi/my-voyager)"]
    REPO["Repository Git (main + tag immutabili)"]
    ACT["GitHub Actions Runner (ubuntu-latest)<br/>Build Chrome Extension + Security + VOYAGER Notifier"]
    REL["GitHub Releases<br/>Latest: vX.Y.Z-google-only-SHA<br/>Legacy: v2.2.1-multi-site"]
    ISS["Issue Fissata #2<br/>VOYAGER — Live Activity & Operations Feed"]
  end

  subgraph DevCloud["4. Ambiente Sviluppo Cloud"]
    AG["Antigravity VM (Ubuntu 24.04 effimera)<br/>.agents/environment.json + /home/antigravity/env-setup.sh"]
  end

  BR <-->|"Content Scripts + UI Locale"| GAI
  BR <-->|"OAuth nativo + Sync esplicito"| GOA
  AG -->|"git push main"| REPO
  REPO -->|"Trigger CI/CD"| ACT
  ACT -->|"Pubblica ZIP Option B"| REL
  ACT -->|"Commento bot VOYAGER + @FrancescoFaenzi"| ISS
  ISS -->|"Push Notification"| MBL
  REL -->|"Download ZIP manuale"| BR
```

### Responsabilità dei nodi

1. **Browser Utente:** esegue esclusivamente il pacchetto compilato `dist_chrome/` (`voyager-chrome-extension.zip`). Non dipende da server esterni di Voyager né da Antigravity.
2. **GitHub (`FrancescoFaenzi/my-voyager`):** è la **Single Source of Truth** per codice sorgente, workflow automatici, artefatti compilati (Releases), Issue Feed delle notifiche e questa documentazione.
3. **GitHub Actions + Mobile App:** compila il bundle al posto del PC locale, mantiene lo storico delle release (`Option B`) e spinge notifiche in tempo reale su GitHub Mobile App.
4. **Antigravity Project VM:** ambiente cloud effimero di sviluppo/automazione; è privo di stato critico esclusivo e si auto-rigenera ad ogni nuova conversazione.

---

## 2. Low-Level Deployment View

### 2.1 Artefatti di compilazione e bundle Vite (`dist_chrome/`)

Il comando `bun run build:chrome` (`vite build --config vite.config.chrome.ts`) legge `vite.config.base.ts` e `manifest.json` generando `dist_chrome/`:

| Entry / Artefatto             | Sorgente                                                                                                  | Scopo a Runtime                                                                                                                                                                                                                   |
| :---------------------------- | :-------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manifest.json`               | `manifest.json` + override `vite.config.*.ts`                                                             | Definisce permessi minimi (`storage`, `identity`, `scripting`, `alarms`, `activeTab`, `unlimitedStorage`, opt `notifications`), `optional_host_permissions` assente, `host_permissions` e `web_accessible_resources` solo Google. |
| Service Worker (`background`) | `src/pages/background/index.ts`                                                                           | Gestisce routing messaggi, cleanup legacy, Google Drive sync, notifiche completamento risposta.                                                                                                                                   |
| Content Script Isolato        | `src/pages/content/index.tsx`                                                                             | Avvia `PluginHost`, `cleanupManager`, timeline, cartelle, export, prompt manager solo se `isStaticallyInjectedHost(location.hostname)`.                                                                                           |
| MAIN-world observers          | `fetch-interceptor.js`, `usage-observer.js`, `conversation-history-observer.js`, `shadowKeyGuardEntry.ts` | Iniettati esclusivamente sui match Google Gemini / AI Studio dichiarati nel manifest.                                                                                                                                             |
| Popup React                   | `src/pages/popup/Popup.tsx`                                                                               | UI impostazioni locali; su tab non-Google renderizza solo `geminiOnlyNotice`.                                                                                                                                                     |

### 2.2 Storage & Persistenza Browser

- **`chrome.storage.sync`**: preferenze leggere (interruttori feature, impostazioni layout, chiavi Prompt/Timeline/Export) sincronizzabili sul profilo browser.
- **`chrome.storage.local` + `unlimitedStorage`**: dati strutturati pesanti (cartelle, metadati conversazioni, backup primari/emergenza, cronologia prompt, plugin JSON locali).
- **`localStorage` (origin page)**: storage nativo isolato per piattaforma/account (`/u/<index>/`) per cartelle e cache UI.
- **Google Drive AppData/Folder (opzionale)**: attivo solo dopo login manuale dell'utente con `chrome.identity.getAuthToken`.

### 2.3 Pipeline CI/CD & Schema Release `Option B` (`.github/workflows/build-extension.yml`)

```mermaid
sequenceDiagram
  autonumber
  participant Dev as Sviluppatore / Antigravity
  participant GH as GitHub (main)
  participant CI as build-extension.yml
  participant REL as GitHub Releases
  participant NOT as notify-activity.yml
  participant APP as GitHub Mobile App

  Dev->>GH: git push origin main
  GH->>CI: Trigger push (main)
  GH->>NOT: Trigger push (commento "VOYAGER | 🌿 Push...")
  CI->>CI: actions/checkout (fetch-depth: 0) + setup-bun
  CI->>CI: bun install + bun run build:chrome + zip dist_chrome
  CI->>CI: Archive legacy solo se latest esiste e v2.2.1-multi-site manca
  CI->>REL: action-gh-release@v2 -> tag v2.2.1-google-only-<sha> (make_latest: true)
  CI-->>GH: workflow_run (completed)
  GH->>NOT: Trigger workflow_run
  NOT->>ISS: Commento "VOYAGER | ✅/❌ Build Chrome Extension..." + @FrancescoFaenzi
  ISS->>APP: Notifica Push sul telefono
```

#### Dettaglio tecnico di `build-extension.yml`

- **`fetch-depth: 0`**: indispensabile perché `vite.config.base.ts` interroga la storia Git tramite `getCatalogRevision()` per calcolare la revisione del catalogo plugin; un clone shallow farebbe fallire la build.
- **`permissions: contents: write`**: consente al runner di pubblicare la release sul commit corrente `HEAD`.
- **Regola `--verify-tag` vs `--target`**: eventuali rilavorazioni su tag storici già pushati devono usare `--verify-tag` e **mai** `--target <vecchio-commit>`, perché GitHub rifiuta con `HTTP 403: Resource not accessible by integration` i token Actions che confrontano workflow storici senza scope `workflows`.
- **Tag `Option B`**: `v${VERSION}-google-only-${GITHUB_SHA::7}` crea una release distinta per ogni commit su `main`, marcandola **Latest** senza mai sovrascrivere release passate (inclusa `v2.2.1-multi-site`, che conserva l'esatto ZIP pre-isolamento `sha256:0df905ac...`).

### 2.4 Pipeline Notifiche Centralizzate (`.github/workflows/notify-activity.yml`)

- **Workflow `VOYAGER Activity Notifier`**:
  - Ascolta `workflow_run` (`types: [completed]`) su tutti gli altri workflow del repository (`Build Chrome Extension`, `CI`, `Security`, `Release`, `Deploy Docs`, `PR Gate`, `Issue Claim`, `Issue Validator`, `Approve Command`, `Publish Bridge Protocol`, `Update Sponsors`, `Close Stale Issues`), più eventi `push`, `release`, `create`, `delete`, `pull_request`, `issues`.
  - **Anti-loop:** esclude `github.actor == 'github-actions[bot]'`, esclude gli eventi `issues` il cui titolo inizia con `VOYAGER — Live Activity` e non inserisce se stesso in `workflow_run.workflows`.
  - **Auto-healing:** se l'Issue **#2** (`VOYAGER — Live Activity & Operations Feed`) venisse chiusa o eliminata, la step `Locate or create VOYAGER feed issue` ne ricrea automaticamente una nuova e continua a commentare senza interrompere le notifiche.
  - **Payload:** recupera via `gh api repos/$REPO/actions/runs/$ID/jobs` l'esito di ogni job e gli eventuali step falliti, formattando sempre la prima riga come `VOYAGER | <icona> <dettaglio>` seguita da `@FrancescoFaenzi`.

### 2.5 Auto-Idratazione Ambienti Cloud Antigravity

- **Livello Repository (`.agents/environment.json` + `scripts/bootstrap-vm.sh`):** eseguito automaticamente alla creazione di qualsiasi nuova VM connessa al repository; sistema `PATH` (`bun`, `node`, `gh`), esegue `git fetch --unshallow` se il clone è shallow, installa le dipendenze con `bun install --frozen-lockfile` e verifica `bun run typecheck`.
- **Livello Project Antigravity (`/home/antigravity/env-setup.sh`):** persistito dalla piattaforma sul Project; richiama `scripts/bootstrap-vm.sh` e rigenera la Project Skill `/home/antigravity/.agents/skills/my-voyager-continuity/SKILL.md` prima del primo turno di ogni nuova conversazione.
