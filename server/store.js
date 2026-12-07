// Opslag in JSON-bestanden, per werkruimte gescheiden: data/demo/ en data/real/.
// Demo-gegevens en echte gegevens delen nooit een bestand.
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.js';
import { DEFAULT_NOTIFY } from '../shared/crypto/notifier.js';

export const WORKSPACES = ['demo', 'real'];

export const DEFAULT_SETTINGS = {
  baseCurrency: 'EUR',
  timezone: 'Europe/Amsterdam',
  horizon: '1y',
  riskPreference: 'neutraal',
  assumedGrowthPct: 0,
  benchmark: { name: '', symbol: '', providerSymbols: { alphavantage: '', finnhub: '' } },
  refresh: { quotesMin: 15, newsMin: 30, policyMin: 60, fxMin: 360, historyHours: 24, moodHours: 6 },
  digestTime: '07:30',
  staleAfterHours: 72,
  allowLastTradePrice: true,
  manualCash: null,
  sources: { finnhub: true, alphavantage: true, ecb: true, whitehouse: true, federalregister: true, gdelt: false, cboe: true, fred: true, cryptoprices: true, cryptonews: true },
  // Doelverdeling: percentages per instrument, marge in procentpunten, bedrag van de volgende inleg.
  rebalance: { targets: {}, tolerancePct: 5, contribution: null, touched: false },
  // Belangrijk nieuws en crypto: verversen, meldingen (standaard uit), eigen situatie en app-controles.
  crypto: { refreshMin: 5, amount: null, profile: {}, trChecks: {}, notify: { ...DEFAULT_NOTIFY } },
};

const DEFAULTS = {
  instruments: () => ({}),
  transactions: () => [],
  watchlists: () => [{ id: 'wl_main', name: 'Mijn watchlist', items: [] }],
  settings: () => structuredClone(DEFAULT_SETTINGS),
  alerts: () => ({ rules: null, events: [], state: {} }),
  scenarios: () => ({}),
  digests: () => [],
  news: () => [],
  market: () => ({ quotes: {}, history: {}, fx: null, lastRun: {} }),
  imports: () => [],
  agenda: () => [],
  crypto: () => ({ feeds: {}, feedFetchedAt: {}, spot: null, history: {}, historyFetchedAt: {}, errors: {}, notes: [], notifyState: {} }),
};

const cache = new Map();

function dir(ws) {
  if (!WORKSPACES.includes(ws)) throw new Error('Onbekende werkruimte: ' + ws);
  const d = join(config.dataDir, ws);
  mkdirSync(d, { recursive: true });
  return d;
}

export function read(ws, name) {
  const k = `${ws}/${name}`;
  if (cache.has(k)) return cache.get(k);
  const p = join(dir(ws), `${name}.json`);
  let value;
  if (existsSync(p)) {
    try { value = JSON.parse(readFileSync(p, 'utf8')); }
    catch (e) {
      // Bewaar het kapotte bestand en begin opnieuw, zodat er niets stilzwijgend verdwijnt.
      const backup = p + '.kapot-' + Date.now();
      renameSync(p, backup);
      console.error(`[opslag] ${p} kon niet gelezen worden; bewaard als ${backup}`);
      value = DEFAULTS[name] ? DEFAULTS[name]() : null;
    }
  } else value = DEFAULTS[name] ? DEFAULTS[name]() : null;
  if (name === 'settings') value = mergeSettings(value);
  cache.set(k, value);
  return value;
}

export function write(ws, name, value) {
  const p = join(dir(ws), `${name}.json`);
  const tmp = p + '.tmp';
  writeFileSync(tmp, JSON.stringify(value, null, 1));
  renameSync(tmp, p);
  cache.set(`${ws}/${name}`, value);
  return value;
}

export function update(ws, name, fn) {
  const cur = read(ws, name);
  const next = fn(cur) ?? cur;
  return write(ws, name, next);
}

function mergeSettings(s) {
  const d = structuredClone(DEFAULT_SETTINGS);
  return {
    ...d, ...(s || {}),
    refresh: { ...d.refresh, ...(s?.refresh || {}) },
    sources: { ...d.sources, ...(s?.sources || {}) },
    rebalance: { ...d.rebalance, ...(s?.rebalance || {}), targets: { ...(s?.rebalance?.targets || {}) } },
    crypto: { ...d.crypto, ...(s?.crypto || {}), profile: { ...(s?.crypto?.profile || {}) }, trChecks: { ...(s?.crypto?.trChecks || {}) }, notify: { ...d.crypto.notify, ...(s?.crypto?.notify || {}), channels: { ...d.crypto.notify.channels, ...(s?.crypto?.notify?.channels || {}) } } },
    benchmark: { ...d.benchmark, ...(s?.benchmark || {}), providerSymbols: { ...d.benchmark.providerSymbols, ...(s?.benchmark?.providerSymbols || {}) } },
  };
}

// Algemene app-status (welke werkruimte actief is) en API-verbruik per dag.
const APP = join(config.dataDir, 'app.json');
export function appState() {
  mkdirSync(config.dataDir, { recursive: true });
  if (cache.has('app')) return cache.get('app');
  let v = { workspace: null, usage: {} };
  if (existsSync(APP)) { try { v = { ...v, ...JSON.parse(readFileSync(APP, 'utf8')) }; } catch { /* opnieuw beginnen */ } }
  cache.set('app', v);
  return v;
}
export function saveAppState(v) {
  mkdirSync(config.dataDir, { recursive: true });
  writeFileSync(APP + '.tmp', JSON.stringify(v, null, 1));
  renameSync(APP + '.tmp', APP);
  cache.set('app', v);
}

export function hasRealData() {
  return read('real', 'transactions').length > 0 || read('real', 'watchlists').some((w) => w.items.length);
}

export function clearWorkspace(ws) {
  for (const name of Object.keys(DEFAULTS)) write(ws, name, DEFAULTS[name]());
}
