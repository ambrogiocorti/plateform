# Backup e ripristino (gratuiti)

## Cosa c'è

| Cosa | Dove | Frequenza |
|---|---|---|
| Dump cifrato del cloud (dati di `public`, utenti di Auth, metadati di Storage) + manifest con conteggi e impronte | GitHub Actions `Backup notturno` | Ogni notte alle 02:30 |
| Copia 1 | Artefatto del workflow | 30 giorni |
| Copia 2 | Release `backup-AAAA-MM-GG-hhmm` del repository | Ultime 14 |
| Prova di ripristino | Stesso workflow, su un Postgres vuoto | Ogni notte |
| Prova completa backup → ripristino | CI (`tools/backup/rehearse.sh`) | A ogni PR |

La cifratura usa [age](https://age-encryption.org): il backup si legge solo con una delle
chiavi private. Le chiavi sono due: quella di Ambrogio (custodita da lui) e quella della prova
di ripristino (solo nel segreto `AGE_CI_IDENTITY` di GitHub).

Se il workflow fallisce, GitHub manda un'email al proprietario del repository.

## Configurazione (una volta)

In GitHub → repository → Settings → Secrets and variables → Actions → New repository secret:

1. `SUPABASE_DB_URL`: Supabase → progetto `plateform` → **Connect** → *Session pooler* → copia
   la stringa e sostituisci `[YOUR-PASSWORD]` con la password del database.
2. `AGE_RECIPIENTS`: le due chiavi pubbliche (`age1…`) separate da uno spazio.
3. `AGE_CI_IDENTITY`: la chiave privata della prova (`AGE-SECRET-KEY-1…`).
4. `SUPABASE_URL`: `https://yezqqyyylfflmlgvdqov.supabase.co` (controllo che il progetto
   gratuito non sia in pausa).

Poi Actions → *Backup notturno* → **Run workflow** per il primo giro.

## Ripristino

Su un nuovo progetto Supabase (o un Postgres vuoto):

```bash
TARGET_DB_URL='postgres://…' AGE_IDENTITY=chiave.txt bash tools/backup/restore.sh plateform-….tar.age
```

Lo script verifica le impronte, applica le migrazioni del repository, carica i dati con i trigger
sospesi e confronta i conteggi di ogni tabella con il manifest. Stampa il tempo impiegato.

Prima prova (16/12/2026, Postgres 16 locale, dati di prova con 40 utenti): impronte ok,
conteggi ok su 9 tabelle, ripristino in 1 s. Va ripetuta sul progetto vero appena i segreti
sono configurati, e prima di ogni evento.

## Hub

Backup locale cifrato ogni ora e copia giornaliera al cloud: arrivano con il pacchetto di
installazione dell'hub (`docs/HUB_INSTALL.md`).
