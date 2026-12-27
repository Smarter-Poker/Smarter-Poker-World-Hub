/**
 * Round 3 organic URLs. Sitemaps, llms files, IndexNow and the round 3 law
 * all read this list. Club and city URLs that depend on live rows are built
 * by the sitemap generators from the same helpers the pages use.
 */

export const ROUND3_COMPARE_PATHS = Object.freeze([
  '/compare/clubgg-vs-smarter-poker',
  '/compare/pppoker-vs-smarter-poker',
  '/compare/pokeratlas-alternative',
  '/compare/best-free-poker-club-software',
  '/compare/best-home-game-poker-apps',
]);

export const ROUND3_STATIC_PATHS = Object.freeze([
  '/hub/poker-clubs',
  ...ROUND3_COMPARE_PATHS,
]);

export const ROUND3_DISCOVERY_PATHS = ROUND3_STATIC_PATHS;
