# Architettura

```text
                  Internet
   ┌──────────────────────────────────────┐
   │  Cloudflare Pages: sito pubblico,    │
   │  menu QR, prenotazioni, backoffice   │
   │  Supabase: Auth, Postgres, Storage,  │
   │  Edge Functions, report, backup      │
   └───────────────▲──────────────────────┘
                   │ sync (outbox ⇄ inbox)
   ┌───────────────┴──────────────────────┐
   │  HUB DI SEDE (PC dedicato, via cavo) │  autorità del servizio:
   │  Node 24 + SQLite + pacchetto domain │  tavoli, conti, ordini,
   │  serve la web app staff in HTTPS     │  cucina, cassa, stampa
   └──┬──────────┬──────────┬──────────┬──┘
      │ Wi-Fi dedicato      │          │ LAN
  telefoni     cucina/Pass   casse    PC di cassa + agente di stampa
  camerieri    (PC/tablet)  (PC/tablet)   └─ USB → Epson TM-T20III
```

## Chi decide cosa

- **Hub di sede**: tavoli, conti, ordini, uscite, cucina, Pass, pagamenti in sede,
  chiusure cassa, stampa. Sempre, anche con Internet attivo. Il browser non è mai autorevole.
- **Cloud**: configurazione (catalogo, prezzi, sala, utenti, moduli, modelli di stampa),
  pubblicata all'hub come snapshot versionato; sito, prenotazioni online, ordini QR; report.
- **Licenza**: file firmato Ed25519 emesso da Ambrogio.

## Flusso di un comando

1. Il client genera `commandId` e `idempotencyKey`, invia il comando all'hub (WebSocket/HTTP).
2. L'hub valida lo schema (`@plateform/contracts`), verifica sessione, dispositivo, ruolo e modulo.
3. In una transazione SQLite applica la funzione pura di `@plateform/domain`,
   scrive stato + evento nell'outbox e registra la chiave di idempotenza.
4. Notifica i client interessati; l'outbox viene inviato al cloud in ordine.

Ripetere un comando con la stessa chiave restituisce il risultato originale senza effetti doppi.
Un comando basato su una `version` vecchia riceve `VERSION_CONFLICT`.

Decisioni di dettaglio: [adr/](adr/).

## Hub: API attuali

| Metodo | Percorso | Uso |
|---|---|---|
| GET | `/api/health` | Stato hub, versione configurazione, ultima sequenza. |
| GET | `/api/snapshot` | Stato autorevole completo (conti, piatti, porzioni) da ricaricare a ogni riconnessione. |
| POST | `/api/commands` | Un comando (`@plateform/contracts`). Risposta con eventi e `seq`; `duplicate: true` se già eseguito. |
| WS | `/ws` | Eventi confermati in tempo reale. |

Errori: 403 permesso o modulo, 404 non trovato, 409 versione superata, 422 regola violata.
L'accesso è ancora **di sviluppo** (`x-plateform-dev-user`); login Supabase + PIN +
identità del dispositivo arrivano nel prossimo blocco e sono obbligatori prima dell'uso reale.
