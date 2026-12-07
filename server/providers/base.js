// Gemeenschappelijke basis voor externe bronnen: time-outs, wachtrij met minimale tussentijd,
// dagelijkse limieten en statusregistratie.
import { config } from '../config.js';
import { appState, saveAppState } from '../store.js';
import { zonedParts } from '../../shared/util.js';

export class ProviderError extends Error {
  constructor(message, kind = 'fout', status = null) {
    super(message);
    this.kind = kind; // 'time-out' | 'limiet' | 'http' | 'formaat' | 'config' | 'fout'
    this.status = status;
  }
}

const status = new Map();

/**
 * Registreert een bron. info: { id, name, kind, needsKey, configured(), enabled(settings),
 * cost, limits, latency, updateFrequency, docs, terms }
 */
export function register(info) {
  status.set(info.id, { ...info, lastSuccess: null, lastAttempt: null, lastError: null, lastErrorAt: null, failures: 0, latencyMs: null });
  return info;
}

export function providerStatus(settings, ws) {
  const usage = appState().usage || {};
  const today = zonedParts().date;
  return [...status.values()].map((s) => {
    const configured = s.configured();
    const enabled = ws === 'demo' ? s.id === 'demo' : s.id !== 'demo' && s.enabled(settings);
    let state = 'ok';
    if (!configured) state = 'niet ingesteld';
    else if (!enabled) state = 'uit';
    else if (!s.lastAttempt) state = 'nog niet opgehaald';
    else if (s.lastErrorAt && (!s.lastSuccess || s.lastErrorAt > s.lastSuccess)) state = 'fout';
    else if (s.staleAfterMin && s.lastSuccess && Date.now() - Date.parse(s.lastSuccess) > s.staleAfterMin * 60000) state = 'verouderd';
    return {
      id: s.id, name: s.name, kind: s.kind, needsKey: s.needsKey, configured, enabled, state,
      lastSuccess: s.lastSuccess, lastAttempt: s.lastAttempt, lastError: s.lastError, lastErrorAt: s.lastErrorAt,
      failures: s.failures, latencyMs: s.latencyMs, cost: s.cost, limits: s.limits, latency: s.latency,
      updateFrequency: s.updateFrequency, docs: s.docs, terms: s.terms, verified: s.verified,
      usageToday: usage[s.id]?.date === today ? usage[s.id].count : 0,
      dailyLimit: s.dailyLimit || null,
    };
  });
}

/** Markeert een bron als geslaagd zonder netwerkverzoek (gebruikt door de demo-generator). */
export function markSuccess(id) {
  const s = status.get(id);
  if (s) { const t = new Date().toISOString(); s.lastAttempt = t; s.lastSuccess = t; s.failures = 0; }
}

const queues = new Map();
const lastCall = new Map();

/** Voert een verzoek uit via de wachtrij van de bron, met minimale tussentijd en dagbudget. */
export async function call(providerId, fn, { minIntervalMs = 1000, dailyLimit = null } = {}) {
  const s = status.get(providerId);
  const prev = queues.get(providerId) || Promise.resolve();
  const run = prev.catch(() => {}).then(async () => {
    const wait = (lastCall.get(providerId) || 0) + minIntervalMs - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    if (dailyLimit) {
      const app = appState();
      const today = zonedParts().date;
      const u = app.usage?.[providerId];
      const count = u?.date === today ? u.count : 0;
      if (count >= dailyLimit) throw new ProviderError(`Daglimiet van ${dailyLimit} verzoeken bereikt; morgen weer beschikbaar.`, 'limiet');
      app.usage = { ...(app.usage || {}), [providerId]: { date: today, count: count + 1 } };
      saveAppState(app);
    }
    lastCall.set(providerId, Date.now());
    const t0 = Date.now();
    if (s) s.lastAttempt = new Date().toISOString();
    try {
      const out = await fn();
      if (s) { s.lastSuccess = new Date().toISOString(); s.failures = 0; s.latencyMs = Date.now() - t0; }
      return out;
    } catch (e) {
      if (s) { s.lastError = e.message; s.lastErrorAt = new Date().toISOString(); s.failures++; }
      throw e;
    }
  });
  queues.set(providerId, run);
  return run;
}

/** fetch met time-out en duidelijke foutsoorten. Bij een tijdelijke serverfout (502/503/504) één nieuwe poging. */
export async function fetchWithTimeout(url, opts = {}) {
  try { return await fetchOnce(url, opts); }
  catch (e) {
    if (e.kind === 'http' && [502, 503, 504].includes(e.status) && !opts.noRetry) {
      await new Promise((r) => setTimeout(r, opts.retryDelayMs ?? 3000));
      return fetchOnce(url, opts);
    }
    throw e;
  }
}

async function fetchOnce(url, { timeoutMs = 15000, headers = {}, as = 'json' } = {}) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, { headers: { 'User-Agent': config.userAgent, Accept: as === 'json' ? 'application/json' : '*/*', ...headers }, signal: ctrl.signal });
  } catch (e) {
    if (e.name === 'AbortError') throw new ProviderError(`Geen antwoord binnen ${timeoutMs / 1000} s`, 'time-out');
    throw new ProviderError(`Netwerkfout: ${e.cause?.code || e.message}`, 'fout');
  } finally { clearTimeout(timer); }
  if (res.status === 429) throw new ProviderError('Te veel verzoeken (HTTP 429): limiet van de bron bereikt.', 'limiet', 429);
  if (res.status === 401 || res.status === 403) throw new ProviderError(`Geen toegang (HTTP ${res.status}): sleutel ongeldig of niet inbegrepen in je abonnement.`, 'config', res.status);
  if (!res.ok) throw new ProviderError(`HTTP ${res.status}${res.status >= 500 ? ' (storing bij de bron)' : ''}`, 'http', res.status);
  const text = await res.text();
  if (as === 'text') return text;
  try { return JSON.parse(text); }
  catch { throw new ProviderError(`Onverwacht antwoord (geen JSON): ${text.slice(0, 120)}`, 'formaat'); }
}

/** Eenvoudige RSS-parser voor <item>-elementen. */
export function parseRss(xml) {
  const items = [];
  const decode = (s) => String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#8211;|&#8212;/g, '-').replace(/&#8217;|&#8216;/g, "'").replace(/&#8220;|&#8221;/g, '"')
    .replace(/&#8230;/g, '...').replace(/&#160;|&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#039;|&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const block = m[1];
    const tag = (t) => block.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1];
    const cats = [...block.matchAll(/<category>([\s\S]*?)<\/category>/g)].map((c) => decode(c[1]));
    // Sommige feeds (ESMA) zetten de datum alleen in de beschrijving als <time datetime="...">.
    const dateAttr = block.match(/datetime=(?:"|&quot;)([0-9T:+\-.Z]+)(?:"|&quot;)/)?.[1] || null;
    items.push({ title: decode(tag('title')), link: decode(tag('link')), pubDate: decode(tag('pubDate')) || decode(tag('dc:date')) || dateAttr || '', description: decode(tag('description')).replace(/The post .*appeared first on .*$/i, '').trim(), categories: cats });
  }
  return items;
}

/** Eenvoudige Atom-parser voor <entry>-elementen (bv. GitHub-releases, Jekyll-feeds). */
export function parseAtom(xml) {
  const items = [];
  const decodeEnt = (s) => String(s || '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&#039;/g, "'").replace(/&amp;/g, '&');
  const text = (s) => decodeEnt(s).replace(/<[^>]+>/g, ' ').replace(/&nbsp;|&#160;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  for (const m of xml.matchAll(/<entry[^>]*>([\s\S]*?)<\/entry>/g)) {
    const block = m[1];
    const tag = (t) => block.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1];
    const link = block.match(/<link[^>]*rel="alternate"[^>]*href="([^"]+)"/)?.[1] || block.match(/<link[^>]*href="([^"]+)"/)?.[1] || '';
    items.push({ title: text(tag('title')), link: decodeEnt(link), pubDate: text(tag('published')) || text(tag('updated')), description: text(tag('content') || tag('summary')), categories: [] });
  }
  return items;
}
