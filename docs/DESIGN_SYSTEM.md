# Design system — «Operativo deciso»

Token in `packages/ui/src/tokens.css` (chiaro e scuro), esposti a Tailwind v4 come colori
(`bg-primary`, `text-muted`, `bg-nav`…). Nelle pagine si usano solo i token.

Componenti attuali (`packages/ui`): Button (primario, secondario, fantasma, pericolo; M/L/XL),
StatusBadge, ConnectionStatus + HubOfflineBanner, QuantityStepper, Chip, SearchField,
Sheet (pannello dal basso su telefono, `<dialog>` nativo).

## Schermata cameriere (telefono, Pixel 7)

| Elenco piatti | Varianti | Riepilogo |
|---|---|---|
| ![](screenshots/cameriere-lista.png) | ![](screenshots/cameriere-varianti.png) | ![](screenshots/cameriere-riepilogo.png) |

Misura ORD-01 (automatizzata con Playwright, dati di prova): 6 piatti, una variante,
invio in circa 0,8 secondi di interazione. Il tempo reale di un cameriere va misurato
alla prova con i volontari.

## Cucina (tablet, tema scuro)

![](screenshots/cucina.png)

Ticket per conto ordinati per attesa (colore che cambia a 10 e 20 minuti), filtri per
categoria, un tocco per avanzare un piatto, «Tutto pronto» per il ticket, pannello «Esauriti».

## Cassa (PC/tablet)

| Banco con numero di ritiro | Conto per piatti |
|---|---|
| ![](screenshots/cassa-banco.png) | ![](screenshots/cassa-conto.png) |
