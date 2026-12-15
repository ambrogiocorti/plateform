# ADR 0003 — Sincronizzazione hub ⇄ cloud

Stato: accettata.

## Decisione

- **Un'unica autorità di scrittura per sede: l'hub.** Il cloud non riapplica le regole di
  servizio: riceve eventi già decisi e costruisce report e storico.
- Ogni comando: `commandId` + `idempotencyKey`; tabella `processed_commands` sull'hub.
- Ogni entità ha `version`; comando con versione vecchia → `VERSION_CONFLICT`.
- **Outbox** sull'hub: eventi in ordine con `seq` crescente per sede e `hub_generation`.
  Il cloud accetta solo `seq` successivi all'ultimo ricevuto e scarta generazioni superate
  (fencing: un hub ripristinato da backup riceve una nuova generazione).
- **Inbox** dal cloud: snapshot di configurazione versionati e firmati, ordini QR,
  prenotazioni. Persistente e deduplicata per id.
- I client tengono solo una cache; dopo ogni riconnessione ricaricano uno snapshot.

## Conseguenze

- Le regole stanno una volta sola (`packages/domain`), errore principale del primo tentativo.
- Il cloud deve rifiutare scritture dirette sulle tabelle di servizio (RLS).
