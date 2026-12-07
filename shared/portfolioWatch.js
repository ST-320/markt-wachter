// Portefeuillebewaker: vergelijkt actuele koersen met je eigen regels en maakt korte meldingen.
// Zuivere functies zonder netwerk of opslag, zodat ze in de cloud (wachter) en lokaal hetzelfde werken.
//
// Dit zijn regels die jij zelf kiest, geen voorspellingen. Een melding zegt alleen dat een regel is
// geraakt; kopen of verkopen doe je altijd zelf in de app. Teksten gaan door screenOutput
// (geen "koop nu", geen beloftes, geen tijdsdruk).

export const DEFAULT_RULES = {
  cryptoMaxPct: 10,      // je eigen plan: crypto hooguit 5-10% van je beleggingen
  dipPct: 10,            // melding als iets zoveel % onder zijn hoogste punt staat (en daarna per 10% extra)
  gainPct: 50,           // melding als crypto zoveel % boven je aankoopprijs staat (en daarna per 50% extra)
  movePctCrypto: 10,     // melding bij een beweging van zoveel % sinds de vorige melding
  movePctOther: 5,
  maxPerDay: 6,
};

const pct = (x) => `${Math.round(Math.abs(x) * 100)}%`;
const eur = (x) => `€ ${x >= 100 ? Math.round(x).toLocaleString('nl-NL') : x.toFixed(2).replace('.', ',')}`;

/**
 * holdings: [{ sym, name, cls: 'crypto' | 'etf' | ..., qty, cost }]  (cost = totaal betaald, incl. kosten)
 * prices:   { [sym]: { price, asOf } }  alleen gecontroleerde koersen
 * state:    { peak: {sym: price}, ref: {sym: price}, sent: {key: iso}, day, countToday }
 * Geeft { send: [{key, title, core, reason, source, kind, dir}], state }.
 */
export function evaluate({ holdings = [], cash = 0, rules = {}, prices = {}, state = {}, now = new Date() }) {
  const r = { ...DEFAULT_RULES, ...rules };
  const st = { peak: { ...(state.peak || {}) }, ref: { ...(state.ref || {}) }, sent: { ...(state.sent || {}) }, day: state.day || null, countToday: state.countToday || 0 };
  const today = now.toISOString().slice(0, 10);
  if (st.day !== today) { st.day = today; st.countToday = 0; }

  // Waarde per positie: actuele koers als die er is, anders wat je ervoor betaalde (schatting).
  const value = (h) => (prices[h.sym]?.price > 0 ? h.qty * prices[h.sym].price : h.cost);
  const total = holdings.reduce((s, h) => s + value(h), 0) + (cash > 0 ? cash : 0);
  const cryptoShare = total > 0 ? holdings.filter((h) => h.cls === 'crypto').reduce((s, h) => s + value(h), 0) / total : 0;
  const cryptoOver = cryptoShare * 100 > r.cryptoMaxPct;

  const out = [];
  const add = (key, m) => { if (!st.sent[key]) out.push({ key, source: 'CoinGecko en Kraken (gecontroleerd)', kind: 'koers', ...m }); };

  for (const h of holdings) {
    const p = prices[h.sym]?.price;
    if (!(p > 0)) continue;
    const isCrypto = h.cls === 'crypto';
    // Hoogste punt sinds de bewaking: nieuw hoogtepunt = oude dip-meldingen vervallen.
    if (!(st.peak[h.sym] > 0) || p > st.peak[h.sym]) {
      st.peak[h.sym] = p;
      for (const k of Object.keys(st.sent)) if (k.startsWith(`dip:${h.sym}:`)) delete st.sent[k];
    }
    if (!(st.ref[h.sym] > 0)) st.ref[h.sym] = p;

    // 1. Ver onder het hoogste punt: volgens je plan kun je extra inleggen (niet bij crypto als je al boven je grens zit).
    const below = 1 - p / st.peak[h.sym];
    const dipLevel = Math.floor((below * 100) / r.dipPct) * r.dipPct;
    if (dipLevel >= r.dipPct) {
      const extra = isCrypto && cryptoOver
        ? `Je crypto-deel (${pct(cryptoShare)}) is al boven je eigen grens van ${r.cryptoMaxPct}%, dus extra ${h.name} past niet in je plan.`
        : `Volgens je plan kun je overwegen extra in te leggen, alleen met geld dat je kunt missen.`;
      add(`dip:${h.sym}:${dipLevel}`, { title: `${h.name} ${dipLevel}% onder zijn top`, core: `${h.name} staat nu op ${eur(p)}, ${pct(below)} onder het hoogste punt sinds de bewaking (${eur(st.peak[h.sym])}).`, reason: `${extra} Geen voorspelling: het kan verder dalen.`, dir: 'omlaag', sym: h.sym, level: dipLevel });
    }

    // 2. Crypto ver boven je aankoopprijs: volgens je regel kun je overwegen een deel te verkopen.
    const avg = h.qty > 0 ? h.cost / h.qty : 0;
    if (isCrypto && avg > 0) {
      const gain = p / avg - 1;
      const gainLevel = Math.floor((gain * 100) / r.gainPct) * r.gainPct;
      if (gainLevel >= r.gainPct) {
        add(`winst:${h.sym}:${gainLevel}`, { title: `${h.name} ${gainLevel}% boven je aankoopprijs`, core: `${h.name} staat nu op ${eur(p)}, ${pct(gain)} boven wat je gemiddeld betaalde.`, reason: `Volgens je regel kun je overwegen een deel te verkopen, zodat crypto een kleiner deel van je geld wordt${cryptoOver ? ` (nu ${pct(cryptoShare)}, je grens is ${r.cryptoMaxPct}%)` : ''}. Geen voorspelling: het kan ook verder stijgen.`, dir: 'omhoog', sym: h.sym, level: gainLevel });
      }
    }

    // 3. Grote beweging sinds de vorige melding (ter informatie).
    const move = p / st.ref[h.sym] - 1;
    const lim = (isCrypto ? r.movePctCrypto : r.movePctOther) / 100;
    if (Math.abs(move) >= lim) {
      const up = move > 0;
      out.push({ key: `beweging:${h.sym}:${now.toISOString()}`, source: 'CoinGecko en Kraken (gecontroleerd)', kind: 'koers', dir: up ? 'omhoog' : 'omlaag', sym: h.sym, move: true,
        title: `${h.name} ${up ? '+' : '-'}${pct(move)}`, core: `${h.name} is ${pct(move)} ${up ? 'gestegen' : 'gedaald'} sinds de vorige melding en staat nu op ${eur(p)}.`,
        reason: up ? 'Ter informatie. Je plan verandert er niet door.' : 'Ter informatie. Volgens je plan verkoop je niet uit schrik.' });
    }
  }

  const room = Math.max(0, r.maxPerDay - st.countToday);
  const send = out.slice(0, room);
  for (const m of send) {
    if (m.move) st.ref[m.sym] = prices[m.sym].price;
    else st.sent[m.key] = now.toISOString();
  }
  st.countToday += send.length;
  return { send: send.map(({ move, sym, level, ...m }) => m), state: st, cryptoShare };
}
