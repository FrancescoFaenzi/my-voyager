# `my-voyager` — Documentazione di Sistema, Operativa e Continuità

Questa directory raccoglie la documentazione tecnica, operativa e di continuità di **`FrancescoFaenzi/my-voyager`** (_Hardened Privacy Edition — Google Ecosystem Only_), fork strettamente isolato di [Voyager](https://github.com/voyager-crew/voyager).

## Indice dei documenti

| Documento                                               | Destinatario                 | Contenuto principale                                                                                                                         |
| :------------------------------------------------------ | :--------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| [**Specifiche & Design**](architecture-design)          | Architetti / Dev             | Requisiti funzionali e di sicurezza, architettura a 4 layer, dettagli low-level di isolamento _Google-only_ e mappa dei moduli modificati.   |
| [**Deployment View (HL & LL)**](deployment-view)        | DevOps / Audit               | Topologia High-Level (Browser, Google, GitHub, Antigravity), Low-Level CI/CD (`Option B`), pipeline notifiche `VOYAGER`, manifest e storage. |
| [**User Manual**](user-manual)                          | Francesco (Utente)           | Installazione/aggiornamento estensione, verifica su Chrome, configurazione notifiche push su GitHub Mobile App, uso delle chat Antigravity.  |
| [**Admin Manual**](admin-manual)                        | Maintainer                   | Manutenzione ordinaria, pre-commit hook (`5.000` token), gestione workflow e Issue Feed, audit sync selettivo da upstream.                   |
| [**Continuità & Ripristino (DR)**](continuity-recovery) | Emergenza (anche tra 1 anno) | Runbook passo-passo per VM Antigravity `retired`, setup su PC locale da zero, recupero CI/CD/Release/Feed e dati utente.                     |

## Stato di riferimento del sistema

- **Perimetro consentito (runtime estensione):** esclusivamente `https://gemini.google.com/*`, `https://business.gemini.google/*`, `https://aistudio.google.com/*`, `https://aistudio.google.cn/*` e API Google OAuth/Drive tramite `chrome.identity.getAuthToken`.
- **Modello di rilascio GitHub (`Option B`):** ogni push su `main` genera una release immutabile `v<version>-google-only-<short_sha>` marcata **Latest**; la build storica multi-sito resta preservata su [`v2.2.1-multi-site`](https://github.com/FrancescoFaenzi/my-voyager/releases/tag/v2.2.1-multi-site).
- **Notifiche centralizzate GitHub App:** ogni workflow run, release, push, branch/tag, PR e issue (escluso il feed stesso) pubblica un commento prefissato `VOYAGER | ...` con `@FrancescoFaenzi` nella Issue fissata **#2** (`VOYAGER — Live Activity & Operations Feed`).
- **Bootstrap automatico VM:** definito in [`.agents/environment.json`](https://github.com/FrancescoFaenzi/my-voyager/blob/main/.agents/environment.json) e [`scripts/bootstrap-vm.sh`](https://github.com/FrancescoFaenzi/my-voyager/blob/main/scripts/bootstrap-vm.sh) (più lo script persistente di progetto `/home/antigravity/env-setup.sh` su Antigravity).
