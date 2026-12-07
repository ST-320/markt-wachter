// Module 5: Meldingenredacteur.
// Bepaalt welke meldingen er verstuurd mogen worden: alleen bevestigde berichten uit gekozen
// categorieën, boven je drempel, nog niet eerder gemeld, en niet vaker dan je instelling toestaat.
// Een melding bevat de kern, waarom het relevant is en een link naar de details.
// Deze module verstuurt zelf niets; dat doet server/cryptoNotify.js.
import { NOTIFY_GROUPS } from './editor.js';

const ARROW = { omhoog: '▲', omlaag: '▼' };
import { screenOutput } from './compliance.js';
import { ASSETS, MARKET_PRICES } from './sources.js';

const PRICED = { ...ASSETS, ...MARKET_PRICES };
import { zonedParts } from '../util.js';

export const DEFAULT_NOTIFY = {
  enabled: false,
  enabledAt: null,
  frequency: 'direct', // 'direct' | 'uur' | 'dag'
  dailyTime: '18:00',
  groups: ['beveiliging', 'storing', 'rente', 'handel', 'energie', 'regelgeving', 'koers'],
  threshold: 'hoog', // 'hoog' | 'middel'
  priceMovePct: 10,
  maxPerDay: 20,
  channels: { browser: false, phone: false },
};

const FRESH_HOURS = 48;
const pctNl = (v) => `${(Math.round(v * 1000) / 10).toLocaleString('nl-NL')}%`;
const clip = (s, n) => (s.length > n ? s.slice(0, n - 3).trimEnd() + '...' : s);

/** Maakt een melding van een uitgeschreven nieuwsbericht. */
export function newsMessage(n, held = []) {
  const mine = held.filter((h) => n.assets?.includes(h));
  const arrow = ARROW[n.outlook?.dir] ? ARROW[n.outlook.dir] + ' ' : '';
  return {
    key: 'news:' + n.key, kind: 'nieuws', category: n.category, dir: n.outlook?.dir || null,
    title: clip(`${arrow}${n.affects ? n.affects.charAt(0).toUpperCase() + n.affects.slice(1) : n.categoryLabel}: ${n.categoryLabel.toLowerCase()}`, 80),
    core: clip(`${n.meaning || n.what}\nKop: ${n.title}`, 260),
    reason: `${n.outlookText || `Raakt: ${n.affects || 'crypto'}.`}${mine.length ? ` Raakt iets wat jij bezit (${mine.join(', ')}).` : ''}`.trim(),
    url: n.url, source: n.source, publishedAt: n.publishedAt,
  };
}

/** Maakt een koersmelding als beide bronnen het eens zijn en de beweging groot genoeg is. */
export function priceMessage(p, thresholdPct, today) {
  if (p.status !== 'consistent') return null;
  const ch = p.coingecko?.change24h;
  if (!Number.isFinite(ch) || Math.abs(ch) * 100 < thresholdPct) return null;
  const a = PRICED[p.asset];
  const name = a?.name || p.asset;
  const via = a?.note ? ` (${a.note})` : '';
  return {
    key: `koers:${p.asset}:${today}:${ch > 0 ? 'op' : 'neer'}`, kind: 'koers', category: 'koers', dir: ch > 0 ? 'omhoog' : 'omlaag',
    title: `${ch > 0 ? '▲' : '▼'} ${name}: ${ch > 0 ? 'stijgt' : 'daalt'} ${pctNl(Math.abs(ch))} in 24 uur`,
    core: `${name} staat ${pctNl(Math.abs(ch))} ${ch > 0 ? 'hoger' : 'lager'} dan gisteren${via}, gecontroleerd bij twee bronnen. Dit is informatie, geen signaal om te kopen of te verkopen.`,
    reason: 'Waarom staat niet in de koers zelf; kijk of er tegelijk nieuws is.',
    url: 'https://www.coingecko.com/en/coins/' + (a?.coingecko || ''), source: 'CoinGecko en Kraken', publishedAt: new Date().toISOString(),
  };
}

/**
 * Kiest welke meldingen nu verstuurd worden.
 * news: uitgeschreven berichten (editor), prices: checkPrices-uitkomst, settings: notify-instellingen,
 * state: { sent: {key: iso}, queue: [], lastFlush: iso, day: {date, count} }.
 * Geeft { send: [naar kanalen], logged: [alles voor de lijst in het dashboard], skipped, state } terug.
 */
export function plan({ news = [], prices = [], settings = DEFAULT_NOTIFY, state = {}, now = new Date(), timezone = 'Europe/Amsterdam', held = [] }) {
  const s = { ...DEFAULT_NOTIFY, ...settings };
  const st = { sent: { ...(state.sent || {}) }, queue: [...(state.queue || [])], lastFlush: state.lastFlush || null, day: state.day || null };
  const skipped = [];
  if (!s.enabled) return { send: [], logged: [], skipped, state: st };
  const { date: today, hour, minute } = zonedParts(now, timezone);
  const enabledAt = Date.parse(s.enabledAt || 0) || 0;
  const cats = new Set(s.groups.flatMap((g) => NOTIFY_GROUPS[g]?.cats || []));
  const minRel = s.threshold === 'middel' ? ['hoog', 'middel'] : ['hoog'];

  const candidates = [];
  for (const n of news) {
    const key = 'news:' + n.key;
    if (st.sent[key] || st.queue.some((q) => q.key === key)) continue;
    if (!cats.has(n.category)) continue;
    if (!n.check?.notifiable) { skipped.push({ key, reason: 'bron niet bevestigd' }); continue; }
    if (!minRel.includes(n.relevance)) continue;
    const t = Date.parse(n.publishedAt);
    // Alleen nieuw nieuws: van na het aanzetten en niet ouder dan 48 uur. Zo krijg je bij het aanzetten geen stortvloed.
    if (!(t >= enabledAt - 3600000) || now.getTime() - t > FRESH_HOURS * 3600000) continue;
    candidates.push(newsMessage(n, held));
  }
  if (s.groups.includes('koers')) {
    for (const p of prices) {
      const m = priceMessage(p, MARKET_PRICES[p.asset]?.movePct ?? s.priceMovePct, today);
      if (m && !st.sent[m.key] && !st.queue.some((q) => q.key === m.key)) candidates.push(m);
    }
  }
  for (const c of candidates) {
    const problems = screenOutput(`${c.title} ${c.core} ${c.reason}`);
    if (problems.length) { skipped.push({ key: c.key, reason: 'tegengehouden door compliancecontrole: ' + problems.join(', ') }); continue; }
    st.queue.push({ ...c, queuedAt: now.toISOString() });
  }

  // Frequentie: direct, gebundeld per uur, of één keer per dag.
  let flush = false;
  if (s.frequency === 'direct') flush = st.queue.length > 0;
  else if (s.frequency === 'uur') flush = st.queue.length > 0 && (!st.lastFlush || now.getTime() - Date.parse(st.lastFlush) >= 3600000);
  else if (s.frequency === 'dag') {
    const [h, mi] = String(s.dailyTime || '18:00').split(':').map(Number);
    const flushedToday = st.lastFlush && zonedParts(new Date(st.lastFlush), timezone).date === today;
    flush = st.queue.length > 0 && !flushedToday && hour * 60 + minute >= h * 60 + mi;
  }
  if (!flush) return { send: [], logged: [], skipped, state: st };

  const count = st.day?.date === today ? st.day.count : 0;
  const room = Math.max(0, s.maxPerDay - count);
  let batch = st.queue;
  if (s.frequency !== 'direct' && batch.length > 1) batch = [bundle(batch)];
  const send = batch.slice(0, room);
  if (batch.length > room) skipped.push({ key: 'limiet', reason: `daglimiet van ${s.maxPerDay} meldingen bereikt; de rest staat in het dashboard` });
  const logged = st.queue;
  for (const q of logged) st.sent[q.key] = now.toISOString();
  st.queue = [];
  st.lastFlush = now.toISOString();
  st.day = { date: today, count: count + send.length };
  // Oude sleutels opruimen (90 dagen).
  for (const [k, v] of Object.entries(st.sent)) if (now.getTime() - Date.parse(v) > 90 * 86400000) delete st.sent[k];
  return { send, logged, skipped, state: st };
}

/** Bundelt meerdere meldingen tot één. */
export function bundle(items) {
  return {
    key: 'bundel:' + items.map((i) => i.key).join(','), kind: 'bundel', category: 'bundel',
    title: `${items.length} belangrijke berichten`,
    core: items.map((i) => `• ${i.title}`).join('\n').slice(0, 600),
    reason: 'Gebundeld volgens je meldingsinstelling. Details en bronnen staan in het dashboard.',
    url: items[0].url, source: [...new Set(items.map((i) => i.source))].join(', '), publishedAt: new Date().toISOString(), items,
  };
}
