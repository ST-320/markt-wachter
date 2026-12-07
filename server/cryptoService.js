// Onderdeel "Belangrijk nieuws en crypto": ophalen, de vijf modules aan elkaar knopen, en
// meldingen afleveren. Dit onderdeel kan geen orders plaatsen en heeft geen koppeling met
// Trade Republic: er bestaat hier geen code voor kopen, verkopen of staken.
import { read, write } from './store.js';
import { config } from './config.js';
import * as cp from './providers/crypto.js';
import { FEEDS, ASSETS, MARKET_PRICES, TR_CHECK, LEGAL_PRIVACY, TIERS } from '../shared/crypto/sources.js';
import { editorialSelect, CATEGORIES, NOTIFY_GROUPS } from '../shared/crypto/editor.js';
import { checkPrices, contradictions, NEWS_WINDOW_DAYS } from '../shared/crypto/sourcecheck.js';
import { metrics, incidentHistory, analyse, scenarioRows } from '../shared/crypto/analyst.js';
import { adviceGate, riskCheck, PROFILE_FIELDS, screenOutput } from '../shared/crypto/compliance.js';
import { plan } from '../shared/crypto/notifier.js';

const HISTORY_HOURS = 12;

/** Ververst koersen, historie en feeds. Alleen in de echte werkruimte; de demo haalt nooit iets op. */
export async function refreshCrypto(ws, result = { updated: [], errors: [] }) {
  if (ws !== 'real' || !config.publicSources.crypto) return result;
  const settings = read(ws, 'settings');
  const c = read(ws, 'crypto');
  c.errors ||= {};
  const err = (k, e) => { c.errors[k] = { message: e.message, at: new Date().toISOString() }; result.errors.push(`${k}: ${e.message}`); };
  if (settings.sources.cryptoprices !== false) {
    const spot = { coingecko: c.spot?.coingecko || null, kraken: c.spot?.kraken || null, fetchedAt: new Date().toISOString() };
    try { spot.coingecko = await cp.coingeckoSpot(); delete c.errors.coingecko; } catch (e) { err('coingecko', e); }
    try { spot.kraken = await cp.krakenTicker(); delete c.errors.kraken; } catch (e) { err('kraken', e); }
    c.spot = spot;
    for (const a of Object.keys(ASSETS)) {
      const last = c.historyFetchedAt?.[a];
      if (last && Date.now() - Date.parse(last) < HISTORY_HOURS * 3600000) continue;
      try { c.history[a] = await cp.krakenDaily(a); c.historyFetchedAt[a] = new Date().toISOString(); delete c.errors['historie ' + a]; } catch (e) { err('historie ' + a, e); }
    }
    result.updated.push('cryptokoersen');
  }
  if (settings.sources.cryptonews !== false) {
    for (const f of FEEDS) {
      try { c.feeds[f.id] = await cp.fetchFeed(f.id); c.feedFetchedAt[f.id] = new Date().toISOString(); delete c.errors[f.name]; } catch (e) { err(f.name, e); }
    }
    result.updated.push('cryptonieuws');
  }
  write(ws, 'crypto', c);
  return result;
}

function allRaw(c) { return Object.values(c.feeds || {}).flat(); }

/** Nieuws en koerscontrole: gedeeld door de weergave en de meldingen. */
function editorial(c, now) {
  const news = editorialSelect(allRaw(c), { now, limit: 40 });
  const prices = checkPrices(c.spot?.coingecko, c.spot?.kraken, now, [...Object.keys(ASSETS), ...Object.keys(MARKET_PRICES)]);
  return { news, prices };
}

/** Alles voor het scherm "Belangrijk nieuws". */
export function cryptoView(ws, { portfolioValue = null, now = new Date() } = {}) {
  const settings = read(ws, 'settings');
  const cs = settings.crypto;
  const demo = ws === 'demo';
  const c = demo ? read('demo', 'crypto') : read(ws, 'crypto');
  const { news, prices } = editorial(c, now);
  const raw = allRaw(c);
  const incidents = incidentHistory((c.feeds?.solstatus || []), now);
  const latest = (id) => { const x = (c.feeds?.[id] || []).find((i) => i.publishedAt && !/(rc|beta|alpha|testnet)/i.test(i.title)); return x ? { name: FEEDS.find((f) => f.id === id).name, title: x.title, date: x.publishedAt, url: x.url } : null; };
  const clients = [latest('agave'), latest('firedancer')].filter(Boolean);
  const m = Object.fromEntries(Object.keys(ASSETS).map((a) => [a, metrics(c.history?.[a] || [])]));
  const analysis = Object.keys(ASSETS).map((a) => ({ ...analyse(a, { metrics: m[a], news, incidents: a === 'SOL' ? incidents : null, clients: a === 'SOL' ? clients : null }), scenarios: scenarioRows(cs.amount, m[a]) }));
  const gate = adviceGate(cs.profile, Number.isFinite(portfolioValue));
  const ntfy = config.ntfy;
  const n = cs.notify;
  return {
    workspace: ws, demo, generatedAt: now.toISOString(),
    fetchedAt: { spot: c.spot?.fetchedAt || null, feeds: c.feedFetchedAt || {}, history: c.historyFetchedAt || {} },
    errors: c.errors || {},
    stats: { rawItems: raw.length, undated: raw.filter((i) => !i.publishedAt).length, shown: news.length, windowDays: NEWS_WINDOW_DAYS },
    news, prices, analysis,
    contradictions: contradictions(prices, TR_CHECK.contradictions),
    sources: FEEDS.map((f) => ({ id: f.id, name: f.name, url: f.url, tier: f.tier, tierLabel: TIERS[f.tier].label, about: f.about, fetchedAt: c.feedFetchedAt?.[f.id] || null, items: (c.feeds?.[f.id] || []).length, error: c.errors?.[f.name]?.message || null })),
    tr: { ...TR_CHECK, answers: cs.trChecks },
    legal: LEGAL_PRIVACY,
    risk: { gate, points: riskCheck(cs.profile, cs.amount, portfolioValue, m), fields: PROFILE_FIELDS, profile: cs.profile, amount: cs.amount, portfolioValue },
    notify: {
      settings: n, groups: NOTIFY_GROUPS, categories: CATEGORIES,
      phone: { configured: !!ntfy.topic, server: ntfy.server, topicSafe: /^[A-Za-z0-9_-]{20,64}$/.test(ntfy.topic) },
      log: (c.notes || []).slice(0, 30), queued: (c.notifyState?.queue || []).length,
      lastFlush: c.notifyState?.lastFlush || null, schedulerOn: config.schedulerEnabled,
    },
    refreshMin: cs.refreshMin,
  };
}

/**
 * Meldingenredacteur draaien en afleveren. Wordt na elke crypto-verversing en elke minuut
 * door de planner aangeroepen. emit: functie voor live-events naar de browser.
 */
export async function runCryptoNotify(ws, { emit = () => {}, now = new Date(), send = sendPhone } = {}) {
  if (ws !== 'real') return { sent: [] };
  const settings = read(ws, 'settings');
  const n = settings.crypto.notify;
  if (!n.enabled) return { sent: [] };
  const c = read(ws, 'crypto');
  const { news, prices } = editorial(c, now);
  const out = plan({ news, prices, settings: n, state: c.notifyState || {}, now, timezone: settings.timezone, held: heldAssets(ws) });
  c.notifyState = out.state;
  const results = [];
  for (const msg of out.send) {
    const channels = { dashboard: 'ok' };
    if (n.channels.browser) channels.browser = 'naar open dashboard gestuurd';
    if (n.channels.phone) {
      if (!config.ntfy.topic) channels.phone = 'niet verstuurd: geen ntfy-onderwerp ingesteld in .env';
      else {
        try { await send(msg); channels.phone = 'verstuurd'; } catch (e) { channels.phone = `mislukt: ${e.message}`; }
      }
    }
    results.push({ ...msg, channels });
  }
  const sentKeys = new Set(out.send.flatMap((m) => (m.items ? m.items.map((i) => i.key) : [m.key])));
  const logOnly = out.logged.filter((m) => !sentKeys.has(m.key)).map((m) => ({ ...m, channels: { dashboard: 'ok', telefoon: 'niet verstuurd (daglimiet)' } }));
  const entries = [...results, ...logOnly].map((m) => ({ ...m, at: now.toISOString(), read: false }));
  if (entries.length) c.notes = [...entries, ...(c.notes || [])].slice(0, 200);
  write(ws, 'crypto', c);
  if (results.length) emit({ type: 'crypto-melding', workspace: ws, messages: n.channels.browser ? results.map(({ title, core, reason, url }) => ({ title, core, reason, url })) : [] });
  return { sent: results, skipped: out.skipped };
}

/** Welke van BTC/ETH/SOL jij bezit, herkend aan de naam of het symbool van je open posities. */
function heldAssets(ws) {
  const instruments = read(ws, 'instruments');
  const qty = {};
  for (const t of read(ws, 'transactions')) {
    if (!t.instrumentKey || !['buy', 'sell'].includes(t.type)) continue;
    qty[t.instrumentKey] = (qty[t.instrumentKey] || 0) + (t.type === 'buy' ? 1 : -1) * (Number(t.quantity) || 0);
  }
  const out = new Set();
  for (const [k, q] of Object.entries(qty)) {
    if (!(q > 0)) continue;
    const label = `${instruments[k]?.name || ''} ${instruments[k]?.symbol || ''} ${k}`.toLowerCase();
    for (const a of Object.values(ASSETS)) if (a.keywords.some((w) => new RegExp(`\\b${w}\\b`).test(label))) out.add(a.id);
  }
  return [...out];
}

/** Verstuurt een melding naar ntfy (JSON-publicatie, gedocumenteerd op docs.ntfy.sh/publish). */
export async function sendPhone(msg, { fetchImpl = fetch } = {}) {
  const { server, topic, token } = config.ntfy;
  if (!topic) throw new Error('Geen ntfy-onderwerp ingesteld.');
  const problems = screenOutput(`${msg.title} ${msg.core} ${msg.reason}`);
  if (problems.length) throw new Error('Tegengehouden door compliancecontrole.');
  const body = {
    topic, title: msg.title.slice(0, 120),
    message: `${msg.core}\n${msg.reason}${msg.source ? `\nBron: ${msg.source}.` : ''}`.slice(0, 1500),
    tags: [msg.dir === 'omhoog' ? 'chart_with_upwards_trend' : msg.dir === 'omlaag' ? 'chart_with_downwards_trend' : msg.kind === 'koers' ? 'bar_chart' : 'newspaper'],
    priority: msg.category === 'storing-lopend' || msg.category === 'beveiliging' ? 4 : 3,
  };
  if (/^https:\/\//.test(msg.url || '')) { body.click = msg.url; body.actions = [{ action: 'view', label: 'Details bij de bron', url: msg.url }]; }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetchImpl(server, {
      method: 'POST', signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json', 'User-Agent': config.userAgent, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error(`ntfy gaf HTTP ${res.status}`);
    return true;
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? 'ntfy reageerde niet binnen 15 s' : e.message);
  } finally { clearTimeout(timer); }
}

/** Testmelding, alleen op jouw verzoek (knop in het dashboard). */
export async function testNotify(ws, { emit = () => {}, send = sendPhone } = {}) {
  const n = read(ws, 'settings').crypto.notify;
  const msg = { key: 'test:' + Date.now(), kind: 'test', category: 'test', title: 'Testmelding van je beleggingsdashboard', core: 'Als je dit ziet, werken meldingen op dit apparaat.', reason: 'Je drukte op "Stuur testmelding".', url: null, source: 'beleggingsdashboard' };
  const out = { browser: n.channels.browser ? 'naar open dashboard gestuurd' : 'uit', phone: 'uit' };
  if (n.channels.phone) {
    if (!config.ntfy.topic) out.phone = 'niet mogelijk: zet eerst NTFY_TOPIC in .env en herstart';
    else { try { await send(msg); out.phone = 'verstuurd naar ntfy'; } catch (e) { out.phone = `mislukt: ${e.message}`; } }
  }
  if (n.channels.browser) emit({ type: 'crypto-melding', workspace: ws, messages: [{ title: msg.title, core: msg.core, reason: msg.reason, url: null }] });
  return out;
}
