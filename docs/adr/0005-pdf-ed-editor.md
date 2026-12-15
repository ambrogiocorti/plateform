# ADR 0005 — PDF ed editor a blocchi

Stato: accettata.

- **PDF** con `pdfmake` (JavaScript puro, gira su hub Node ed Edge Functions Deno):
  testo vero, tabelle, intestazioni e numeri di pagina. Grafici disegnati in SVG dalla
  stessa libreria usata a schermo e inseriti nel PDF.
- **Editor a blocchi** proprio (`packages/editor`): documento = JSON versionato con schema
  zod; blocchi tipizzati, nessun HTML o script libero. Un solo motore per sito pubblico,
  moduli di prenotazione e modelli di stampa (rendering diverso per ciascuna destinazione).
- Un modello non valido non blocca mai il servizio: si ricade sul predefinito.
