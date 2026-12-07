# Markt-wachter

Kijkt elke 5 minuten (GitHub Actions) in openbare, officiële bronnen of er belangrijk marktnieuws is:
rentebesluiten (Fed, ECB, Bank of England, Bank of Japan), importheffingen en sancties (Witte Huis,
USTR), olie en energie (EIA), toezicht en crypto, en grote koersbewegingen van BTC, ETH, SOL en goud
(CoinGecko en Kraken). Nieuw nieuws gaat als korte melding naar een ntfy-kanaal.

- Het kanaal staat als repository-secret `NTFY_TOPIC`, nooit in de code.
- `wachter-state.json` onthoudt welke berichten al verstuurd zijn.
- Geen handelsfunctie: dit leest alleen openbare bronnen en stuurt een bericht. Geen orders, geen
  inloggegevens, geen portefeuillegegevens.
- "Vaak omhoog/omlaag" in een melding is een vuistregel uit het verleden, geen voorspelling en geen advies.

Lokaal proberen zonder te versturen: `WACHTER_DRY=1 node scripts/wachter.js`
