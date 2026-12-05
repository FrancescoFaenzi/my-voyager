# Admin Manual (Manutenzione del Sistema)

Questo manuale copre la manutenzione tecnica ordinaria e straordinaria di **`FrancescoFaenzi/my-voyager`**.

---

## 1. Regole Strutturali e Vincoli di Repository

Prima di qualunque modifica su codice, test o documentazione:

1. **Limite dimensione file pre-commit (`scripts/check-staged-size.mjs`):**
   - L'hook Git pre-commit blocca qualsiasi file staged superiore a **5.000 token** (`bytes / 4` → **20.000 byte**), inclusi file esistenti modificati (sono esentati lockfile, binari, `.pbxproj`, `.svg`, `dist_*`, snapshot e `src/locales/*/messages.json`).
   - Se un file supera i 20 KB: spezzalo per responsabilità (moduli/helper separati o test divisi per `describe` in `<nome>.<argomento>.test.ts`).
2. **Baseline righe codice (`bun run filesize:check`):**
   - Nessun nuovo file `src/**/*.ts(x)` può superare 1.000 righe e i file in baseline (`scripts/file-size-baseline.json`) non possono crescere.
3. **Convenzione Commit (`commitlint`):**
   - Formato obbligatorio: `<type>(<scope>): <imperative summary>` tutto minuscolo, senza punto finale, max 100 caratteri (es. `fix(popup): hide legacy option`, `docs(my-voyager): update recovery steps`).
4. **Formattazione e Linting:**
   - **Attenzione:** non eseguire `bun run format` globalmente senza argomenti perché riformatta file upstream intoccati. Usa sempre percorsi mirati:
     ```bash
     ./node_modules/.bin/oxfmt <file...>
     ./node_modules/.bin/oxfmt --check <file...>
     ./node_modules/.bin/oxlint <file...>
     ```
   - Nota: `bun run lint:check` globale segnala alcuni `no-unused-vars` preesistenti lasciati intenzionalmente da commit `24532f4` (`announcements/background.ts`, `hostCatalogRefresh.ts`, `hostCatalogRefresh.test.ts`, `contextSync/capture.ts`). Verifica quindi sempre `oxlint` sui file toccati.

---

## 2. Comandi di Verifica Standard

```bash
# TypeScript + checks statici
bun run typecheck
bun run i18n:check
bun run filesize:check
bun run plugin:check
bun run docs:build

# Build estensione
bun run build:chrome   # produce dist_chrome/
bun run build:all      # Chrome + Firefox + Safari

# Test Vitest (eseguire per directory con timeout maggiorato su VM a 2 vCPU)
npx vitest run src/core src/utils src/features/contextSync src/features/export --testTimeout=15000
npx vitest run src/pages/background src/pages/popup --testTimeout=15000
npx vitest run src/pages/content/__tests__ src/pages/content/export src/pages/content/prompt src/pages/content/researchPack --testTimeout=15000
```

> **Nota prestazioni VM:** lanciare `bun run test` intero in una sola chiamata può superare i 10 minuti su VM a 2 CPU; suddividere per cartella o usare `--testTimeout=15000`.

---

## 3. Gestione GitHub Actions & Release (`Option B`)

### `.github/workflows/build-extension.yml`

- Si attiva su `push` verso `main` e `workflow_dispatch` (con `retention-days: 7` sull'artifact Actions temporaneo; gli ZIP definitivi restano per sempre nelle Releases).
- Genera tag univoci `v<version>-google-only-<short_sha>` marcati `make_latest: 'true'`, senza mai sovrascrivere release precedenti né `v2.2.1-multi-site`.
- **Importante per futuri workflow CLI:**
  - Quando crei una release per un tag **già esistente**, usa sempre `--verify-tag` e **non** `--target <commit>`, altrimenti `GITHUB_TOKEN` riceve `HTTP 403: Resource not accessible by integration`.
  - L'eventuale archivio iniziale (`Archive legacy multi-site release...`) salta da solo in 1 secondo ora che `v2.2.1-multi-site` esiste e `latest` è stato rimosso.

### Workflow upstream disabilitati

- Per evitare consumi inutili e notifiche a vuoto, restano attivi solo **`Build Chrome Extension`**, **`Security`** (push + lunedì) e **`VOYAGER Activity Notifier`**.
- Tutti i workflow upstream non necessari sul fork (`Close Stale Issues` — a cui è stato anche rimosso il `cron` in `stale.yml` — `Deploy Docs`, `Release`, `CI`, `PR Gate`, `Issue Claim`, `Issue Validator`, `Approve Command`, `Publish Bridge Protocol`, `Update Sponsors`) sono disabilitati su GitHub Actions.

### `.github/workflows/notify-activity.yml` (`VOYAGER Activity Notifier`)

- Utilizza l'Issue fissata **#2** (`VOYAGER — Live Activity & Operations Feed`).
- Lascia l'Issue `#2` **aperta**: chiudendola il workflow ne aprirà automaticamente una nuova al prossimo evento per non perdere notifiche, creando però una seconda issue.
- Se aggiungi un nuovo workflow in `.github/workflows/`, ricordati di aggiungere il suo `name:` nella lista `on.workflow_run.workflows` dentro `notify-activity.yml`.

---

## 4. Manutenzione del Perimetro _Google-Only_ (Sync da Upstream)

Se in futuro vorrai integrare fix di selettori Gemini / AI Studio da `voyager-crew/voyager`, **non fare merge ciechi**. Dopo ogni sync/cherry-pick verifica obbligatoriamente:

1. **Manifest compilati (`dist_chrome/manifest.json`, `dist_firefox/manifest.json`, `dist_safari/manifest.json`):**
   ```bash
   jq '{permissions, optional_host_permissions, host_permissions, war_matches: [.web_accessible_resources[].matches]}' dist_chrome/manifest.json
   ```
   - `optional_host_permissions` deve essere `null`.
   - `declarativeContent` assente da `permissions`.
   - `host_permissions` e `web_accessible_resources` solo domini Google (`gemini.google.com`, `business.gemini.google`, `aistudio.google.*`, `*.googleapis.com`, `accounts.google.com`, `*.googleusercontent.com`, `lh3.google.com`, `*.ggpht.com`).
2. **Guard codice critici da mantenere invariati:**
   - `src/pages/content/index.tsx`: `isStaticallyInjectedHost(location.hostname)` su dev bridge, `initializeFeatures` e entrypoint IIFE.
   - `src/pages/popup/Popup.tsx`: solo `t('geminiOnlyNotice')` su `isPluginSite`.
   - `src/core/services/googleOAuthWebFlow.ts`: assenza di `voyager.nagi.fun`.
   - `src/pages/popup/hooks/usePopupReleaseInfo.ts`: assenza di `api.github.com`.
   - `src/features/announcements/background.ts` & `src/features/plugins/remote/hostCatalogRefresh.ts`: fetch esterni disabilitati.
   - `src/pages/background/bridge/bridgeOwnerStart.ts`, `SyncService.ts`, `ContextSyncPanel.tsx`: assenza di chiamate `127.0.0.1`.
   - `src/pages/background/generatedUiCapture.ts`, `siteAccessRegistration.ts`, `promptNudgeRegistration.ts`, `researchPackHandoff.ts`: nessuno script dinamico, nessun `<all_urls>`, nessun handoff ChatGPT/Claude.
3. **Esegui sempre i test specifici:**
   - `src/core/utils/__tests__/manifestPermissions.test.ts`
   - `src/pages/popup/__tests__/Popup.siteIsolation.test.tsx`
   - `src/pages/background/__tests__/generatedUiCapture.test.ts`, `researchPackHandoff.test.ts`, `siteAccessLoopback.test.ts`
