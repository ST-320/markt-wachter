// Module 2: Broncontroleur.
// Controleert per bericht of er een bron, link en publicatiedatum is, hoe oud het is en hoe
// betrouwbaar de bron is. Vergelijkt koersen van twee onafhankelijke bronnen.
import { TIERS } from './sources.js';

export const NEWS_WINDOW_DAYS = 30;
const PRICE_TOLERANCE = 0.01; // 1% verschil tussen CoinGecko en Kraken is nog "gelijk"
const PRICE_STALE_MIN = 60;

/** Controleert één bericht. Geeft { status, label, reasons, notifiable } terug. */
export function checkItem(item, now = new Date()) {
  const reasons = [];
  const tier = TIERS[item.tier] || { label: 'onbekend', primary: false, weight: 1 };
  let status = tier.primary ? 'bevestigd' : 'gemeld';
  if (!/^https:\/\//i.test(item.url || '')) { status = 'onvolledig'; reasons.push('Geen veilige link naar de bron.'); }
  const t = Date.parse(item.publishedAt || '');
  if (!Number.isFinite(t)) { status = 'onvolledig'; reasons.push('Geen publicatiedatum bij de bron.'); }
  else if (t - now.getTime() > 2 * 3600000) { status = 'onbetrouwbaar'; reasons.push('Publicatiedatum ligt in de toekomst.'); }
  else if (now.getTime() - t > NEWS_WINDOW_DAYS * 86400000) { status = 'verouderd'; reasons.push(`Ouder dan ${NEWS_WINDOW_DAYS} dagen.`); }
  if (status === 'bevestigd') reasons.push(`${tier.label}: het bericht staat bij de bron zelf.`);
  if (status === 'gemeld') reasons.push(`${tier.label}: betrouwbaar, maar geen officiële bron.${item.alsoIn?.length ? ' Ook gemeld door: ' + item.alsoIn.join(', ') + '.' : ''}`);
  const LABEL = {
    bevestigd: 'Bevestigd door officiële bron',
    gemeld: 'Gemeld door vakbron',
    onvolledig: 'Onvolledig: niet te controleren',
    onbetrouwbaar: 'Onbetrouwbaar',
    verouderd: 'Verouderd',
  };
  return { status, label: LABEL[status], tier: item.tier, tierLabel: tier.label, reasons, notifiable: status === 'bevestigd' || (status === 'gemeld' && (item.alsoIn?.length || 0) > 0) };
}

/**
 * Vergelijkt koersen van CoinGecko en Kraken per munt.
 * cg: { BTC: { eur, change24h, asOf } }, kr: { BTC: { last, open, asOf } }
 */
export function checkPrices(cg = {}, kr = {}, now = new Date(), assets = ['BTC', 'ETH', 'SOL']) {
  return assets.map((a) => {
    const g = cg?.[a] || null;
    const k = kr?.[a] || null;
    const reasons = [];
    const stale = (x) => x?.asOf && now.getTime() - Date.parse(x.asOf) > PRICE_STALE_MIN * 60000;
    let status;
    let diff = null;
    if (g?.eur > 0 && k?.last > 0) {
      diff = Math.abs(g.eur - k.last) / ((g.eur + k.last) / 2);
      status = diff <= PRICE_TOLERANCE ? 'consistent' : 'tegenstrijdig';
      reasons.push(status === 'consistent'
        ? `CoinGecko en Kraken liggen ${(diff * 100).toFixed(2).replace('.', ',')}% uit elkaar: dat is binnen de marge van 1%.`
        : `CoinGecko en Kraken liggen ${(diff * 100).toFixed(2).replace('.', ',')}% uit elkaar. Eén van beide kan verouderd of fout zijn; gebruik deze koers niet.`);
    } else if (g?.eur > 0 || k?.last > 0) {
      status = 'één bron';
      reasons.push(`Alleen ${g?.eur > 0 ? 'CoinGecko' : 'Kraken'} gaf een koers; niet te vergelijken.`);
    } else {
      status = 'geen data';
      reasons.push('Geen van beide bronnen gaf een koers.');
    }
    if (stale(g) || stale(k)) { reasons.push('Minstens één koers is ouder dan een uur.'); if (status === 'consistent') status = 'verouderd'; }
    const price = status === 'consistent' ? (g.eur + k.last) / 2 : null;
    return {
      asset: a, status, diff, price, reasons,
      coingecko: g ? { price: g.eur, change24h: g.change24h ?? null, asOf: g.asOf } : null,
      kraken: k ? { price: k.last, sinceOpen: k.open > 0 ? k.last / k.open - 1 : null, asOf: k.asOf } : null,
    };
  });
}

/** Overzicht van tegenstrijdigheden die de broncontroleur zelf kan vaststellen. */
export function contradictions(priceChecks = [], staticOnes = []) {
  const out = [];
  for (const p of priceChecks) {
    if (p.status === 'tegenstrijdig') out.push({ text: `Koers ${p.asset}: CoinGecko zegt €${p.coingecko.price}, Kraken zegt €${p.kraken.price}.`, source: 'CoinGecko en Kraken' });
    const cgDir = p.coingecko?.change24h;
    const krDir = p.kraken?.sinceOpen;
    if (Number.isFinite(cgDir) && Number.isFinite(krDir) && Math.abs(cgDir) >= 0.02 && Math.abs(krDir) >= 0.02 && Math.sign(cgDir) !== Math.sign(krDir)) {
      out.push({ text: `Richting ${p.asset}: CoinGecko meet over 24 uur ${cgDir > 0 ? 'een stijging' : 'een daling'}, Kraken sinds middernacht (UTC) ${krDir > 0 ? 'een stijging' : 'een daling'}. Dat komt door verschillende meetperiodes, niet per se door een fout.`, source: 'CoinGecko en Kraken' });
    }
  }
  return [...out, ...staticOnes];
}
