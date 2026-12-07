// Gedeelde hulpfuncties. Draait zowel in Node als in de browser (geen imports).

export const TIMEZONE = 'Europe/Amsterdam';

/** Is dit een eindig getal (geen NaN, geen Infinity, geen null)? */
export function isNum(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Som van alleen de bekende getallen; geeft ook terug hoeveel er ontbraken. */
export function sumKnown(values) {
  let sum = 0;
  let known = 0;
  let missing = 0;
  for (const v of values) {
    if (isNum(v)) { sum += v; known++; } else { missing++; }
  }
  return { sum: known ? sum : null, known, missing };
}

/**
 * Leest een getal uit tekst zoals die in CSV-bestanden voorkomt.
 * decimal: 'auto' | ',' | '.'
 * Voorbeelden: "1.234,56" -> 1234.56, "1,234.56" -> 1234.56, "-12,5" -> -12.5, "€ 10" -> 10
 * Leeg of onleesbaar -> null (nooit stilzwijgend 0).
 */
export function parseNumber(raw, decimal = 'auto') {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  let s = String(raw).trim();
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  s = s.replace(/[\s €$£%]|EUR|USD|GBP|CHF/gi, '');
  if (s.startsWith('-')) { negative = !negative; s = s.slice(1); }
  else if (s.startsWith('+')) { s = s.slice(1); }
  if (s.endsWith('-')) { negative = !negative; s = s.slice(0, -1); }
  if (!/^[0-9.,']+$/.test(s)) return null;
  s = s.replace(/'/g, '');
  let dec = decimal;
  if (dec === 'auto') {
    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma >= 0 && lastDot >= 0) dec = lastComma > lastDot ? ',' : '.';
    else if (lastComma >= 0) {
      // "1,234" is dubbelzinnig; met precies 3 cijfers na een enkele komma en meer dan 0 ervoor
      // nemen we Europese notatie (komma = decimaal) alleen als er geen 3-cijfergroep-patroon is.
      const parts = s.split(',');
      dec = (parts.length === 2 && parts[1].length !== 3) ? ',' : (parts.length > 2 ? '.' : ',');
    } else dec = '.';
  }
  if (dec === ',') s = s.replace(/\./g, '').replace(',', '.');
  else s = s.replace(/,/g, '');
  if ((s.match(/\./g) || []).length > 1) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return negative ? -n : n;
}

/** FNV-1a 32-bit hash als hex. Sync, zelfde uitkomst in Node en browser. */
export function hash(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Korte unieke id (niet cryptografisch, alleen voor lokale records). */
export function uid(prefix = 'id') {
  const rnd = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}${rnd}`;
}

/**
 * Leest een datum uit veelvoorkomende notaties en geeft 'YYYY-MM-DD' terug, of null.
 * Notaties met / . of - en de dag vooraan worden als dag-maand-jaar gelezen (Europees).
 */
export function parseDate(raw) {
  if (raw === null || raw === undefined) return null;
  const s = String(raw).trim();
  if (!s) return null;
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T ].*)?$/);
  if (m) return validYmd(+m[1], +m[2], +m[3]);
  m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[ T].*)?$/);
  if (m) return validYmd(+m[3], +m[2], +m[1]);
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return validYmd(+m[1], +m[2], +m[3]);
  return null;
}

function validYmd(y, mo, d) {
  if (y < 1970 || y > 2100 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCMonth() !== mo - 1) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Datum- en tijddelen in Europe/Amsterdam (of een andere tijdzone). */
export function zonedParts(date = new Date(), timeZone = TIMEZONE) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  });
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}`, hour: +p.hour, minute: +p.minute };
}

/** Aantal dagen tussen twee 'YYYY-MM-DD'-datums. */
export function daysBetween(a, b) {
  return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
}

export function addDays(ymd, n) {
  const d = new Date(Date.parse(ymd + 'T00:00:00Z') + n * 86400000);
  return d.toISOString().slice(0, 10);
}

/** Rondt af op een aantal significante cijfers, om schijnprecisie te vermijden. */
export function roundSig(n, digits = 3) {
  if (!isNum(n) || n === 0) return n;
  const p = Math.pow(10, digits - Math.ceil(Math.log10(Math.abs(n))));
  return Math.round(n * p) / p;
}

export function mean(xs) {
  return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
}

export function stdev(xs) {
  if (xs.length < 2) return null;
  const m = mean(xs);
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / (xs.length - 1));
}

/** Kwantiel van een gesorteerde of ongesorteerde reeks (lineaire interpolatie). */
export function quantile(xs, q) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const pos = (s.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  return s[lo] + (s[hi] - s[lo]) * (pos - lo);
}

/** Sleutel waarmee transacties en instrumenten aan elkaar gekoppeld worden. */
export function instrumentKey({ isin, symbol, name } = {}) {
  if (isin && String(isin).trim()) return 'isin:' + String(isin).trim().toUpperCase();
  if (symbol && String(symbol).trim()) return 'sym:' + String(symbol).trim().toUpperCase();
  if (name && String(name).trim()) return 'name:' + String(name).trim().toLowerCase();
  return null;
}

/** Eenvoudige ISIN-controle (formaat + controlecijfer). */
export function isValidIsin(isin) {
  if (!/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(isin || '')) return false;
  const digits = isin.split('').map((c) => (/[A-Z]/.test(c) ? String(c.charCodeAt(0) - 55) : c)).join('');
  let sum = 0;
  let double = true;
  for (let i = digits.length - 2; i >= 0; i--) {
    let d = +digits[i];
    if (double) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    double = !double;
  }
  return (10 - (sum % 10)) % 10 === +digits[digits.length - 1];
}

/** Leesbare datum/tijd in Amsterdamse tijd, bv. "6 dec 2026 00:45". Alleen datum als er geen tijd is. */
export function fmtNl(iso, timeZone = TIMEZONE) {
  if (!iso) return 'onbekend';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const d = new Date(dateOnly ? iso + 'T12:00:00Z' : iso);
  if (isNaN(d)) return String(iso);
  return new Intl.DateTimeFormat('nl-NL', dateOnly
    ? { timeZone, day: 'numeric', month: 'short', year: 'numeric' }
    : { timeZone, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(d);
}
