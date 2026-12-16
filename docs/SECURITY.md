# Sicurezza

## Accesso (prompt v2 §3.5, §5.2)

1. **Dispositivo associato.** Al primo avvio l'hub stampa un codice di 8 cifre per il PC
   dell'admin. Poi l'admin genera codici di 6 cifre validi 10 minuti (anche come QR) per ogni
   telefono o PC. Il dispositivo riceve un token casuale; l'hub ne conserva solo l'impronta.
   La revoca chiude subito sessioni e WebSocket di quel dispositivo.
2. **Operatore.** Login con email e password (Supabase Auth). L'hub verifica il token con
   Supabase e accetta solo utenti presenti nella configurazione della sede. Gli admin devono
   avere la verifica in due passaggi (TOTP): senza `aal2` l'hub rifiuta.
3. **PIN.** Dopo un login online l'operatore imposta un PIN di 4–6 cifre (scrypt). Il PIN vale
   per 24 ore dall'ultimo login online. Tre errori liberi, poi blocco di 30 s che raddoppia fino
   a 15 minuti. Una sessione da PIN non può cambiare il PIN.
4. **Sessione** legata al dispositivo che l'ha aperta, 16 ore.

Nessun segreto amministrativo arriva al browser o nei QR: il QR contiene solo l'indirizzo
dell'hub e il codice monouso.

## Hub

- Richieste da un'altra origine rifiutate (niente CSRF dalla rete ospiti).
- Massimo 10 tentativi di associazione al minuto per indirizzo.
- Ogni comando è verificato dal pacchetto `domain` con ruolo e assegnazione dei tavoli.
- `PLATEFORM_DEV_AUTH=1` (accesso senza password) è solo per demo e prove: l'app mostra il
  banner «AMBIENTE DI PROVA».

## Cloud

Vedi `docs/DATABASE.md`: RLS ovunque, permessi solo da `members`, MFA per le scritture
amministrative, registro in sola aggiunta.
