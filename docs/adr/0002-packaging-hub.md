# ADR 0002 — Installazione e aggiornamento dell'hub

Stato: proposta.

## Decisione proposta

- Sistema: **Ubuntu Server 24.04 LTS** su PC dedicato x86_64 (SSD, 8 GB RAM, Ethernet).
- Runtime: Node.js 24 LTS installato dallo script, **servizio `systemd`** con riavvio automatico.
  Niente Docker: un livello in meno da spiegare e riparare sul posto.
- Rilasci in cartelle versionate `/opt/plateform/releases/<versione>` e link
  `/opt/plateform/current`. Aggiornare = scaricare pacchetto firmato, verificarlo, migrare
  il database su una copia, cambiare link, riavviare; se il controllo di salute fallisce,
  si torna al link precedente. Aggiornamenti solo a servizio chiuso.
- Dati in `/var/lib/plateform` (SQLite WAL), backup cifrato ogni ora in locale,
  copia giornaliera al cloud.
- Installazione: un comando (`curl … | bash` da pacchetto firmato), poi configurazione
  dal browser.

## Alternative

- Docker Compose: più isolamento, ma più pezzi da gestire per un installatore solo.
- Hub su Windows: da valutare solo se Ambrogio sceglie un PC Windows; non promesso.
