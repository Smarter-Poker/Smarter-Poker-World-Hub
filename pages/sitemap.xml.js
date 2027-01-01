/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  DYNAMIC SITEMAP GENERATOR — /sitemap.xml
 * ═══════════════════════════════════════════════════════════════════════════════
 * Generates a complete XML sitemap for smarter.poker with all public pages.
 * Serves at https://smarter.poker/sitemap.xml
 */

import { serviceRoleKeyOrNull } from '../src/lib/server/serviceRoleKey';
import { publicHubSitemapEntries } from '../src/lib/seo/publicHubRoutes.mjs';
import { POKER_DISCOVERY_SITEMAP_ROUTES } from '../src/lib/poker-near-me/sitemapRoutes';
import { GLOSSARY_TERMS, glossaryTermPath } from '../src/content/glossary/terms';
import { isTriviaPvpReleased } from '../src/lib/trivia/pvpReleaseControl.mjs';
import { areTriviaTournamentsReleased } from '../src/lib/trivia/tournamentReleaseControl.mjs';
import { listPublicQuizTopics } from '../src/lib/trivia/publicQuizTopics.mjs';
import {
  canonicalSeriesRouteId,
  isServableSeriesParentEvidence,
  toPokerSeriesRouteId,
  tournamentSeriesIdFromPointerUid,
} from '../src/lib/poker-near-me/seriesRouteIdentity.mjs';
import bundledSeriesData from '../data/poker-tour-series-2026.json';
import { AS_OF as COMPARE_AS_OF, compareRoutes } from '../src/content/compare/pages';
import tourSourceRegistry from '../data/tour-source-registry.json';
import { LESSONS, LEARN_CATEGORIES } from '../src/content/learn/lessons';
import { LEARN_PATH, lessonPath, learnCategoryPath } from '../src/lib/learn/learnSite';
import { STARTING_HANDS } from '../src/content/learn/hands';
import { RESEARCH_REPORTS } from '../src/content/research/reports';
import { VIDEO_LIBRARY_PLAYERS } from '../src/lib/videoLibraryPlayers.mjs';
import { POKER_RULES, RULES_AS_OF, rulePath } from '../src/content/rules/rules';
import { POKER_VARIANTS, GAMES_AS_OF, gameVariantPath } from '../src/content/games/variants';
import { POKER_MARKET_GUIDES, MARKET_GUIDES_AS_OF, marketGuidePath } from '../src/content/guides/markets';
import { HAND_MATCHUPS, MATCHUPS_AS_OF, matchupPath } from '../src/content/learn/matchups';
import { SERIES_GUIDES, SERIES_GUIDES_AS_OF, seriesGuidePath } from '../src/content/guides/seriesGuides';
import { POKER_POSITIONS, POSITIONS_AS_OF, positionPath } from '../src/content/learn/positions';
import { POKER_STAKES, STAKES_AS_OF, stakePath } from '../src/content/learn/stakes';
import { FAMOUS_HANDS, FAMOUS_HANDS_AS_OF, famousHandPath } from '../src/content/learn/famousHands';
import { POKER_ROADMAPS, ROADMAPS_AS_OF, roadmapPath } from '../src/content/learn/roadmaps';
import { US_POKER_STATES, STATES_AS_OF, stateGuidePath } from '../src/content/guides/states';
import { getActiveDailyTournamentStates, dailyTournamentsStatePath } from '../src/lib/seo/usDailyTournamentStates.mjs';
import { PLAYER_ARCHETYPES, PLAYER_TYPES_AS_OF, playerTypePath } from '../src/content/learn/playerTypes';
import { BOARD_TEXTURES, BOARD_TEXTURES_AS_OF, boardTexturePath } from '../src/content/learn/boardTextures';
import { INTERNATIONAL_POKER_GUIDES, INTERNATIONAL_GUIDES_AS_OF, internationalGuidePath } from '../src/content/guides/internationalMarkets';
import { POKER_FORMULAS, FORMULAS_AS_OF, formulaPath } from '../src/content/learn/formulas';
import { TOURNAMENT_STAGES, TOURNAMENT_STAGES_AS_OF, tournamentStagePath } from '../src/content/learn/tournamentStages';
import { POKER_LEAKS, LEAKS_AS_OF, leakPath } from '../src/content/learn/leaks';
import { HUD_STATS, HUD_STATS_AS_OF, hudStatPath } from '../src/content/learn/hudStats';
import { reviewedGameId } from '../src/lib/training/trainingReviewCoverage.mjs';
import { isFixedFlopGame } from '../src/lib/training/pioV31GameIds.mjs';
import { TRAINING_LIBRARY } from '../src/data/TRAINING_LIBRARY';
import { PLO_MATCHUP_SPOTS, PUSH_FOLD_SPOTS } from '../src/content/tools/ploAndPushFoldSpots.mjs';
import { EDITORIAL_AUTHORS, AUTHORS_AS_OF, authorPath } from '../src/content/authors';
import { POKER_TRAVEL_CORRIDORS, CORRIDORS_AS_OF, corridorGuidePath } from '../src/content/guides/corridors';
import { POKER_ROOMS_BY_GAME, BY_GAME_AS_OF, byGameGuidePath } from '../src/content/guides/byGame';
import { ALL_COURSES } from '../src/content/academy/curriculum';
import { STATE_CHARITY_GUIDES } from '../src/lib/growth/stateCharityGuides.mjs';

const SITE_URL = 'https://smarter.poker';
const SITEMAP_DB_PAGE_SIZE = 1000;
const SERVABLE_SERIES_QUALITIES = ['scraped_verified', 'scraped_inferred', 'manual_research'];
const SITEMAP_SERIES_EVIDENCE_COLUMNS = [
  'id',
  // AEO phase 3 (2026-09-18): the same scraped series lives in both
  // tournament_series and poker_series, carrying the same series_uid, and
  // the sitemap offered a URL for each. 23 pairs of byte-identical pages,
  // each declaring itself canonical. The uid is selected so one of them can
  // be dropped.
  'series_uid',
  'is_suppressed',
  'data_quality',
  'source_url',
  'scrape_url',
  'scrape_html_hash',
  'scrape_timestamp',
  'scrape_batch_id',
].join(', ');

// ─── POKER STRATEGY LESSONS (AEO section 3.7, 2026-09-22) ────────────────────
// The /learn index and one page per lesson, read from the same module the
// pages are generated from (src/content/learn/lessons.js), so a lesson added
// to the module gets its URL here with no second edit, and the sitemap can
// never offer a lesson that has no page. Pinned by
// __tests__/every-lesson-answers-first.law.test.mjs.
const PREFLOP_POSITIONS = ['utg', 'mp', 'hj', 'co', 'btn', 'sb'];
const learnPages = [
  { path: LEARN_PATH, priority: '0.8', changefreq: 'monthly' },
  { path: '/learn/poker-hand-rankings', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/best-poker-players-of-all-time', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/most-wsop-bracelets', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/best-cash-game-poker-players', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/best-tournament-poker-players', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/poker-math', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/cheat-sheets', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/online-vs-live-poker', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/live-poker-tells', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/mental-game', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/poker-as-a-business', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/formulas', priority: '0.85', changefreq: 'monthly', lastmod: FORMULAS_AS_OF },
  ...POKER_FORMULAS.map((f) => ({ path: formulaPath(f.slug), priority: '0.8', changefreq: 'monthly', lastmod: FORMULAS_AS_OF })),
  { path: '/learn/tournament-stages', priority: '0.85', changefreq: 'monthly', lastmod: TOURNAMENT_STAGES_AS_OF },
  ...TOURNAMENT_STAGES.map((s) => ({ path: tournamentStagePath(s.slug), priority: '0.8', changefreq: 'monthly', lastmod: TOURNAMENT_STAGES_AS_OF })),
  { path: '/learn/leaks', priority: '0.85', changefreq: 'monthly', lastmod: LEAKS_AS_OF },
  ...POKER_LEAKS.map((l) => ({ path: leakPath(l.slug), priority: '0.8', changefreq: 'monthly', lastmod: LEAKS_AS_OF })),
  { path: '/learn/hud-stats', priority: '0.85', changefreq: 'monthly', lastmod: HUD_STATS_AS_OF },
  ...HUD_STATS.map((h) => ({ path: hudStatPath(h.slug), priority: '0.8', changefreq: 'monthly', lastmod: HUD_STATS_AS_OF })),
  { path: '/learn/poker-myths-debunked', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/format-migration-guide', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/positions', priority: '0.85', changefreq: 'monthly', lastmod: POSITIONS_AS_OF },
  ...POKER_POSITIONS.map((p) => ({ path: positionPath(p.slug), priority: '0.8', changefreq: 'monthly', lastmod: POSITIONS_AS_OF })),
  { path: '/learn/stakes', priority: '0.85', changefreq: 'monthly', lastmod: STAKES_AS_OF },
  ...POKER_STAKES.map((s) => ({ path: stakePath(s.slug), priority: '0.8', changefreq: 'monthly', lastmod: STAKES_AS_OF })),
  { path: '/learn/famous-hands', priority: '0.85', changefreq: 'monthly', lastmod: FAMOUS_HANDS_AS_OF },
  ...FAMOUS_HANDS.map((fh) => ({ path: famousHandPath(fh.slug), priority: '0.8', changefreq: 'monthly', lastmod: FAMOUS_HANDS_AS_OF })),
  { path: '/learn/roadmaps', priority: '0.85', changefreq: 'monthly', lastmod: ROADMAPS_AS_OF },
  ...POKER_ROADMAPS.map((rm) => ({ path: roadmapPath(rm.slug), priority: '0.8', changefreq: 'monthly', lastmod: ROADMAPS_AS_OF })),
  { path: '/learn/player-types', priority: '0.85', changefreq: 'monthly', lastmod: PLAYER_TYPES_AS_OF },
  ...PLAYER_ARCHETYPES.map((a) => ({ path: playerTypePath(a.slug), priority: '0.8', changefreq: 'monthly', lastmod: PLAYER_TYPES_AS_OF })),
  { path: '/learn/board-textures', priority: '0.85', changefreq: 'monthly', lastmod: BOARD_TEXTURES_AS_OF },
  ...BOARD_TEXTURES.map((b) => ({ path: boardTexturePath(b.slug), priority: '0.8', changefreq: 'monthly', lastmod: BOARD_TEXTURES_AS_OF })),
  { path: '/learn/hands', priority: '0.8', changefreq: 'monthly' },
  { path: '/learn/matchups', priority: '0.85', changefreq: 'monthly', lastmod: MATCHUPS_AS_OF },
  ...HAND_MATCHUPS.map((m) => ({ path: matchupPath(m.slug), priority: '0.8', changefreq: 'monthly', lastmod: MATCHUPS_AS_OF })),
  ...PREFLOP_POSITIONS.map((pos) => ({ path: `/tools/preflop-ranges/${pos}`, priority: '0.85', changefreq: 'monthly' })),
  ...STARTING_HANDS.map((h) => ({ path: `/learn/hands/${h.slug}`, priority: '0.75', changefreq: 'monthly' })),
  ...LEARN_CATEGORIES.map((c) => ({ path: learnCategoryPath(c), priority: '0.75', changefreq: 'monthly' })),
  ...LESSONS.map((l) => ({ path: lessonPath(l.slug), priority: '0.7', changefreq: 'monthly' })),
];

const researchPages = [
  { path: '/research', priority: '0.85', changefreq: 'monthly' },
  { path: '/research/annual-state-of-poker-2026', priority: '0.9', changefreq: 'monthly' },
  { path: '/research/benchmarks', priority: '0.85', changefreq: 'monthly' },
  ...RESEARCH_REPORTS.map((r) => ({ path: `/research/${r.slug}`, priority: '0.8', changefreq: 'monthly', lastmod: r.updated })),
  ...VIDEO_LIBRARY_PLAYERS.map((p) => ({ path: p.path, priority: '0.75', changefreq: 'weekly' })),
  { path: '/rules', priority: '0.85', changefreq: 'monthly', lastmod: RULES_AS_OF },
  ...POKER_RULES.map((r) => ({ path: rulePath(r.slug), priority: '0.8', changefreq: 'monthly', lastmod: RULES_AS_OF })),
  { path: '/games', priority: '0.85', changefreq: 'monthly', lastmod: GAMES_AS_OF },
  ...POKER_VARIANTS.map((v) => ({ path: gameVariantPath(v.slug), priority: '0.8', changefreq: 'monthly', lastmod: GAMES_AS_OF })),
  { path: '/poker-rooms/guides', priority: '0.85', changefreq: 'monthly', lastmod: MARKET_GUIDES_AS_OF },
  { path: '/poker-rooms/first-time-guide', priority: '0.85', changefreq: 'monthly', lastmod: MARKET_GUIDES_AS_OF },
  { path: '/poker-rooms/comps-and-tipping-guide', priority: '0.85', changefreq: 'monthly', lastmod: MARKET_GUIDES_AS_OF },
  { path: '/poker-rooms/security-and-disputes-guide', priority: '0.85', changefreq: 'monthly', lastmod: MARKET_GUIDES_AS_OF },
  { path: '/poker-rooms/seasonal-calendar', priority: '0.85', changefreq: 'monthly', lastmod: MARKET_GUIDES_AS_OF },
  { path: '/poker-rooms/corridors', priority: '0.85', changefreq: 'monthly', lastmod: CORRIDORS_AS_OF },
  ...POKER_TRAVEL_CORRIDORS.map((c) => ({ path: corridorGuidePath(c.slug), priority: '0.8', changefreq: 'monthly', lastmod: CORRIDORS_AS_OF })),
  { path: '/poker-rooms/by-game', priority: '0.85', changefreq: 'monthly', lastmod: BY_GAME_AS_OF },
  ...POKER_ROOMS_BY_GAME.map((g) => ({ path: byGameGuidePath(g.slug), priority: '0.8', changefreq: 'monthly', lastmod: BY_GAME_AS_OF })),
  { path: '/poker-rooms/states', priority: '0.85', changefreq: 'monthly', lastmod: STATES_AS_OF },
  ...US_POKER_STATES.map((s) => ({ path: stateGuidePath(s.slug), priority: '0.8', changefreq: 'monthly', lastmod: STATES_AS_OF })),
  { path: '/poker-rooms/international', priority: '0.85', changefreq: 'monthly', lastmod: INTERNATIONAL_GUIDES_AS_OF },
  ...INTERNATIONAL_POKER_GUIDES.map((g) => ({ path: internationalGuidePath(g.slug), priority: '0.8', changefreq: 'monthly', lastmod: INTERNATIONAL_GUIDES_AS_OF })),
  ...POKER_MARKET_GUIDES.map((m) => ({ path: marketGuidePath(m.slug), priority: '0.8', changefreq: 'monthly', lastmod: MARKET_GUIDES_AS_OF })),
  { path: '/poker-series/guides', priority: '0.85', changefreq: 'monthly', lastmod: SERIES_GUIDES_AS_OF },
  ...SERIES_GUIDES.map((g) => ({ path: seriesGuidePath(g.slug), priority: '0.8', changefreq: 'monthly', lastmod: SERIES_GUIDES_AS_OF })),
];

// ─── Static Pages ────────────────────────────────────────────────────────────
// PAGES ABOUT THE VIEWER ARE NOT IN THE SITEMAP EITHER (AEO phase 3,
// 2026-09-17). The September sweep took out the routes that redirect a
// signed-out visitor to a login page. It left the ones that load, render
// their chrome, and then show the viewer their own results: training
// progress, streaks, achievements, reports and aggregates; trivia stats and
// achievements; preflop practice stats and achievements; the friends list;
// the avatar picker; the bankroll export; the social page create form;
// /hub/profile, which is a client-side redirect to the viewer's own profile
// and nothing else; and /hub/article, which needs an ?id= query and serves
// an empty shell without one.
//
// Measured on production as OAI-SearchBot with scripts stripped, those
// fifteen pages returned between 0 and 49 words, and several returned no
// <title> and no <h1> at all. There is nothing on any of them an engine
// could cite, because what they show depends entirely on who is looking.
// A sitemap is a list of pages worth indexing, not a list of routes, and
// every entry that cannot be cited spends crawl budget teaching an engine
// nothing.
//
// ACCOUNT-ONLY PAGES ARE NOT IN THE SITEMAP (2026-09-16). Messenger,
// notifications, settings, profile edit, the store cart/orders/wishlist and a
// player's own reels all need a session; a crawler lands on the login page
// and Search Console files each one as an error. A sitemap is a list of pages
// worth indexing, not a list of routes.
const staticPages = [
  // Landing
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  // The entity anchor an AI engine reads to answer "what is Smarter Poker"
  // and "who makes Club Commander" (AEO phase 2, 2026-09-17).
  { path: '/about', priority: '0.8', changefreq: 'monthly' },
  { path: '/reviews', priority: '0.6', changefreq: 'weekly' },
  { path: '/press', priority: '0.8', changefreq: 'monthly' },
  { path: '/facts', priority: '0.85', changefreq: 'monthly' },
  { path: '/corrections', priority: '0.6', changefreq: 'monthly' },
  { path: '/authors', priority: '0.8', changefreq: 'monthly', lastmod: AUTHORS_AS_OF },
  ...EDITORIAL_AUTHORS.map((a) => ({ path: authorPath(a.slug), priority: '0.75', changefreq: 'monthly', lastmod: AUTHORS_AS_OF })),
  { path: '/compare/decision-matrix', priority: '0.85', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/free-poker-academy-vs-paid-poker-courses', priority: '0.85', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-poker-odds-calculators', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-poker-icm-calculators', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-live-poker-room-finders', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-poker-courses', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-gto-wizard-alternatives', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-plo-trainers-and-calculators', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-pko-bounty-calculators', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-poker-preflop-charts-and-range-trainers', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/best-free-online-poker-clubs-with-friends', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/finder', priority: '0.9', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/search', priority: '0.8', changefreq: 'weekly' },
  { path: '/verification-methodology', priority: '0.7', changefreq: 'monthly' },
  { path: '/editorial-standards', priority: '0.75', changefreq: 'monthly' },
  { path: '/terms', priority: '0.3', changefreq: 'yearly' },
  // /privacy was missing (AEO phase 3, 2026-09-18). It is a 524 word page
  // that every hub summary links to in its compliance line, and the URL the
  // app stores read, and it was the one legal document the sitemap did not
  // offer.
  { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { path: '/diamonds', priority: '0.3', changefreq: 'yearly' },
  { path: '/diamonds-terms', priority: '0.3', changefreq: 'yearly' },
  { path: '/offerwall-disclosure', priority: '0.3', changefreq: 'yearly' },
  { path: '/legal/official-rules', priority: '0.3', changefreq: 'yearly' },

  // Hub — Core
  { path: '/hub', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/poker-near-me/lobby', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/poker-near-me/in', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/poker-near-me/compare', priority: '0.8', changefreq: 'weekly' },
  ...POKER_DISCOVERY_SITEMAP_ROUTES,
  { path: '/hub/home-games', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/training', priority: '0.9', changefreq: 'weekly' },
  { path: '/hub/poker-academy', priority: '0.9', changefreq: 'weekly' },
  { path: '/es/poker-academy', priority: '0.88', changefreq: 'weekly' },
  { path: '/pt/poker-academy', priority: '0.88', changefreq: 'weekly' },
  { path: '/es/calculadora-de-probabilidades-de-poker', priority: '0.8', changefreq: 'monthly' },
  { path: '/es/registro-de-propinas-para-dealers', priority: '0.8', changefreq: 'monthly' },
  { path: '/es/herramientas-poker', priority: '0.88', changefreq: 'weekly' },
  { path: '/pt/ferramentas-poker', priority: '0.88', changefreq: 'weekly' },
  ...PLO_MATCHUP_SPOTS.map((spot) => ({
    path: `/tools/plo-matchups/${spot.slug}`,
    priority: '0.8',
    changefreq: 'monthly',
  })),
  ...PUSH_FOLD_SPOTS.map((spot) => ({
    path: `/tools/push-fold/${spot.slug}`,
    priority: '0.8',
    changefreq: 'monthly',
  })),
  ...TRAINING_LIBRARY.filter(game => reviewedGameId(game.id) && isFixedFlopGame(game.id)).map((game) => ({
    path: `/hub/training/drills/${game.id}`,
    priority: '0.78',
    changefreq: 'monthly',
  })),
  { path: '/research/plo5-plo6-starting-hand-equity', priority: '0.85', changefreq: 'yearly' },
  { path: '/research/2027-us-live-poker-room-and-tournament-index', priority: '0.88', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons', priority: '0.88', changefreq: 'weekly' },
  { path: '/hub/poker-academy/lessons/meet-the-cards', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/how-a-hand-is-won', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/find-button-and-blinds', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/follow-the-deal', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/the-five-actions', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/spot-a-pair', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/stronger-hands', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/best-five-cards', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/break-a-tie', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/where-an-ace-fits', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/count-your-chips', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/read-a-stack', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/size-a-legal-raise', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/what-all-in-means', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/choose-a-game-format', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/find-your-seat', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/whose-turn-is-it', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/why-acting-last-helps', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/play-from-the-button', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lessons/hands-by-position', priority: '0.82', changefreq: 'monthly' },
  { path: '/hub/poker-academy/lingo', priority: '0.88', changefreq: 'weekly' },
  { path: '/hub/training/academy/felt-lab', priority: '0.85', changefreq: 'weekly' },
  ...ALL_COURSES.map((course) => ({
    path: `/hub/training/academy/${course.phaseId}/${course.id}`,
    priority: '0.8',
    changefreq: 'monthly',
  })),
  { path: '/hub/news', priority: '0.9', changefreq: 'hourly' },
  { path: '/hub/news/archive', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/wire', priority: '0.85', changefreq: 'weekly' },
  { path: '/hub/magazine', priority: '0.85', changefreq: 'monthly' },
  { path: '/hub/magazine/poker-rooms', priority: '0.8', changefreq: 'monthly' },
  { path: '/hub/magazine/table-tent', priority: '0.75', changefreq: 'monthly' },
  { path: '/hub/video-library', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/video-library/archive', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/video-library/channels', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/video-library/players', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/diamond-store', priority: '0.8', changefreq: 'weekly' },
  // Store tabs became real routes on 2026-08-25. VIP outranks the store front
  // page because it is the page that sells the subscription.
  { path: '/hub/vip-membership', priority: '0.9', changefreq: 'weekly' },
  { path: '/hub/vip-membership/monthly', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/vip-membership/yearly', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/vip-membership/lifetime', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/vip-membership/gift/monthly', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/vip-membership/gift/yearly', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/vip-membership/gift/lifetime', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/vip-membership/compare', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/install', priority: '0.7', changefreq: 'monthly' },
  { path: '/hub/personal-assistant', priority: '0.85', changefreq: 'weekly' },
  { path: '/hub/personal-assistant/review', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/personal-assistant/leaks', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/personal-assistant/sandbox', priority: '0.7', changefreq: 'monthly' },
  { path: '/hub/merch-store', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/smarter-rewards', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/club-shop', priority: '0.5', changefreq: 'weekly' },
  { path: '/hub/bankroll-manager', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/toke-tracker', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/preflop-charts', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/poker-tools', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/training/icm-calculator', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/training/equity-calculator', priority: '0.8', changefreq: 'weekly' },
  { path: '/tools', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/poker-odds-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/icm-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/pot-odds-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/bankroll-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/push-fold-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/bounty-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/poker-winrate-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/side-pot-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/blind-structure-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/spr-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/plo-bet-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/payout-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/rake-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/3bet-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/chop-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/variance-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/outs-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/poker-tax-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/staking-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/iso-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/home-game-kit', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/format-quiz', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/board-texture-analyzer', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/m-ratio-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/session-planner', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/straddle-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/hand-converter', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/satellite-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/promo-ev-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/who-wins-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/mixed-game-placards', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/poker-iq-test', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/gto-leak-finder', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/plo-outs-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/late-reg-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/winrate-confidence-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/poker-trip-planner', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/shot-clock', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/geometric-bet-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/table-selection-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/mtt-grind-planner', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/multiway-all-in-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/mystery-bounty-tracker', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/bubble-factor-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/bluff-catching-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/multi-street-ev-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/heads-up-push-fold-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/blind-vs-blind-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/shot-taking-calculator', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/warmup-cooldown-routine', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/home-game-director', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/preflop-ranges', priority: '0.9', changefreq: 'weekly' },
  { path: '/tools/embeds', priority: '0.8', changefreq: 'monthly' },
  { path: '/freerolls', priority: '0.9', changefreq: 'daily' },

  // High-Intent Public Feature Landers (AEO Phase 3 & Vertical Expansion)
  { path: '/features', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/bankroll-tax-tracker', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-dealer-toke-tracker', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-ai-coach', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/virtual-poker-sandbox', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/club-commander', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-messenger-video-calls', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-trivia', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-training-games', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/home-poker-games', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/interactive-video-coaching', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-near-me', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander', priority: '0.95', changefreq: 'weekly' },
  { path: '/club-commander/demo', priority: '0.9', changefreq: 'weekly' },
  { path: '/hub/poker-near-me/claim-venue', priority: '0.7', changefreq: 'weekly' },
  { path: '/guides/how-to-run-a-poker-home-game-league', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-to-find-poker-rooms-near-you', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/best-ways-to-find-poker-rooms', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-to-find-cash-games-near-me', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/is-a-poker-room-open-tonight', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-host-a-home-poker-game', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-to-find-home-poker-games', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-to-manage-a-poker-club', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-to-run-a-private-poker-club', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/charity-poker-by-state', priority: '0.9', changefreq: 'weekly' },
  ...STATE_CHARITY_GUIDES.map((g) => ({
    path: `/guides/charity-poker-by-state/${g.slug}`,
    priority: '0.84',
    changefreq: 'monthly',
  })),
  { path: '/start/hub', priority: '0.92', changefreq: 'weekly' },
  { path: '/start/home-game', priority: '0.9', changefreq: 'weekly' },
  { path: '/start/poker-club', priority: '0.9', changefreq: 'weekly' },
  { path: '/start/charity-poker', priority: '0.9', changefreq: 'weekly' },
  { path: '/start/play-online', priority: '0.9', changefreq: 'weekly' },
  { path: '/start/casino-vendor', priority: '0.88', changefreq: 'weekly' },
  { path: '/start/campus-league', priority: '0.88', changefreq: 'weekly' },
  { path: '/start/bar-league', priority: '0.88', changefreq: 'weekly' },
  { path: '/start/creator', priority: '0.88', changefreq: 'weekly' },
  { path: '/charity', priority: '0.9', changefreq: 'daily' },
  { path: '/leagues', priority: '0.9', changefreq: 'daily' },
  { path: '/templates/charity-poker-blind-structure', priority: '0.88', changefreq: 'weekly' },
  { path: '/features/private-poker-clubs', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-reels-social-feed', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/preflop-charts-matrix', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-equity-calculators', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-much-bankroll-for-1-2', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-track-poker-results', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/best-poker-training-games', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-practice-poker-decisions', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-find-leaks-in-your-game', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-review-poker-hands', priority: '0.85', changefreq: 'weekly' },

  { path: '/hub/events-calendar', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/daily-tournaments', priority: '0.7', changefreq: 'daily' },
  { path: '/daily-tournaments', priority: '0.9', changefreq: 'daily' },
  ...getActiveDailyTournamentStates().map((s) => ({
    path: dailyTournamentsStatePath(s),
    priority: '0.85',
    changefreq: 'daily',
  })),
  { path: '/hub/tournaments/this-weekend', priority: '0.8', changefreq: 'daily' },
  // These standalone map/card directories are distinct, self-canonical public
  // surfaces. Keep them discoverable alongside the unified PNM tour/series
  // tabs instead of publishing canonical pages that the sitemap omits.
  { path: '/hub/poker-tours', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/poker-series', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/social-media', priority: '0.7', changefreq: 'daily' },
  { path: '/hub/leaderboards', priority: '0.7', changefreq: 'daily' },
  // /hub/club-arena is NOT listed here (discoverability phase 2, 2026-09-17).
  // The arena publishes its own sitemap from what it prerenders, dated from
  // its git history, at https://smarter.poker/hub/club-arena/sitemap.xml
  // (Smarter-Poker-Club-Arena scripts/generate-arena-sitemap.mjs), and
  // public/robots.txt names it beside this one. Two repositories no longer
  // keep one hand-typed list.
  // /hub/poker-arena IS a World Hub invite page, not an arena route, and
  // belongs in this sitemap. publicHubSitemapEntries() is the source of
  // truth for every public /hub URL this file offers.
  // Club Commander, player side. The pages that need no session and were
  // noindex until 2026-09-16 (see pages/hub/commander/index.js). Pages that
  // show one player's own rewards, services, profile or history stay out.
  { path: '/hub/commander', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/commander/venues', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/commander/tournaments', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/commander/home-games', priority: '0.7', changefreq: 'daily' },
  { path: '/hub/commander/leagues', priority: '0.6', changefreq: 'weekly' },
  { path: '/hub/commander/faq', priority: '0.6', changefreq: 'monthly' },
  { path: '/hub/commander/responsible-gaming', priority: '0.5', changefreq: 'monthly' },
  { path: '/hub/promotions', priority: '0.6', changefreq: 'weekly' },
  { path: '/hub/reels', priority: '0.7', changefreq: 'daily' },
  { path: '/hub/lives', priority: '0.6', changefreq: 'daily' },
  { path: '/hub/help', priority: '0.5', changefreq: 'monthly' },
  { path: '/hub/pages', priority: '0.5', changefreq: 'weekly' },

  // Hub — Trivia
  { path: '/hub/trivia', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/trivia/endless', priority: '0.7', changefreq: 'weekly' },
  // /hub/trivia/survival IS NOT LISTED (AEO phase 3, 2026-09-18). It is a
  // deprecated duplicate implementation kept alive for old bookmarks: it
  // declares noindex={true}, canonicals to /hub/trivia/survival-game and
  // redirects there on mount. A sitemap entry says "index this" while the
  // page says "do not", and the crawler believes the page. Survival is
  // described and linked from /hub/trivia, which is indexed.
  { path: '/hub/trivia/survival-game', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/time-attack', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/mixed', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/cash', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/gto', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/icm', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/mtt', priority: '0.7', changefreq: 'weekly' },
  // /hub/trivia/pvp and /hub/trivia/tournaments ARE NOT HERE. Both sit
  // behind a server side release gate and redirect to /hub/trivia while it
  // is closed, so the sitemap was inviting a crawler to two 307s. They are
  // added below, by asking the same gate the pages ask, so that enabling
  // either feature puts it back in the sitemap with no second edit here
  // and no chance of the two disagreeing (AEO phase 3, 2026-09-18).
  { path: '/hub/trivia/leaderboard', priority: '0.6', changefreq: 'daily' },
  { path: '/hub/trivia/quiz', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/trivia/group-quiz', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/trivia/embeds', priority: '0.8', changefreq: 'weekly' },
  { path: '/es/poker-trivia', priority: '0.85', changefreq: 'weekly' },
  { path: '/pt/poker-trivia', priority: '0.85', changefreq: 'weekly' },
  ...listPublicQuizTopics().map((topic) => ({
    path: `/hub/trivia/quiz/${topic.slug}`,
    priority: '0.75',
    changefreq: 'monthly',
  })),

  // A ROUTE THAT ONLY REDIRECTS IS NOT A PAGE (AEO phase 3, 2026-09-17).
  // /hub/training/analyzer is getServerSideProps returning a 307 to the
  // hand-history upload, and /hub/training/play-mode redirects into the arena. A crawler
  // that follows a sitemap entry to a redirect learns the destination it
  // could have reached anyway, and spends a fetch to do it.
  // Hub — Training sub-pages
  // /hub/training/glossary IS NOT HERE ANY MORE (AEO section 3.4,
  // 2026-09-22). It is the interactive study tool for the same definitions
  // /glossary publishes, so it canonicals to /glossary and the sitemap
  // offers the reference instead: one page per real thing. The glossary
  // entries are added in the POKER GLOSSARY block below.
  { path: '/hub/training/challenges', priority: '0.6', changefreq: 'daily' },
  { path: '/hub/training/leaderboard', priority: '0.6', changefreq: 'daily' },
  { path: '/hub/training/tournaments', priority: '0.6', changefreq: 'daily' },
  { path: '/hub/training/hand-history-upload', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/jarvis', priority: '0.6', changefreq: 'weekly' },
  { path: '/hub/training/solutions', priority: '0.6', changefreq: 'weekly' },
  { path: '/hub/training/autopilot', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/coach-mode', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/community-leaderboard', priority: '0.65', changefreq: 'daily' },
  { path: '/hub/training/custom-rake', priority: '0.75', changefreq: 'monthly' },
  { path: '/hub/training/custom-solve', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/daily-challenge', priority: '0.75', changefreq: 'daily' },
  { path: '/hub/training/diagnostic', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/training/drill-builder', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/famous-finals', priority: '0.65', changefreq: 'monthly' },
  { path: '/hub/training/final-table-sim', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/flashcards', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/focus-timer', priority: '0.65', changefreq: 'monthly' },
  { path: '/hub/training/gto-news', priority: '0.7', changefreq: 'daily' },
  { path: '/hub/training/gto-preloader', priority: '0.65', changefreq: 'monthly' },
  { path: '/hub/training/gto-vs-exploitative', priority: '0.8', changefreq: 'monthly' },
  { path: '/hub/training/hand-comparison', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/hand-lab', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/icm-simulator', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/multi-table', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/multiway-preflop', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/position-mastery', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/preflop-charts', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/pvp-lobby', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/training/qre-explorer', priority: '0.7', changefreq: 'monthly' },
  { path: '/hub/training/quick-warmup', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/quiz-builder', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/rake-solutions', priority: '0.75', changefreq: 'monthly' },
  { path: '/hub/training/range-builder', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/risk-analyzer', priority: '0.75', changefreq: 'monthly' },
  { path: '/hub/training/scenario-demo', priority: '0.7', changefreq: 'monthly' },
  { path: '/hub/training/session-warmup', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/short-deck-trainer', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/skill-tree', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/spot-lab', priority: '0.85', changefreq: 'weekly' },
  { path: '/hub/training/spot-trainer', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/study-group-finder', priority: '0.65', changefreq: 'daily' },
  { path: '/hub/training/tilt-guard', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/training/tournament-prep', priority: '0.75', changefreq: 'weekly' },
  { path: '/hub/training/training-feed', priority: '0.65', changefreq: 'daily' },
  { path: '/hub/training/weakness-scanner', priority: '0.7', changefreq: 'weekly' },

  // Hub — Preflop Charts sub-pages
  { path: '/hub/preflop-charts/leaderboard', priority: '0.5', changefreq: 'daily' },
  { path: '/hub/preflop-charts/tutorial', priority: '0.5', changefreq: 'monthly' },

  // Hub — News sub-pages
  { path: '/hub/news/sources', priority: '0.5', changefreq: 'weekly' },

  // Hub — Bankroll Manager sub-pages

  // Hub — Social Pages
  { path: '/hub/social-pages', priority: '0.5', changefreq: 'weekly' },

  // Hub — Home Games (geo index; individual game + state/city pages are added dynamically)
  { path: '/hub/home-games/in', priority: '0.8', changefreq: 'daily' },
  // Every home-games BreadcrumbList nominates this as the 'Home Games'
  // node, yet it was absent from the sitemap entirely (audit M-4).
  { path: '/hub/home-games/near-me', priority: '0.8', changefreq: 'daily' },
  // The host guide (2026-12-18): static, linked from host setup and every home-games page.
  { path: '/hub/home-games/host-guide', priority: '0.6', changefreq: 'monthly' },

  // /admin IS THE STAFF ADMIN CONSOLE, NOT A PRODUCT (AEO phase 3,
  // 2026-09-17). pages/admin/index.js is HorsesAdmin: an email and password
  // form, a roster table and an SQL console, gated on profiles.is_admin. It
  // sat here at priority 0.7. Measured on production as OAI-SearchBot it
  // returned 11 words and no <title> at all, because its head sits below the
  // session gate. A public sitemap is the wrong place to advertise an admin
  // login, and there was never anything on it to index.
];

// ─── POKER GLOSSARY (AEO section 3.4, 2026-09-22) ────────────────────────────
// The index and one page per term, read from the same module the pages are
// generated from (src/content/glossary/terms.js), so adding a term to the
// module adds its URL here with no second edit, and a term can never be in
// the sitemap without a page or have a page the sitemap does not offer.
// Pinned by __tests__/every-glossary-term-has-a-page.law.test.mjs.
const glossaryPages = [
  { path: '/glossary', priority: '0.8', changefreq: 'monthly' },
  ...GLOSSARY_TERMS.map((t) => ({ path: glossaryTermPath(t.slug), priority: '0.6', changefreq: 'monthly' })),
];

// ─── Comparison And Best-Of Pages (AEO programme section 3.3) ───────────────
// GENERATED FROM src/content/compare/pages.js, never typed here: /compare and
// every /compare/<slug> the module defines. lastmod is the day every source
// on those pages was fetched and read (AS_OF), which is real change evidence,
// not the generation time. __tests__/a-comparison-cites-what-it-claims.law
// fails if this block stops listing the module's routes.
const comparePages = compareRoutes().map((path) => ({
  path,
  priority: '0.7',
  changefreq: 'monthly',
  lastmod: COMPARE_AS_OF,
}));

// ─── Dynamic Home-Game URLs ──────────────────────────────────────────────────
// Pulled from social_pages at request time. The complete sitemap shares the
// five-minute freshness window declared below, with a 30-minute SWR cushion.
async function buildHomeGameUrls() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:sitemap.xml');
  if (!url || !key) return [];

  try {
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(url, key);
    const { data, error } = await supabase
      .from('social_pages')
      .select('slug, page_type, location_state, location_city, linked_entity_id, is_public, home_listing:metadata->home_listing')
      .or('page_type.eq.home_game,linked_entity_type.eq.home_group')
      .eq('is_public', true)
      // A null slug produced /hub/home-games/null, which the public API 404s.
      .not('slug', 'is', null);

    if (error || !Array.isArray(data)) return [];

    const { US_STATES_BY_CODE, cityTitleToSlug, isGroupPubliclyVisible } =
      await import('../src/lib/home-games/locationUtils');
    const { homeListingHidden } =
      await import('../src/lib/home-games/publicVenueProjection.mjs');
    const unpausedRows = data.filter((r) => !homeListingHidden(r));

    // VISIBILITY (audit M-4): this builder previously applied only
    // `is_public`, while the three geo pages additionally require
    // isGroupPubliclyVisible (is_active, not is_private, and the 45-day
    // auto-hide). The sitemap therefore advertised city URLs that the city
    // page itself 404s — it returns notFound once zero visible games remain —
    // plus detail URLs for deactivated and private groups. Apply the same
    // predicate here so the sitemap can only ever contain URLs that resolve.
    const groupIds = unpausedRows
      .map((r) => r.linked_entity_id)
      .filter(Boolean)
      .map(String);
    const visibleGroupIds = new Set();
    const CHUNK = 200;
    for (let i = 0; i < groupIds.length; i += CHUNK) {
      const { data: groups } = await supabase
        .from('commander_home_groups')
        .select(
          'id, is_active, is_private, inactivity_hidden_sent_at'
        )
        .in('id', groupIds.slice(i, i + CHUNK));
      for (const g of groups || []) {
        if (isGroupPubliclyVisible(g)) visibleGroupIds.add(String(g.id));
      }
    }
    // NOTE: `data` is const (destructured above) — bind the filtered set to a
    // new name rather than reassigning it.
    const visibleRows = unpausedRows.filter(
      (r) => r.linked_entity_id && visibleGroupIds.has(String(r.linked_entity_id))
    );
    // Towns with a league night, a lodge game or a senior table have a page too.
    const { publicGameLeagues, publicGameTowns } = await import('../src/lib/home-games/geoDirectoryServer.mjs');
    const townRows = (await publicGameTowns(supabase).catch(() => []))
      .map((town) => ({ location_state: town.state, location_city: town.city }));


    const urls = [];
    // A league with enough nights has one page for all of them.
    const leagues = await publicGameLeagues(supabase).catch(() => []);
    for (const path of leagues.length ? ['', ...leagues.map((league) => '/' + league.slug)] : []) {
      urls.push({ path: `/hub/home-games/in/league${path}`, priority: '0.6', changefreq: 'daily' });
    }
    const seenStates = new Set();
    const seenCities = new Set();

    for (const row of [...visibleRows, ...townRows]) {
      // Individual home-game page (was missing from sitemap before)
      if (row.slug) {
        urls.push({
          path: `/hub/home-games/${row.slug}`,
          priority: '0.7',
          changefreq: 'weekly',
        });
      }
      // The state and town pages list home_game rooms only; a club page that holds a room is not in them.
      if (row.slug && row.page_type !== 'home_game') continue;
      const code = String(row.location_state || '').toUpperCase();
      if (!US_STATES_BY_CODE[code]) continue;

      // State-level geo page
      const stateSlug = code.toLowerCase();
      if (!seenStates.has(stateSlug)) {
        seenStates.add(stateSlug);
        urls.push({
          path: `/hub/home-games/in/${stateSlug}`,
          priority: '0.7',
          changefreq: 'daily',
        });
      }

      // City-level geo page
      if (row.location_city) {
        const citySlug = cityTitleToSlug(row.location_city);
        const key2 = `${stateSlug}/${citySlug}`;
        if (citySlug && !seenCities.has(key2)) {
          seenCities.add(key2);
          urls.push({
            path: `/hub/home-games/in/${stateSlug}/${citySlug}`,
            priority: '0.6',
            changefreq: 'daily',
          });
        }
      }
    }

    return urls;
  } catch (err) {
    console.warn('[sitemap] home-game URL build failed:', err.message);
    return [];
  }
}

// Physical venue + state/city discovery URLs. Use the exact resilient public
// directory projection consumed by discovery and location pages so sitemap
// routes cannot drift from integrity filtering or the checked fallback data.
async function buildPokerVenueUrls() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:sitemap.xml');
  try {
    const [
      { createClient },
      { buildSnapshotVenueDirectory, fetchVenueDirectoryResilient },
      { buildPokerVenueSitemapUrls },
      snapshotModule,
    ] = await Promise.all([
      import('@supabase/supabase-js'),
      import('../src/lib/poker-near-me/venueDirectoryServer'),
      import('../src/lib/poker-near-me/sitemapRoutes'),
      import('../data/poker-venue-directory-snapshot.json'),
    ]);
    const snapshotData = snapshotModule.default || snapshotModule;
    const fallbackVenues = snapshotData.venues || [];
    const fallbackMetadata = snapshotData.metadata || {};
    const params = { limit: 1000 };
    const directory = url && key
      ? await fetchVenueDirectoryResilient({
          supabase: createClient(url, key),
          params,
          fallbackVenues,
          fallbackMetadata,
          onFallback: (error) => console.warn('[sitemap] using checked venue snapshot:', error.message),
        })
      : buildSnapshotVenueDirectory({
          params,
          venues: fallbackVenues,
          metadata: fallbackMetadata,
        });

    return buildPokerVenueSitemapUrls(directory.data);
  } catch (err) {
    console.warn('[sitemap] poker venue URL build failed:', err.message);
    return [];
  }
}

async function fetchAllSitemapRows({ supabase, table, select, orderBy, applyFilters }) {
  const rows = [];
  for (let from = 0; ; from += SITEMAP_DB_PAGE_SIZE) {
    let query = supabase
      .from(table)
      .select(select)
      .order(orderBy, { ascending: true })
      .range(from, from + SITEMAP_DB_PAGE_SIZE - 1);
    if (applyFilters) query = applyFilters(query);

    const { data, error } = await query;
    if (error) throw new Error(`${table}: ${error.message}`);
    const page = Array.isArray(data) ? data : [];
    rows.push(...page);
    if (page.length < SITEMAP_DB_PAGE_SIZE) break;
  }
  return rows;
}

// Index every public detail contract behind the two event directories. A
// nonempty API fallback bundle and the route-keyed tour registry keep their
// resolvable detail routes discoverable during a database outage; database
// rows extend that baseline without silently truncating at PostgREST's default
// 1,000-row limit.
async function buildPokerEventDetailUrls() {
  const urls = new Map();
  const offeredSeriesIds = new Set();
  const addSeries = (rawId, evidenceRow = null) => {
    const canonicalId = canonicalSeriesRouteId(rawId);
    const id = Number(canonicalId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    offeredSeriesIds.add(String(id));
    const path = `/hub/series/${id}`;
    let lastmod = null;
    if (evidenceRow?.scrape_timestamp) {
      const time = new Date(evidenceRow.scrape_timestamp).getTime();
      if (Number.isFinite(time) && time > 0) {
        lastmod = new Date(time).toISOString();
      }
    }
    urls.set(path, { path, priority: '0.7', changefreq: 'daily', ...(lastmod ? { lastmod } : {}) });
  };
  const addTour = (rawCode) => {
    const code = String(rawCode || '').trim().toUpperCase();
    if (!/^[A-Z0-9_-]+$/.test(code)) return;
    const path = `/hub/tours/${encodeURIComponent(code)}`;
    urls.set(path, { path, priority: '0.7', changefreq: 'daily' });
  };

  const bundledSeries = Array.isArray(bundledSeriesData)
    ? bundledSeriesData
    : (bundledSeriesData?.series_2026 || []);
  // The public series API assigns IDs to this exact bundle before suppression,
  // so preserve its original index. If the bundle is empty, add no fallback
  // IDs: source-registry array positions are not persistent route identities.
  bundledSeries.forEach((series, index) => {
    if (!series?.is_suppressed) addSeries(index + 1);
  });

  // ONE URL PER TOUR. The bundled registry is added first and claims the
  // name, so a database row holding the same tour under a second code is
  // not offered again.
  const claimedTourNames = new Set();
  const tourNameKey = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  for (const [registryCode, tour] of Object.entries(tourSourceRegistry?.tours || {})) {
    if (tour?.is_active === false) continue;
    const key = tourNameKey(tour?.tour_name);
    if (key) claimedTourNames.add(key);
    addTour(tour?.tour_code || registryCode);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('page:sitemap.xml');
  if (!url || !key) return Array.from(urls.values());

  try {
    const { createClient } = await import('@supabase/supabase-js');
    const supabase = createClient(url, key);
    const results = await Promise.allSettled([
      fetchAllSitemapRows({
        supabase,
        table: 'tournament_series',
        select: SITEMAP_SERIES_EVIDENCE_COLUMNS,
        orderBy: 'id',
        applyFilters: (query) => query
          .or('is_suppressed.is.null,is_suppressed.eq.false')
          .in('data_quality', SERVABLE_SERIES_QUALITIES),
      }),
      fetchAllSitemapRows({
        supabase,
        table: 'poker_series',
        select: SITEMAP_SERIES_EVIDENCE_COLUMNS,
        orderBy: 'id',
        applyFilters: (query) => query
          .or('is_suppressed.is.null,is_suppressed.eq.false')
          .in('data_quality', SERVABLE_SERIES_QUALITIES),
      }),
      fetchAllSitemapRows({
        supabase,
        table: 'tour_source_registry',
        // tour_name comes along so one tour held under two codes is offered
        // once: ROUGHRIDER and RRPT are both "Roughrider Poker Tour", down to
        // the same official website (AEO phase 3, 2026-09-18).
        select: 'tour_code, tour_name',
        orderBy: 'tour_code',
        applyFilters: (query) => query.eq('is_active', true),
      }),
    ]);

    // ONE URL PER SERIES (AEO phase 3, 2026-09-18).
    //
    // The same scraped series is held in both tables under the same
    // series_uid, and both were listed: /hub/series/470 and
    // /hub/series/5000692 are the same event, word for word, each with a
    // self canonical. Measured live, 23 pairs. Two URLs for one page split
    // whatever authority the page has and spend the crawl budget twice.
    //
    // tournament_series wins, because its ids are the ones the sitemap has
    // been offering longest and dropping them would discard whatever
    // indexing they already have. A row with no uid cannot be matched to
    // anything, so it is kept as itself.
    const claimedUids = new Set();
    if (results[0].status === 'fulfilled') {
      results[0].value
        .filter(row => isServableSeriesParentEvidence(row))
        .forEach((row) => {
          const uid = typeof row.series_uid === 'string' ? row.series_uid.trim() : '';
          if (uid) claimedUids.add(uid);
          addSeries(row.id, row);
        });
    } else {
      console.warn('[sitemap] tournament_series detail URLs unavailable:', results[0].reason?.message);
    }
    if (results[1].status === 'fulfilled') {
      results[1].value
        .filter(row => isServableSeriesParentEvidence(row))
        .forEach((row) => {
          const uid = typeof row.series_uid === 'string' ? row.series_uid.trim() : '';
          // A uid that is a bare integer is not a uid at all: it is the
          // tournament_series id this row mirrors. /hub/series/5001068
          // carried "593". Comparing uid to uid can never catch that,
          // because the two are not equal, one points at the other
          // (AEO phase 3, 2026-09-18).
          const pointsAt = tournamentSeriesIdFromPointerUid(uid);
          if (pointsAt !== null && offeredSeriesIds.has(String(pointsAt))) return;
          // Two rows in THIS table can share a real uid as well. claimedUids
          // is added to as this pass runs, so the first row wins here too.
          if (uid && claimedUids.has(uid)) return;
          if (uid) claimedUids.add(uid);
          addSeries(toPokerSeriesRouteId(row.id), row);
        });
    } else {
      console.warn('[sitemap] poker_series detail URLs unavailable:', results[1].reason?.message);
    }
    if (results[2].status === 'fulfilled') {
      results[2].value.forEach((row) => {
        const key = tourNameKey(row.tour_name);
        if (key && claimedTourNames.has(key)) return; // already offered under its other code
        if (key) claimedTourNames.add(key);
        addTour(row.tour_code);
      });
    } else {
      console.warn('[sitemap] tour detail URLs unavailable:', results[2].reason?.message);
    }
  } catch (err) {
    console.warn('[sitemap] event detail URL build failed:', err.message);
    return Array.from(urls.values());
  }

  return Array.from(urls.values());
}

function generateSitemapXml(urls) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${urls
  .map(
    (url) => `  <url>
    <loc>${escapeXml(`${SITE_URL}${url.path}`)}</loc>
${sitemapLastmodLine(url.lastmod)}    <changefreq>${escapeXml(url.changefreq)}</changefreq>
    <priority>${escapeXml(url.priority)}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;
}

// LASTMOD IS EVIDENCE, NOT A TIMESTAMP OF GENERATION (AEO phase 1, 2026-09-17).
// Every entry used to carry today's date, so the file said that 1,000 pages
// changed every day. Bing's sitemap guidance for AI search says a lastmod set
// to generation time is ignored and the sitemap discounted; AI engines weight
// freshness, so a fake date is worse than none. An entry now carries lastmod
// only when its source has real change evidence (venue verification and scrape
// times through buildPokerVenueSitemapUrls); otherwise the element is omitted,
// which the sitemap protocol permits.
function sitemapLastmodLine(lastmod) {
  if (!lastmod) return '';
  const time = new Date(lastmod).getTime();
  if (!Number.isFinite(time) || time <= 0) return '';
  return `    <lastmod>${new Date(time).toISOString()}</lastmod>\n`;
}

// Dynamically streams public growth_charity_events (is_public = true, non-empty slug,
// excluding synthetic e2e- slugs, LIMIT 250, timeout fallback -> https://smarter.poker/charity/${slug})
// and opted-in growth_live_clocks (is_public_league = true OR (vertical = 'bar_leagues' AND
// is_public_league is not false), excluding synthetic E2E codes, LIMIT 250 -> https://smarter.poker/league/${table_code}).
import {
  escapeXml,
  sendSitemapXmlResponse,
  buildWireEditionUrls,
  buildMagazineIssueUrls,
  buildPublicCharityEventUrls,
  buildPublicLeagueStandingsUrls,
} from '../src/lib/seo/sitemapBuilders.mjs';
import { createClient } from '../src/lib/supabaseServerClient';

export async function getServerSideProps({ req, res }) {
  let supabase = null;
  try {
    if (process.env.NEXT_PUBLIC_SUPABASE_URL && serviceRoleKeyOrNull('page:sitemap.xml')) {
      supabase = createClient();
    }
  } catch {
    supabase = null;
  }

  const [
    homeGameUrls,
    pokerVenueUrls,
    pokerEventDetailUrls,
    wireEditionUrls,
    magazineIssueUrls,
    charityEventUrls,
    leagueStandingsUrls,
  ] = await Promise.all([
    buildHomeGameUrls(),
    buildPokerVenueUrls(),
    buildPokerEventDetailUrls(),
    buildWireEditionUrls(supabase),
    buildMagazineIssueUrls(supabase),
    buildPublicCharityEventUrls(supabase),
    buildPublicLeagueStandingsUrls(supabase),
  ]);
  // A page the release gate is currently redirecting is not a page. The
  // gate is read here, from the same functions the pages read, so the
  // sitemap can never advertise a feature that is switched off.
  const releaseGatedPages = [
    ...(isTriviaPvpReleased(process.env)
      ? [{ path: '/hub/trivia/pvp', priority: '0.7', changefreq: 'weekly' }]
      : []),
    ...(areTriviaTournamentsReleased(process.env)
      ? [{ path: '/hub/trivia/tournaments', priority: '0.7', changefreq: 'daily' }]
      : []),
  ];

  const listedPaths = new Set(staticPages.map((page) => page.path));
  const catalogHubPages = publicHubSitemapEntries().filter((page) => !listedPaths.has(page.path));

  const sitemap = generateSitemapXml([
    ...staticPages,
    ...catalogHubPages,
    ...glossaryPages,

    ...comparePages,
    ...releaseGatedPages,
    ...learnPages,
    ...researchPages,
    ...homeGameUrls,
    ...pokerVenueUrls,
    ...pokerEventDetailUrls,
    ...charityEventUrls,
    ...leagueStandingsUrls,
    ...wireEditionUrls,
    ...magazineIssueUrls,
  ]);

  sendSitemapXmlResponse(req, res, sitemap, {
    cacheControl: 'public, max-age=300, s-maxage=300, stale-while-revalidate=1800',
  });

  return { props: {} };
}

export default function Sitemap() {
  return null;
}
