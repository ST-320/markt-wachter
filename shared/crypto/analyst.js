// Module 3: Crypto-analist.
// Kritische analyse van Bitcoin, Ethereum en Solana: berekeningen op echte koersgeschiedenis,
// live signalen uit officiële bronnen en achtergrond per thema. Geen voorspellingen: de
// scenario's zijn rekenvoorbeelden, en koersen uit het verleden zeggen niets over de toekomst.
import { PROFILES, DIMENSION_LABELS, ASSETS } from './sources.js';
import { stdev } from '../util.js';

const DAY = 86400000;

function closeAtOrBefore(points, ymd) {
  for (let i = points.length - 1; i >= 0; i--) if (points[i].date <= ymd) return points[i];
  return null;
}
const ymdMinus = (ymd, days) => new Date(Date.parse(ymd + 'T12:00:00Z') - days * DAY).toISOString().slice(0, 10);

/**
 * Berekeningen op dagelijkse slotkoersen (oudste eerst): veranderingen, daling vanaf de top,
 * grootste daling ooit in de reeks en beweeglijkheid (volatiliteit).
 */
export function metrics(points = []) {
  const pts = points.filter((p) => p && /^\d{4}-\d{2}-\d{2}$/.test(p.date) && p.close > 0);
  if (pts.length < 30) return null;
  const last = pts.at(-1);
  const change = (days) => {
    const ref = closeAtOrBefore(pts, ymdMinus(last.date, days));
    return ref && ref.date < last.date && Date.parse(last.date) - Date.parse(ref.date) >= days * DAY * 0.9 ? last.close / ref.close - 1 : null;
  };
  const yearAgo = ymdMinus(last.date, 365);
  const year = pts.filter((p) => p.date >= yearAgo);
  const high = year.reduce((m, p) => (p.close > m.close ? p : m), year[0]);
  let peak = pts[0].close; let maxDd = 0; let ddPeakDate = pts[0].date; let peakDate = pts[0].date; let ddLowDate = pts[0].date;
  for (const p of pts) {
    if (p.close > peak) { peak = p.close; peakDate = p.date; }
    const dd = p.close / peak - 1;
    if (dd < maxDd) { maxDd = dd; ddPeakDate = peakDate; ddLowDate = p.date; }
  }
  const rets = (arr) => arr.slice(1).map((p, i) => Math.log(p.close / arr[i].close));
  const vol = (arr) => { const s = stdev(rets(arr)); return s == null ? null : s * Math.sqrt(365); };
  const yr = rets(year);
  return {
    lastClose: last.close, lastDate: last.date, firstDate: pts[0].date, days: pts.length,
    change7d: change(7), change30d: change(30), change90d: change(90), change365d: change(365),
    high365: high.close, high365Date: high.date, fromHigh: last.close / high.close - 1,
    maxDrawdown: maxDd, maxDrawdownFrom: ddPeakDate, maxDrawdownTo: ddLowDate,
    vol30: vol(pts.slice(-31)), vol365: vol(year),
    worstDay365: yr.length ? Math.exp(Math.min(...yr)) - 1 : null,
    bestDay365: yr.length ? Math.exp(Math.max(...yr)) - 1 : null,
    daysDown10: yr.filter((r) => Math.exp(r) - 1 <= -0.10).length,
  };
}

/** Storingsgeschiedenis van Solana uit de officiële statusfeed. */
export function incidentHistory(rawStatusItems = [], now = new Date()) {
  const dated = rawStatusItems.filter((i) => Number.isFinite(Date.parse(i.publishedAt))).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
  if (!dated.length) return null;
  const outage = (i) => /outage|halt|restart|block production|degraded|stall|finaliz/i.test(`${i.title} ${i.description}`);
  const major = dated.filter(outage);
  const lastYear = dated.filter((i) => now.getTime() - Date.parse(i.publishedAt) < 365 * DAY);
  return {
    latest: { title: dated[0].title, date: dated[0].publishedAt, url: dated[0].url },
    lastMajor: major[0] ? { title: major[0].title, date: major[0].publishedAt, url: major[0].url } : null,
    countLastYear: lastYear.length, majorCount: major.length, total: dated.length, oldest: dated.at(-1).publishedAt,
  };
}

/** Rekenvoorbeelden voor een bedrag. Geen voorspelling: wat er gebeurt bij een gegeven beweging. */
export function scenarioRows(amount, m) {
  const a = Number(amount);
  if (!(a > 0)) return [];
  const rows = [
    { label: 'Halvering (komt bij crypto vaker voor)', pct: -0.5, kind: 'denkoefening' },
    { label: 'Daling van 80% (alle drie zakten in eerdere jaren al eens zo ver; achtergrond)', pct: -0.8, kind: 'denkoefening' },
    { label: 'Stijging van 50%', pct: 0.5, kind: 'denkoefening' },
  ];
  if (m?.maxDrawdown != null) rows.unshift({ label: `Grootste daling in de opgehaalde reeks (${m.maxDrawdownFrom} tot ${m.maxDrawdownTo})`, pct: m.maxDrawdown, kind: 'berekening' });
  if (m?.vol365 != null) {
    rows.push({ label: 'Gewone jaarschommeling omlaag (1 standaardafwijking, model)', pct: Math.exp(-m.vol365) - 1, kind: 'model' });
    rows.push({ label: 'Gewone jaarschommeling omhoog (1 standaardafwijking, model)', pct: Math.exp(m.vol365) - 1, kind: 'model' });
  }
  return rows.map((r) => ({ ...r, value: Math.round(a * (1 + r.pct) * 100) / 100, result: Math.round(a * r.pct * 100) / 100 }));
}

/**
 * Bouwt de analyse per munt. live: { metrics, news (uitgeschreven berichten), incidents, clients }.
 */
export function analyse(assetId, live = {}) {
  const asset = ASSETS[assetId];
  const profile = PROFILES[assetId];
  const m = live.metrics || null;
  const dims = Object.entries(profile.dimensions).map(([id, points]) => ({ id, label: DIMENSION_LABELS[id], points: [...points] }));
  const dim = (id) => dims.find((d) => d.id === id);
  const recent = (live.news || []).filter((n) => n.assets.includes(assetId));
  const sec = recent.filter((n) => n.category === 'beveiliging');
  if (sec.length) dim('techniek').points.unshift({ kind: 'feit', text: `${sec.length} beveiligingsbericht(en) in de afgelopen 30 dagen bij officiële bronnen, het nieuwste: "${sec[0].title}" (${sec[0].source}).`, source: sec[0].source, url: sec[0].url });
  const upd = recent.filter((n) => n.category === 'software-update');
  if (upd.length) dim('techniek').points.push({ kind: 'feit', text: `${upd.length} software-update(s) in de afgelopen 30 dagen, de nieuwste: "${upd[0].title}".`, source: upd[0].source, url: upd[0].url });
  if (assetId === 'SOL' && live.incidents) {
    const inc = live.incidents;
    dim('techniek').points.unshift({ kind: 'feit', text: `Officiële storingsgeschiedenis: de statusfeed toont de laatste ${inc.total} meldingen (vanaf ${inc.oldest.slice(0, 10)}), waarvan ${inc.countLastYear} in het afgelopen jaar.${inc.lastMajor ? ` Laatste grote storing (blokproductie of herstart): ${inc.lastMajor.date.slice(0, 10)}.` : ''}`, source: 'status.solana.com', url: inc.lastMajor?.url || inc.latest.url });
  }
  if (assetId === 'SOL' && live.clients?.length) {
    dim('concentratie').points.push({ kind: 'feit', text: `Nieuwste releases van de twee validatorprogramma's: ${live.clients.map((c) => `${c.name}: ${c.title} (${c.date.slice(0, 10)})`).join('; ')}.`, source: 'GitHub-releases', url: live.clients[0].url });
  }
  const notes = [];
  if (m) {
    notes.push({ kind: 'berekening', text: `In de opgehaalde reeks (${m.firstDate} tot ${m.lastDate}) was de grootste daling van top tot dal ${Math.round(m.maxDrawdown * -100)}%.` });
    if (m.vol365 != null) notes.push({ kind: 'berekening', text: `Beweeglijkheid over het afgelopen jaar: ongeveer ${Math.round(m.vol365 * 100)}% per jaar. Ter vergelijking: een brede wereldwijde aandelenindex zit doorgaans rond 15 tot 20% (achtergrond, niet live gemeten).` });
    if (m.daysDown10 > 0) notes.push({ kind: 'berekening', text: `Dagen met een daling van 10% of meer in het afgelopen jaar: ${m.daysDown10}.` });
  }
  notes.push({ kind: 'onzeker', text: 'Koersen uit het verleden zeggen niets over de toekomst. Niemand kan voorspellen wat deze munt gaat doen.' });
  return { asset: assetId, name: asset.name, oneLiner: profile.oneLiner, metrics: m, notes, dimensions: dims };
}
