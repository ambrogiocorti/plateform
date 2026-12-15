# ADR 0006 — Hosting del sito e del backoffice

Stato: accettata (approvata dal committente il 10/12/2026).

- **Cloudflare Pages** (piano gratuito) per sito pubblico, menu QR e backoffice online.
  A differenza di GitHub Pages, ne consente l'uso per un'attività commerciale, quindi
  non serve un trasloco prima della vendita.
- GitHub resta per codice e CI (GitHub Actions).
- Routing con base path configurabile, nessun link assoluto codificato.
- La web app staff operativa è servita dall'hub di sede, non da Internet.
