# Regole di dominio

Tutte in `packages/domain`, funzioni pure `(stato, comando, attore) → Result`.
Nessuna eccezione per violazioni di regole: si restituisce un errore con codice stabile
(`FORBIDDEN`, `ALREADY_PAID`, `VERSION_CONFLICT`, …) e un messaggio in italiano.

## Denaro

- Importi in **centesimi interi** (`Cents`), mai float.
- Percentuali in punti base (10% = 1000), arrotondate al centesimo **per eccesso da ,5**
  (half away from zero).
- Divisione «alla romana»: quote che differiscono al massimo di 1 centesimo, i centesimi
  in più vanno alle prime quote; la somma è sempre esatta.
- Ripartizioni proporzionali col metodo dei resti maggiori: somma sempre esatta.

## Conto

`OPEN → BILL_REQUESTED → PARTIALLY_PAID → PAID → CLOSED`

- Lo stato (salvo `CLOSED`) si ricava dagli importi dopo ogni modifica.
- Pagamento per piatti: ogni riga ha una quantità; un piatto non si paga mai due volte,
  anche con più casse. Il prezzo dei piatti selezionati tiene conto dello sconto in proporzione;
  l'ultima selezione paga esattamente il residuo.
- Pagamento per importo e alla romana: mai oltre il residuo.
- Mance separate dall'incasso.
- Sconti e omaggi solo `ADMIN`/`SUPER_ADMIN`, con motivo; mai sotto quanto già pagato.
- Storno pagamento a conto aperto; a conto chiuso l'admin deve prima riaprire.
- Chiusura solo con residuo zero; chiusura forzata e riapertura solo admin, con motivo.
- Pagamento con lo stesso id già registrato: nessun effetto (idempotenza).

## Piatto ordinato

`HELD → SENT → IN_PREPARATION → READY → SERVED (→ RETURNED)`, più `CANCELLED`.

- `HELD`: uscita successiva non ancora avviata; la fa partire il cameriere.
- Il cameriere annulla da solo finché la cucina non ha iniziato; poi serve l'admin.
- Le bevande possono passare da `SENT` a `READY`.
- Piatto tornato indietro: motivo obbligatorio; l'annullo economico è solo dell'admin.

## Porzioni

Contatore per prodotto e turno; decremento atomico, «esaurito» automatico a zero,
mai negativo; annullo prima della preparazione restituisce la porzione.

## Moduli

Stato di ogni modulo: non incluso nella licenza / disattivato / attivo. I comandi di un
modulo non attivo sono rifiutati con `MODULE_DISABLED`; i dati restano.

## Cassa e chiusura serata

- Si incassa solo con la cassa aperta (fondo iniziale). Una sola giornata aperta per sede.
- **Banco**: vendita atomica (conto, comanda, pagamenti, chiusura, numero di ritiro) in un solo
  comando; i pagamenti devono coprire esattamente il totale. Il numero di ritiro non si consuma
  se la vendita fallisce.
- **Alla romana**: le quote si calcolano una volta dal residuo all'inizio della divisione.
- **Chiusura**: contante atteso = fondo + contanti + mance in contanti. Con differenza ≠ 0
  serve l'admin con motivo; conti ancora da incassare bloccano la chiusura. Il riepilogo è
  salvato e non modificabile.
