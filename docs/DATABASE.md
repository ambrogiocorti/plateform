# Database cloud (Supabase)

Progetto della v2: `plateform` (ref `yezqqyyylfflmlgvdqov`, eu-west-1, piano gratuito).
Le migrazioni stanno in `supabase/migrations/` e si provano su un Postgres vero
(`supabase/tests`, anche in CI). Nessun SQL manuale in produzione.

## Chi decide cosa

Il cloud è l'autorità per **configurazione, utenti, ruoli e moduli**. Il servizio (tavoli, conti,
pagamenti) vive sull'hub e arriva qui come eventi (`hub_events`), in ordine e con fencing.

## Tabelle

| Tabella | Contenuto | Chi scrive |
|---|---|---|
| `organizations` | Il cliente (una catena o un oratorio). | Admin (MFA) |
| `venues` | Sedi, fuso orario. | Admin (MFA) |
| `members` | Profilo per persona e organizzazione: nome, ruoli, sedi (`null` = tutte), attivo. **Unica fonte dei permessi.** | Admin (MFA) |
| `venue_modules` | Moduli accesi/spenti per sede. | Admin di sede (MFA) |
| `config_snapshots` | Versioni immutabili della configurazione pubblicata all'hub. | Admin di sede (MFA) |
| `devices` | Dispositivi associati. | Admin di sede (MFA) |
| `hubs` | Hub di sede, `hub_generation`, ultimo contatto. | Solo sync |
| `hub_events` | Eventi dell'outbox dell'hub, chiave `(venue_id, seq)`. | Solo sync |
| `audit_log` | Registro in sola aggiunta. | Solo trigger |

## Regole di sicurezza

- RLS attiva su ogni tabella; un test verifica che nessuna tabella ne sia priva e che non esistano
  policy permissive (`true`, `public`, `anon`).
- Le funzioni di controllo stanno nello schema `private` (non esposto dall'API), sono
  `security definer` con `search_path` vuoto e leggono solo `members`.
- I metadati dell'utente (`raw_user_meta_data`) non danno mai permessi.
- Scritture amministrative solo con sessione MFA (`aal2`).
- Un trigger su `members` impedisce: assegnare `SUPER_ADMIN` se non lo si è, cambiare i propri
  ruoli, toccare un Super Admin, assegnare sedi fuori dal proprio scope.
- `audit_log` e `config_snapshots` rifiutano UPDATE, DELETE e TRUNCATE anche al superutente.

## Prove

```bash
PLATEFORM_TEST_PG=postgres://postgres@localhost:5432/postgres pnpm --filter @plateform/supabase test
```

`tests/stub_auth.sql` simula `auth.uid()`, `auth.jwt()` e i ruoli di Supabase; non va mai
applicato a Supabase. Le prove chiamano le tabelle come farebbe l'API (ruolo `authenticated`,
claim del JWT) con ID di altre organizzazioni e sedi.
