// Module 1: Nieuwsredacteur.
// Kiest uit de opgehaalde feeds de berichten die ertoe doen, haalt dubbele weg, deelt ze in,
// rangschikt op relevantie en impact (niet op schreeuwerige woorden) en schrijft per bericht
// in gewone taal wat het is en waarom het relevant kan zijn. Feiten, interpretatie en
// onzekerheid staan apart.
import { FEEDS, TIERS, ASSETS } from './sources.js';
import { checkItem, NEWS_WINDOW_DAYS } from './sourcecheck.js';
import { hypeFlags, safeText } from './compliance.js';
import { hash } from '../util.js';

const CRYPTO_WORDS = /\b(crypto|crypto-assets?|bitcoin|ether(eum)?|solana|digital assets?|stablecoins?|tokeni[sz]ation|tokens?|blockchain|mica|dlt|distributed ledger|virtual assets?)\b/i;
const MONETARY = /\b(fomc|monetary policy|interest rates?|policy rates?|federal funds|rate decision)\b/i;

export const CATEGORIES = {
  beveiliging: { label: 'Beveiliging', impact: 3 },
  'storing-lopend': { label: 'Storing (nog bezig)', impact: 4 },
  storing: { label: 'Storing (opgelost)', impact: 2 },
  rente: { label: 'Rente en centrale banken', impact: 3 },
  regelgeving: { label: 'Regels en toezicht', impact: 2 },
  handhaving: { label: 'Handhaving door toezichthouder', impact: 2 },
  handel: { label: 'Handel en importheffingen', impact: 3 },
  sancties: { label: 'Sancties', impact: 2 },
  energie: { label: 'Olie en energie', impact: 2 },
  'software-update': { label: 'Software-update', impact: 1 },
  onderzoek: { label: 'Ontwikkeling en onderzoek', impact: 1 },
};

/** Groepen waaruit je meldingen kunt kiezen. */
export const NOTIFY_GROUPS = {
  beveiliging: { label: 'Beveiliging', cats: ['beveiliging'] },
  storing: { label: 'Storingen', cats: ['storing-lopend', 'storing'] },
  rente: { label: 'Rentebesluiten (VS, eurozone, VK, Japan)', cats: ['rente'] },
  handel: { label: 'Handel, importheffingen en sancties', cats: ['handel', 'sancties'] },
  energie: { label: 'Olie en energie', cats: ['energie'] },
  regelgeving: { label: 'Regels, toezicht en handhaving', cats: ['regelgeving', 'handhaving'] },
  software: { label: 'Software-updates', cats: ['software-update'] },
  koers: { label: 'Grote koersbewegingen (BTC, ETH, SOL en goud)', cats: [] },
};

const sentences = (text, max = 260) => {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const parts = t.match(/[^.!?]+[.!?]+/g) || [t];
  let out = '';
  for (const p of parts) { if ((out + p).length > max) break; out += p; }
  return (out || t.slice(0, max - 3) + '...').trim();
};

function solanaStatus(desc) {
  // Statuspagina: de nieuwste update staat vooraan ("... UTC Resolved - ...").
  const m = String(desc || '').match(/UTC\s+(Resolved|Investigating|Identified|Monitoring|Update|Postmortem|Scheduled|In progress|Completed)\b/i);
  return m ? m[1].toLowerCase() : null;
}

/** Deelt één ruw bericht in. Geeft null terug als het bericht niet over crypto of rente gaat. */
export function classify(raw) {
  const feed = FEEDS.find((f) => f.id === raw.feedId);
  if (!feed) return null;
  // Overzichtsberichten zonder eigen nieuws (mailoverzichten, nieuwsbrieven van toezichthouders, podcasts) slaan we over.
  if (/\b(e-mail alert|newsletter|call for papers|podcast|webinar|vacanc)/i.test(raw.title) && feed.id !== 'optech') return null;
  if (feed.id === 'optech' && /podcast/i.test(raw.title)) return null;
  // Bij nieuwsbrieven telt alleen de kop; de inhoud noemt bijna altijd wel ergens "security".
  const text = feed.id === 'optech' ? raw.title : `${raw.title} ${raw.description || ''}`;
  const lower = text.toLowerCase();
  let category = null;
  let extra = {};
  if (feed.id === 'solstatus') {
    const st = solanaStatus(raw.description);
    category = st && !['resolved', 'postmortem', 'completed'].includes(st) ? 'storing-lopend' : 'storing';
    extra = { incidentStatus: st };
  } else if (feed.id === 'fed' || feed.id === 'ecbpress') {
    if (!MONETARY.test(text) && !/\/monetary\d|monetary policy decisions|press conference|monetary policy statement/i.test(`${raw.url} ${raw.title}`)) {
      if (!CRYPTO_WORDS.test(text)) return null;
      category = 'regelgeving';
    } else {
      category = 'rente';
      // Alleen echte besluiten wegen zwaar; notulen, agenda's en toespraken minder.
      const decision = /(monetary policy decisions|fomc statement|policy decision|rate decision|press conference)/i.test(raw.title) && !/in addition to/i.test(raw.title);
      extra = { minor: !decision };
    }
  } else if (feed.scope === 'markt') {
    const m = classifyMarket(feed.id, raw, text);
    if (!m) return null;
    ({ category } = m);
    extra = { minor: !!m.minor };
  } else if (feed.scope === 'macro') {
    if (!CRYPTO_WORDS.test(text)) return null;
    category = /\b(charges?|charged|fraud|penalt(y|ies)|settle[sd]?|enforcement|fined?)\b/i.test(text) ? 'handhaving' : 'regelgeving';
  } else if (/\b(security|vulnerabilit(y|ies)|cve-\d+|exploit|disclosure|warning|attack|compromised?)\b/i.test(lower)) {
    category = 'beveiliging';
  } else if (/\b(release[sd]?|rc\.?\d|upgrade|hard fork|mainnet|v\d+\.\d+)/i.test(lower)) {
    category = 'software-update';
  } else category = 'onderzoek';

  const assets = feed.assets.length ? [...feed.assets] : Object.values(ASSETS).filter((a) => a.keywords.some((k) => new RegExp(`\\b${k}\\b`, 'i').test(text))).map((a) => a.id);
  const candidate = /\b(rc\.?\d|release candidate|upgrade candidate|beta)\b/i.test(text);
  return { ...raw, feed, category, assets, candidate, ...extra };
}

const TRADE = /\b(tariffs?|duties|adjusting imports|imports? of|section (232|301)|trade (agreement|deal|framework)|reciprocal trade|export controls?)\b/i;
const RATE_DECISION = /\b(bank rate (increased|reduced|maintained|cut|raised|held|unchanged)|statement on monetary policy|change in the guideline for money market operations|monetary policy summary)\b/i;

/** Filters voor de bredere markt. Geeft { category, minor } of null (niet belangrijk genoeg). */
function classifyMarket(id, raw, text) {
  const title = raw.title || '';
  if (id === 'boe' || id === 'boj') {
    if (RATE_DECISION.test(title)) return { category: 'rente' };
    if (/\b(minutes|summary of opinions)\b/i.test(title) && /monetary policy/i.test(title)) return { category: 'rente', minor: true };
    if (CRYPTO_WORDS.test(text)) return { category: 'regelgeving' };
    return null;
  }
  if (id === 'eia') return /\b(oil|crude|gasoline|natural gas|opec|hormuz|short-term energy outlook|forecast)\b/i.test(title) ? { category: 'energie' } : null;
  if (id === 'whitehouse' || id === 'ustr') {
    // Reacties en lofbetuigingen ("Farmers praise ...") zijn geen nieuw besluit.
    if (/\b(praises?|applauds?|welcomes?|celebrates?|thanks?)\b/i.test(title)) return null;
    if (/\bsanction/i.test(title)) return { category: 'sancties' };
    if (TRADE.test(title)) return { category: 'handel' };
    return null;
  }
  return null;
}

const normTitle = (t) => String(t || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
const normUrl = (u) => String(u || '').toLowerCase().replace(/^https?:\/\//, '').replace(/\/+/g, '/').replace(/\/$/, '');

/** Haalt dubbele berichten weg (zelfde link of zelfde kop). Bewaart de betrouwbaarste bron. */
export function dedupe(items) {
  const byKey = new Map();
  for (const it of items) {
    const keys = [normUrl(it.url), normTitle(it.title)];
    const existing = keys.map((k) => byKey.get(k)).find(Boolean);
    if (!existing) { const rec = { ...it, alsoIn: [] }; keys.forEach((k) => k && byKey.set(k, rec)); continue; }
    const w = (x) => TIERS[x.feed?.tier]?.weight || 0;
    if (existing.feed.id !== it.feed.id && !existing.alsoIn.includes(it.feed.name)) existing.alsoIn.push(it.feed.name);
    if (w(it) > w(existing)) { Object.assign(existing, { ...it, alsoIn: [...existing.alsoIn.filter((n) => n !== it.feed.name), existing.feed.name] }); }
  }
  return [...new Set(byKey.values())];
}

/** Score voor de rangorde: betrouwbaarheid + impact + actualiteit, minus hype. */
export function score(item, now = new Date()) {
  const tierW = TIERS[item.feed.tier]?.weight || 1;
  const impact = item.minor ? 1 : CATEGORIES[item.category]?.impact ?? 1;
  const ageDays = Math.max(0, (now.getTime() - Date.parse(item.publishedAt)) / 86400000);
  const recency = Number.isFinite(ageDays) ? Math.max(0, 20 * (1 - ageDays / NEWS_WINDOW_DAYS)) : 0;
  const hype = hypeFlags(item.title).length ? 10 : 0;
  const candidate = item.candidate ? 10 : 0;
  const confirmed = item.alsoIn?.length ? 5 : 0;
  return Math.round(tierW * 10 + impact * 15 + recency + confirmed - hype - candidate);
}

export const relevanceLabel = (s) => (s >= 75 ? 'hoog' : s >= 55 ? 'middel' : 'laag');

const assetNames = (ids) => ids.map((a) => ASSETS[a]?.name || a).join(', ');

function whatAndWhy(it) {
  const names = assetNames(it.assets) || 'crypto in het algemeen';
  switch (it.category) {
    case 'beveiliging': return {
      what: `Beveiligingsbericht van ${it.feed.name}.`,
      why: `Een beveiligingsprobleem kan gebruikers, apps of het netwerk van ${names} raken. Vaak gaat het om bepaalde software of toepassingen, niet om de munt zelf. In de bron staat voor wie het geldt.`,
    };
    case 'storing-lopend': return {
      what: `Lopende storing volgens de officiële statuspagina van ${names}.`,
      why: `Tijdens een storing kunnen overboekingen en handel in ${names} vertraagd zijn of stilliggen, ook bij brokers.`,
    };
    case 'storing': return {
      what: `Opgeloste storing volgens de officiële statuspagina van ${names}.`,
      why: 'Laat zien hoe betrouwbaar het netwerk is. Vaker storingen is een risico voor gebruik en vertrouwen.',
    };
    case 'rente': return {
      what: it.minor ? `Achtergrondbericht over geldbeleid van ${it.feed.name} (geen besluit).` : `Besluit over rente of geldbeleid van ${it.feed.name}.`,
      why: 'Rentebesluiten beïnvloeden vaak de stemming op beurzen en in crypto. Hoe de koers reageert, is vooraf niet te zeggen.',
    };
    case 'handel': return {
      what: `Bericht over handel of importheffingen van ${it.feed.name}.`,
      why: 'Heffingen maken ingevoerde producten duurder. Dat raakt bedrijven die veel in- of uitvoeren en vaak de hele beurs. Hoeveel, hangt af van de details in de bron.',
    };
    case 'sancties': return {
      what: `Bericht over sancties van ${it.feed.name}.`,
      why: 'Sancties tegen een land of bedrijf kunnen de handel in olie, gas of grondstoffen verstoren.',
    };
    case 'energie': return {
      what: `Bericht over olie of energie van ${it.feed.name}.`,
      why: 'Verwachtingen over aanbod en vraag naar olie en gas raken de olieprijs en energiebedrijven. Het is een verwachting, geen zekerheid.',
    };
    case 'regelgeving': return {
      what: `Bericht over regels of toezicht van ${it.feed.name}.`,
      why: 'Regels bepalen wie crypto mag aanbieden en onder welke voorwaarden. Dat kan ook aanbieders zoals Trade Republic raken.',
    };
    case 'handhaving': return {
      what: `Handhavingsbericht van ${it.feed.name}.`,
      why: 'Laat zien waar toezichthouders op letten. Meestal gaat het om één bedrijf of persoon, niet om de hele markt.',
    };
    case 'software-update': return {
      what: `Nieuwe softwareversie: ${it.feed.name}.${it.candidate ? ' Dit is een testversie, nog niet definitief.' : ''}`,
      why: `Updates houden het netwerk van ${names} veilig en werkend. Als je via een broker belegt, hoef je meestal niets te doen.`,
    };
    default: return {
      what: `Technisch of onderzoeksbericht van ${it.feed.name}.`,
      why: `Achtergrond over waar ontwikkelaars van ${names} aan werken. Zelden meteen van invloed op de koers.`,
    };
  }
}

const SHORT_SOURCE = { fed: 'De Amerikaanse centrale bank (Fed)', ecbpress: 'De Europese Centrale Bank (ECB)', boe: 'De Britse centrale bank', boj: 'De Japanse centrale bank', sec: 'De Amerikaanse toezichthouder SEC', esma: 'De Europese toezichthouder ESMA', eba: 'De Europese bankentoezichthouder EBA', eia: 'De Amerikaanse energiedienst EIA', whitehouse: 'De Amerikaanse president', ustr: 'De Amerikaanse handelsvertegenwoordiger' };

const textOf = (it) => `${it.title || ''} ${it.description || ''}`;

/** Richting van een rentebesluit uit de kop of tekst van de bron: 'omhoog', 'omlaag', 'gelijk' of null. */
export function rateMove(it) {
  const t = textOf(it);
  if (/\b(bank rate (increased|raised)|(rais|increas|hik)\w*\s+(the\s+)?(bank rate|policy rate|target range|(three\s+)?key (ecb\s+)?interest rates|interest rates?))\b/i.test(t)) return 'omhoog';
  if (/\b(bank rate (reduced|cut|lowered)|(lower|cut|reduc|decreas)\w*\s+(the\s+)?(bank rate|policy rate|target range|(three\s+)?key (ecb\s+)?interest rates|interest rates?))\b/i.test(t)) return 'omlaag';
  if (/\b(bank rate (maintained|held|unchanged)|(maintain|keep|kept|hold|held|leave|left)\w*\s+(the\s+)?(bank rate|policy rate|target range|(three\s+)?key (ecb\s+)?interest rates|interest rates?)|interest rates? unchanged)\b/i.test(t)) return 'gelijk';
  return null;
}
const tradeEase = (it) => /\b(agreement|deal|framework|lower(s|ing)?|reduc\w*|remov\w*|lift\w*|exempt\w*|pause\w*|suspend\w*)\b/i.test(it.title || '');

/**
 * Korte inschatting van de richting: wat beleggers bij zulk nieuws vaak zien, met de reden.
 * Dit is een vuistregel uit het verleden, geen voorspelling: de markt kan al gereageerd hebben
 * of anders reageren. dir: 'omhoog' | 'omlaag' | 'onduidelijk' | 'weinig'.
 */
export function outlookFor(it) {
  const names = it.assets.map((a) => ASSETS[a]?.name).filter(Boolean).join(' en ') || 'crypto';
  const o = (dir, target, why) => ({ dir, target, why });
  switch (it.category) {
    case 'rente': {
      if (it.minor) return o('weinig', 'de beurs', 'het is achtergrond, geen nieuw besluit');
      const m = rateMove(it);
      if (m === 'omhoog') return o('omlaag', 'aandelen, goud en crypto', 'hogere rente maakt lenen duurder en sparen aantrekkelijker');
      if (m === 'omlaag') return o('omhoog', 'aandelen, goud en crypto', 'lagere rente maakt lenen goedkoper, dan stappen beleggers eerder in');
      if (m === 'gelijk') return o('weinig', 'de beurs', 'de rente blijft gelijk; alleen een verrassing in de uitleg beweegt de koers');
      return o('onduidelijk', 'aandelen, goud en crypto', 'uit de kop blijkt niet of de rente omhoog of omlaag gaat');
    }
    case 'handel': return tradeEase(it)
      ? o('omhoog', 'aandelen', 'minder heffingen is meestal goed voor de winst van bedrijven')
      : o('omlaag', 'aandelen', 'heffingen maken producten duurder en drukken de winst van bedrijven');
    case 'sancties': return /\b(russia|iran|venezuela|oil|petroleum|crude|energy)\b/i.test(textOf(it))
      ? o('omhoog', 'olie', 'sancties tegen olielanden halen olie van de markt')
      : o('onduidelijk', 'olie en energie', 'hangt af van welk land of bedrijf het raakt');
    case 'energie': {
      const t = it.title || '';
      if (/\b(rais|increas|higher)\w*\b.*\bprices?\b|\b(supply|production) (cut|disruption|outage)|clos(ure|ed)/i.test(t)) return o('omhoog', 'olie', 'de verwachte prijs gaat omhoog of er komt minder aanbod');
      if (/\b(lower|cut|reduc|decreas|drop|fall)\w*\b.*\b(prices?|demand)\b|\b(increas|rais)\w*\b.*\b(production|output|supply)\b|\bopening\b/i.test(t)) return o('omlaag', 'olie', 'er komt meer aanbod of minder vraag');
      return o('onduidelijk', 'olie', 'het bericht noemt geen duidelijke richting');
    }
    case 'beveiliging': return o('onduidelijk', names, 'bij een ernstig lek daalt de koers soms kort, meestal is het effect klein');
    case 'storing-lopend': return o('omlaag', names, 'een storing schaadt het vertrouwen, vaak een kleine en korte daling');
    case 'storing': return o('weinig', names, 'de storing is al opgelost');
    case 'regelgeving': return o('onduidelijk', names, 'strengere regels drukken soms de koers, duidelijke regels helpen soms');
    case 'handhaving': return o('weinig', names, 'het raakt meestal één bedrijf, niet de hele markt');
    case 'software-update': return o('weinig', names, 'updates zijn routine');
    default: return o('weinig', names, 'technisch nieuws beweegt de koers zelden');
  }
}

export const OUTLOOK_TEXT = { omhoog: 'vaak omhoog', omlaag: 'vaak omlaag', onduidelijk: 'richting onduidelijk', weinig: 'meestal weinig effect' };
/** Eén zin: "Koers: olie gaat bij zulk nieuws vaak omhoog, want ...". */
export function outlookLine(ol) {
  if (!ol) return '';
  if (ol.dir === 'omhoog' || ol.dir === 'omlaag') return `Koers: ${ol.target} ${ol.dir === 'omhoog' ? 'stijgen' : 'dalen'} bij zulk nieuws vaak, want ${ol.why}. Geen garantie.`;
  if (ol.dir === 'weinig') return `Koers: meestal weinig effect op ${ol.target}, want ${ol.why}.`;
  return `Koers: richting onduidelijk voor ${ol.target}, want ${ol.why}.`;
}

/**
 * In één korte zin: wat er gebeurd is en welke belegging het raakt.
 * Zegt nooit welke kant de koers op gaat; dat weet niemand.
 */
export function impactFor(it) {
  const names = it.assets.map((a) => ASSETS[a]?.name).filter(Boolean);
  const name = names.join(' en ') || 'crypto';
  const who = SHORT_SOURCE[it.feed.id] || it.feed.name;
  switch (it.category) {
    case 'beveiliging': return { affects: name, meaning: `Er is een beveiligingsprobleem gemeld bij ${name}, meestal in bepaalde apps of software en niet in je munten bij Trade Republic.` };
    case 'storing-lopend': return { affects: name, meaning: `${name} heeft nu een storing. Kopen, verkopen of overboeken van ${name} kan vertraagd zijn.` };
    case 'storing': return { affects: name, meaning: `Een storing bij ${name} is opgelost.` };
    case 'rente': return it.minor
      ? { affects: 'aandelen en crypto', meaning: `${who} publiceerde achtergrond over de rente, geen nieuw besluit.` }
      : { affects: 'aandelen en crypto', meaning: `${who} heeft een rentebesluit genomen${rateMove(it) === 'omhoog' ? ': de rente gaat omhoog' : rateMove(it) === 'omlaag' ? ': de rente gaat omlaag' : rateMove(it) === 'gelijk' ? ': de rente blijft gelijk' : ''}.` };
    case 'handel': return { affects: 'aandelen', meaning: tradeEase(it) ? `${who} maakt een handelsafspraak of verlaagt heffingen.` : `${who} kondigt nieuwe of andere importheffingen aan.` };
    case 'sancties': return { affects: 'olie en energie', meaning: `${who} kondigt sancties aan.` };
    case 'energie': return { affects: 'olie en energieaandelen', meaning: `${who} heeft nieuwe verwachtingen over olie en energie.` };
    case 'regelgeving': return { affects: names.length ? name : 'crypto', meaning: `${who} heeft nieuws over regels of toezicht rond crypto.` };
    case 'handhaving': return { affects: names.length ? name : 'crypto', meaning: `${who} treedt op tegen een bedrijf of persoon in crypto.` };
    case 'software-update': return { affects: name, meaning: `Er is nieuwe software voor ${name}${it.candidate ? ' (testversie)' : ''}; via Trade Republic hoef je niets te doen.` };
    default: return { affects: name, meaning: `Technisch nieuws over ${name}.` };
  }
}

/** Schrijft één bericht uit met feiten, interpretatie en onzekerheid apart. */
export function writeUp(it, now = new Date()) {
  const check = checkItem({ ...it, tier: it.feed.tier }, now);
  const s = score(it, now);
  const { what, why } = whatAndWhy(it);
  const dateOnly = it.dateOnly || /T00:00:00(\.000)?(Z|[+-]00:?00)$/.test(it.publishedAt || '') || /^\d{4}-\d{2}-\d{2}$/.test(it.publishedAt || '');
  const hype = hypeFlags(it.title);
  const facts = [`${it.feed.name} publiceerde dit${it.publishedAt ? '' : ' (datum onbekend)'}.`];
  if (it.alsoIn?.length) facts.push(`Ook gemeld door: ${it.alsoIn.join(', ')}.`);
  if (it.category === 'storing-lopend') facts.push(`Laatste status op de statuspagina: ${it.incidentStatus || 'onbekend'}.`);
  const interpretation = [`Indeling "${CATEGORIES[it.category].label}" is automatisch gemaakt op basis van trefwoorden.`, why];
  const uncertainty = ['Of en hoe de koers hierop reageert, is onbekend.'];
  if (dateOnly) uncertainty.push('Alleen de datum is bekend, niet het tijdstip.');
  if (it.candidate) uncertainty.push('Testversie: inhoud kan nog veranderen.');
  if (hype.length) uncertainty.push(`De kop bevat sensationele woorden (${hype.join(', ')}); daarom lager gerangschikt.`);
  uncertainty.push('De samenvatting komt uit de bron zelf en is in het Engels; er is niets aan toegevoegd.');
  return {
    id: 'cn_' + hash(normUrl(it.url) || normTitle(it.title)),
    key: hash(normUrl(it.url) + '|' + normTitle(it.title)),
    title: it.feedId === 'solstatus' && /^mb-\d+$/i.test(it.title) ? 'Storing Solana-hoofdnetwerk' : it.title,
    url: it.url, publishedAt: it.publishedAt || null, dateOnly: !!dateOnly, source: it.feed.name, feedId: it.feed.id, sourceAbout: it.feed.about,
    assets: it.assets, category: it.category, categoryLabel: CATEGORIES[it.category].label,
    summary: sentences(it.description), summaryLang: 'en',
    what: safeText(what), why: safeText(why),
    affects: impactFor(it).affects, meaning: safeText(impactFor(it).meaning),
    outlook: outlookFor(it), outlookText: safeText(outlookLine(outlookFor(it))),
    facts, interpretation: interpretation.map((t) => safeText(t)), uncertainty,
    alsoIn: it.alsoIn || [], score: s, relevance: relevanceLabel(s), check,
  };
}

/**
 * Hoofdfunctie van de redacteur: van ruwe feed-items naar een geordende, ontdubbelde lijst.
 * rawItems: [{ feedId, title, url, publishedAt, description }]
 */
export function editorialSelect(rawItems, { now = new Date(), limit = 30, windowDays = NEWS_WINDOW_DAYS } = {}) {
  const cutoff = now.getTime() - windowDays * 86400000;
  const classified = rawItems.map(classify).filter(Boolean)
    .filter((it) => it.title && Number.isFinite(Date.parse(it.publishedAt)) && Date.parse(it.publishedAt) >= cutoff);
  return dedupe(classified)
    .map((it) => writeUp(it, now))
    .filter((w) => ['bevestigd', 'gemeld'].includes(w.check.status))
    .sort((a, b) => b.score - a.score || String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0, limit);
}
