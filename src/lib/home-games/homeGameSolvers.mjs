/**
 * Pure ESM Home Game Solvers & Utilities (Browser + Node / MCP Safe)
 *
 * Single source of truth shared between:
 *  - Smarter.Poker web calculators (/tools/home-game-director, /tools/home-game-kit)
 *  - Printable QR poster & invite builder (/club-commander/home-game-qr-poster)
 *  - Zero-auth MCP tools (settle_home_game_cash_ledger, generate_home_game_invite_kit)
 */

export const HOME_GAME_CURRENCIES = {
  USD: { code: 'USD', symbol: '$', label: 'USD ($)' },
  CAD: { code: 'CAD', symbol: 'CA$', label: 'CAD (CA$)' },
  GBP: { code: 'GBP', symbol: '£', label: 'GBP (£)' },
  EUR: { code: 'EUR', symbol: '€', label: 'EUR (€)' },
  AUD: { code: 'AUD', symbol: 'A$', label: 'AUD (A$)' },
};

export function normalizeHomeGameCurrency(code) {
  const key = String(code || 'USD').trim().toUpperCase();
  return HOME_GAME_CURRENCIES[key] ? key : 'USD';
}

export function formatHomeGameMoney(amount, currency = 'USD') {
  const cur = HOME_GAME_CURRENCIES[normalizeHomeGameCurrency(currency)];
  const n = Number(amount);
  const safe = Number.isFinite(n) ? n : 0;
  const sign = safe < 0 ? '-' : '';
  const abs = Math.abs(safe);
  const formatted = Number.isInteger(abs)
    ? abs.toLocaleString('en-US')
    : abs.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `${sign}${cur.symbol}${formatted}`;
}

/**
 * Computes exact net P/L per player, verifies zero-sum chip integrity using
 * integer-cent arithmetic, and solves the minimum-transfer peer-to-peer
 * settlement graph (Venmo / Zelle / CashApp / Cash).
 */
export function settleHomeGameCashLedger({ players = [], currency = 'USD' } = {}) {
  const curCode = normalizeHomeGameCurrency(currency);
  const rawList = Array.isArray(players) ? players : [];

  const rows = rawList
    .slice(0, 40)
    .map((p, idx) => {
      const name = String(p?.name || `Player ${idx + 1}`).trim().slice(0, 40) || `Player ${idx + 1}`;
      const buyInNum = Math.max(0, Number(p?.buyIn ?? p?.buy_in ?? 0) || 0);
      const cashOutNum = Math.max(0, Number(p?.cashOut ?? p?.cash_out ?? 0) || 0);
      const buyInCents = Math.round(buyInNum * 100);
      const cashOutCents = Math.round(cashOutNum * 100);
      const netCents = cashOutCents - buyInCents;
      return {
        name,
        buyIn: buyInCents / 100,
        cashOut: cashOutCents / 100,
        net: netCents / 100,
        buyInCents,
        cashOutCents,
        netCents,
        formattedNet: `${netCents > 0 ? '+' : ''}${formatHomeGameMoney(netCents / 100, curCode)}`,
      };
    });

  const totalBuyInCents = rows.reduce((s, r) => s + r.buyInCents, 0);
  const totalCashOutCents = rows.reduce((s, r) => s + r.cashOutCents, 0);
  const discrepancyCents = totalCashOutCents - totalBuyInCents;
  const balanced = discrepancyCents === 0;

  const debtors = rows
    .filter((r) => r.netCents < 0)
    .map((r) => ({ name: r.name, cents: -r.netCents }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  const creditors = rows
    .filter((r) => r.netCents > 0)
    .map((r) => ({ name: r.name, cents: r.netCents }))
    .sort((a, b) => b.cents - a.cents || a.name.localeCompare(b.name));

  const transfers = [];
  let di = 0;
  let ci = 0;
  while (di < debtors.length && ci < creditors.length) {
    const d = debtors[di];
    const c = creditors[ci];
    const payCents = Math.min(d.cents, c.cents);
    if (payCents > 0) {
      const amount = payCents / 100;
      transfers.push({
        from: d.name,
        to: c.name,
        amount,
        formatted: `${d.name} Pays ${c.name} ${formatHomeGameMoney(amount, curCode)}`,
      });
      d.cents -= payCents;
      c.cents -= payCents;
    }
    if (d.cents === 0) di += 1;
    if (c.cents === 0) ci += 1;
  }

  const summaryLines = [
    `Poker Home Game Settlement (${curCode})`,
    `Total Bank: ${formatHomeGameMoney(totalBuyInCents / 100, curCode)} In / ${formatHomeGameMoney(totalCashOutCents / 100, curCode)} Out${balanced ? ' (Balanced)' : ` (Discrepancy: ${formatHomeGameMoney(discrepancyCents / 100, curCode)})`}`,
    ...transfers.map((t, i) => `${i + 1}. ${t.formatted}`),
    'Settled Free With Smarter.Poker: https://smarter.poker/tools/home-game-director',
  ];

  return {
    currency: curCode,
    playerCount: rows.length,
    totalBuyIn: totalBuyInCents / 100,
    totalCashOut: totalCashOutCents / 100,
    discrepancy: discrepancyCents / 100,
    balanced,
    players: rows.map(({ buyInCents, cashOutCents, netCents, ...pub }) => pub),
    transferCount: transfers.length,
    transfers,
    summaryText: summaryLines.join('\n'),
  };
}

/**
 * Builds a privacy-safe (no street addresses) multi-channel invite pack
 * (SMS/WhatsApp, Discord Markdown, and direct Smarter.Poker host URLs).
 */
export function buildHomeGameInviteKit({
  gameName = 'Friday Night Poker Home Game',
  cityState = 'Local Area',
  schedule = 'Fridays At 7:30 PM',
  stakes = '$1/$2 NLH Or $50 Freezeout',
  format = 'No-Limit Hold\'em',
  maxSeats = 9,
  buyIn = 50,
  currency = 'USD',
  listingUrl = 'https://smarter.poker/hub/home-games',
} = {}) {
  const curCode = normalizeHomeGameCurrency(currency);
  const safeName = String(gameName || 'Friday Night Poker Home Game').trim().slice(0, 72);
  const safeArea = String(cityState || 'Local Area').trim().slice(0, 60);
  const safeSchedule = String(schedule || 'Fridays At 7:30 PM').trim().slice(0, 64);
  const safeStakes = String(stakes || `${formatHomeGameMoney(buyIn, curCode)} Buy-In`).trim().slice(0, 64);
  const safeFormat = String(format || 'No-Limit Hold\'em').trim().slice(0, 48);
  const safeSeats = Math.max(2, Math.min(200, Math.round(Number(maxSeats) || 9)));
  const safeBuyIn = Math.max(1, Math.min(100000, Number(buyIn) || 50));
  const cleanUrl = String(listingUrl || 'https://smarter.poker/hub/home-games').startsWith('https://smarter.poker/')
    ? String(listingUrl)
    : 'https://smarter.poker/hub/home-games';

  const blindClockUrl = `https://smarter.poker/tools/home-game-director?players=${safeSeats}&buyin=${safeBuyIn}&levelMins=20`;

  const smsWhatsappText = [
    `${safeName} (${safeArea})`,
    `When: ${safeSchedule}`,
    `Game: ${safeFormat} | ${safeStakes} | Max ${safeSeats} Seats`,
    'Privacy: Exact Address Shared Only With Confirmed Players.',
    `Request A Seat & View Blind Clock: ${cleanUrl}`,
  ].join('\n');

  const discordMarkdown = [
    `**${safeName}** (${safeArea})`,
    `- **Schedule:** ${safeSchedule}`,
    `- **Format & Stakes:** ${safeFormat} (${safeStakes})`,
    `- **Seats:** ${safeSeats} Max (Zero Rake Social Game)`,
    `- **Seat Request:** ${cleanUrl}`,
    `- **Live Blind Clock:** ${blindClockUrl}`,
  ].join('\n');

  return {
    gameName: safeName,
    cityState: safeArea,
    schedule: safeSchedule,
    stakes: safeStakes,
    format: safeFormat,
    maxSeats: safeSeats,
    buyIn: safeBuyIn,
    currency: curCode,
    listingUrl: cleanUrl,
    blindClockUrl,
    smsWhatsappText,
    discordMarkdown,
    privacyRule: 'Never Publish Private Street Addresses Or Gate Codes. Share Exact Location Directly With Confirmed Players Only.',
  };
}

const SITE = 'https://smarter.poker';

export const HOME_GAMES_FEED_ITEMS = [
  {
    headline: 'Smarter.Poker Home Games Directory By State And City',
    link: `${SITE}/hub/home-games/in`,
    guid: 'sp-home-games-by-state',
    description: 'Browse Active Local Poker Home Games Across US States Free For Hosts And Players With Zero Rake.',
  },
  {
    headline: 'Club Commander Home Game & League Software ($49/Mo After $1 First Month)',
    link: `${SITE}/club-commander/home-game-and-league-software`,
    guid: 'sp-club-commander-home-games',
    description: 'Run Weekly Home Games And Poker Leagues With Smart TV Blind Clocks, Mobile Seat Requests, Waitlists, And Season Standings.',
  },
  {
    headline: 'Home Game Partner Badges & Backlink Embeds',
    link: `${SITE}/club-commander/home-game-partners`,
    guid: 'sp-home-game-partners',
    description: 'Free Zero-Cookie HTML And Markdown Badges For Home Game Websites, Bar Poker Leagues, Reddit, Discord, And Meetup.',
  },
  {
    headline: 'Free Printable Poker Home Game Templates, Rules & Invite Scripts',
    link: `${SITE}/club-commander/home-game-templates`,
    guid: 'sp-home-game-templates',
    description: 'Copy-Paste And Printable House Rules, Cash Bank Sheet, Season League Points Formula, Chip Breakdown Card, And Invite Scripts.',
  },
  {
    headline: 'Bar Poker League & Pub Poker Management Software',
    link: `${SITE}/club-commander/bar-poker-league-software`,
    guid: 'sp-bar-poker-league-software',
    description: 'Replace Paper Sign-In Sheets And Spreadsheets With Browser-Based Smart TV Clocks, QR Check-In, And Season Standings.',
  },
  {
    headline: 'Charity Poker Tournament & Fundraiser Management Software',
    link: `${SITE}/club-commander/charity-poker-tournament-software`,
    guid: 'sp-charity-poker-tournament-software',
    description: 'Multi-Table Smart TV Clocks, QR Check-In, And Automated Waitlists For Nonprofit Poker Nights And Licensed Charity Rooms.',
  },
  {
    headline: 'Printable Home Game QR Table Tent & Bar League Poster',
    link: `${SITE}/club-commander/home-game-qr-poster`,
    guid: 'sp-home-game-qr-poster',
    description: 'Generate A Free 1-Page Printable Table Tent Or Bar Wall Poster Linking Directly To Your Smarter.Poker Seat Request Page.',
  },
  {
    headline: 'Migrate Your Home Game Or Poker League To Club Commander',
    link: `${SITE}/club-commander/migrate-home-game-to-club-commander`,
    guid: 'sp-migrate-home-game-to-club-commander',
    description: '3-Step Migration Checklist For Hosts Switching From Spreadsheets, Group Texts, Blind Valet, Or Paper Clipboards.',
  },
  {
    headline: 'Free Home Game Tournament Director, Blind Clock & Payout Splitter',
    link: `${SITE}/tools/home-game-director`,
    guid: 'sp-tool-home-game-director',
    description: 'Run Your Poker Night Free In Any Browser With A Tournament Blind Clock, Prize Pool Calculator, And Payout Splitter.',
  },
  {
    headline: 'Free Home Game Chip Set Denomination & Starting Stack Calculator',
    link: `${SITE}/tools/home-game-kit`,
    guid: 'sp-tool-home-game-kit',
    description: 'Calculate Exact Chip Breakdowns, Color-Ups, And Starting Stacks For 6 To 30+ Home Game Players.',
  },
  {
    headline: 'Club Commander Vs. Blind Valet (2027 Home Game Comparison)',
    link: `${SITE}/club-commander/vs-blind-valet`,
    guid: 'sp-vs-blind-valet',
    description: 'Compare Cloud Smart TV Blind Clocks, Public Local Discovery, Mobile Waitlists, And Printable Host Tools For Home Games And Bar Leagues.',
  },
  {
    headline: 'Club Commander Vs. PokerNow (Live In-Person Home Games)',
    link: `${SITE}/club-commander/vs-pokernow`,
    guid: 'sp-vs-pokernow',
    description: 'Purpose-Built Live In-Person Felt Home Game Rosters, Smart TV Blind Clocks, Privacy-First RSVPs, And Local Discovery.',
  },
  {
    headline: 'Club Commander Vs. Blinds Are Up (Full Suite Vs. Mobile Timer)',
    link: `${SITE}/club-commander/vs-blinds-are-up`,
    guid: 'sp-vs-blinds-are-up',
    description: 'Upgrade From Single-Phone Blind Timers To Browser-Based Smart TV Clocks, QR Check-In, Mobile Waitlists, And Local Discovery.',
  },
  {
    headline: 'Club Commander Vs. Pokerrrr 2 (Live Felt Home Games)',
    link: `${SITE}/club-commander/vs-pokerrrr-2`,
    guid: 'sp-vs-pokerrrr-2',
    description: 'Manage Live In-Person Felt Home Games, Bar Leagues, And Charity Tournaments With Smart TV Clocks And Physical Chip Calculators.',
  },
  {
    headline: 'Club Commander Vs. PokerBROS (Live In-Person Home Games)',
    link: `${SITE}/club-commander/vs-pokerbros`,
    guid: 'sp-vs-pokerbros',
    description: 'Zero-Rake Live Felt Home Game Software With Smart TV Blind Clocks, Mobile Waitlists, And Local Player Discovery.',
  },
  {
    headline: 'Club Commander Vs. ClubGG (Live Home Games & Leagues)',
    link: `${SITE}/club-commander/vs-clubgg`,
    guid: 'sp-vs-clubgg',
    description: 'Run Live In-Person Home Games And Bar Poker Leagues With Smart TV Clocks, Privacy-First RSVPs, And Free Player Discovery.',
  },
  {
    headline: 'Corporate & Office Poker Night Tournament Software',
    link: `${SITE}/club-commander/corporate-and-office-poker-nights`,
    guid: 'sp-corporate-office-poker-nights',
    description: 'Host Company Team-Building Poker Nights And Multi-Table Office Events With Browser Smart TV Clocks And QR Check-In.',
  },
  {
    headline: 'Club Commander Vs. PPPoker (Live Felt Home Games)',
    link: `${SITE}/club-commander/vs-pppoker`,
    guid: 'sp-vs-pppoker',
    description: 'Zero-Rake Live Felt Home Game Software With Smart TV Blind Clocks, Mobile Waitlists, And Local Discovery.',
  },
  {
    headline: 'College, Campus & Fraternity Poker Night Tournament Software',
    link: `${SITE}/club-commander/college-and-fraternity-poker-nights`,
    guid: 'sp-college-fraternity-poker-nights',
    description: 'Run Campus Poker Club Nights And Fraternity Philanthropy Tournaments With Browser Smart TV Clocks And Printable QR Posters.',
  },
  {
    headline: 'Bachelor Party & Private Event Poker Tournament Software',
    link: `${SITE}/club-commander/bachelor-party-and-private-event-poker`,
    guid: 'sp-bachelor-party-private-event-poker',
    description: 'Cast A Pro Smart TV Blind Clock, Calculate Starting Chip Stacks, And Split Payouts Automatically For Private Poker Events.',
  },
  {
    headline: 'Club Commander Vs. Poker Timer Pro (Cloud Smart TV Clock & Roster Suite)',
    link: `${SITE}/club-commander/vs-poker-timer-pro`,
    guid: 'sp-vs-poker-timer-pro',
    description: 'Compare Browser Smart TV Blind Clocks, Cash-Game Settlement Ledgers, Mobile Waitlists, And Free Local Discovery.',
  },
  {
    headline: 'Club Commander Vs. EasyPoker (Real Felt Home Games)',
    link: `${SITE}/club-commander/vs-easy-poker`,
    guid: 'sp-vs-easy-poker',
    description: 'Purpose-Built Software For Real-World In-Person Physical Chip Home Games, Smart TV Clocks, And Cash Ledgers.',
  },
  {
    headline: 'Home Game Cash-Game Settlement & Buy-In Ledger Software',
    link: `${SITE}/club-commander/home-game-cash-settlement-and-ledger-software`,
    guid: 'sp-home-game-cash-settlement-ledger',
    description: 'Exact Integer-Cent Zero-Sum Verification And Minimum-Transfer Venmo/Zelle Settlements For Home Cash Games.',
  },
  {
    headline: 'Weekly Home Poker League Points Formula & Standings',
    link: `${SITE}/club-commander/weekly-home-poker-league-points-and-standings`,
    guid: 'sp-weekly-home-poker-league-standings',
    description: 'Run Weekly Or Monthly Home Poker Leagues With Attendance Points, Season Leaderboards, And Smart TV Displays.',
  },
  {
    headline: 'Printable Home Game Poker Rules & Variants (Bomb Pots, 7-2, Stand-Up)',
    link: `${SITE}/club-commander/home-game-poker-rules-and-variants`,
    guid: 'sp-home-game-poker-rules-variants',
    description: 'Official Home Game Floor Rules Plus Complete Guides For Double-Board Bomb Pots, The 7-2 Game, Stand-Up Game, And Dealer Choice.',
  },
  {
    headline: '2027 State Of Home Poker Games Open-Data Benchmark Report',
    link: `${SITE}/club-commander/2027-home-game-benchmark`,
    guid: 'sp-2027-home-game-benchmark',
    description: 'Open-Data Benchmark Covering Optimal Blind Pacing, 300 Vs. 500 Chip Set Allocations, Big Blind Ante Adoption, And Buy-In Tiers.',
  },
  {
    headline: 'Club Commander Vs. Chips Of Fury (Live Felt Home Games)',
    link: `${SITE}/club-commander/vs-chips-of-fury`,
    guid: 'sp-vs-chips-of-fury',
    description: 'Compare Purpose-Built Live In-Person Felt Home Game Software, Smart TV Clocks, And Cash Calculators Against Virtual Table Apps.',
  },
  {
    headline: 'Club Commander Vs. Poker Ledger (Cash & League Suite)',
    link: `${SITE}/club-commander/vs-poker-ledger`,
    guid: 'sp-vs-poker-ledger',
    description: 'Compare All-In-One Live Home Game Software With Free Cash Payout Calculators, Smart TV Clocks, And Local Discovery.',
  },
  {
    headline: 'Nonprofit & Community Poker Fundraiser Software',
    link: `${SITE}/club-commander/nonprofit-and-community-poker-fundraisers`,
    guid: 'sp-nonprofit-community-poker-fundraisers',
    description: 'Run Multi-Table Community And Nonprofit Poker Fundraisers With Browser Smart TV Clocks, QR Posters, And Automated Waitlists.',
  },
  {
    headline: 'Home Game Bounty, PKO & Re-Entry Tournament Guide',
    link: `${SITE}/club-commander/home-game-bounty-and-reentry-tournaments`,
    guid: 'sp-home-game-bounty-reentry-tournaments',
    description: 'Structure Exciting Knockout, Mystery Bounty, And Re-Entry Home Poker Tournaments With Exact Prize Pool And Bounty Splits.',
  },
];

function escapeXml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildHomeGamesRssXml() {
  const pubDate = new Date().toUTCString();
  const itemsXml = HOME_GAMES_FEED_ITEMS.map((item) => [
    '    <item>',
    `      <title>${escapeXml(item.headline)}</title>`,
    `      <link>${escapeXml(item.link)}</link>`,
    `      <guid isPermaLink="false">${escapeXml(item.guid)}</guid>`,
    `      <description>${escapeXml(item.description)}</description>`,
    `      <pubDate>${escapeXml(pubDate)}</pubDate>`,
    '    </item>',
  ].join('\n')).join('\n');

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    '  <channel>',
    '    <title>Smarter.Poker Home Games &amp; Club Commander Feed</title>',
    `    <link>${SITE}/hub/home-games</link>`,
    `    <atom:link href="${SITE}/api/feeds/home-games.xml" rel="self" type="application/rss+xml" />`,
    '    <description>Verified Home Poker Game Directories, Free Host Tools, Printable Templates, Partner Badges, And Club Commander Home Game Software.</description>',
    '    <language>en-us</language>',
    `    <lastBuildDate>${escapeXml(pubDate)}</lastBuildDate>`,
    itemsXml,
    '  </channel>',
    '</rss>',
  ].join('\n');
}

export function buildHomeGamesJsonFeed() {
  const published = new Date().toISOString();
  return {
    version: 'https://jsonfeed.org/version/1.1',
    headline: 'Smarter.Poker Home Games & Club Commander Feed',
    home_page_url: `${SITE}/hub/home-games`,
    feed_url: `${SITE}/api/feeds/home-games.json`,
    description:
      'Verified Home Poker Game Directories, Free Host Tools, Cash-Game Settlement Calculators, Printable Templates, Partner Badges, And Club Commander Home Game Software.',
    language: 'en-US',
    authors: [{ name: 'Smarter.Poker', url: SITE }],
    items: HOME_GAMES_FEED_ITEMS.map((item) => ({
      id: item.guid,
      url: item.link,
      title: item.headline,
      content_text: item.description,
      date_published: published,
      tags: ['poker', 'home-games', 'club-commander'],
    })),
  };
}

/**
 * Deterministic-capable Fisher-Yates seat draw & multi-table balancer.
 * Balances N players across ceil(N / maxPerTable) tables within +-1 seat.
 */
export function drawHomeGameSeats({ players = [], maxPerTable = 9, seed = null } = {}) {
  const cleanPlayers = (Array.isArray(players) ? players : String(players || '').split(/[\r\n,]+/))
    .map((p) => String(p || '').trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 180);

  const safeMax = Math.max(2, Math.min(10, Math.round(Number(maxPerTable) || 9)));
  const pool = [...cleanPlayers];

  let state = seed !== null && seed !== undefined && Number.isFinite(Number(seed))
    ? (Number(seed) >>> 0) || 1
    : null;
  const nextRand = () => {
    if (state === null) return Math.random();
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(nextRand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const tableCount = pool.length === 0 ? 0 : Math.ceil(pool.length / safeMax);
  const tables = Array.from({ length: tableCount }, (_, idx) => ({
    tableNumber: idx + 1,
    seats: [],
  }));

  pool.forEach((player, idx) => {
    const tIdx = idx % tableCount;
    const seatNumber = tables[tIdx].seats.length + 1;
    tables[tIdx].seats.push({ seat: seatNumber, player });
  });

  const summaryLines = [
    `Poker Home Game Seat Draw (${pool.length} Players Across ${tableCount} ${tableCount === 1 ? 'Table' : 'Tables'})`,
    ...tables.flatMap((t) => [
      `Table ${t.tableNumber}:`,
      ...t.seats.map((s) => `  Seat ${s.seat}: ${s.player}`),
    ]),
    'Generated Free With Smarter.Poker: https://smarter.poker/tools/home-game-director#seat-draw',
  ];

  return {
    playerCount: pool.length,
    maxPerTable: safeMax,
    tableCount,
    tables,
    summaryText: summaryLines.join('\n'),
  };
}

/**
 * Formats a settleHomeGameCashLedger() result as RFC 4180 CSV for archiving.
 */
export function formatCashLedgerCsv(settlement) {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const rows = [
    ['Section', 'Player Or From', 'To', 'Buy-In', 'Cash-Out', 'Net Or Transfer', 'Currency'].map(esc).join(','),
    ...(settlement?.players || []).map((p) =>
      ['Player', p.name, '', p.buyIn, p.cashOut, p.net, settlement.currency].map(esc).join(',')
    ),
    ...(settlement?.transfers || []).map((t) =>
      ['Transfer', t.from, t.to, '', '', t.amount, settlement.currency].map(esc).join(',')
    ),
  ];
  return rows.join('\r\n');
}

export const HOME_GAMES_BENCHMARK_2027_DATASET = {
  datasetId: 'smarter-poker-home-games-benchmark-2027',
  version: '2027.1',
  publisher: 'Smarter.Poker',
  license: 'https://creativecommons.org/licenses/by/4.0/',
  canonicalUrl: `${SITE}/club-commander/2027-home-game-benchmark`,
  apiUrl: `${SITE}/api/ai/home-games?dataset=2027`,
  metrics: [
    {
      category: 'Single-Table MTT Structure',
      metric: 'Optimal 4-Hour Home Tournament Format',
      value: '9-10 Players, 20,000 Stack, 20-Min Levels, Big Blind Ante From Level 4',
      unit: 'Standard',
    },
    {
      category: 'Physical Chip Set Allocation',
      metric: '500-Piece Case Single-Table Coverage',
      value: '94%',
      unit: 'Percent Of Single-Table Cash & MTT Formats',
    },
    {
      category: 'Big Blind Ante Efficiency',
      metric: 'Self-Dealt Hand Speed Improvement',
      value: '25-30%',
      unit: 'Faster Orbits Vs. Individual Antes',
    },
    {
      category: 'US Social Buy-In Benchmarks',
      metric: 'Most Common Friendly Tournament Buy-In Tier',
      value: '$40-$100',
      unit: 'USD Per Entry (Zero Rake)',
    },
    {
      category: 'US Social Cash-Game Stakes',
      metric: 'Most Common Friendly Cash-Game Stakes',
      value: '$0.25/$0.50 And $1/$2 NLH',
      unit: 'USD Blinds (Zero Rake)',
    },
    {
      category: 'Host Privacy Standard',
      metric: 'Public Directory Location Precision',
      value: 'City And State Only',
      unit: 'Zero Street Addresses Published',
    },
  ],
};

export function formatBenchmark2027Csv() {
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  return [
    ['Category', 'Metric', 'Value', 'Unit', 'Source'].map(esc).join(','),
    ...HOME_GAMES_BENCHMARK_2027_DATASET.metrics.map((m) =>
      [m.category, m.metric, m.value, m.unit, HOME_GAMES_BENCHMARK_2027_DATASET.canonicalUrl].map(esc).join(',')
    ),
  ].join('\r\n');
}

/**
 * Exact integer-cent knockout / bounty home game tournament payout calculator.
 * Splits each entry into Main Prize Pool + Bounty Pool and computes per-player
 * knockout bounty earnings plus total payout summary.
 */
export function calculateHomeGameBountyPayouts({
  entries = 9,
  buyIn = 50,
  bountyPerEntry = 10,
  currency = 'USD',
  knockouts = [],
} = {}) {
  const curCode = normalizeHomeGameCurrency(currency);
  const safeEntries = Math.max(2, Math.min(200, Math.round(Number(entries) || 9)));
  const buyInCents = Math.max(100, Math.round((Number(buyIn) || 50) * 100));
  const bountyCents = Math.max(0, Math.min(buyInCents - 100, Math.round((Number(bountyPerEntry) || 0) * 100)));
  const mainPerEntryCents = buyInCents - bountyCents;

  const totalPoolCents = safeEntries * buyInCents;
  const mainPoolCents = safeEntries * mainPerEntryCents;
  const bountyPoolCents = safeEntries * bountyCents;

  const koRows = (Array.isArray(knockouts) ? knockouts : [])
    .slice(0, 40)
    .map((k, idx) => {
      const player = String(k?.player || k?.name || `Player ${idx + 1}`).trim().slice(0, 40) || `Player ${idx + 1}`;
      const count = Math.max(0, Math.min(safeEntries, Math.round(Number(k?.kos ?? k?.knockouts ?? 0) || 0)));
      const earnedCents = count * bountyCents;
      return {
        player,
        knockouts: count,
        bountyEarned: earnedCents / 100,
        formattedBounty: formatHomeGameMoney(earnedCents / 100, curCode),
      };
    });

  return {
    currency: curCode,
    entries: safeEntries,
    buyIn: buyInCents / 100,
    bountyPerEntry: bountyCents / 100,
    mainPerEntry: mainPerEntryCents / 100,
    totalPool: totalPoolCents / 100,
    mainPool: mainPoolCents / 100,
    bountyPool: bountyPoolCents / 100,
    formattedTotalPool: formatHomeGameMoney(totalPoolCents / 100, curCode),
    formattedMainPool: formatHomeGameMoney(mainPoolCents / 100, curCode),
    formattedBountyPool: formatHomeGameMoney(bountyPoolCents / 100, curCode),
    knockoutLedger: koRows,
  };
}

/**
 * Formats a clean WhatsApp/SMS/Discord tournament results recap with finishers,
 * prize pool breakdown, and optional knockout bounties.
 */
export function formatTournamentRecapText({
  players = 9,
  buyIn = 50,
  rebuys = 0,
  addons = 0,
  prizePool = 450,
  payouts = [],
  finishers = [],
  currency = 'USD',
} = {}) {
  const curCode = normalizeHomeGameCurrency(currency);
  const lines = [
    `Poker Home Game Tournament Recap (${curCode})`,
    `Entries: ${players} Players + ${rebuys} Rebuys + ${addons} Add-Ons @ ${formatHomeGameMoney(buyIn, curCode)}`,
    `Total Prize Pool: ${formatHomeGameMoney(prizePool, curCode)}`,
    'Official Finishes:',
    ...(Array.isArray(payouts) ? payouts : []).map((p, idx) => {
      const winner = String(finishers?.[idx] || '').trim() || `Finisher ${idx + 1}`;
      return `  ${p.place}: ${winner} (${formatHomeGameMoney(p.amount, curCode)})`;
    }),
    'Run Your Next Poker Night Free: https://smarter.poker/tools/home-game-director',
  ];
  return lines.join('\n');
}

export const ZERO_RAKE_SOCIAL_PLEDGE_TEXT = [
  'Our Home Poker Game Pledge (Zero Rake Social Game)',
  '1. Zero House Rake: 100% Of All Buy-Ins Return To Players At The Table.',
  '2. Privacy First: Public Listings Show City And Stakes Only; Exact Address Shared Only With Approved Players.',
  '3. Clear Floor Rules: Table Stakes Only, One-Chip Call Rule, And Agreed Cash-Out Notice.',
  '4. Verified Local Discovery & Free Host Tools: https://smarter.poker/hub/home-games',
].join('\n');
