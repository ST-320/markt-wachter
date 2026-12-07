// Configuratie uit omgevingsvariabelen. Een lokaal .env-bestand wordt ingelezen als het bestaat.
// Sleutels staan nooit in de code en worden nooit naar de browser gestuurd.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function loadDotEnv() {
  const p = join(ROOT, '.env');
  if (!existsSync(p)) return false;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    let v = m[2];
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (process.env[m[1]] === undefined) process.env[m[1]] = v;
  }
  return true;
}

const envLoaded = loadDotEnv();
const flag = (name, def) => {
  const v = process.env[name];
  if (v === undefined || v === '') return def;
  return /^(1|true|ja|yes|on)$/i.test(v);
};

export const config = {
  envLoaded,
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 4317),
  dataDir: process.env.DATA_DIR || join(ROOT, 'data'),
  keys: {
    finnhub: process.env.FINNHUB_API_KEY || '',
    alphavantage: process.env.ALPHAVANTAGE_API_KEY || '',
    fred: process.env.FRED_API_KEY || '',
  },
  alphavantageOutputSize: process.env.ALPHAVANTAGE_OUTPUTSIZE === 'full' ? 'full' : 'compact',
  alphavantageDailyLimit: Number(process.env.ALPHAVANTAGE_DAILY_LIMIT || 25),
  // Bronnen zonder sleutel (openbare data). In de demo-werkruimte wordt nooit iets opgehaald.
  publicSources: {
    ecb: flag('ENABLE_ECB', true),
    whitehouse: flag('ENABLE_WHITEHOUSE', true),
    federalregister: flag('ENABLE_FEDERALREGISTER', true),
    gdelt: flag('ENABLE_GDELT', false),
    cboe: flag('ENABLE_CBOE', true),
    // Crypto-onderdeel: CoinGecko, Kraken en officiële feeds (zonder sleutel).
    crypto: flag('ENABLE_CRYPTO', true),
  },
  // Optionele meldingen op je telefoon via ntfy (open-source app). Alleen actief als je zelf een onderwerp instelt.
  // Het onderwerp werkt als een wachtwoord en staat daarom alleen hier, nooit in de browser.
  ntfy: {
    server: (process.env.NTFY_SERVER || 'https://ntfy.sh').replace(/\/+$/, ''),
    topic: (process.env.NTFY_TOPIC || '').trim(),
    token: (process.env.NTFY_TOKEN || '').trim(),
  },
  // Wordt meegestuurd als User-Agent. Bevat bewust geen persoonsgegevens.
  userAgent: process.env.HTTP_USER_AGENT || 'beleggingsdashboard-lokaal/0.1 (persoonlijk gebruik)',
  schedulerEnabled: !flag('DISABLE_SCHEDULER', false),
};

/** Veilige weergave voor de interface: alleen of iets is ingesteld, nooit de waarde. */
export function publicConfig() {
  return {
    envLoaded: config.envLoaded,
    host: config.host,
    port: config.port,
    keysConfigured: { finnhub: !!config.keys.finnhub, alphavantage: !!config.keys.alphavantage, fred: !!config.keys.fred },
    publicSources: config.publicSources,
    alphavantageOutputSize: config.alphavantageOutputSize,
    schedulerEnabled: config.schedulerEnabled,
    ntfy: { configured: !!config.ntfy.topic, server: config.ntfy.server, nameSafe: /^[A-Za-z0-9_-]{20,64}$/.test(config.ntfy.topic), authSet: !!config.ntfy.token },
  };
}
