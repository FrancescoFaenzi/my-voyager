# Procedura di Continuità e Ripristino dell'Ambiente (Disaster Recovery — Anche tra 1 Anno)

Questa guida è autosufficiente e scritta per permettere di **ripartire da zero in meno di 10 minuti**, anche dopo mesi o 1 anno di inattività, anche se tutte le chat e le VM effimere di Antigravity fossero state ritirate (`"the conversation environment is not running"`).

---

## 0. Principio Fondamentale di Continuità

**La VM di Antigravity è usa-e-getta; GitHub è l'unica cosa permanente.**

Tutto ciò che serve per far girare, compilare, testare e notificare `my-voyager` vive permanentemente su:

- Repository: `https://github.com/FrancescoFaenzi/my-voyager`
- Pacchetto estensione pronto (Latest): `https://github.com/FrancescoFaenzi/my-voyager/releases/latest`
- Pacchetto storico multi-sito: `https://github.com/FrancescoFaenzi/my-voyager/releases/tag/v2.2.1-multi-site`
- Issue Feed notifiche `VOYAGER`: `https://github.com/FrancescoFaenzi/my-voyager/issues/2`

---

## Scenario 1 — Antigravity mostra `"the conversation environment is not running"` (VM `retired`)

**Cosa NON devi fare:** non tentare di recuperare la vecchia chat né temere perdite se avevi già fatto `push` su GitHub.

**Procedura (1 minuto, quasi automatica):**

1. Apri Antigravity → seleziona il tuo **Project** collegato a `FrancescoFaenzi/my-voyager`.
2. Apri una **Nuova Conversazione** dentro quel Project.
3. Appena la VM parte, Antigravity:
   - Clona `FrancescoFaenzi/my-voyager`.
   - Esegue automaticamente **`.agents/environment.json`** (`bash scripts/bootstrap-vm.sh`) e **`/home/antigravity/env-setup.sh`**, che:
     - converte l'eventuale clone shallow in repository completa (`git fetch --unshallow`),
     - configura `PATH` (`bun`, `node`, `gh`),
     - installa tutte le dipendenze (`bun install --frozen-lockfile`),
     - verifica `bun run typecheck`,
     - rigenera la skill locale `my-voyager-continuity`.
4. **Prompt consigliato da dare al nuovo agente al primo messaggio (copia e incolla):**
   > _"Leggi `docs/my-voyager/index.md` e `docs/my-voyager/admin-manual.md` per il contesto completo di `my-voyager` (Google-ecosystem-only, release Option B, notifiche VOYAGER) prima di procedere."_
5. **Verifica rapida (se mai l'auto-bootstrap non fosse partito):**
   ```bash
   bash scripts/bootstrap-vm.sh
   git status --short --branch -uall
   ```
   Se esce `Ready: <commit> (main)` senza errori, la nuova VM è operativa al 100%.

_(Nota: se prima della chiusura improvvisa della vecchia chat avevi modifiche NON ancora committate su GitHub, non sono recuperabili dopo il retirement definitivo della VM; ecco perché conviene chiudere ogni sessione chiedendo commit + push.)_

---

## Scenario 2 — Ripristino Totale su un Computer Locale Pulito (Senza Antigravity)

Se tra 1 anno non usassi più Antigravity o dovessi lavorare da un PC Linux / macOS / Windows (WSL2) appena formattato:

### Prerequisiti minimi sul PC

1. **Git**: `git --version` (su Ubuntu/Debian: `sudo apt-get update && sudo apt-get install -y git curl unzip zip`).
2. **Bun** (runtime + package manager usato dal progetto, v1.2+ / `packageManager: bun@1.3.12`):
   ```bash
   curl -fsSL https://bun.sh/install | bash
   export PATH="$HOME/.bun/bin:$PATH"
   ```
3. **Node.js 22 LTS** (usato da alcuni script ausiliari VitePress/node): installabile via `nvm` o pacchetto di sistema.
4. **GitHub CLI (`gh`)** _(solo per gestire release/issue da terminale)_:
   ```bash
   gh auth login
   ```

### Ripristino del repository e prima build locale

```bash
# 1. Clona con TUTTA la storia Git (OBBLIGATORIO: senza --unshallow/full history Vite fallisce su getCatalogRevision)
git clone https://github.com/FrancescoFaenzi/my-voyager.git
cd my-voyager

# 2. Se per qualsiasi motivo hai clonato con --depth=1, esegui:
git fetch --unshallow --tags

# 3. Esegui lo script di bootstrap idempotente (installa dipendenze + verifica typecheck)
bash scripts/bootstrap-vm.sh

# 4. Compila l'estensione Chrome (e opzionalmente Firefox/Safari)
bun run build:chrome
```

### Caricamento su Chrome dal PC

1. Apri `chrome://extensions/` → attiva **Developer mode**.
2. Premi **Load unpacked** → seleziona la cartella `my-voyager/dist_chrome/`.
3. Controllo di sicurezza del manifest compilato:
   ```bash
   jq '{permissions, optional_host_permissions, host_permissions}' dist_chrome/manifest.json
   ```
   Verifica che `optional_host_permissions` sia `null` e `host_permissions` contenga **solo** domini Google.

---

## Scenario 3 — Ripristino CI/CD, Release e Notifiche su GitHub

### 3.1 Le notifiche `VOYAGER` non arrivano più su GitHub App

1. Controlla su [GitHub Actions](https://github.com/FrancescoFaenzi/my-voyager/actions) che il workflow **`VOYAGER Activity Notifier`** (`.github/workflows/notify-activity.yml`) sia abilitato (GitHub disabilita automaticamente i workflow schedule/alcuni trigger dopo 60 giorni di inattività di un repo: se compare un banner _"Workflows disabled"_, premi **Enable workflow**).
2. Controlla che la sezione **Issues** del repository non sia stata disabilitata (`Settings → General → Features → Issues` deve avere la spunta). Da terminale:
   ```bash
   gh repo edit FrancescoFaenzi/my-voyager --enable-issues
   ```
3. Controlla che sul tuo account GitHub Mobile App sia attivo:
   - Sul repo: **Watch → All Activity**
   - Su `Settings → Notifications`: **Participating, @mentions and custom** → Push attivo.
4. Per testare immediatamente le notifiche senza cambiare codice:
   ```bash
   gh workflow run "Build Chrome Extension" --ref main
   ```
   Dopo ~1 minuto vedrai il nuovo commento `VOYAGER | ✅ Build Chrome Extension ...` con `@FrancescoFaenzi` e la push notification sul telefono.

### 3.2 `Build Chrome Extension` fallisce o vuoi pubblicare una release a mano

1. **Caso noto (`HTTP 403` sulle API release):** controlla che `.github/workflows/build-extension.yml` mantenga `permissions: contents: write` e **non** usi `gh release create ... --target <vecchio-sha>` (usare `--verify-tag` se il tag esiste già).
2. **Pubblicazione manuale di emergenza da PC:**
   ```bash
   bun run build:chrome
   cd dist_chrome && zip -r ../voyager-chrome-extension.zip . && cd ..
   TAG="v$(bun -e 'console.log((await Bun.file("package.json").json()).version)')-google-only-$(git rev-parse --short=7 HEAD)"
   gh release create "$TAG" voyager-chrome-extension.zip \
     --title "Voyager Google-Only (${TAG})" \
     --notes "Manual recovery build" \
     --latest
   ```
   _(Nota: pushare o creare manualmente un tag `v*` può innescare anche l'upstream `.github/workflows/release.yml`: se parte su Actions e non ti serve, annullalo con `gh run cancel <id>`.)_

### 3.3 Rollback immediato a una versione precedente

- **Verso una build Google-only precedente:** vai su Releases → clicca `v2.2.1-google-only-<sha precedente>` → scarica `voyager-chrome-extension.zip`. Se vuoi riportarla come codice su `main`:
  ```bash
  git checkout main
  git revert <commit_da_annullare>
  git push origin main
  ```
- **Verso la vecchia versione multi-sito:** vai su [`v2.2.1-multi-site`](https://github.com/FrancescoFaenzi/my-voyager/releases/tag/v2.2.1-multi-site) e scarica lo ZIP preservato (commit `789bc2da`, `sha256:0df905ac6eef49c0ef39b7c38f27b6ea8f31b5350f95342e7ab733610aa8ebc4`).

---

## Scenario 4 — Ripristino Dati Utente (Cartelle, Prompt, Highlight)

- I tuoi dati dell'estensione vivono in locale dentro Chrome (`chrome.storage.local`, `chrome.storage.sync`, `localStorage`), **indipendenti** da Antigravity e dai file su GitHub.
- Se cambi PC o reinstalli Chrome da zero:
  1. Prima di dismettere il vecchio Chrome, esporta **Cartelle + Prompt + Impostazioni** dai rispettivi pannelli Export nell'estensione (file `.json`) oppure attiva temporaneamente **Google Drive Sync** per salvare sul tuo Google Drive.
  2. Sul nuovo Chrome, installa l'ultima release `voyager-chrome-extension.zip` e re-importa il JSON (o esegui un Download da Google Drive).

---

## Checklist Rapida Post-Ripristino (Verifica Verde Totale)

Esegui questi 5 controlli dopo qualunque recovery:

- [ ] `git status --short --branch -uall` → pulito su `main` sincronizzato con `origin/main`.
- [ ] `bun run typecheck && bun run i18n:check && bun run filesize:check && bun run plugin:check && bun run docs:build` → tutto exit `0`.
- [ ] `jq '.optional_host_permissions' dist_chrome/manifest.json` → `null` e `host_permissions` solo Google.
- [ ] Su Chrome aperto su un sito non-Google (es. `https://example.com` o `https://claude.ai`): il popup mostra solo `geminiOnlyNotice` e in Service Worker DevTools → Network ci sono **0 chiamate** esterne.
- [ ] Su GitHub Issues **#2** compare un commento recente `VOYAGER | ...` e la notifica push è arrivata su GitHub App.
