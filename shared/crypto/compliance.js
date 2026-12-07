// Module 4: Risico- en compliancecontroleur.
// Controleert teksten op koopadvies, beloftes en hype, bewaakt dat er geen persoonlijk advies
// wordt gegeven, en zet een risicocheck naast de eigen antwoorden van de gebruiker.
// Deze module geeft nooit een koop- of verkoopaanbeveling.

// Sensationele woorden in koppen: verlagen de rangorde, zodat schreeuwerige koppen niet bovenaan komen.
const HYPE = ['surge', 'surges', 'soar', 'soars', 'skyrocket', 'plunge', 'plunges', 'crash', 'crashes', 'moon', 'explode', 'explodes', 'massive', 'shocking', 'insane', 'huge', 'bloodbath', 'rally', 'meltdown', 'stort in', 'knalt', 'explodeert', 'kelderen', 'kelderd'];

/** Geeft de hype-woorden in een tekst terug (lege lijst als er geen zijn). */
export function hypeFlags(text) {
  const t = ` ${String(text || '').toLowerCase()} `;
  return HYPE.filter((w) => new RegExp(`[^a-z]${w}[^a-z]`).test(t));
}

// Zinnen die op advies, beloftes of tijdsdruk lijken. Gelden voor alles wat het dashboard zelf schrijft.
const ADVICE = [
  { re: /\b(koop|kopen|verkoop|verkopen|instappen|uitstappen)\s+(nu|direct|meteen|vandaag)\b/i, why: 'koop- of verkoopopdracht met tijdsdruk' },
  { re: /\bje\s+(moet|zou|kunt beter)\s+(nu\s+)?(kopen|verkopen|instappen|uitstappen|bijkopen)\b/i, why: 'persoonlijke koop- of verkoopaanbeveling' },
  { re: /\b(gegarandeerd|zeker winst|kan niet misgaan|risicoloos|zonder risico|altijd omhoog)\b/i, why: 'belofte of garantie' },
  { re: /\b(guaranteed|can'?t lose|risk-free|to the moon|buy now|sell now)\b/i, why: 'belofte of koopadvies (Engels)' },
  { re: /\b(laatste kans|nu of nooit|mis het niet)\b/i, why: 'tijdsdruk' },
  { re: /\b(koopsignaal|verkoopsignaal|koopadvies|verkoopadvies)\b/i, why: 'signaal als advies gepresenteerd' },
];

/** Controleert tekst die het dashboard zelf maakt. Geeft overtredingen terug; leeg = in orde. */
export function screenOutput(text) {
  const t = String(text || '');
  // Zinnen die advies juist ontkennen zijn toegestaan ("geen koopadvies", "geen signaal om te kopen").
  const cleaned = t.replace(/\b(geen|nooit)\s+(een\s+)?(persoonlijke?\s+)?(koop-\s+of\s+verkoop|koop|verkoop)?(advies|signaal|aanbeveling)\b/gi, '');
  return ADVICE.filter((a) => a.re.test(cleaned)).map((a) => a.why);
}

/** Vervangt tekst die de controle niet doorstaat door een neutrale melding. */
export function safeText(text, fallback = 'Tekst tegengehouden door de compliancecontrole.') {
  return screenOutput(text).length ? fallback : text;
}

// ---------- persoonlijke situatie ----------
export const PROFILE_FIELDS = {
  horizon: { label: 'Hoe lang kun je dit geld missen?', options: { '': 'nog niet ingevuld', kort: 'korter dan 1 jaar', middel: '1 tot 3 jaar', lang: '3 tot 10 jaar', zeerlang: 'langer dan 10 jaar' } },
  buffer: { label: 'Heb je een spaarbuffer voor onverwachte kosten, los van dit geld?', options: { '': 'nog niet ingevuld', ja: 'ja', nee: 'nee' } },
  debts: { label: 'Heb je schulden met rente (lening, roodstand, achteraf betalen)?', options: { '': 'nog niet ingevuld', nee: 'nee', ja: 'ja' } },
  lossCapacity: { label: 'Hoeveel euro kun je kwijtraken zonder dat het je leven raakt?', type: 'bedrag' },
};

/** Welke informatie ontbreekt voor iets persoonlijks. Een persoonlijke aanbeveling geeft het dashboard nooit. */
export function adviceGate(profile = {}, portfolioKnown = false) {
  const missing = [];
  if (!profile.horizon) missing.push('je beleggingshorizon (hoe lang je het geld kunt missen)');
  if (!profile.buffer || !profile.debts) missing.push('je financiële situatie (buffer en schulden)');
  if (!portfolioKnown) missing.push('je bestaande portefeuille');
  if (!(Number(profile.lossCapacity) >= 0) || profile.lossCapacity === '' || profile.lossCapacity == null) missing.push('je verliescapaciteit (wat je kunt missen)');
  return {
    personalRecommendation: false,
    missing,
    complete: missing.length === 0,
    text: 'Dit dashboard geeft nooit een persoonlijk koop- of verkoopadvies. Het laat algemene scenario\'s en risico\'s zien, en zet die naast je eigen antwoorden. De keuze, het bedrag en de order zijn van jou, in de Trade Republic-app.',
  };
}

/**
 * Zet een bedrag naast de eigen antwoorden. Geeft aandachtspunten terug, geen advies.
 * amount: bedrag waarmee gerekend wordt; portfolioValue: huidige waarde beleggingen + cash (of null).
 */
export function riskCheck(profile = {}, amount = null, portfolioValue = null, metrics = {}) {
  const points = [];
  const add = (level, text) => points.push({ level, text });
  const amt = Number(amount);
  const hasAmt = Number.isFinite(amt) && amt > 0;
  const worst = Object.values(metrics).map((m) => m?.maxDrawdown).filter((v) => Number.isFinite(v));
  const worstPct = worst.length ? Math.round(Math.min(...worst) * -100) : null;

  add('info', 'Tijdsdruk is geen reden om te kopen. Over een half uur is de koers anders, en niemand weet in welke richting.');
  if (profile.buffer === 'nee') add('let op', 'Je hebt geen aparte buffer. Als je onverwacht geld nodig hebt, moet je misschien verkopen op een moment dat de koers laag staat.');
  if (profile.debts === 'ja') add('let op', 'Je hebt schulden met rente. Die rente kost vaak meer dan beleggen gemiddeld oplevert, en is wel zeker.');
  if (profile.horizon === 'kort') add('let op', `Je kunt het geld korter dan een jaar missen. Crypto kan binnen een jaar fors dalen${worstPct ? ` (grootste daling in de opgehaalde koersgeschiedenis: ${worstPct}%)` : ''}.`);
  if (profile.horizon === 'middel') add('info', 'Ook bij 1 tot 3 jaar kan crypto lang onder je aankoopprijs blijven.');
  const loss = Number(profile.lossCapacity);
  if (hasAmt && profile.lossCapacity !== '' && profile.lossCapacity != null && Number.isFinite(loss)) {
    if (amt > loss) add('let op', `Het bedrag (€${amt}) is hoger dan wat je zegt te kunnen missen (€${loss}). Bij crypto is een groot verlies een realistisch scenario.`);
    else add('info', `Het bedrag (€${amt}) valt binnen wat je zegt te kunnen missen (€${loss}).`);
  }
  if (hasAmt && Number.isFinite(portfolioValue) && portfolioValue >= 0) {
    const share = amt / (portfolioValue + amt);
    add('info', `Dit bedrag zou ongeveer ${Math.round(share * 100)}% van je totale beleggingen en cash bij Trade Republic worden.`);
  }
  add('info', 'Spreiden over meerdere momenten verkleint de kans op een ongelukkig instapmoment, maar niet het risico van crypto zelf. Elke order kost bij Trade Republic vaste kosten; kleine stukjes zijn dus relatief duur.');
  return points;
}
