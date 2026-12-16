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

Ogni richiesta (tranne salute, stato d'accesso e associazione) porta l'identità del dispositivo
(`x-plateform-device`) e la sessione dell'operatore (`Authorization: Bearer`). Le richieste da
un'altra origine sono rifiutate.

| Metodo | Percorso | Uso |
|---|---|---|
| GET | `/api/health` | Stato hub, versione configurazione, ultima sequenza. |
| GET | `/api/auth/state` | Dispositivo associato? Primo avvio? Login online disponibile? |
| POST | `/api/auth/pair` | Associa il dispositivo con il codice dell'admin (6 cifre, 10 minuti) o di primo avvio (8 cifre). |
| GET | `/api/auth/operators` | Operatori proposti nel cambio operatore (chi ha il PIN valido). |
| POST | `/api/auth/online` | Login con il token di Supabase Auth; admin solo con MFA (aal2). |
| POST | `/api/auth/pin` | Login con PIN se l'ultimo accesso online è entro 24 ore; blocco progressivo. |
| POST | `/api/auth/pin/set` | Imposta il PIN (solo da sessione online). |
| GET | `/api/auth/me`, POST `/api/auth/logout` | Sessione corrente, uscita. |
| POST | `/api/devices/pairing-code` | (admin) Codice di associazione. |
| GET | `/api/devices`, POST `/api/devices/:id/revoke` | (admin) Elenco e revoca: le sessioni del dispositivo cadono subito. |
| GET | `/api/snapshot` | Stato autorevole completo (conti, piatti, porzioni, eventi da sincronizzare). |
| POST | `/api/commands` | Un comando (`@plateform/contracts`). Risposta con eventi e `seq`; `duplicate: true` se già eseguito. |
| WS | `/ws` | Primo messaggio `{type:"auth", device, session}`, poi eventi confermati in tempo reale. |

Solo con `PLATEFORM_DEV_AUTH=1` (demo e prove): `/api/dev/pair` e `/api/auth/dev` (accesso senza
password). L'interfaccia lo segnala con il banner «AMBIENTE DI PROVA».

Errori: 403 permesso o modulo, 404 non trovato, 409 versione superata, 422 regola violata.
L'accesso è ancora **di sviluppo** (`x-plateform-dev-user`); login Supabase + PIN +
identità del dispositivo arrivano nel prossimo blocco e sono obbligatori prima dell'uso reale.
