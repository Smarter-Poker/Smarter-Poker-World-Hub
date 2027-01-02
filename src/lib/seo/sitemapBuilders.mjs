/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SHARED SITEMAP URL BUILDERS AND XML GENERATION UTILITIES
 * ═══════════════════════════════════════════════════════════════════════════════
 *
 * Centralized helpers used by:
 *   - /sitemap.xml (Comprehensive Index and Root Sitemap)
 *   - /sitemap-venues.xml (Dedicated Physical Poker Venues and Geo Discovery)
 *   - /sitemap-series.xml (Dedicated Poker Tournament Series and Major Tours)
 *
 * Enforces real-evidence <lastmod> semantics:
 *   - Never stamps generation time
 *   - Omits <lastmod> when source change evidence is absent
 */

import { serviceRoleKeyOrNull } from '../server/serviceRoleKey.js';
import { createClient } from '@supabase/supabase-js';
import {
  POKER_NEWS_ARCHIVE_TTL_MS,
  readThroughPokerNewsCache,
} from '../news/pokerNewsCache.mjs';
import { POKER_DISCOVERY_SITEMAP_ROUTES } from '../poker-near-me/sitemapRoutes.js';
import { publicHubSitemapEntries } from './publicHubRoutes.mjs';
import { GLOSSARY_TERMS, glossaryTermPath } from '../../content/glossary/terms.js';
import { isTriviaPvpReleased } from '../trivia/pvpReleaseControl.mjs';
import { areTriviaTournamentsReleased } from '../trivia/tournamentReleaseControl.mjs';
import { listPublicQuizTopics } from '../trivia/publicQuizTopics.mjs';
import {
  canonicalSeriesRouteId,
  isServableSeriesParentEvidence,
  toPokerSeriesRouteId,
  tournamentSeriesIdFromPointerUid,
} from '../poker-near-me/seriesRouteIdentity.mjs';
import bundledSeriesData from '../../../data/poker-tour-series-2026.json' with { type: 'json' };
import { AS_OF as COMPARE_AS_OF, compareRoutes } from '../../content/compare/pages.js';
import tourSourceRegistry from '../../../data/tour-source-registry.json' with { type: 'json' };
import { LESSONS, LEARN_CATEGORIES } from '../../content/learn/lessons.js';
import { LEARN_PATH, lessonPath, learnCategoryPath } from '../learn/learnSite.js';
import { STARTING_HANDS } from '../../content/learn/hands.js';
import { PLO_HANDS_DATE, PLO_HANDS_PATH } from '../research/ploStartingHands.mjs';
import { SPANISH_PAIRS } from './spanishPairs.mjs';
import { RESEARCH_REPORTS } from '../../content/research/reports.js';
import { VIDEO_LIBRARY_PLAYERS } from '../videoLibraryPlayers.mjs';
import { POKER_RULES, RULES_AS_OF, rulePath } from '../../content/rules/rules.js';
import { POKER_VARIANTS, GAMES_AS_OF, gameVariantPath } from '../../content/games/variants.js';
import { POKER_MARKET_GUIDES, MARKET_GUIDES_AS_OF, marketGuidePath } from '../../content/guides/markets.js';
import { HAND_MATCHUPS, MATCHUPS_AS_OF, matchupPath } from '../../content/learn/matchups.js';
import { SERIES_GUIDES, SERIES_GUIDES_AS_OF, seriesGuidePath } from '../../content/guides/seriesGuides.js';
import { SERIES_2027_BASE_PATH, SERIES_2027_SCHEDULES } from '../../content/guides/series2027Schedules.js';
import { POKER_POSITIONS, POSITIONS_AS_OF, positionPath } from '../../content/learn/positions.js';
import { POKER_STAKES, STAKES_AS_OF, stakePath } from '../../content/learn/stakes.js';
import { FAMOUS_HANDS, FAMOUS_HANDS_AS_OF, famousHandPath } from '../../content/learn/famousHands.js';
import { POKER_ROADMAPS, ROADMAPS_AS_OF, roadmapPath } from '../../content/learn/roadmaps.js';
import { reviewedGameId } from '../training/trainingReviewCoverage.mjs';
import { isFixedFlopGame } from '../training/pioV31GameIds.mjs';
import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';
import { PLO_MATCHUP_SPOTS, PUSH_FOLD_SPOTS } from '../../content/tools/ploAndPushFoldSpots.mjs';
import { US_POKER_STATES, STATES_AS_OF, stateGuidePath } from '../../content/guides/states.js';
import { PLAYER_ARCHETYPES, PLAYER_TYPES_AS_OF, playerTypePath } from '../../content/learn/playerTypes.js';
import { BOARD_TEXTURES, BOARD_TEXTURES_AS_OF, boardTexturePath } from '../../content/learn/boardTextures.js';
import { INTERNATIONAL_POKER_GUIDES, INTERNATIONAL_GUIDES_AS_OF, internationalGuidePath } from '../../content/guides/internationalMarkets.js';
import { POKER_FORMULAS, FORMULAS_AS_OF, formulaPath } from '../../content/learn/formulas.js';
import { TOURNAMENT_STAGES, TOURNAMENT_STAGES_AS_OF, tournamentStagePath } from '../../content/learn/tournamentStages.js';
import { POKER_LEAKS, LEAKS_AS_OF, leakPath } from '../../content/learn/leaks.js';
import { HUD_STATS, HUD_STATS_AS_OF, hudStatPath } from '../../content/learn/hudStats.js';
import { EDITORIAL_AUTHORS, AUTHORS_AS_OF, authorPath } from '../../content/authors.js';
import { POKER_TRAVEL_CORRIDORS, CORRIDORS_AS_OF, corridorGuidePath } from '../../content/guides/corridors.js';
import { POKER_ROOMS_BY_GAME, BY_GAME_AS_OF, byGameGuidePath } from '../../content/guides/byGame.js';
import { isWeeklyWireDigestCampaign } from '../newsletter/wireCampaignPredicate.mjs';
import { buildMagazineStorySitemapEntries } from '../magazine/magazineStoryPages.mjs';
import { ALL_COURSES } from '../../content/academy/curriculum.js';
import { PUBLIC_LESSONS_PATH, PUBLIC_LESSON_TOPICS, publicLessonPath } from '../../content/academy/lessonSeo.mjs';
import { STATE_CHARITY_GUIDES } from '../growth/stateCharityGuides.mjs';
import { isHeadlineListing, onlyShownCharityListings } from '../growth/publicCharityListings.mjs';

export const SITE_URL = 'https://smarter.poker';
export const SITEMAP_DB_PAGE_SIZE = 1000;
export const SERVABLE_SERIES_QUALITIES = ['scraped_verified', 'scraped_inferred', 'manual_research'];
export const SITEMAP_SERIES_EVIDENCE_COLUMNS = [
  'id',
  'series_uid',
  'is_suppressed',
  'data_quality',
  'source_url',
  'scrape_url',
  'scrape_html_hash',
  'scrape_timestamp',
  'scrape_batch_id',
].join(', ');

export const FORMULAS_SLUG_LIST = POKER_FORMULAS.map((f) => f.slug);
export const MTT_STAGE_SLUG_LIST = TOURNAMENT_STAGES.map((s) => s.slug);
export const POKER_LEAK_SLUG_LIST = POKER_LEAKS.map((l) => l.slug);
export const HUD_STAT_SLUG_LIST = HUD_STATS.map((h) => h.slug);
export const AUTHOR_SLUG_LIST = EDITORIAL_AUTHORS.map((a) => a.slug);
export const CORRIDOR_SLUG_LIST = POKER_TRAVEL_CORRIDORS.map((c) => c.slug);
export const ROOMS_BY_GAME_SLUG_LIST = POKER_ROOMS_BY_GAME.map((g) => g.slug);

export const PREFLOP_POSITIONS = ['utg', 'mp', 'hj', 'co', 'btn', 'sb'];

export const LEARN_PAGES = [
  { path: LEARN_PATH, priority: '0.8', changefreq: 'monthly' },
  { path: '/hub/poker-academy', priority: '0.95', changefreq: 'weekly', lastmod: '2026-12-07' },
  { path: '/es/poker-academy', priority: '0.88', changefreq: 'weekly', lastmod: '2026-12-11' },
  { path: '/pt/poker-academy', priority: '0.88', changefreq: 'weekly', lastmod: '2026-12-11' },
  { path: '/hub/poker-academy/lingo', priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-07' },
  { path: '/hub/training/academy/felt-lab', priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-07' },
  { path: PUBLIC_LESSONS_PATH, priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-11' },
  ...PUBLIC_LESSON_TOPICS.map((topic) => ({
    path: publicLessonPath(topic),
    priority: '0.85',
    changefreq: 'monthly',
    lastmod: '2026-12-11',
  })),
  ...ALL_COURSES.map((course) => ({
    path: `/hub/training/academy/${course.phaseId}/${course.id}`,
    priority: '0.85',
    changefreq: 'monthly',
    lastmod: '2026-12-07',
  })),
  ...PREFLOP_POSITIONS.map((pos) => ({ path: `/tools/preflop-ranges/${pos}`, priority: '0.85', changefreq: 'monthly' })),
  { path: '/learn/poker-hand-rankings', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/poker-math', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/cheat-sheets', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/online-vs-live-poker', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/live-poker-tells', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/mental-game', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/best-poker-players-of-all-time', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/most-wsop-bracelets', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/best-cash-game-poker-players', priority: '0.85', changefreq: 'monthly' },
  { path: '/learn/best-tournament-poker-players', priority: '0.85', changefreq: 'monthly' },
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
  { path: '/learn/player-types', priority: '0.85', changefreq: 'monthly', lastmod: PLAYER_TYPES_AS_OF },
  ...PLAYER_ARCHETYPES.map((a) => ({ path: playerTypePath(a.slug), priority: '0.8', changefreq: 'monthly', lastmod: PLAYER_TYPES_AS_OF })),
  { path: '/learn/board-textures', priority: '0.85', changefreq: 'monthly', lastmod: BOARD_TEXTURES_AS_OF },
  ...BOARD_TEXTURES.map((b) => ({ path: boardTexturePath(b.slug), priority: '0.8', changefreq: 'monthly', lastmod: BOARD_TEXTURES_AS_OF })),
  { path: '/learn/hands', priority: '0.8', changefreq: 'monthly' },
  { path: '/learn/matchups', priority: '0.85', changefreq: 'monthly', lastmod: MATCHUPS_AS_OF },
  ...HAND_MATCHUPS.map((m) => ({ path: matchupPath(m.slug), priority: '0.8', changefreq: 'monthly', lastmod: MATCHUPS_AS_OF })),
  { path: '/learn/positions', priority: '0.85', changefreq: 'monthly', lastmod: POSITIONS_AS_OF },
  ...POKER_POSITIONS.map((p) => ({ path: positionPath(p.slug), priority: '0.8', changefreq: 'monthly', lastmod: POSITIONS_AS_OF })),
  { path: '/learn/stakes', priority: '0.85', changefreq: 'monthly', lastmod: STAKES_AS_OF },
  ...POKER_STAKES.map((s) => ({ path: stakePath(s.slug), priority: '0.8', changefreq: 'monthly', lastmod: STAKES_AS_OF })),
  { path: '/learn/famous-hands', priority: '0.85', changefreq: 'monthly', lastmod: FAMOUS_HANDS_AS_OF },
  ...FAMOUS_HANDS.map((fh) => ({ path: famousHandPath(fh.slug), priority: '0.8', changefreq: 'monthly', lastmod: FAMOUS_HANDS_AS_OF })),
  { path: '/learn/roadmaps', priority: '0.85', changefreq: 'monthly', lastmod: ROADMAPS_AS_OF },
  ...POKER_ROADMAPS.map((rm) => ({ path: roadmapPath(rm.slug), priority: '0.8', changefreq: 'monthly', lastmod: ROADMAPS_AS_OF })),
  ...STARTING_HANDS.map((h) => ({ path: `/learn/hands/${h.slug}`, priority: '0.75', changefreq: 'monthly' })),
  ...LEARN_CATEGORIES.map((c) => ({ path: learnCategoryPath(c), priority: '0.75', changefreq: 'monthly' })),
  ...LESSONS.map((l) => ({ path: lessonPath(l.slug), priority: '0.7', changefreq: 'monthly' })),
];

export const RESEARCH_PAGES = [
  { path: '/research', priority: '0.85', changefreq: 'monthly' },
  { path: '/research/annual-state-of-poker-2026', priority: '0.9', changefreq: 'monthly' },
  { path: '/research/2027-us-live-poker-room-and-tournament-index', priority: '0.9', changefreq: 'monthly', lastmod: '2026-12-11' },
  { path: '/research/benchmarks', priority: '0.85', changefreq: 'monthly' },
  { path: PLO_HANDS_PATH, priority: '0.85', changefreq: 'yearly', lastmod: PLO_HANDS_DATE },
  ...RESEARCH_REPORTS.map((r) => ({ path: `/research/${r.slug}`, priority: '0.8', changefreq: 'monthly', lastmod: r.updated })),
];

export const RULES_PAGES = [
  { path: '/rules', priority: '0.85', changefreq: 'monthly', lastmod: RULES_AS_OF },
  ...POKER_RULES.map((r) => ({ path: rulePath(r.slug), priority: '0.8', changefreq: 'monthly', lastmod: RULES_AS_OF })),
];

export const GAMES_PAGES = [
  { path: '/games', priority: '0.85', changefreq: 'monthly', lastmod: GAMES_AS_OF },
  ...POKER_VARIANTS.map((v) => ({ path: gameVariantPath(v.slug), priority: '0.8', changefreq: 'monthly', lastmod: GAMES_AS_OF })),
];

export const MARKET_GUIDE_PAGES = [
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
  ...POKER_MARKET_GUIDES.map((m) => ({ path: marketGuidePath(m.slug), priority: '0.8', changefreq: 'monthly', lastmod: MARKET_GUIDES_AS_OF })),
];

export const INTERNATIONAL_POKER_PAGES = [
  { path: '/poker-rooms/international', priority: '0.85', changefreq: 'monthly', lastmod: INTERNATIONAL_GUIDES_AS_OF },
  ...INTERNATIONAL_POKER_GUIDES.map((g) => ({ path: internationalGuidePath(g.slug), priority: '0.8', changefreq: 'monthly', lastmod: INTERNATIONAL_GUIDES_AS_OF })),
];

export const SERIES_GUIDE_PAGES = [
  { path: '/poker-series/guides', priority: '0.85', changefreq: 'monthly', lastmod: SERIES_GUIDES_AS_OF },
  ...SERIES_GUIDES.map((g) => ({ path: seriesGuidePath(g.slug), priority: '0.8', changefreq: 'monthly', lastmod: SERIES_GUIDES_AS_OF })),
  { path: SERIES_2027_BASE_PATH, priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-08' },
  ...SERIES_2027_SCHEDULES.map((s) => ({ path: `${SERIES_2027_BASE_PATH}/${s.slug}`, priority: '0.88', changefreq: 'weekly', lastmod: '2026-12-08' })),
];

export const AUTHORS_PAGES = [
  { path: '/authors', priority: '0.8', changefreq: 'monthly', lastmod: AUTHORS_AS_OF },
  ...EDITORIAL_AUTHORS.map((a) => ({ path: authorPath(a.slug), priority: '0.75', changefreq: 'monthly', lastmod: AUTHORS_AS_OF })),
];

export const TOOLS_PAGES = [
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
  { path: '/daily-spot', priority: '0.9', changefreq: 'daily' },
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
  ...PREFLOP_POSITIONS.map((pos) => ({ path: `/tools/preflop-ranges/${pos}`, priority: '0.85', changefreq: 'monthly' })),
  ...PLO_MATCHUP_SPOTS.map((spot) => ({ path: `/tools/plo-matchups/${spot.slug}`, priority: '0.8', changefreq: 'monthly' })),
  ...PUSH_FOLD_SPOTS.map((spot) => ({ path: `/tools/push-fold/${spot.slug}`, priority: '0.8', changefreq: 'monthly' })),
  { path: '/tools/embeds', priority: '0.8', changefreq: 'monthly' },
];

export const STATIC_PAGES = [
  { path: '/', priority: '1.0', changefreq: 'weekly' },
  { path: '/about', priority: '0.8', changefreq: 'monthly' },
  { path: '/reviews', priority: '0.6', changefreq: 'weekly' },
  { path: '/press', priority: '0.8', changefreq: 'monthly' },
  { path: '/facts', priority: '0.85', changefreq: 'monthly' },
  { path: '/corrections', priority: '0.6', changefreq: 'monthly' },
  { path: '/sitemap', priority: '0.8', changefreq: 'weekly' },
  { path: '/search', priority: '0.8', changefreq: 'weekly' },
  { path: '/verification-methodology', priority: '0.7', changefreq: 'monthly' },
  { path: '/editorial-standards', priority: '0.75', changefreq: 'monthly' },
  ...AUTHORS_PAGES,
  { path: '/compare/decision-matrix', priority: '0.85', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  ...RESEARCH_PAGES,
  ...RULES_PAGES,
  ...GAMES_PAGES,
  ...MARKET_GUIDE_PAGES,
  ...INTERNATIONAL_POKER_PAGES,
  ...SERIES_GUIDE_PAGES,
  { path: '/terms', priority: '0.3', changefreq: 'yearly' },
  { path: '/privacy', priority: '0.3', changefreq: 'yearly' },
  { path: '/diamonds-terms', priority: '0.3', changefreq: 'yearly' },
  { path: '/legal/official-rules', priority: '0.3', changefreq: 'yearly' },

  // Hub — Core
  { path: '/hub', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/poker-near-me/lobby', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/poker-near-me/in', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/poker-near-me/compare', priority: '0.8', changefreq: 'weekly' },
  ...POKER_DISCOVERY_SITEMAP_ROUTES,
  { path: '/hub/home-games', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/training', priority: '0.9', changefreq: 'weekly' },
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
  ...VIDEO_LIBRARY_PLAYERS.map((p) => ({ path: p.path, priority: '0.75', changefreq: 'weekly' })),
  { path: '/hub/diamond-store', priority: '0.8', changefreq: 'weekly' },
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
  { path: '/hub/personal-assistant/leaks', priority: '0.8', changefreq: 'weekly' },
  { path: '/hub/personal-assistant/review', priority: '0.75', changefreq: 'weekly' },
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
  ...TOOLS_PAGES,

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
  { path: '/features/private-poker-clubs', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-reels-social-feed', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/preflop-charts-matrix', priority: '0.9', changefreq: 'weekly' },
  { path: '/features/poker-equity-calculators', priority: '0.9', changefreq: 'weekly' },

  { path: '/hub/events-calendar', priority: '0.8', changefreq: 'daily' },
  { path: '/freerolls', priority: '0.9', changefreq: 'daily' },
  { path: '/daily-tournaments', priority: '0.9', changefreq: 'daily' },
  { path: '/daily-tournaments/under-100', priority: '0.85', changefreq: 'daily' },
  { path: '/daily-tournaments/tonight', priority: '0.85', changefreq: 'daily' },
  { path: '/daily-tournaments/plo', priority: '0.85', changefreq: 'daily' },
  { path: '/daily-tournaments/guaranteed', priority: '0.85', changefreq: 'daily' },
  { path: '/daily-tournaments/seniors', priority: '0.85', changefreq: 'daily' },
  { path: '/club-commander', priority: '0.95', changefreq: 'weekly' },
  { path: '/club-commander/waitlist-software', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/tournament-director-clock', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/poker-room-displays', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/comps-and-promotions', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-bravo-poker-live', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/vs-pokeratlas-tablecaptain', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/embeds', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/pricing', priority: '0.9', changefreq: 'weekly' },
  { path: '/hub/poker-near-me/claim-venue', priority: '0.7', changefreq: 'weekly' },
  { path: '/club-commander/charity-and-social-clubs', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/migrate-from-bravo-poker-live', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/migrate-from-pokeratlas-tablecaptain', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/dealer-management-software', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/home-game-and-league-software', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/room-audit', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/blind-structures', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/payout-structures', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/2027-cardroom-benchmark', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/international', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/demo', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/templates', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/badges', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/compare', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/startup-cost-calculator', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/poker-room-roi-calculator', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/hardware-guide', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/qr-posters', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/api-docs', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/best-poker-room-management-software', priority: '0.9', changefreq: 'weekly' },
  { path: '/club-commander/vs-lynx-poker', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-the-tournament-director', priority: '0.85', changefreq: 'weekly' },
  { path: '/compare/best-poker-home-game-apps', priority: '0.9', changefreq: 'weekly' },
  { path: '/compare/smarter-poker-vs-chips-of-fury', priority: '0.85', changefreq: 'weekly' },
  { path: '/compare/smarter-poker-vs-pokerrrr-2', priority: '0.85', changefreq: 'weekly' },
  { path: '/compare/best-free-gto-poker-trainers-2027', priority: '0.9', changefreq: 'weekly' },
  { path: '/compare/smarter-poker-vs-live-poker-theory', priority: '0.85', changefreq: 'weekly' },
  { path: '/compare/smarter-poker-vs-pokerstars-learn', priority: '0.85', changefreq: 'weekly' },
  { path: '/compare/best-poker-trivia-and-quiz-apps', priority: '0.9', changefreq: 'weekly' },
  { path: '/compare/best-free-poker-bankroll-tracker-apps', priority: '0.9', changefreq: 'weekly' },
  { path: '/compare/best-poker-dealer-toke-tracker-apps', priority: '0.9', changefreq: 'weekly' },
  { path: '/compare/best-ai-poker-coaches-2027', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-to-run-a-poker-home-game-league', priority: '0.9', changefreq: 'weekly' },
  { path: '/guides/how-much-bankroll-for-1-2', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-track-poker-results', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/best-poker-training-games', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-practice-poker-decisions', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-find-leaks-in-your-game', priority: '0.85', changefreq: 'weekly' },
  { path: '/guides/how-to-review-poker-hands', priority: '0.85', changefreq: 'weekly' },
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
  { path: '/compare/smarter-poker-vs-meetup', priority: '0.88', changefreq: 'weekly' },
  { path: '/compare/club-commander-vs-pokeratlas', priority: '0.9', changefreq: 'weekly' },
  { path: '/templates/charity-poker-blind-structure', priority: '0.88', changefreq: 'weekly' },
  { path: '/club-commander/global/toronto', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/global/montreal', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/global/calgary', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/global/vancouver', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/global/london', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/global/manchester', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/global/dublin', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/global/sydney', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport', priority: '0.85', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/las', priority: '0.85', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/lax', priority: '0.85', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/dfw', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/aus', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/iah', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/mia', priority: '0.85', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/fll', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/tpa', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/phx', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/ord', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/dtw', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/near-airport/phl', priority: '0.8', changefreq: 'weekly' },
  { path: '/poker-rooms/24-hour', priority: '0.85', changefreq: 'weekly' },
  { path: '/poker-rooms/texas-time-rake-clubs', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/states/texas', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/states/florida', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/states/california', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/states/nevada', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/states/michigan', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/illinois', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/pennsylvania', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/new-jersey', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/ohio', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/oklahoma', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/arizona', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/washington', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/states/oregon', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/las-vegas', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/cities/austin', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/cities/houston', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/cities/los-angeles', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/cities/miami', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/cities/tampa', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/dallas', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/san-antonio', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/detroit', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/atlantic-city', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/phoenix', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/san-diego', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/bay-area', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/orlando', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/jacksonville', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/chicago', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/philadelphia', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/pittsburgh', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/columbus', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/cleveland', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/cincinnati', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/oklahoma-city', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/tulsa', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/seattle', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/cities/portland', priority: '0.8', changefreq: 'weekly' },
  { path: '/es/club-commander', priority: '0.85', changefreq: 'weekly' },
  { path: '/pt/club-commander', priority: '0.85', changefreq: 'weekly' },
  { path: '/hub/daily-tournaments', priority: '0.7', changefreq: 'daily' },
  { path: '/hub/tournaments/this-weekend', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/poker-tours', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/poker-series', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/social-media', priority: '0.7', changefreq: 'daily' },
  { path: '/hub/leaderboards', priority: '0.7', changefreq: 'daily' },
  { path: '/hub/commander', priority: '0.9', changefreq: 'daily' },
  { path: '/hub/commander/venues', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/commander/tournaments', priority: '0.8', changefreq: 'daily' },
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
  { path: '/hub/trivia/survival-game', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/time-attack', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/mixed', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/cash', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/gto', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/icm', priority: '0.7', changefreq: 'weekly' },
  { path: '/hub/trivia/mtt', priority: '0.7', changefreq: 'weekly' },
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

  // Hub — Training sub-pages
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
  ...SPANISH_PAIRS.map((pair) => ({ path: pair.es, priority: '0.8', changefreq: 'monthly' })),
  { path: '/es/herramientas-poker', priority: '0.88', changefreq: 'weekly' },
  { path: '/pt/ferramentas-poker', priority: '0.88', changefreq: 'weekly' },
  ...TRAINING_LIBRARY.filter(game => reviewedGameId(game.id) && isFixedFlopGame(game.id)).map((game) => ({
    path: `/hub/training/drills/${game.id}`,
    priority: '0.78',
    changefreq: 'monthly',
  })),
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

  // Hub — Social Pages
  { path: '/hub/social-pages', priority: '0.5', changefreq: 'weekly' },

  // Hub — Home Games
  { path: '/hub/home-games/in', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/home-games/near-me', priority: '0.8', changefreq: 'daily' },
  { path: '/hub/home-games/host-guide', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/home-game-partners', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/home-game-templates', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/bar-poker-league-software', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/charity-poker-tournament-software', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/home-game-qr-poster', priority: '0.8', changefreq: 'weekly' },
  { path: '/club-commander/migrate-home-game-to-club-commander', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-blind-valet', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-pokernow', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-blinds-are-up', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-pokerrrr-2', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-pokerbros', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-clubgg', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/corporate-and-office-poker-nights', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/vs-pppoker', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/college-and-fraternity-poker-nights', priority: '0.85', changefreq: 'weekly' },
  { path: '/club-commander/bachelor-party-and-private-event-poker', priority: '0.85', changefreq: 'weekly' },
  { path: '/es/juegos-poker-caseros', priority: '0.75', changefreq: 'weekly' },
  { path: '/pt/jogos-poker-caseiros', priority: '0.75', changefreq: 'weekly' },
];

export const GLOSSARY_PAGES = [
  { path: '/glossary', priority: '0.8', changefreq: 'monthly' },
  ...GLOSSARY_TERMS.map((t) => ({ path: glossaryTermPath(t.slug), priority: '0.6', changefreq: 'monthly' })),
];

export const COMPARE_PAGES = [
  ...compareRoutes().map((path) => ({
    path,
    priority: '0.7',
    changefreq: 'monthly',
    lastmod: COMPARE_AS_OF,
  })),
  { path: '/compare/decision-matrix', priority: '0.85', changefreq: 'monthly', lastmod: COMPARE_AS_OF },
  { path: '/compare/free-poker-academy-vs-paid-poker-courses', priority: '0.9', changefreq: 'weekly', lastmod: '2026-12-07' },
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
  { path: '/compare/smarter-poker-vs-meetup', priority: '0.88', changefreq: 'weekly', lastmod: COMPARE_AS_OF },
  { path: '/compare/club-commander-vs-pokeratlas', priority: '0.9', changefreq: 'weekly', lastmod: COMPARE_AS_OF },
];

export const AUTHORITY_PAGES = [
  ...LEARN_PAGES,
  ...RESEARCH_PAGES,
  ...RULES_PAGES,
  ...GAMES_PAGES,
  ...MARKET_GUIDE_PAGES,
  ...INTERNATIONAL_POKER_PAGES,
  ...SERIES_GUIDE_PAGES,
  ...AUTHORS_PAGES,
  ...COMPARE_PAGES,
  { path: '/facts', priority: '0.85', changefreq: 'monthly' },
];

export function getReleaseGatedPages() {
  return [
    ...(isTriviaPvpReleased(process.env)
      ? [{ path: '/hub/trivia/pvp', priority: '0.7', changefreq: 'weekly' }]
      : []),
    ...(areTriviaTournamentsReleased(process.env)
      ? [{ path: '/hub/trivia/tournaments', priority: '0.7', changefreq: 'daily' }]
      : []),
  ];
}

export function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function sitemapLastmodLine(lastmod) {
  if (!lastmod) return '';
  const time = new Date(lastmod).getTime();
  if (!Number.isFinite(time) || time <= 0) return '';
  return `    <lastmod>${escapeXml(new Date(time).toISOString())}</lastmod>\n`;
}

export function generateSitemapXml(urls) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
        xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
        http://www.sitemaps.org/schemas/sitemap/0.9/sitemap.xsd">
${urls
  .map(
    (url) => {
      const loc = url.loc ? url.loc : (url.path ? (url.path.startsWith('http') ? url.path : `${SITE_URL}${url.path}`) : '');
      const escapedLoc = escapeXml(loc);
      const lastmodLine = sitemapLastmodLine(url.lastmod);
      const changefreq = escapeXml(url.changefreq || 'monthly');
      const priority = escapeXml(url.priority || '0.5');
      return `  <url>
    <loc>${escapedLoc}</loc>
${lastmodLine}    <changefreq>${changefreq}</changefreq>
    <priority>${priority}</priority>
  </url>`;
    }
  )
  .join('\n')}
</urlset>`;
}

export function generateSitemapIndexXml(sitemaps) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
              xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
              xsi:schemaLocation="http://www.sitemaps.org/schemas/sitemap/0.9
              http://www.sitemaps.org/schemas/sitemap/0.9/siteindex.xsd">
${sitemaps
  .map(
    (s) => `  <sitemap>
    <loc>${escapeXml(s.loc.startsWith('http') ? s.loc : `${SITE_URL}${s.loc}`)}</loc>
${sitemapLastmodLine(s.lastmod)}  </sitemap>`
  )
  .join('\n')}
</sitemapindex>`;
}

export function buildStaticCoreUrls(today = new Date().toISOString().slice(0, 10)) {
  const listed = new Set(STATIC_PAGES.map((page) => page.path));
  const catalogHubPages = publicHubSitemapEntries().filter((page) => !listed.has(page.path));
  return [...STATIC_PAGES, ...catalogHubPages];
}

export async function buildWireEditionUrls(wireCampaignRows) {
  let rows = Array.isArray(wireCampaignRows) ? wireCampaignRows : null;
  if (!rows) {
    const sb = (wireCampaignRows && typeof wireCampaignRows.from === 'function')
      ? wireCampaignRows
      : null;
    if (sb) {
      const { data, error } = await sb
        .from('newsletter_campaigns')
        .select('id, subject, status, completed_at, created_at, article_ids')
        .in('status', ['sent', 'partial'])
        .order('created_at', { ascending: true })
        .limit(200);
      if (!error && Array.isArray(data)) rows = data;
    } else {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = serviceRoleKeyOrNull('src/lib/seo/sitemapBuilders');
      if (url && key) {
        try {
          const client = getSitemapNewsServerClient(url, key);
          const { data, error } = await client
            .from('newsletter_campaigns')
            .select('id, subject, status, completed_at, created_at, article_ids')
            .in('status', ['sent', 'partial'])
            .order('created_at', { ascending: true })
            .limit(200);
          if (!error && Array.isArray(data)) rows = data;
        } catch {
          // Non-fatal
        }
      }
    }
  }

  const list = Array.isArray(rows) ? rows : [];
  const used = new Set();
  return list.filter(isWeeklyWireDigestCampaign).map((row, idx) => {
    const match = String(row.subject || '').match(/wire\s*#(\d+)/i);
    const fromSubject = match ? parseInt(match[1], 10) : null;
    let num = Number.isFinite(fromSubject) && fromSubject > 0 && !used.has(fromSubject) ? fromSubject : idx + 1;
    while (used.has(num)) num += 1;
    used.add(num);
    const day = String(row.completed_at || row.created_at || '').slice(0, 10);
    const entry = { path: `/hub/wire/${num}`, priority: '0.7', changefreq: 'monthly' };
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) entry.lastmod = day;
    return entry;
  });
}

/**
 * What a sitemap reads of each published issue: the row, plus the two parts of
 * its manifest that name its stories (the contents and the frozen story slugs),
 * never the whole 160 KB manifest.
 */
export const MAGAZINE_SITEMAP_ISSUE_COLUMNS =
  'slug, issue_period, issue_number, status, published_at, updated_at, page_count, toc:manifest_json->toc, story_slugs:manifest_json->meta->storySlugs';

export async function buildMagazineIssueUrls(issueRows) {
  let rows = Array.isArray(issueRows) ? issueRows : null;
  if (!rows) {
    const sb = issueRows && typeof issueRows.from === 'function' ? issueRows : null;
    if (sb) {
      try {
        const { data, error } = await sb
          .from('magazine_issues')
          .select(MAGAZINE_SITEMAP_ISSUE_COLUMNS)
          .eq('status', 'published')
          .order('issue_number', { ascending: false })
          .limit(120);
        if (!error && Array.isArray(data)) rows = data;
      } catch {
        rows = [];
      }
    }
  }

  const list = Array.isArray(rows) ? rows : [];
  const seenSlugs = new Set();
  const out = [];

  for (const row of list) {
    if (!row || (row.status && String(row.status).toLowerCase() !== 'published')) continue;
    const rawSlug = String(row.slug || row.issue_period || row.issue_number || '').trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(rawSlug) || seenSlugs.has(rawSlug)) continue;
    seenSlugs.add(rawSlug);

    const entry = {
      path: `/hub/magazine/${rawSlug}`,
      priority: '0.8',
      changefreq: 'monthly',
    };
    const evidence = row.published_at || row.updated_at || '';
    const day = String(evidence).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      entry.lastmod = day;
    }
    out.push(entry);
    // Every story of a published issue has its own address (magazineStoryPages.mjs).
    out.push(...buildMagazineStorySitemapEntries([{ ...row, slug: rawSlug, status: 'published' }]));
  }

  return out;
}

/**
 * Pure JS SHA-256 Hex Digest For Deterministic ETag Computation.
 * Avoids Node:Crypto Imports In Client-Reachable Webpack Compilation Bundles.
 */
function sitemapSha256Hex(asciiStr) {
  function rightRotate(value, amount) {
    return (value >>> amount) | (value << (32 - amount));
  }
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let i, j;
  let result = '';
  const words = [];
  const asciiBitLength = asciiStr.length * 8;
  const hash = [];
  const k = [];
  let primeCounter = 0;
  const isComposite = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }
  let str = asciiStr + '\x80';
  while ((str.length % 64) - 56) str += '\x00';
  for (i = 0; i < str.length; i++) {
    words[i >> 2] |= str.charCodeAt(i) << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;
  for (j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = [...hash];
    for (i = 0; i < 64; i++) {
      const w15 = w[i - 15], w2 = w[i - 2];
      const a = hash[0], e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));
      hash.pop();
      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
    }
    for (i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }
  for (i = 0; i < 8; i++) {
    for (j = 3; j >= 0; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

/**
 * Compute A Deterministic Quoted Weak/Strong SHA-256 ETag For XML Sitemap Content.
 */
export function computeSitemapEtag(xml) {
  const hash = sitemapSha256Hex(String(xml || '')).slice(0, 32);
  return `"${hash}"`;
}

/**
 * Extract the newest valid <lastmod> timestamp from an XML document (or fall back
 * to a provided date) and format as an RFC 7231 HTTP-date for Last-Modified.
 */
export function extractLatestLastmodHttpDate(xml, fallbackIso = COMPARE_AS_OF) {
  let maxTime = 0;
  for (const m of String(xml || '').matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
    const t = new Date(m[1].trim()).getTime();
    if (Number.isFinite(t) && t > maxTime) maxTime = t;
  }
  if (maxTime <= 0 && fallbackIso) {
    const fb = new Date(fallbackIso).getTime();
    if (Number.isFinite(fb) && fb > 0) maxTime = fb;
  }
  return maxTime > 0 ? new Date(maxTime).toUTCString() : null;
}

/**
 * Send an XML sitemap response with ETag, Last-Modified, and HTTP 304 Not Modified
 * conditional request handling (If-None-Match / If-Modified-Since) while preserving
 * res.setHeader('Content-Type', 'text/xml') and Cache-Control.
 */
export const DEFAULT_SITEMAP_CACHE_CONTROL = 'public, max-age=300, s-maxage=1800, stale-while-revalidate=86400';

export function sendSitemapXmlResponse(req, res, xml, { cacheControl = DEFAULT_SITEMAP_CACHE_CONTROL, lastModified = null } = {}) {
  const etag = computeSitemapEtag(xml);
  const httpLastMod = lastModified || extractLatestLastmodHttpDate(xml);

  res.setHeader('Content-Type', 'text/xml');
  res.setHeader('Cache-Control', cacheControl);
  res.setHeader('ETag', etag);
  if (httpLastMod) {
    res.setHeader('Last-Modified', httpLastMod);
  }

  const ifNoneMatch = req?.headers?.['if-none-match'];
  if (ifNoneMatch) {
    const candidates = String(ifNoneMatch).split(',').map((s) => s.trim().replace(/^W\//, ''));
    if (candidates.includes(etag) || candidates.includes('*')) {
      res.statusCode = 304;
      res.end();
      return true;
    }
  } else if (httpLastMod && req?.headers?.['if-modified-since']) {
    const imsTime = new Date(req.headers['if-modified-since']).getTime();
    const lmTime = new Date(httpLastMod).getTime();
    if (Number.isFinite(imsTime) && Number.isFinite(lmTime) && lmTime <= imsTime) {
      res.statusCode = 304;
      res.end();
      return true;
    }
  }

  res.write(xml);
  res.end();
  return false;
}

export async function fetchAllSitemapRows({ supabase, table, select, orderBy, applyFilters }) {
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

export async function buildHomeGameUrls() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('src/lib/seo/sitemapBuilders');
  if (!url || !key) return [];

  try {
    const supabase = getSitemapNewsServerClient(url, key);
    const { data, error } = await supabase
      .from('social_pages')
      .select('slug, page_type, location_state, location_city, linked_entity_id, is_public, home_listing:metadata->home_listing')
      .or('page_type.eq.home_game,linked_entity_type.eq.home_group')
      .eq('is_public', true)
      .not('slug', 'is', null);

    if (error || !Array.isArray(data)) return [];

    const { US_STATES_BY_CODE, cityTitleToSlug, isGroupPubliclyVisible } =
      await import('../home-games/locationUtils.js');
    const { homeListingHidden } = await import('../home-games/publicVenueProjection.mjs');
    const unpausedRows = data.filter((r) => !homeListingHidden(r));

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
    const visibleRows = unpausedRows.filter(
      (r) => r.linked_entity_id && visibleGroupIds.has(String(r.linked_entity_id))
    );
    // Towns with a league night, a lodge game or a senior table have a page too.
    const { publicGameLeagues, publicGameTowns } = await import('../home-games/geoDirectoryServer.mjs');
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

      const stateSlug = code.toLowerCase();
      if (!seenStates.has(stateSlug)) {
        seenStates.add(stateSlug);
        urls.push({
          path: `/hub/home-games/in/${stateSlug}`,
          priority: '0.7',
          changefreq: 'daily',
        });
      }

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

const SITEMAP_GROWTH_STREAM_LIMIT = 250;
const SITEMAP_GROWTH_TIMEOUT_MS = 2500;

function withSitemapTimeout(promise, fallbackValue = [], timeoutMs = SITEMAP_GROWTH_TIMEOUT_MS) {
  let timer = null;
  return Promise.race([
    Promise.resolve(promise).catch(() => fallbackValue),
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(fallbackValue), timeoutMs);
    }),
  ]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

const SITEMAP_SYNTHETIC_GROWTH_RE =
  /(?:^|[-_\s:])(?:e2e|postdeploy|synthetic|crest[-_]?cert|playwright|cypress|audit[-_]?probe|qa[\s_-]?(?:walkthrough|table|test)|smoke[\s_-]?test)(?:$|[-_\s:0-9])/i;

export function isSyntheticSitemapGrowthRow(...values) {
  for (const val of values) {
    if (val == null) continue;
    const s = String(val).trim();
    if (!s) continue;
    if (
      /audit\.smarter\.poker/i.test(s) ||
      /^(?:[A-Z]{2,4}-)?E2E/i.test(s) ||
      SITEMAP_SYNTHETIC_GROWTH_RE.test(s)
    ) {
      return true;
    }
  }
  return false;
}

export function isSyntheticSitemapCharitySlug(rawSlug) {
  const slug = String(rawSlug || '').trim().toLowerCase();
  if (!slug) return true;
  return (
    /^e2e(?:[-_0-9]|$)/i.test(slug) ||
    /(?:^|[-_])e2e(?:[-_]|$)/i.test(slug) ||
    isSyntheticSitemapGrowthRow(slug)
  );
}

export function isSyntheticSitemapLeagueCode(rawCode) {
  const code = String(rawCode || '').trim().toUpperCase();
  if (!code) return true;
  return (
    /^E2E/i.test(code) ||
    /(?:^|[-_])E2E/i.test(code) ||
    isSyntheticSitemapGrowthRow(code)
  );
}

export async function buildPublicCharityEventUrls(supabaseOrRows = null) {
  let rows = Array.isArray(supabaseOrRows) ? supabaseOrRows : null;
  if (!rows) {
    const sb = supabaseOrRows && typeof supabaseOrRows.from === 'function' ? supabaseOrRows : null;
    try {
      let client = sb;
      if (!client) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = serviceRoleKeyOrNull('src/lib/seo/sitemapBuilders');
        if (!url || !key) return [];
        client = getSitemapNewsServerClient(url, key);
      }
      const res = await withSitemapTimeout(
        onlyShownCharityListings(
          client
            .from('growth_charity_events')
            .select('slug, table_code, organization_name, event_title, is_public, listing_origin, updated_at')
        )
          .not('slug', 'is', null)
          .order('updated_at', { ascending: false })
          .limit(SITEMAP_GROWTH_STREAM_LIMIT),
        { data: [], error: null }
      );
      if (!res?.error && Array.isArray(res?.data)) {
        rows = res.data;
      } else {
        rows = [];
      }
    } catch {
      rows = [];
    }
  }

  const seen = new Set();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || row.is_public === false || isHeadlineListing(row)) continue;
    const slug = String(row.slug || '').trim().toLowerCase();
    if (
      !/^[a-z0-9][a-z0-9-]{1,80}$/.test(slug) ||
      isSyntheticSitemapCharitySlug(slug) ||
      isSyntheticSitemapGrowthRow(row.slug, row.table_code, row.organization_name, row.event_title) ||
      seen.has(slug)
    ) {
      continue;
    }
    seen.add(slug);
    const entry = {
      path: `/charity/${slug}`,
      loc: `${SITE_URL}/charity/${slug}`,
      priority: '0.75',
      changefreq: 'weekly',
    };
    const evidence = row.updated_at || row.created_at || '';
    const day = String(evidence).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      entry.lastmod = day;
    }
    out.push(entry);
    if (out.length >= SITEMAP_GROWTH_STREAM_LIMIT) break;
  }
  return out;
}

export async function buildPublicLeagueStandingsUrls(supabaseOrRows = null) {
  let rows = Array.isArray(supabaseOrRows) ? supabaseOrRows : null;
  if (!rows) {
    const sb = supabaseOrRows && typeof supabaseOrRows.from === 'function' ? supabaseOrRows : null;
    try {
      let client = sb;
      if (!client) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = serviceRoleKeyOrNull('src/lib/seo/sitemapBuilders');
        if (!url || !key) return [];
        client = getSitemapNewsServerClient(url, key);
      }
      const queryBuilder = client
        .from('growth_live_clocks')
        .select(
          'table_code, is_public_league, vertical, event_title, cobrand_vendor_name, circuit_code, payout_structure, last_recap_at, updated_at'
        );
      const filteredQuery =
        typeof queryBuilder.or === 'function'
          ? queryBuilder.or('is_public_league.eq.true,and(vertical.eq.bar_leagues,is_public_league.not.is.false)')
          : queryBuilder.eq('is_public_league', true);
      const res = await withSitemapTimeout(
        filteredQuery
          .order('updated_at', { ascending: false })
          .limit(SITEMAP_GROWTH_STREAM_LIMIT),
        { data: [], error: null }
      );
      if (!res?.error && Array.isArray(res?.data)) {
        rows = res.data;
      } else {
        rows = [];
      }
    } catch {
      rows = [];
    }
  }

  const seen = new Set();
  const out = [];
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row) continue;
    const rawMeta = Array.isArray(row.payout_structure)
      ? row.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
      : null;
    const meta = rawMeta && typeof rawMeta === 'object' ? rawMeta : {};
    if (meta.is_public_league === false || meta.isPublicLeague === false) continue;

    const code = String(row.table_code || row.code || '').trim().toUpperCase();
    const isBarLeagueDefaultPublic =
      (String(row.vertical || '').trim().toLowerCase() === 'bar_leagues' || code.startsWith('BL-')) &&
      row.is_public_league !== false;
    const isOptedInPublic =
      row.is_public_league === true ||
      meta.is_public_league === true ||
      isBarLeagueDefaultPublic;
    // Also preserve backward compatibility when unit tests pass synthetic `{ table_code }` rows without `vertical` or `is_public_league: false`
    const hasExplicitVisibilityField =
      'is_public_league' in row || 'vertical' in row || 'is_public_league' in meta;
    if (hasExplicitVisibilityField ? !isOptedInPublic : row.is_public_league === false) continue;

    if (
      !/^[A-Z0-9][A-Z0-9-]{2,23}$/.test(code) ||
      isSyntheticSitemapLeagueCode(code) ||
      isSyntheticSitemapGrowthRow(
        code,
        row.event_title,
        row.cobrand_vendor_name,
        row.circuit_code,
        meta.circuit_code,
        meta.league_city
      ) ||
      seen.has(code)
    ) {
      continue;
    }
    seen.add(code);
    const entry = {
      path: `/league/${code}`,
      loc: `${SITE_URL}/league/${code}`,
      priority: '0.78',
      changefreq: 'weekly',
    };
    const evidence = row.updated_at || row.created_at || '';
    const day = String(evidence).slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) {
      entry.lastmod = day;
    }
    out.push(entry);

    if (row.last_recap_at != null && String(row.last_recap_at).trim() !== '') {
      const recapEntry = {
        path: `/recap/${code}`,
        loc: `${SITE_URL}/recap/${code}`,
        priority: '0.74',
        changefreq: 'weekly',
      };
      const recapDay = String(row.last_recap_at || evidence).slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(recapDay)) {
        recapEntry.lastmod = recapDay;
      }
      out.push(recapEntry);
    }

    if (seen.size >= SITEMAP_GROWTH_STREAM_LIMIT) break;
  }
  return out;
}

export async function buildPokerVenueUrls() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('src/lib/seo/sitemapBuilders');
  try {
    const [
      { buildSnapshotVenueDirectory, fetchVenueDirectoryResilient },
      { buildPokerVenueSitemapUrls },
      snapshotModule,
    ] = await Promise.all([
      import('../poker-near-me/venueDirectoryServer.js'),
      import('../poker-near-me/sitemapRoutes.js'),
      import('../../../data/poker-venue-directory-snapshot.json', { with: { type: 'json' } }),
    ]);
    const snapshotData = snapshotModule.default || snapshotModule;
    const fallbackVenues = snapshotData.venues || [];
    const fallbackMetadata = snapshotData.metadata || {};
    const params = { limit: 1000 };
    const directory = url && key
      ? await fetchVenueDirectoryResilient({
          supabase: getSitemapNewsServerClient(url, key),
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

export async function buildPokerEventDetailUrls() {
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
  bundledSeries.forEach((series, index) => {
    if (!series?.is_suppressed) addSeries(index + 1);
  });

  const claimedTourNames = new Set();
  const tourNameKey = (name) => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ');
  for (const [registryCode, tour] of Object.entries(tourSourceRegistry?.tours || {})) {
    if (tour?.is_active === false) continue;
    const key = tourNameKey(tour?.tour_name);
    if (key) claimedTourNames.add(key);
    addTour(tour?.tour_code || registryCode);
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = serviceRoleKeyOrNull('src/lib/seo/sitemapBuilders');
  if (!url || !key) return Array.from(urls.values());

  try {
    const supabase = getSitemapNewsServerClient(url, key);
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
        select: 'tour_code, tour_name',
        orderBy: 'tour_code',
        applyFilters: (query) => query.eq('is_active', true),
      }),
      buildPublicCharityEventUrls(supabase),
      buildPublicLeagueStandingsUrls(supabase),
    ]);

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
          const pointsAt = tournamentSeriesIdFromPointerUid(uid);
          if (pointsAt !== null && offeredSeriesIds.has(String(pointsAt))) return;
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
        if (key && claimedTourNames.has(key)) return;
        if (key) claimedTourNames.add(key);
        addTour(row.tour_code);
      });
    } else {
      console.warn('[sitemap] tour detail URLs unavailable:', results[2].reason?.message);
    }
    if (results[3]?.status === 'fulfilled' && Array.isArray(results[3].value)) {
      results[3].value.forEach((entry) => {
        if (entry && entry.path) {
          urls.set(entry.path, entry);
        }
      });
    }
    if (results[4]?.status === 'fulfilled' && Array.isArray(results[4].value)) {
      results[4].value.forEach((entry) => {
        if (entry && entry.path) {
          urls.set(entry.path, entry);
        }
      });
    }
  } catch (err) {
    console.warn('[sitemap] event detail URL build failed:', err.message);
    return Array.from(urls.values());
  }

  return Array.from(urls.values());
}

/**
 * Return the newest valid ISO date string across real content evidence timestamps
 * (never fabricates wall-clock generation time).
 */
export function latestEvidenceDate(dates = []) {
  let maxTime = 0;
  for (const d of dates) {
    if (!d) continue;
    const t = new Date(d).getTime();
    if (Number.isFinite(t) && t > maxTime) maxTime = t;
  }
  return maxTime > 0 ? new Date(maxTime).toISOString() : undefined;
}

export const AUTHORITY_EVIDENCE_LASTMOD = latestEvidenceDate([
  COMPARE_AS_OF,
  RULES_AS_OF,
  GAMES_AS_OF,
  MARKET_GUIDES_AS_OF,
  STATES_AS_OF,
  SERIES_GUIDES_AS_OF,
  MATCHUPS_AS_OF,
  POSITIONS_AS_OF,
  STAKES_AS_OF,
  FAMOUS_HANDS_AS_OF,
  ROADMAPS_AS_OF,
  PLAYER_TYPES_AS_OF,
  BOARD_TEXTURES_AS_OF,
  INTERNATIONAL_GUIDES_AS_OF,
  FORMULAS_AS_OF,
  TOURNAMENT_STAGES_AS_OF,
  LEAKS_AS_OF,
  HUD_STATS_AS_OF,
  AUTHORS_AS_OF,
  CORRIDORS_AS_OF,
  BY_GAME_AS_OF,
]);

export const LEARN_EVIDENCE_LASTMOD = latestEvidenceDate([
  MATCHUPS_AS_OF,
  POSITIONS_AS_OF,
  STAKES_AS_OF,
  FAMOUS_HANDS_AS_OF,
  ROADMAPS_AS_OF,
  PLAYER_TYPES_AS_OF,
  BOARD_TEXTURES_AS_OF,
  FORMULAS_AS_OF,
  TOURNAMENT_STAGES_AS_OF,
  LEAKS_AS_OF,
  HUD_STATS_AS_OF,
]);

/**
 * Fetch published poker_news articles for /sitemap-news.xml.
 * Supports passing a pre-fetched row array or Supabase client for deterministic testing.
 */
let _sitemapNewsClient = null;
let _sitemapNewsClientKey = '';

function getSitemapNewsServerClient(url, key) {
  const clientKey = `${url}|${key}`;
  if (!_sitemapNewsClient || _sitemapNewsClientKey !== clientKey) {
    _sitemapNewsClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    _sitemapNewsClientKey = clientKey;
  }
  return _sitemapNewsClient;
}

export async function buildNewsArticleUrls(supabaseOrRows = null, { limit = 1000 } = {}) {
  let rows = Array.isArray(supabaseOrRows) ? supabaseOrRows : null;
  if (!rows) {
    const sb = supabaseOrRows && typeof supabaseOrRows.from === 'function' ? supabaseOrRows : null;
    try {
      let client = sb;
      if (!client) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
        const key = serviceRoleKeyOrNull('src/lib/seo/sitemapBuilders');
        if (!url || !key) return [];
        client = getSitemapNewsServerClient(url, key);
      }
      const fetchRows = async () => {
        const { data, error } = await client
          .from('poker_news')
          .select('id, title, published_at, updated_at')
          .eq('is_published', true)
          .order('published_at', { ascending: false })
          .limit(limit);
        if (error) throw error;
        return Array.isArray(data) ? data : [];
      };
      rows = sb
        ? await fetchRows()
        : await readThroughPokerNewsCache(
            client,
            `sitemap-news:${limit}`,
            POKER_NEWS_ARCHIVE_TTL_MS,
            fetchRows,
            { shouldCache: (list) => Array.isArray(list) && list.length > 0 }
          );
    } catch (err) {
      console.warn('[sitemap-news] poker_news fetch failed:', err.message);
      return [];
    }
  }

  return (Array.isArray(rows) ? rows : [])
    .filter((row) => row && row.id && typeof row.title === 'string' && row.title.trim())
    .map((row) => {
      const id = String(row.id).trim();
      const publishedAt = row.published_at || null;
      const lastmod = row.updated_at || publishedAt || null;
      return {
        path: `/hub/article?id=${encodeURIComponent(id)}`,
        title: row.title.trim(),
        publishedAt,
        ...(lastmod ? { lastmod } : {}),
        priority: '0.75',
        changefreq: 'daily',
      };
    });
}

/**
 * Generate Google News + Articles XML sitemap for /sitemap-news.xml.
 * Emits <news:news> metadata for articles published within the last 48 hours
 * (Google News specification) while indexing the full recent published catalog.
 */
export function generateNewsSitemapXml(entries, { nowMs = Date.now() } = {}) {
  const cutoffMs = nowMs - 48 * 60 * 60 * 1000;
  const list = Array.isArray(entries) ? entries : [];
  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9">
${list
  .map((entry) => {
    const loc = entry.loc
      ? entry.loc
      : (entry.path ? (entry.path.startsWith('http') ? entry.path : `${SITE_URL}${entry.path}`) : '');
    const escapedLoc = escapeXml(loc);
    const lastmodLine = sitemapLastmodLine(entry.lastmod);
    const pubMs = entry.publishedAt ? new Date(entry.publishedAt).getTime() : NaN;
    const includeNewsBlock = Number.isFinite(pubMs) && pubMs >= cutoffMs && entry.title;
    const newsBlock = includeNewsBlock
      ? `    <news:news>
      <news:publication>
        <news:name>Smarter.Poker</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(new Date(pubMs).toISOString())}</news:publication_date>
      <news:title>${escapeXml(entry.title)}</news:title>
    </news:news>\n`
      : '';
    return `  <url>
    <loc>${escapedLoc}</loc>
${lastmodLine}${newsBlock}    <changefreq>${escapeXml(entry.changefreq || 'daily')}</changefreq>
    <priority>${escapeXml(entry.priority || '0.75')}</priority>
  </url>`;
  })
  .join('\n')}
</urlset>`;
}
