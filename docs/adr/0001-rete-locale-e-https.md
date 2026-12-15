# ADR 0001 — Rete locale dedicata e HTTPS dell'hub

Stato: proposta, da verificare nello spike LAN.

## Contesto

La web app staff è servita dall'hub in rete locale. Serve HTTPS: senza «contesto sicuro»
il browser non abilita service worker (PWA offline), fotocamera per i QR e altre API.
I camerieri usano il **proprio telefono**: installare un certificato radice su ogni telefono
personale non è praticabile. Budget: solo servizi gratuiti.

## Decisione proposta

1. **Nome DNS pubblico gratuito che punta all'IP LAN dell'hub**, es.
   `oratorio-xyz.duckdns.org → 192.168.50.2` (DuckDNS è gratuito e accetta IP privati).
2. **Certificato Let's Encrypt via sfida DNS-01** (DuckDNS consente il record TXT via API;
   client `acme.sh` con `dns_duckdns`). Nessuna porta aperta verso Internet. Rinnovo
   automatico dall'hub quando Internet c'è; il certificato dura 90 giorni, rinnovo a 30
   dalla scadenza, quindi un'interruzione non lo invalida.
3. **Router dedicato** (quello della rete Plateform) configurato per non bloccare risposte
   DNS con IP privati (protezione «DNS rebinding»). Alternativa se il router non lo consente:
   l'hub fa anche da DNS locale (dnsmasq) e il DHCP del router distribuisce l'hub come DNS.
4. Rete Wi-Fi **dedicata e separata** da quella ospiti, senza isolamento fra client;
   hub e PC di cassa via cavo. Indirizzo fisso (riservato via DHCP) per l'hub.

## Alternative scartate

- Certificato autofirmato / CA privata: richiede installazione su ogni telefono personale.
- HTTP semplice: niente PWA offline né fotocamera.
- Dominio proprio (circa 10 €/anno): soluzione migliore per la vendita commerciale,
  ma ha un costo → da proporre ad Ambrogio prima del primo cliente pagante.

## Da verificare nello spike

- Telefoni Android e iPhone risolvono il nome sulla rete dedicata (anche senza Internet,
  grazie alla cache DNS dell'hub/router).
- Rinnovo del certificato e comportamento a Internet assente.
- Prova di carico: 15 telefoni + 4 postazioni (collaudo NET-01).

## Cosa serve da Ambrogio

- Un account DuckDNS (accesso con GitHub, gratuito) quando arriviamo allo spike.
- Il router/access point dedicato (fascia 40–80 €), da scegliere dopo la prova.
