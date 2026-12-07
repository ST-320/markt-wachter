// Vaste gegevens voor het onderdeel "Belangrijk nieuws en crypto": welke bronnen we lezen, hoe
// betrouwbaar die zijn, en achtergrondinformatie over Bitcoin, Ethereum en Solana.
// Alles hier is ofwel een bronvermelding, ofwel duidelijk gemarkeerde achtergrond. Geen koersen,
// geen voorspellingen.

/** Betrouwbaarheidsniveaus van bronnen. Hoe hoger het gewicht, hoe hoger een bericht kan scoren. */
export const TIERS = {
  toezicht: { label: 'Toezichthouder of centrale bank', weight: 3, primary: true, note: 'Officiële publicatie van een toezichthouder of centrale bank. Dat het bericht bestaat is een feit; wat het voor koersen betekent niet.' },
  project: { label: 'Officiële projectbron', weight: 3, primary: true, note: 'Publicatie van de makers of beheerders van de software of het netwerk zelf.' },
  status: { label: 'Officiële statuspagina', weight: 3, primary: true, note: 'Storingsmeldingen van de beheerders van het netwerk.' },
  vakbron: { label: 'Onafhankelijke vakbron', weight: 2, primary: false, note: 'Technische nieuwsbrief van een onafhankelijke groep. Betrouwbaar voor techniek, maar geen officiële bron.' },
  bedrijf: { label: 'Bedrijfspublicatie', weight: 2, primary: true, note: 'Officiële publicatie van het bedrijf zelf. Klopt voor wat het bedrijf aanbiedt; is ook reclame.' },
};

/**
 * Feeds die het dashboard leest. Allemaal openbaar, zonder sleutel, live getest op 7 dec 2026.
 * assets: waar het bericht standaard over gaat. scope: 'crypto' of 'macro' (rente, toezicht algemeen).
 */
export const FEEDS = [
  { id: 'btccore', name: 'Bitcoin Core', url: 'https://bitcoincore.org/en/rss.xml', format: 'rss', tier: 'project', assets: ['BTC'], scope: 'crypto', about: 'Releases en beveiligingsmeldingen van de belangrijkste Bitcoin-software.' },
  { id: 'optech', name: 'Bitcoin Optech', url: 'https://bitcoinops.org/feed.xml', format: 'atom', tier: 'vakbron', assets: ['BTC'], scope: 'crypto', about: 'Wekelijkse technische nieuwsbrief over Bitcoin-ontwikkeling.' },
  { id: 'ethblog', name: 'Ethereum Foundation Blog', url: 'https://blog.ethereum.org/feed.xml', format: 'rss', tier: 'project', assets: ['ETH'], scope: 'crypto', about: 'Upgrades, beveiligingswaarschuwingen en onderzoek van de Ethereum Foundation.' },
  { id: 'solstatus', name: 'Solana Status', url: 'https://status.solana.com/history.rss', format: 'rss', tier: 'status', assets: ['SOL'], scope: 'crypto', about: 'Officiële storingsgeschiedenis van het Solana-netwerk.' },
  { id: 'agave', name: 'Agave (Solana-software van Anza)', url: 'https://github.com/anza-xyz/agave/releases.atom', format: 'atom', tier: 'project', assets: ['SOL'], scope: 'crypto', about: 'Releases van de meest gebruikte Solana-validatorsoftware.' },
  { id: 'firedancer', name: 'Firedancer (tweede Solana-software)', url: 'https://github.com/firedancer-io/firedancer/releases.atom', format: 'atom', tier: 'project', assets: ['SOL'], scope: 'crypto', about: 'Releases van de tweede, los gebouwde Solana-validatorsoftware.' },
  { id: 'sec', name: 'SEC (VS-beurstoezicht)', url: 'https://www.sec.gov/news/pressreleases.rss', format: 'rss', tier: 'toezicht', assets: [], scope: 'macro', about: 'Persberichten van de Amerikaanse beurstoezichthouder. Alleen berichten over crypto tellen mee.' },
  { id: 'esma', name: 'ESMA (Europese markttoezichthouder)', url: 'https://www.esma.europa.eu/rss.xml', format: 'rss', tier: 'toezicht', assets: [], scope: 'macro', about: 'Nieuws van de Europese toezichthouder die het MiCA-register bijhoudt.' },
  { id: 'eba', name: 'EBA (Europese bankentoezichthouder)', url: 'https://www.eba.europa.eu/rss.xml', format: 'rss', tier: 'toezicht', assets: [], scope: 'macro', about: 'Europese bankenregels, ook over crypto bij banken en stablecoins.' },
  { id: 'fed', name: 'Federal Reserve (VS-centrale bank)', url: 'https://www.federalreserve.gov/feeds/press_all.xml', format: 'rss', tier: 'toezicht', assets: [], scope: 'macro', about: 'Rentebesluiten en ander nieuws van de Amerikaanse centrale bank.' },
  { id: 'ecbpress', name: 'ECB (Europese Centrale Bank)', url: 'https://www.ecb.europa.eu/rss/press.html', format: 'rss', tier: 'toezicht', assets: [], scope: 'macro', about: 'Rentebesluiten, toespraken en persberichten van de ECB.' },
  // Bredere markt: rente buiten de VS en de eurozone, olie en energie, handel en sancties.
  // Alleen berichten die bij de filters in editor.js passen tellen mee; de rest wordt genegeerd.
  { id: 'boe', name: 'Bank of England (Britse centrale bank)', url: 'https://www.bankofengland.co.uk/rss/news', format: 'rss', tier: 'toezicht', assets: [], scope: 'markt', about: 'Rentebesluiten van de Britse centrale bank. Overige berichten alleen als ze over crypto gaan.' },
  { id: 'boj', name: 'Bank of Japan (Japanse centrale bank)', url: 'https://www.boj.or.jp/en/rss/whatsnew.xml', format: 'rss', tier: 'toezicht', assets: [], scope: 'markt', about: 'Rentebesluiten van de Japanse centrale bank. Statistieken worden overgeslagen.' },
  { id: 'eia', name: 'EIA (VS-energie-informatiedienst)', url: 'https://www.eia.gov/rss/press_rss.xml', format: 'rss', tier: 'toezicht', assets: [], scope: 'markt', about: 'Officiële verwachtingen voor olie, gas en stroom van de Amerikaanse overheid (maandelijks).' },
  { id: 'whitehouse', name: 'Witte Huis (presidentiële besluiten)', url: 'https://www.whitehouse.gov/presidential-actions/feed/', format: 'rss', tier: 'toezicht', assets: [], scope: 'markt', about: 'Besluiten van de Amerikaanse president. Alleen importheffingen, handel en sancties tellen mee.' },
  { id: 'ustr', name: 'USTR (VS-handelsvertegenwoordiger)', url: 'https://ustr.gov/rss.xml', format: 'rss', tier: 'toezicht', assets: [], scope: 'markt', about: 'Amerikaanse handelspolitiek. Alleen berichten over heffingen en handelsakkoorden tellen mee.' },
];

/**
 * Koersen buiten crypto die we gratis en zonder sleutel bij twee bronnen kunnen controleren.
 * Goud meten we via PAXG: een munt waarvan elke eenheid gedekt is door 1 troy ounce goud.
 * Dat volgt de goudprijs, maar is niet precies dezelfde prijs als goud op de beurs.
 */
export const MARKET_PRICES = {
  GOLD: { id: 'GOLD', name: 'Goud', coingecko: 'pax-gold', kraken: 'PAXGEUR', krakenKey: 'PAXGEUR', movePct: 3, note: 'gemeten via PAXG, een munt die de goudprijs volgt' },
};

export const ASSETS = {
  BTC: { id: 'BTC', name: 'Bitcoin', coingecko: 'bitcoin', kraken: 'XBTEUR', krakenKey: 'XXBTZEUR', keywords: ['bitcoin', 'btc'] },
  ETH: { id: 'ETH', name: 'Ethereum', coingecko: 'ethereum', kraken: 'ETHEUR', krakenKey: 'XETHZEUR', keywords: ['ethereum', 'ether', 'eth'] },
  SOL: { id: 'SOL', name: 'Solana', coingecko: 'solana', kraken: 'SOLEUR', krakenKey: 'SOLEUR', keywords: ['solana', 'sol'] },
};

// Achtergrond per munt. Elk punt is óf een feit met bron, óf een gemarkeerde interpretatie.
// 'achtergrond' betekent: niet live gemeten in dit dashboard, controleer bij twijfel de bron.
const f = (text, source, url) => ({ kind: 'feit', text, source, url });
const i = (text) => ({ kind: 'interpretatie', text });
const u = (text) => ({ kind: 'onzeker', text });

export const PROFILES = {
  BTC: {
    oneLiner: 'Digitaal geld zonder centrale uitgever, met een vaste maximale hoeveelheid.',
    dimensions: {
      gebruik: [
        f('Er komen nooit meer dan ongeveer 21 miljoen bitcoins.', 'bitcoin.org, veelgestelde vragen', 'https://bitcoin.org/en/faq#how-are-bitcoins-created'),
        i('Wordt nu vooral gekocht om te bewaren of op koersstijging te speculeren. Als betaalmiddel in winkels wordt het weinig gebruikt.'),
      ],
      adoptie: [
        i('Grote beleggingsfondsen in de VS (bitcoin-ETF\'s) en sommige bedrijven houden bitcoin. Dat maakt de koers gevoeliger voor wat die grote partijen doen.'),
        u('Hoeveel gewone mensen het écht gebruiken is lastig te meten; cijfers verschillen per bron.'),
      ],
      afhankelijkheden: [
        i('De koers reageert vaak op rente en de stemming op aandelenbeurzen. Bij paniek op de beurs daalt bitcoin meestal mee.'),
        i('Geld dat in en uit de grote bitcoin-ETF\'s stroomt kan de koers op korte termijn duwen.'),
      ],
      concurrentie: [
        i('Concurreert als "bewaarmiddel" met goud, en als betaalmiddel met stablecoins (munten die de dollar of euro volgen).'),
      ],
      concentratie: [
        i('Een paar grote groepen (miningpools) maken het grootste deel van de nieuwe blokken. Een klein deel van de adressen bezit een groot deel van alle bitcoins.'),
        u('Exacte percentages haalt dit dashboard niet live op.'),
      ],
      techniek: [
        i('De software is oud en veel getest, maar fouten blijven mogelijk. Daarom volgt dit dashboard de officiële Bitcoin Core-releases.'),
        u('Ontwikkelaars praten over bescherming tegen toekomstige quantumcomputers. Wanneer dat nodig is, weet niemand zeker.'),
      ],
      regelgeving: [
        f('In de EU geldt sinds 30 december 2024 de MiCA-wet voor partijen die crypto aanbieden.', 'ESMA, MiCA', 'https://www.esma.europa.eu/esmas-activities/digital-finance-and-innovation/markets-crypto-assets-regulation-mica'),
        f('In Nederland telt crypto voor de belasting als bezitting in box 3.', 'Belastingdienst', 'https://www.belastingdienst.nl/wps/wcm/connect/nl/werk-en-inkomen/content/cryptovaluta'),
      ],
    },
  },
  ETH: {
    oneLiner: 'Netwerk waarop programma\'s draaien (slimme contracten); ether is de munt waarmee je daar betaalt.',
    dimensions: {
      gebruik: [
        f('Ethereum werkt sinds september 2022 met "proof of stake": munten vastzetten in plaats van stroomverbruik door miners.', 'ethereum.org, The Merge', 'https://ethereum.org/roadmap/merge/'),
        i('Veel stablecoins, leen- en ruilplatforms en NFT\'s draaien op Ethereum of op netwerken die erop bouwen.'),
      ],
      adoptie: [
        i('Er zijn ook beleggingsfondsen (ETF\'s) in ether in de VS. Bedrijven gebruiken Ethereum vooral voor stablecoins en proeven met "tokenisatie" (beleggingen als munt op een blockchain).'),
      ],
      afhankelijkheden: [
        i('Veel activiteit verschuift naar "layer 2"-netwerken bovenop Ethereum. Dat is goedkoper voor gebruikers, maar kan minder opbrengst voor het hoofdnetwerk betekenen.'),
        i('Hangt sterk af van stablecoin-uitgevers en grote platforms die erop draaien.'),
      ],
      concurrentie: [
        i('Concurreert met andere netwerken voor programma\'s, zoals Solana, die sneller en goedkoper willen zijn.'),
      ],
      concentratie: [
        i('Een groot deel van de vastgezette ether loopt via een paar partijen (zoals Lido en grote beurzen).'),
        u('Exacte percentages haalt dit dashboard niet live op.'),
      ],
      techniek: [
        i('Fouten in slimme contracten of bruggen tussen netwerken hebben vaker tot diefstal geleid. Dat raakt meestal platforms, niet het netwerk zelf.'),
        i('Grote upgrades worden lang vooraf aangekondigd op de officiële blog. Die volgt dit dashboard.'),
      ],
      regelgeving: [
        i('Vastzetten (staken) via een aanbieder valt in de EU onder MiCA-regels; in de VS was lang onduidelijk hoe toezichthouders dit zien.'),
        f('In Nederland telt crypto voor de belasting als bezitting in box 3.', 'Belastingdienst', 'https://www.belastingdienst.nl/wps/wcm/connect/nl/werk-en-inkomen/content/cryptovaluta'),
      ],
    },
  },
  SOL: {
    oneLiner: 'Snel en goedkoop netwerk voor programma\'s; concurrent van Ethereum.',
    dimensions: {
      gebruik: [
        i('Veel gebruikt voor snelle handel, betalingen met stablecoins en speculatieve munten (zoals memecoins).'),
      ],
      adoptie: [
        i('Groeiende interesse van betaalbedrijven en fondsen, maar kleiner en jonger dan Bitcoin en Ethereum.'),
      ],
      afhankelijkheden: [
        i('Validators (de computers die het netwerk draaien) hebben zware hardware nodig. Dat maakt meedoen duurder.'),
        i('Een deel van de activiteit hangt aan speculatieve munten; als die hype afneemt, kan het gebruik dalen.'),
      ],
      concurrentie: [
        i('Concurreert direct met Ethereum en de netwerken bovenop Ethereum.'),
      ],
      concentratie: [
        i('Door de hardware-eisen zijn er minder validators dan bij Ethereum. Lang draaide bijna alles op één softwarepakket; een tweede (Firedancer) komt op.'),
        u('Hoeveel validators welke software draaien haalt dit dashboard niet live op.'),
      ],
      techniek: [
        i('Solana heeft in het verleden meerdere keren stilgelegen. De officiële storingsgeschiedenis staat hieronder, live opgehaald.'),
      ],
      regelgeving: [
        i('Net als bij de andere munten: in de EU MiCA, in de VS lang onduidelijkheid over hoe toezichthouders munten zoals SOL zien.'),
        f('In Nederland telt crypto voor de belasting als bezitting in box 3.', 'Belastingdienst', 'https://www.belastingdienst.nl/wps/wcm/connect/nl/werk-en-inkomen/content/cryptovaluta'),
      ],
    },
  },
};

export const DIMENSION_LABELS = {
  gebruik: 'Waarvoor het gebruikt wordt',
  adoptie: 'Wie het gebruikt (adoptie)',
  afhankelijkheden: 'Waar het van afhangt',
  concurrentie: 'Concurrentie',
  concentratie: 'Concentratie (macht bij weinig partijen)',
  techniek: 'Technische risico\'s',
  regelgeving: 'Regels en toezicht',
};

// ---------- Trade Republic: is crypto kopen beschikbaar? ----------
// Gecontroleerd op 7 december 2026 in openbare, officiële bronnen. Geen inloggegevens, geen app-data.
export const TR_CHECK = {
  checkedAt: '2026-12-07',
  findings: [
    { status: 'bevestigd', text: 'Trade Republic Bank GmbH staat in het officiële MiCA-register van ESMA als bank die cryptodiensten mag aanbieden (melding onder artikel 60, ingangsdatum 28 april 2025, toezicht door BaFin). Diensten: bewaren, orders uitvoeren, orders doorgeven en overboeken van crypto. Nederland staat in de lijst van landen waar dit mag.', source: 'ESMA, voorlopig MiCA-register (bestand CASPS.csv, versie van 3 dec 2026)', url: 'https://www.esma.europa.eu/sites/default/files/2024-12/CASPS.csv', kind: 'primair' },
    { status: 'bevestigd', text: 'De Nederlandse website van Trade Republic heeft een cryptopagina ("Beleg in crypto") met de tekst: begin met €1 en beleg in 50 crypto\'s; overboekingen, betalen en staken bij een gereguleerde bank. De pagina staat op naam van de Nederlandse vestiging in Amsterdam.', source: 'traderepublic.com/nl-nl/crypto (opgehaald op 7 dec 2026)', url: 'https://traderepublic.com/nl-nl/crypto', kind: 'primair' },
    { status: 'bevestigd', text: 'Persbericht van 14 nov 2025: een cryptowallet met ongeveer 50 munten, versturen naar en ontvangen van externe wallets, staken van onder meer Ethereum en Solana (vastgezette munten kun je niet verkopen zolang ze vastzitten), betalen met crypto via de kaart (dat telt als verkoop, met mogelijke belastinggevolgen) en bewaring in cold wallets bij BitGo Europe GmbH.', source: 'Trade Republic, internationaal persbericht 14 nov 2025', url: 'https://assets.traderepublic.com/assets/files/251114_TradeRepublic_Crypto_PressRelease_INT_3.pdf', kind: 'primair' },
  ],
  contradictions: [
    { text: 'Het Nederlandstalige persbericht over crypto is opgesteld in Brussel en gaat over België, niet over Nederland. Het zegt dus niets zeker over jouw Nederlandse account. De Nederlandse webpagina en het ESMA-register wijzen wel op Nederland.', source: 'Trade Republic, persbericht BE (14 nov 2025)', url: 'https://assets.traderepublic.com/assets/files/251114_TradeRepublic_Crypto_PressRelease_BE_NL_2.pdf' },
    { text: 'Losse hulppagina\'s van Trade Republic over crypto (voorwaarden per munt, kosten, spread) waren bij het controleren niet openbaar te vinden; oude links gaven "pagina niet gevonden". Die details staan dus alleen in de app.', source: 'Trade Republic klantenservice (7 dec 2026)', url: 'https://traderepublic.com/nl-nl/support' },
  ],
  onlyInApp: [
    { id: 'zichtbaar', text: 'Zie je in jouw app een tabblad of zoekresultaat voor Bitcoin, Ethereum of Solana met een koopknop?' },
    { id: 'voorwaarden', text: 'Heb je in de app de voorwaarden en het risicodocument voor crypto gelezen en geaccepteerd?' },
    { id: 'kosten', text: 'Heb je in het orderscherm gezien wat het kost (vaste kosten per order én het verschil tussen koop- en verkoopprijs, de "spread")?' },
    { id: 'staking', text: 'Heb je gecontroleerd of staken aan of uit staat? Gestakete munten kun je niet meteen verkopen.' },
    { id: 'saveback', text: 'Heb je gecontroleerd of "Crypto Saveback" of betalen met crypto aan staat? Betalen met crypto telt als verkoop.' },
  ],
};

// ---------- Juridische en privacycheck (geen formeel juridisch advies) ----------
export const LEGAL_PRIVACY = [
  { area: 'Geen orders', status: 'ok', text: 'Dit dashboard kan geen orders plaatsen, wijzigen of voorbereiden. Er is geen koppeling met je Trade Republic-account. Kopen of verkopen doe je alleen zelf, in de officiële app.' },
  { area: 'Geen inloggegevens', status: 'ok', text: 'Het dashboard vraagt en bewaart geen Trade Republic-wachtwoord, pincode, sessie of privésleutels. Gebruikt geen onofficiële of verborgen Trade Republic-koppelingen.' },
  { area: 'Waar je data staat', status: 'ok', text: 'Je transacties, instellingen en antwoorden over je situatie staan alleen in de map data/real op deze Mac. Ze worden nergens heen gestuurd.' },
  { area: 'Wat er naar buiten gaat', status: 'ok', text: 'Het dashboard haalt openbare feeds en koersen op (zie de bronnenlijst). Daarbij wordt geen persoonlijke informatie meegestuurd, alleen een algemene naam van de software.' },
  { area: 'Meldingen op je telefoon (ntfy)', status: 'let op', text: 'Als je dit zelf aanzet, gaan meldingen via de server van ntfy (een externe dienst) naar je telefoon. De onderwerpnaam werkt als een wachtwoord: wie hem kent, kan meelezen. Meldingen bevatten alleen nieuwskoppen en koersbewegingen, nooit bedragen of je portefeuille.' },
  { area: 'Belasting', status: 'info', text: 'Crypto valt in Nederland in box 3. Betalen met crypto telt als verkoop. Controleer je eigen situatie bij de Belastingdienst.', url: 'https://www.belastingdienst.nl/wps/wcm/connect/nl/werk-en-inkomen/content/cryptovaluta' },
  { area: 'Toezicht', status: 'info', text: 'Trade Republic staat als cryptoaanbieder in het ESMA-register (zie hierboven). Dat betekent toezicht op de aanbieder, geen bescherming tegen koersverlies. Het depositogarantiestelsel geldt voor geld op een bankrekening, niet voor crypto.' },
  { area: 'Geen advies', status: 'info', text: 'Dit is geen beleggings-, belasting- of juridisch advies. Het dashboard geeft informatie en algemene scenario\'s; beslissingen neem je zelf.' },
];
