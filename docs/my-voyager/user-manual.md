# User Manual (`my-voyager`)

Questa guida spiega esattamente **cosa devi fare tu** per utilizzare l'estensione, ricevere le notifiche `VOYAGER` su GitHub App e usare Antigravity senza rischi di perdita di lavoro.

---

## 1. Installare o Aggiornare l'Estensione su Chrome

Non ti serve alcun tool di sviluppo sul tuo PC: GitHub compila lo ZIP pronto all'uso ad ogni modifica su `main`.

1. Apri **[GitHub Releases (Latest)](https://github.com/FrancescoFaenzi/my-voyager/releases/latest)** dal browser.
   - Troverai sempre in cima la release più recente (`Voyager Google-Only vX.Y.Z (...)`) con etichetta **Latest**.
   - Se in casi eccezionali ti servisse la vecchia versione multi-sito (pre-isolamento), resta sempre disponibile separata sotto il tag **`v2.2.1-multi-site`**.
2. Scarica il file **`voyager-chrome-extension.zip`** sotto **Assets**.
3. Estrai lo ZIP in una cartella fissa sul computer (es. `~/Extensions/my-voyager/`, **non cancellarla** dopo l'installazione).
   - Se stai **aggiornando**: chiudi le schede Gemini/AI Studio o estrai sovrascrivendo la stessa cartella, poi premi l'icona di ricarica `↻` su `chrome://extensions/`.
4. Apri Chrome → **`chrome://extensions/`**.
5. Attiva **Modalità sviluppatore** (in alto a destra).
6. Clicca **Carica estensione non pacchettizzata** (in alto a sinistra) e seleziona la cartella estratta contenente `manifest.json`.

---

## 2. Come Funziona nel Quotidiano

- **Su `https://gemini.google.com/*` e `https://aistudio.google.com/*` (o `.cn`):**
  - Tutte le funzionalità locali (Cartelle, Timeline, Export Markdown/JSON/PDF, Formule LaTeX, Diagrammi Mermaid/ECharts/WaveDrom, Prompt Library, Larghezza/Tipografia, Batch Delete, ecc.) funzionano normalmente.
- **Su `https://business.gemini.google/*` (Gemini for Enterprise):**
  - È attiva solo la **Prompt Library**.
- **Su qualsiasi sito non-Google (es. `chatgpt.com`, `claude.ai`, siti normali):**
  - L'estensione non legge, non inietta nulla e non effettua richieste. Cliccando l'icona nella barra di Chrome vedrai **solo l'avviso Google-only**.
- **Google Drive Sync (facoltativo):**
  - Resta inattivo finché non clicchi esplicitamente Accedi tramite l'autenticazione nativa Google di Chrome (`chrome.identity`).

---

## 3. Configurare le Notifiche Push su GitHub App Mobile (Una tantum, 30 secondi)

Perché ogni run, rilascio e operazione arrivi come notifica chiaramente distinguibile sul tuo telefono:

1. Apri il repository **[FrancescoFaenzi/my-voyager](https://github.com/FrancescoFaenzi/my-voyager)** su GitHub Web o GitHub App.
2. Tocca **Watch** → seleziona **All Activity** (così GitHub App notifica anche Release, PR, Issue nuove e Security).
3. Apri **GitHub App (telefono) → Profile / Settings → Notifications** (oppure su Web: **Settings → Notifications**):
   - Verifica che siano attive le notifiche **Push** su Mobile per **Participating, @mentions and custom**.
   - Verifica che l'app GitHub abbia i permessi di notifica attivi nelle impostazioni di iOS/Android.
4. **Come leggere le notifiche:**
   - Tutte le notifiche generate automaticamente dal bot iniziano sempre con **`VOYAGER | ...`** e arrivano dentro l'unica issue fissata [**#2 `VOYAGER — Live Activity & Operations Feed`**](https://github.com/FrancescoFaenzi/my-voyager/issues/2), così le riconosci a colpo d'occhio rispetto a qualsiasi altro repo:
     - `VOYAGER | ✅ Build Chrome Extension (...) — success`
     - `VOYAGER | ❌ Build Chrome Extension (...) — failure` (con dettaglio dello step fallito)
     - `VOYAGER | 🚀 Release published: ...`
     - `VOYAGER | 🌿 Push on main (...)`

---

## 4. Come Usare Antigravity senza Rischi di "`environment not running`"

Le VM cloud delle chat di Antigravity possono essere messe in pausa o ritirate dal server dopo periodi di inattività: è un comportamento lato server che nessuna impostazione può bloccare in eterno.

Per non perdere mai nulla e non avere fatica:

1. **Non lasciare mai modifiche importanti solo in chat:** chiedi sempre di chiudere ogni sessione con **commit + push su GitHub** (tutti i test, il codice e la documentazione finiscono su `FrancescoFaenzi/my-voyager`).
2. **Usa nuove conversazioni dentro lo stesso Project:** se una vecchia chat mostra `"the conversation environment is not running"` o è ferma da settimane, apri semplicemente **una nuova conversazione dentro lo stesso Project `my-voyager`**:
   - La nuova VM clonerà GitHub e avvierà da sola `.agents/environment.json` + `/home/antigravity/env-setup.sh`.
   - L'agente leggerà subito la skill `my-voyager-continuity` e `docs/my-voyager/` e saprà esattamente tutto lo stato del sistema.
3. **Usa sempre `releases/latest` per installare l'estensione:** per usare `my-voyager` su Chrome **non devi mai accendere o aprire Antigravity**.
