/**
 * PAGES THAT WERE MERGED INTO ANOTHER PAGE (2026-12-23).
 *
 * Two pages that answer the same search split it between them. When a pair is
 * found, one address stays and the other is listed here. This list is the only
 * place that says so:
 *
 *   - next.config.js builds one permanent redirect per address, and one for
 *     its .md twin, both straight to the surviving page
 *   - src/content/compare/pages.js drops a merged comparison from every list,
 *     sitemap and feed, and hands its sourced table to the surviving page
 *   - src/lib/guides/markdown.mjs points old links in the synced field guides,
 *     which are never edited by hand, at the surviving page
 *
 * Law: __tests__/one-page-per-search.law.test.mjs
 *
 * `label` names the surviving page wherever a link to it is written.
 * CommonJS, because next.config.js requires it.
 */
const MERGED_PAGES = [
  {
    from: '/compare/best-poker-room-management-software',
    to: '/club-commander/best-poker-room-management-software',
    label: 'Best Poker Room Management Software For 2027',
    reason: 'Both ranked poker room management software; the 2027 page is the newer one.',
  },
  {
    from: '/compare/best-gto-poker-trainers',
    to: '/compare/best-free-gto-poker-trainers-2027',
    label: 'Best Free GTO Poker Trainers For 2027',
    reason: 'Both ranked GTO trainers by price and free access; the 2027 page is the newer one.',
  },
  {
    from: '/compare/smarter-poker-vs-gto-nexus',
    to: '/compare/best-free-gto-poker-trainers-2027',
    label: 'Best Free GTO Poker Trainers For 2027',
    retired: true, // nothing sourced to carry over
    reason: 'No official page for GTO Nexus could be found, so a head to head could not be sourced.',
  },
  {
    from: '/compare/best-poker-bankroll-trackers',
    to: '/compare/best-free-poker-bankroll-tracker-apps',
    label: 'Best Free Poker Bankroll Tracker Apps For 2027',
    reason: 'Both ranked the same bankroll tracker apps; the 2027 page is the newer one.',
  },
  {
    from: '/compare/best-free-poker-apps-with-friends',
    to: '/compare/best-free-online-poker-clubs-with-friends',
    label: 'Best Free Online Poker Clubs With Friends',
    reason: 'Both answered "play poker online with friends for free"; the clubs page is newer and already linked site wide.',
  },
  {
    from: '/compare/club-commander-vs-bravo-poker-live',
    to: '/club-commander/vs-bravo-poker-live',
    label: 'Club Commander Vs. Bravo Poker Live',
    reason: 'The same head to head under two addresses; the other Club Commander head to heads live under /club-commander.',
  },
  {
    from: '/compare/club-commander-vs-tablecaptain',
    to: '/club-commander/vs-pokeratlas-tablecaptain',
    label: 'Club Commander Vs. PokerAtlas TableCaptain',
    reason: 'The same head to head under two addresses; the other Club Commander head to heads live under /club-commander.',
  },
  {
    from: '/compare/best-poker-rooms-near-major-airports',
    to: '/poker-rooms/near-airport',
    label: 'Poker Rooms Near Major U.S. Airports',
    reason: 'Both answered "poker rooms near the airport"; the directory covers 12 airports, the old page two.',
  },
  {
    from: '/learn/best-poker-players',
    to: '/learn/best-poker-players-of-all-time',
    label: 'Best Poker Players Of All Time',
    reason: 'Both were titled Best Poker Players Of All Time; the survivor is newer and has a text version.',
  },
  {
    from: '/learn/pot-odds-made-simple',
    to: '/learn/pot-odds',
    label: 'Pot Odds: How To Know If A Call Pays',
    reason: 'Both taught the same formula with the same table; every other lesson links to /learn/pot-odds.',
  },
];

const BY_ADDRESS = new Map(MERGED_PAGES.map((page) => [page.from, page]));

/** The merge record for a retired address, or null for an address that is live. */
function mergedPageFor(pathname) {
  return BY_ADDRESS.get(pathname) || null;
}

/**
 * The live address for a site path, keeping .md, the query and the hash.
 * A path that was never merged comes back unchanged.
 */
function liveAddress(href) {
  const [, pathname, md, rest] = /^([^?#]*?)(\.md)?([?#].*)?$/.exec(String(href));
  const merged = mergedPageFor(pathname);
  return merged ? `${merged.to}${md || ''}${rest || ''}` : href;
}

function buildMergedPageRedirects() {
  return MERGED_PAGES.flatMap(({ from, to }) => [
    { source: from, destination: to, permanent: true },
    { source: `${from}.md`, destination: `${to}.md`, permanent: true },
  ]);
}

module.exports = { MERGED_PAGES, mergedPageFor, liveAddress, buildMergedPageRedirects };
