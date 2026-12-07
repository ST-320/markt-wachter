// Portefeuillebewaker voor in de cloud (naast de wachter). Haalt crypto-koersen op bij CoinGecko en
// Kraken, legt ze naast je regels (shared/portfolioWatch.js) en stuurt nieuwe meldingen naar ntfy.
//
// Wat dit script NIET doet: orders plaatsen, inloggen bij Trade Republic, iets kopen of verkopen.
//
// Privacy (de repository is openbaar):
//   - je beleggingen staan alleen in het GitHub-geheim PORTEFEUILLE, nooit in code of bestanden;
//   - het geheugen (portefeuille-state.enc) is versleuteld met PORTEFEUILLE_SLEUTEL;
//   - in het openbare logboek van GitHub komen alleen aantallen, nooit namen of bedragen.
//
// Omgevingsvariabelen: PORTEFEUILLE (JSON), PORTEFEUILLE_SLEUTEL, NTFY_TOPIC,
// PORTEFEUILLE_STATE (standaard portefeuille-state.enc), PORTEFEUILLE_DRY=1 (niets versturen).
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { config } from '../server/config.js';
import * as cp from '../server/providers/crypto.js';
import { checkPrices } from '../shared/crypto/sourcecheck.js';
import { sendPhone } from '../server/cryptoService.js';
import { evaluate } from '../shared/portfolioWatch.js';

const STATE = process.env.PORTEFEUILLE_STATE || 'portefeuille-state.enc';
const DRY = process.env.PORTEFEUILLE_DRY === '1';
const SECRET = process.env.PORTEFEUILLE_SLEUTEL || '';
const now = new Date();

// Zonder portefeuille of sleutel: niets doen (zo blijft de wachter gewoon werken).
if (!process.env.PORTEFEUILLE || SECRET.length < 16) { console.log('portefeuille: niet ingesteld, overgeslagen.'); process.exit(0); }
let pf;
try { pf = JSON.parse(process.env.PORTEFEUILLE); } catch { console.error('portefeuille: geheim is geen geldige JSON.'); process.exit(1); }

const key = createHash('sha256').update(SECRET).digest();
function decrypt(b64) {
  const buf = Buffer.from(b64, 'base64');
  const d = createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString('utf8'));
}
function encrypt(obj) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64') + '\n';
}

let state = {};
if (existsSync(STATE)) { try { state = decrypt(readFileSync(STATE, 'utf8').trim()); } catch { state = {}; } }

let problems = 0;
let cg = null; let kr = null;
try { cg = await cp.coingeckoSpot(); } catch { problems++; }
try { kr = await cp.krakenTicker(); } catch { problems++; }
const syms = [...new Set(pf.holdings.map((h) => h.sym))];
const prices = {};
for (const c of checkPrices(cg, kr, now, syms.filter((s) => ['BTC', 'ETH', 'SOL'].includes(s)))) {
  if (c.price) prices[c.asset] = { price: c.price, asOf: c.coingecko?.asOf || null };
}

const out = evaluate({ holdings: pf.holdings, cash: pf.cash, rules: pf.rules, prices, state: state, now });
let sent = 0;
for (const m of out.send) {
  if (DRY) { console.log(`[proef] ${m.title} | ${m.core} | ${m.reason}`); continue; }
  try { await sendPhone(m); sent++; } catch { problems++; }
}
// Alleen opslaan als er echt iets veranderde (een nieuw hoogtepunt telt pas vanaf 1% hoger),
// zodat er niet elke 5 minuten een commit komt.
const changed = (a, b) => {
  const strip = (s) => JSON.stringify({ ...s, peak: undefined });
  if (strip(a) !== strip(b)) return true;
  return Object.entries(b.peak || {}).some(([k, v]) => !(a.peak?.[k] > 0) || v >= a.peak[k] * 1.01 || v < a.peak[k]);
};
if (!DRY && changed(state, out.state)) writeFileSync(STATE, encrypt(out.state));
console.log(`portefeuille: ${Object.keys(prices).length} koersen, ${out.send.length} nieuw, ${sent} verstuurd, ${problems} problemen.`);
if (!config.ntfy.topic && !DRY) { console.error('NTFY_TOPIC ontbreekt.'); process.exitCode = 1; }
