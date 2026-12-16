/**
 * AUTHORITY & DISCOVERY INTERNAL LINK GRAPH
 * =========================================
 * Pure helper mapping US state guides, comparison pages, and strategy hubs to
 * their exact owning Smarter.Poker E-E-A-T editorial desks (/authors/*) and
 * regional cardroom comparison pages (/compare/*).
 *
 * Every href here points to an existing canonical page in the repository.
 * House style: Title Case, zero em dashes, zero en dashes.
 */

export const EDITORIAL_DESKS = Object.freeze({
  solver: {
    slug: 'quantitative-solver-desk',
    name: 'Quantitative Solver Desk',
    href: '/authors/quantitative-solver-desk',
    summary: 'Audits Preflop Ranges, Exact Hand-Vs-Hand Combinatorics, And 107 Interactive GTO Drills.',
  },
  venues: {
    slug: 'live-venue-intelligence-team',
    name: 'Live Venue Intelligence Team',
    href: '/authors/live-venue-intelligence-team',
    summary: 'Verifies Live US Cardroom Listings, State Gaming Statutes, Rake Structures, And Waitlists.',
  },
  tournaments: {
    slug: 'tournament-icm-research-group',
    name: 'Tournament ICM Research Group',
    href: '/authors/tournament-icm-research-group',
    summary: 'Audits Live Tournament Series Schedules, Bubble Factors, And Mystery Bounty Math.',
  },
  ai: {
    slug: 'ai-mcp-protocol-engineering',
    name: 'AI And MCP Protocol Engineering Team',
    href: '/authors/ai-mcp-protocol-engineering',
    summary: 'Maintains Smarter.Poker Open Data Endpoints, Citation Feeds, And Verified Platform Benchmarks.',
  },
});

const STATE_COMPARE_MAP = Object.freeze({
  FL: [
    { href: '/compare/best-poker-rooms-in-florida', label: 'Best Poker Rooms In Florida (2026 Comparison)' },
  ],
  NV: [
    { href: '/compare/best-poker-rooms-in-las-vegas', label: 'Best Poker Rooms In Las Vegas (2026 Comparison)' },
    { href: '/compare/bellagio-vs-aria-poker', label: 'Bellagio Vs Aria Poker Room Comparison' },
    { href: '/compare/wynn-vs-venetian-poker-las-vegas', label: 'Wynn Vs Venetian Poker Las Vegas Comparison' },
  ],
  TX: [
    { href: '/compare/best-poker-rooms-in-texas', label: 'Best Poker Rooms In Texas (2026 Comparison)' },
  ],
  CA: [
    { href: '/compare/commerce-casino-vs-the-bicycle-hotel-poker', label: 'Commerce Casino Vs The Bicycle Hotel Poker Comparison' },
  ],
  NJ: [
    { href: '/compare/borgata-vs-parx-poker', label: 'Borgata Vs Parx East Coast Poker Room Comparison' },
  ],
  PA: [
    { href: '/compare/borgata-vs-parx-poker', label: 'Borgata Vs Parx East Coast Poker Room Comparison' },
  ],
});

/**
 * Resolve state-matched /compare/* cardroom comparisons plus universal travel
 * and decision-matrix links for any US state code (e.g. "FL", "NV", "NJ").
 */
export function resolveStateCompareLinks(stateCode) {
  const code = String(stateCode || '').trim().toUpperCase();
  const specific = STATE_COMPARE_MAP[code] || [];
  return [
    ...specific,
    {
      href: '/compare/best-poker-rooms-near-major-airports',
      label: 'Best Poker Rooms Near Major US Airports',
    },
    {
      href: '/compare/decision-matrix',
      label: '20-Scenario Poker Room & Tool Decision Matrix',
    },
  ];
}

/**
 * Resolve the owning Smarter.Poker E-E-A-T editorial desk for a /compare/[slug] page.
 */
export function resolveCompareEditorialDesk(slug) {
  const key = String(slug || '').trim().toLowerCase();
  if (
    key.includes('poker-rooms') ||
    key.includes('bellagio') ||
    key.includes('commerce-casino') ||
    key.includes('wynn-vs-venetian') ||
    key.includes('borgata-vs-parx') ||
    key.includes('pokeratlas') ||
    key.includes('bravo-poker') ||
    key.includes('tablecaptain') ||
    key.includes('room-management')
  ) {
    return EDITORIAL_DESKS.venues;
  }
  if (
    key.includes('icm') ||
    key.includes('hendon-mob') ||
    key.includes('holdem-resources')
  ) {
    return EDITORIAL_DESKS.tournaments;
  }
  if (
    key.includes('club') ||
    key.includes('pokerbros') ||
    key.includes('pppoker') ||
    key.includes('clubgg') ||
    key.includes('free-poker-apps')
  ) {
    return EDITORIAL_DESKS.ai;
  }
  return EDITORIAL_DESKS.solver;
}

/**
 * Resolve the owning Smarter.Poker E-E-A-T editorial desk for any public
 * canonical URL or path (used by CitationBacklinkBox across 500+ public pages).
 */
export function resolveEditorialDeskByPath(urlOrPath) {
  const pathStr = String(urlOrPath || '')
    .trim()
    .replace(/^https?:\/\/[^/]+/i, '')
    .split(/[?#]/)[0]
    .toLowerCase();

  if (
    pathStr.startsWith('/poker-rooms') ||
    pathStr.startsWith('/hub/venues') ||
    pathStr.startsWith('/hub/poker-near-me') ||
    pathStr.startsWith('/hub/home-games') ||
    pathStr.includes('rake-and-jackpot') ||
    pathStr.includes('waitlist-turnover') ||
    pathStr.includes('dealer-toke')
  ) {
    return EDITORIAL_DESKS.venues;
  }

  if (
    pathStr.startsWith('/poker-series') ||
    pathStr.startsWith('/hub/series') ||
    pathStr.startsWith('/hub/tours') ||
    pathStr.startsWith('/freerolls') ||
    pathStr.includes('icm') ||
    pathStr.includes('bubble') ||
    pathStr.includes('bounty') ||
    pathStr.includes('satellite') ||
    pathStr.includes('m-ratio') ||
    pathStr.includes('late-reg') ||
    pathStr.includes('mtt-') ||
    pathStr.includes('tournament') ||
    pathStr.includes('best-poker-players')
  ) {
    return EDITORIAL_DESKS.tournaments;
  }

  if (
    /^\/api\//.test(pathStr) ||
    pathStr.startsWith('/facts') ||
    pathStr.startsWith('/press') ||
    pathStr.startsWith('/verification-methodology') ||
    pathStr.startsWith('/editorial-standards') ||
    pathStr.startsWith('/authors') ||
    pathStr.includes('club-software') ||
    pathStr.includes('union-settlement') ||
    pathStr.includes('mcp')
  ) {
    return EDITORIAL_DESKS.ai;
  }

  return EDITORIAL_DESKS.solver;
}

// Public, stable destinations shared by the press page, Markdown and connector feed.
export const publicSources = [
  ['World Hub', '/hub', 'World Hub Connects Poker Training, Calculators, Private Clubs And Live Room Discovery.'],
  ['Poker Calculators', '/tools', 'Players Can Check Pot Odds, Equity And Tournament Payout Scenarios In A Browser.'],
  ['Poker Arena', '/hub/club-arena', 'Poker Arena Lets Friends Create Or Join Private Online Poker Clubs And Play With Virtual Chips.'],
  ['Poker Arena Help', '/hub/club-arena/help', 'The Help Center Answers Questions About Joining Clubs And Playing At Online Tables.'],
  ['Club Commander For Operators', '/features/club-commander', 'Club Commander Helps Live Poker Rooms Manage Waitlists, Tables And Tournaments.'],
  ['Club Commander For Players', '/hub/commander', 'Players Can Find Participating Poker Rooms, Browse Tournaments And Check Waitlists.'],
  ['Live Poker Venues', '/hub/commander/venues', 'The Venue Directory Links Players To Individual Room Listings.'],
  ['Poker Research', '/research', 'Reports Include Methods And Data For Checking Published Poker Benchmarks.'],
].map(([title, path, answer]) => ({ title, url: 'https://smarter.poker' + path, answer }));

export function escapeHtml(value) {
  return String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
}

export function spotSuffix(spot) {
  if (!spot?.hasValidatedSpot) return '';
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(spot.normalizedQuery || {})) {
    if (value != null && value !== '') params.set(key, String(value));
  }
  return params.size ? '?' + params.toString() : '';
}

export async function copySource(text, clipboard) {
  try {
    if (!clipboard?.writeText) return false;
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
