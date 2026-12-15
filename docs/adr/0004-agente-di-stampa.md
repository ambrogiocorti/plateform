# ADR 0004 — Agente di stampa sul PC di cassa

Stato: proposta, da verificare con la Epson TM-T20III reale.

## Contesto

La Epson TM-T20III resta collegata via USB a un PC di cassa (probabilmente Windows);
l'hub gira su un altro PC.

## Decisione proposta

- Piccolo **agente di stampa** in Node sul PC di cassa, installato come servizio,
  associato all'hub come dispositivo. Riceve i job via LAN (WebSocket), invia ESC/POS
  «raw» e restituisce lo stato.
- Windows: stampa RAW tramite lo spooler (driver Epson APD installato, API `WritePrinter`
  con tipo dati RAW) — nessun driver da sostituire. Linux: scrittura su `/dev/usb/lp*`.
- La **coda autorevole è sull'hub** (`QUEUED → SENT → CONFIRMED` o `FAILED`/`UNCERTAIN`);
  l'agente ha una piccola coda locale deduplicata per id del job.
- Stato stampante (carta, coperchio, offline) con i comandi di stato ESC/POS, se la
  stampa tramite spooler li rende leggibili; altrimenti si valuta l'accesso USB diretto.
- Il modulo stampa espone un'interfaccia «dispositivo fiscale» separata per un futuro
  adapter RT; oggi solo documenti con dicitura «documento non fiscale».

## Da verificare

Sistema operativo del PC di cassa, versione del driver, lettura stato, accenti
(code page PC858/PC1252) e taglio carta. Collaudi PRN-01, PRN-02, PRN-03.
