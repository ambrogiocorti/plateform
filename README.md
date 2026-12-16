# Plateform

Gestionale per la ristorazione italiana che **continua a funzionare quando Internet cade**:
sala, comande, cucina, Pass e cassa lavorano in rete locale tramite un hub di sede.

Specifica completa: prompt v2 del 2/12/2026 (approvato il 10/12/2026).
Primo uso reale: evento dell'oratorio, fine gennaio 2027.

## Avvio in 10 minuti

Requisiti: Node 24 (vedi `.nvmrc`, va bene anche 22 per lo sviluppo) e pnpm 10
(`corepack enable` lo attiva).

```bash
pnpm install
pnpm check        # build + controllo tipi + test di tutti i pacchetti

# Hub di sviluppo con il menu di prova dell'oratorio (accesso di sviluppo, MAI in servizio)
pnpm --filter @plateform/hub build
PLATEFORM_DEV_AUTH=1 PLATEFORM_SNAPSHOT=apps/hub/fixtures/demo-snapshot.json \
  PLATEFORM_DB=/tmp/hub.sqlite PORT=8080 pnpm --filter @plateform/hub start

# App staff in sviluppo (inoltra /api e /ws all'hub su :8080)
pnpm --filter @plateform/staff dev
# Accesso di prova: «Associa senza codice (solo prova)», poi scegli un operatore.

# Oppure: l'hub serve direttamente l'app staff compilata, come in sala
pnpm --filter @plateform/staff build
PLATEFORM_STATIC=apps/staff/dist PLATEFORM_DEV_AUTH=1 … pnpm --filter @plateform/hub start

# Prova completa nel browser (cameriere su telefono + cucina su tablet), hub già avviato
HUB_URL=http://localhost:8080 node tools/e2e/waiter-kitchen.cjs
```

## Struttura

| Cartella | Contenuto | Stato |
|---|---|---|
| `packages/domain` | Regole di servizio in TypeScript puro: denaro in centesimi, conti, pagamenti, comande, porzioni, moduli attivabili, permessi. Usato da hub e cloud. | avviato |
| `packages/contracts` | Schemi zod dei comandi fra client, hub e cloud (con chiave di idempotenza). | avviato |
| `packages/ui` | Design system «Operativo deciso» (bianco/blu). | avviato |
| `apps/staff` | Web app staff e backoffice, servita dall'hub. Prima schermata: comanda del cameriere. | avviato |
| `apps/hub` | Servizio di sede: Node 24, Fastify, SQLite (`node:sqlite`), WebSocket. Motore dei comandi con idempotenza e outbox. | avviato |
| `apps/public` | Sito, menu QR, prenotazioni, asporto. | da fare |
| `supabase/` | Migrazioni e Edge Functions del cloud. | da fare |
| `docs/` | Architettura, decisioni (ADR), regole di dominio. | avviato |

## Regole del progetto

- Interfaccia e documentazione in italiano; codice e nomi tecnici in inglese.
- Denaro sempre in **centesimi interi**, mai numeri decimali.
- Le regole di servizio vivono **una volta sola**, nel pacchetto `domain`.
- Nessuna funzione AI nel prodotto.
- Solo servizi gratuiti per l'infrastruttura, salvo approvazione esplicita.

Vedi [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/DOMAIN.md](docs/DOMAIN.md) e
[docs/adr/](docs/adr/).
