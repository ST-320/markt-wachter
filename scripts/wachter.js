// Wachter: één ronde nieuws en koersen controleren en nieuwe belangrijke berichten naar je
// telefoon sturen (ntfy). Bedoeld om elke paar minuten te draaien op een gratis server, zodat
// meldingen ook komen als je laptop uit staat. Draait ook gewoon lokaal: node scripts/wachter.js
//
// Wat dit script NIET doet: orders plaatsen, inloggen bij Trade Republic, je portefeuille lezen
// of iets kopen of verkopen. Het leest alleen openbare feeds en koersen en stuurt een bericht.
//
// Instellingen via omgevingsvariabelen (nooit in de code):
//   NTFY_TOPIC   geheime naam van je meldingenkanaal (verplicht)
//   NTFY_SERVER  standaard https://ntfy.sh
//   WACHTER_STATE  pad naar het geheugenbestand, standaard wachter-state.json
//   WACHTER_DRY=1  niets versturen, alleen tonen wat er verstuurd zou worden
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { config } from '../server/config.js';
import * as cp from '../server/providers/crypto.js';
import { FEEDS, MARKET_PRICES } from '../shared/crypto/sources.js';
import { editorialSelect } from '../shared/crypto/editor.js';
import { checkPrices } from '../shared/crypto/sourcecheck.js';
import { plan, DEFAULT_NOTIFY } from '../shared/crypto/notifier.js';
import { sendPhone } from '../server/cryptoService.js';

const STATE = process.env.WACHTER_STATE || 'wachter-state.json';
const DRY = process.env.WACHTER_DRY === '1';
const now = new Date();

const state = existsSync(STATE) ? JSON.parse(readFileSync(STATE, 'utf8')) : {};
// Eerste keer: begin vanaf nu, zodat je geen stortvloed aan oude berichten krijgt.
state.startedAt ||= now.toISOString();

const raw = [];
const errors = [];
for (const f of FEEDS) {
  try { raw.push(...await cp.fetchFeed(f.id)); } catch (e) { errors.push(`${f.name}: ${e.message}`); }
}
let spot = { coingecko: null, kraken: null };
try { spot.coingecko = await cp.coingeckoSpot(); } catch (e) { errors.push(`CoinGecko: ${e.message}`); }
try { spot.kraken = await cp.krakenTicker(); } catch (e) { errors.push(`Kraken: ${e.message}`); }

const news = editorialSelect(raw, { now, limit: 60 });
const prices = checkPrices(spot.coingecko, spot.kraken, now, ['BTC', 'ETH', 'SOL', ...Object.keys(MARKET_PRICES)]);
const settings = { ...DEFAULT_NOTIFY, enabled: true, enabledAt: state.startedAt, frequency: 'direct', threshold: 'hoog', maxPerDay: 20, channels: { browser: false, phone: true } };
const out = plan({ news, prices, settings, state: state.notify || {}, now, timezone: 'Europe/Amsterdam' });

let sent = 0;
for (const msg of out.send) {
  if (DRY) { console.log(`[proef] ${msg.title}\n        ${msg.core}\n        ${msg.reason}`); continue; }
  try { await sendPhone(msg); sent++; console.log(`verstuurd: ${msg.title}`); } catch (e) { errors.push(`versturen mislukt (${msg.title}): ${e.message}`); }
}

// Alleen bewaren wat nodig is om niets dubbel te sturen. Zo verandert het bestand alleen als er
// echt iets verstuurd is (geen commit elke 5 minuten).
delete state.lastRun; delete state.lastErrors;
const before = existsSync(STATE) ? readFileSync(STATE, 'utf8') : '';
state.notify = out.state;
const after = JSON.stringify(state, null, 1) + '\n';
if (!DRY && after !== before) writeFileSync(STATE, after);

console.log(`${raw.length} berichten gelezen uit ${FEEDS.length} bronnen, ${news.length} na controle, ${out.send.length} nieuw, ${sent} verstuurd.`);
if (errors.length) console.log('Problemen:\n- ' + errors.join('\n- '));
if (!config.ntfy.topic && !DRY) { console.error('NTFY_TOPIC ontbreekt: er kan niets verstuurd worden.'); process.exitCode = 1; }
