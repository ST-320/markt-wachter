// Openbare bronnen voor het onderdeel "Belangrijk nieuws en crypto": koersen (CoinGecko, Kraken)
// en officiële feeds. Geen sleutels, geen inloggegevens, alleen openbare, gedocumenteerde adressen.
import { config } from '../config.js';
import { register, call, fetchWithTimeout, parseRss, parseAtom, ProviderError } from './base.js';
import { FEEDS, ASSETS, MARKET_PRICES } from '../../shared/crypto/sources.js';

/** Alles waarvan we de koers volgen: de munten plus goud (via PAXG). */
const PRICED = { ...ASSETS, ...MARKET_PRICES };

const on = (s, key) => config.publicSources.crypto && s.sources[key] !== false;

export const coingecko = register({
  id: 'coingecko', name: 'CoinGecko (openbare API)', kind: 'Actuele prijs en verandering over 24 uur van BTC, ETH en SOL in euro', needsKey: false,
  configured: () => config.publicSources.crypto, enabled: (s) => on(s, 'cryptoprices'),
  cost: 'Gratis, zonder sleutel. Bronvermelding verplicht ("Data van CoinGecko").',
  limits: 'Openbare API: enkele verzoeken per minuut. Dit dashboard doet 1 verzoek per verversing.',
  latency: 'Prijs met tijdstempel van CoinGecko (meestal minder dan enkele minuten oud).', updateFrequency: 'Volgens je crypto-instelling (standaard elke 30 minuten).',
  docs: 'https://docs.coingecko.com/reference/simple-price', terms: 'https://www.coingecko.com/en/api_terms',
  verified: 'Live getest op 7 dec 2026.', staleAfterMin: 180,
});

export const kraken = register({
  id: 'kraken', name: 'Kraken (openbare marktdata)', kind: 'Tweede, onafhankelijke prijs (controle) en dagelijkse koershistorie van BTC, ETH en SOL in euro', needsKey: false,
  configured: () => config.publicSources.crypto, enabled: (s) => on(s, 'cryptoprices'),
  cost: 'Gratis, zonder sleutel (openbare REST-API).',
  limits: 'Openbare API met limiet per IP-adres; dit dashboard doet hooguit 4 verzoeken per verversing.',
  latency: 'Laatste handelsprijs op Kraken. Historie: dagelijkse slotkoersen, tot ongeveer 720 dagen terug.', updateFrequency: 'Prijs bij elke crypto-verversing; historie hooguit elke 12 uur.',
  docs: 'https://docs.kraken.com/api/docs/rest-api/get-ticker-information', terms: 'https://www.kraken.com/legal',
  verified: 'Live getest op 7 dec 2026.', staleAfterMin: 180,
});

for (const f of FEEDS) {
  register({
    id: 'feed_' + f.id, name: `Feed: ${f.name}`, kind: f.about, needsKey: false,
    configured: () => config.publicSources.crypto, enabled: (s) => on(s, 'cryptonews'),
    cost: 'Gratis, openbare feed.', limits: 'Geen limiet gepubliceerd; dit dashboard vraagt hooguit volgens je crypto-instelling.',
    latency: 'Zodra de bron publiceert.', updateFrequency: 'Volgens je crypto-instelling (standaard elke 30 minuten).',
    docs: f.url, terms: null, verified: 'Feed live getest op 7 dec 2026.', staleAfterMin: 60 * 24 * 2,
  });
}

export async function coingeckoSpot() {
  const ids = Object.values(PRICED).map((a) => a.coingecko).join(',');
  const r = await call('coingecko', () => fetchWithTimeout(`https://api.coingecko.com/api/v3/simple/price?ids=${ids}&vs_currencies=eur&include_24hr_change=true&include_last_updated_at=true`), { minIntervalMs: 5000 });
  const out = {};
  for (const a of Object.values(PRICED)) {
    const v = r?.[a.coingecko];
    if (!(v?.eur > 0)) continue;
    out[a.id] = { eur: v.eur, change24h: Number.isFinite(v.eur_24h_change) ? v.eur_24h_change / 100 : null, asOf: v.last_updated_at ? new Date(v.last_updated_at * 1000).toISOString() : null };
  }
  if (!Object.keys(out).length) throw new ProviderError('Geen prijzen in het antwoord van CoinGecko.', 'formaat');
  return out;
}

export async function krakenTicker() {
  const pairs = Object.values(PRICED).map((a) => a.kraken).join(',');
  const r = await call('kraken', () => fetchWithTimeout(`https://api.kraken.com/0/public/Ticker?pair=${pairs}`), { minIntervalMs: 1500 });
  if (r?.error?.length) throw new ProviderError(`Kraken: ${r.error.join(', ')}`, 'formaat');
  const out = {};
  const now = new Date().toISOString();
  for (const a of Object.values(PRICED)) {
    const t = r?.result?.[a.krakenKey];
    const last = Number(t?.c?.[0]);
    if (!(last > 0)) continue;
    out[a.id] = { last, open: Number(t.o) || null, asOf: now };
  }
  if (!Object.keys(out).length) throw new ProviderError('Geen prijzen in het antwoord van Kraken.', 'formaat');
  return out;
}

/** Dagelijkse slotkoersen (oudste eerst). De lopende dag laten we weg: die is nog niet gesloten. */
export async function krakenDaily(assetId) {
  const a = ASSETS[assetId];
  const r = await call('kraken', () => fetchWithTimeout(`https://api.kraken.com/0/public/OHLC?pair=${a.kraken}&interval=1440`, { timeoutMs: 20000 }), { minIntervalMs: 1500 });
  if (r?.error?.length) throw new ProviderError(`Kraken: ${r.error.join(', ')}`, 'formaat');
  const rows = r?.result?.[a.krakenKey];
  if (!Array.isArray(rows) || rows.length < 30) throw new ProviderError(`Te weinig koershistorie van Kraken voor ${a.name}.`, 'formaat');
  const today = new Date().toISOString().slice(0, 10);
  return rows.map((k) => ({ date: new Date(k[0] * 1000).toISOString().slice(0, 10), close: Number(k[4]) }))
    .filter((p) => p.close > 0 && p.date < today);
}

/** Haalt één feed op en zet de berichten in een vaste vorm. */
export async function fetchFeed(feedId) {
  const f = FEEDS.find((x) => x.id === feedId);
  const xml = await call('feed_' + f.id, () => fetchWithTimeout(f.url, { as: 'text', timeoutMs: 20000 }), { minIntervalMs: 1000 });
  const items = (f.format === 'atom' ? parseAtom : parseRss)(xml);
  if (!items.length && !/<(item|entry)[\s>]/.test(xml)) throw new ProviderError('Geen berichten gevonden in de feed (onverwacht formaat).', 'formaat');
  const out = items.slice(0, f.id === 'solstatus' ? 50 : 40).map((i) => {
    const t = Date.parse(i.pubDate);
    return {
      feedId: f.id, title: i.title, url: i.link.replace(/^(https:\/\/[^/]+)\/\//, '$1/'),
      publishedAt: Number.isFinite(t) ? new Date(t).toISOString() : null, dateOnly: /\b00:00:00\b/.test(i.pubDate),
      description: String(i.description || '').slice(0, 1500),
    };
  });
  // Bij een rentebesluit van de Fed of de ECB staat in de feed niet of de rente omhoog of omlaag
  // gaat. Dan lezen we de officiële persverklaring zelf (alleen besluiten van de laatste 3 dagen).
  if (f.id === 'fed' || f.id === 'ecbpress') {
    for (const it of out) {
      if (!/(FOMC statement|monetary policy decisions)/i.test(it.title) || /in addition to/i.test(it.title)) continue;
      if (!(Date.now() - Date.parse(it.publishedAt) < 3 * 86400000) || !/^https:\/\/www\.(federalreserve\.gov|ecb\.europa\.eu)\//.test(it.url)) continue;
      try {
        const page = await fetchWithTimeout(it.url, { as: 'text', timeoutMs: 15000 });
        const text = String(page).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ');
        const sentence = (text.match(/[^.]*\b(target range for the federal funds rate|three key ECB interest rates)\b[^.]*\./i) || [])[0];
        if (sentence) it.description = `${sentence.trim()} ${it.description}`.slice(0, 1500);
      } catch { /* zonder verklaring blijft de richting "onduidelijk" */ }
    }
  }
  return out;
}
