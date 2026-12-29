#!/usr/bin/env node
/**
 * On-Demand IndexNow Multi-Engine URL Submission CLI
 *
 * Submits Smarter.Poker priority URLs (and optional live sitemap URLs) to
 * IndexNow, Bing, Yandex, and Naver using the verified 32-hex key in
 * public/ebee30927d6f8e9d19a8deb450a4359e.txt.
 *
 * Usage:
 *   node scripts/seo/ping-indexnow.mjs --dry-run
 *   node scripts/seo/ping-indexnow.mjs --sitemaps
 *   node scripts/seo/ping-indexnow.mjs --url https://smarter.poker/tools/pot-odds-calculator
 */
import {
  buildIndexNowPayload,
  pingIndexNow,
  getIndexNowKey,
  INDEXNOW_ENDPOINTS,
} from '../../src/lib/seo/indexNowPing.mjs';
import { listPublicQuizTopics } from '../../src/lib/trivia/publicQuizTopics.mjs';
import { TRIVIA_TOURNAMENT_RELEASE_ENV } from '../../src/lib/trivia/tournamentReleaseControl.mjs';
import { TRIVIA_PVP_RELEASE_ENV } from '../../src/lib/trivia/pvpReleaseControl.mjs';
import { ALL_COURSES } from '../../src/content/academy/curriculum.js';
import { COMMANDER_PAGES } from '../../src/content/commander/seoCatalog.mjs';

export function buildTriviaIndexNowPaths(env = process.env) {
  const tournamentsEnabled = env?.[TRIVIA_TOURNAMENT_RELEASE_ENV] !== 'false'
    && env?.NEXT_PUBLIC_TRIVIA_TOURNAMENTS_RELEASED !== 'false';
  const pvpEnabled = env?.[TRIVIA_PVP_RELEASE_ENV] !== 'false'
    && env?.NEXT_PUBLIC_TRIVIA_PVP_RELEASED !== 'false';
  return [
    '/hub/trivia',
    ...(tournamentsEnabled ? ['/hub/trivia/tournaments'] : []),
    ...(pvpEnabled ? ['/hub/trivia/pvp'] : []),
    '/hub/trivia/quiz',
    ...listPublicQuizTopics().map((topic) => `/hub/trivia/quiz/${topic.slug}`),
  ];
}

const TRIVIA_INDEXNOW_PATHS = buildTriviaIndexNowPaths(process.env);

const ACADEMY_INDEXNOW_PATHS = Object.freeze([
  '/hub/poker-academy',
  '/hub/poker-academy/lingo',
  '/hub/training/academy/felt-lab',
  '/compare/free-poker-academy-vs-paid-poker-courses',
  ...ALL_COURSES.map((c) => `/hub/training/academy/${c.phaseId}/${c.id}`),
]);

export const WAVE18_DISCOVERY_PATHS = Object.freeze([
  // Wave 18 & Wave 19 Commercial "Best Free [Category]" Hubs & Tool Finder
  '/compare/finder',
  '/compare/best-free-gto-wizard-alternatives',
  '/compare/best-free-plo-trainers-and-calculators',
  '/compare/best-free-pko-bounty-calculators',
  '/compare/best-free-poker-preflop-charts-and-range-trainers',
  '/compare/best-free-online-poker-clubs-with-friends',
  // Wave 19 Multilingual Hubs, Programmatic PLO/Push-Fold & Flagship Drill Landers
  '/es/herramientas-poker',
  '/pt/ferramentas-poker',
  '/tools/plo-matchups/aakk-ds-vs-jt98-ds',
  '/tools/plo-matchups/top-plo4-starting-hands',
  '/tools/push-fold/10bb-btn-push-fold',
  '/tools/push-fold/15bb-sb-vs-bb-push-fold',
  '/hub/training/drills/cash-006',
  '/hub/training/drills/cash-002',
  '/hub/training/drills/cash-021',
  // Phase 17 Commercial "Best Free [Category]" Hubs
  '/compare/best-free-poker-odds-calculators',
  '/compare/best-free-poker-icm-calculators',
  '/compare/best-live-poker-room-finders',
  '/compare/best-free-poker-courses',
  // Key Head-To-Head Switcher & Category Comparisons
  '/compare/smarter-poker-vs-gto-wizard',
  '/compare/best-free-gto-poker-trainers-2027',
  '/compare/smarter-poker-vs-dto-poker',
  '/compare/smarter-poker-vs-gto-plus',
  '/compare/smarter-poker-vs-pokernow',
  '/compare/smarter-poker-vs-plo-mastermind',
  '/compare/smarter-poker-vs-freebetrange',
  '/compare/smarter-poker-vs-icmizer',
  '/compare/smarter-poker-vs-pokeratlas',
  // Flagship Training Surfaces
  '/hub/training',
  '/hub/training/spot-lab',
  '/hub/training/diagnostic',
  '/hub/training/solutions',
  '/hub/training/preflop-charts',
  '/hub/training/icm-calculator',
  '/hub/training/equity-calculator',
  '/hub/training/multi-table',
  '/hub/training/tournament-prep',
  '/hub/training/daily-challenge',
  '/hub/training/pvp-lobby',
  '/hub/training/range-builder',
  '/hub/training/weakness-scanner',
  '/hub/training/gto-vs-exploitative',
  // Core Discovery & Arena Hubs
  '/hub/poker-near-me/lobby',
  '/hub/club-arena',
  // Phases 65-67 AI Search Query Fan-Out Ranked Buyer Guides (Waves 1-3)
  '/club-commander',
  ...COMMANDER_PAGES.map((p) => `/club-commander/${p.slug}`),
  '/club-commander/best-poker-room-management-software',
  '/club-commander/vs-lynx-poker',
  '/club-commander/vs-the-tournament-director',
  '/club-commander/demo',
  '/club-commander/compare',
  '/club-commander/2027-cardroom-benchmark',
  '/club-commander/room-audit',
  '/club-commander/startup-cost-calculator',
  '/club-commander/blind-structures',
  '/club-commander/payout-structures',
  '/club-commander/hardware-guide',
  '/club-commander/templates',
  '/club-commander/qr-posters',
  '/club-commander/badges',
  '/club-commander/api-docs',
  '/club-commander/international',
  '/club-commander/cities/las-vegas',
  '/club-commander/states/texas',
  '/club-commander/states/nevada',
  '/club-commander/states/california',
  '/club-commander/states/florida',
  '/club-commander/global/london',
  '/club-commander/home-game-and-league-software',
  '/hub/home-games',
  '/hub/home-games/in',
  '/hub/home-games/near-me',
  '/hub/home-games/host-guide',
  '/hub/poker-near-me/claim-venue',
  '/features/private-poker-clubs',
  '/club-commander/compare',
  '/club-commander/home-game-partners',
  '/club-commander/home-game-templates',
  '/club-commander/bar-poker-league-software',
  '/club-commander/charity-poker-tournament-software',
  '/club-commander/home-game-qr-poster',
  '/club-commander/migrate-home-game-to-club-commander',
  '/club-commander/vs-blind-valet',
  '/club-commander/vs-pokernow',
  '/club-commander/vs-blinds-are-up',
  '/club-commander/vs-pokerrrr-2',
  '/club-commander/vs-pokerbros',
  '/club-commander/vs-clubgg',
  '/club-commander/corporate-and-office-poker-nights',
  '/club-commander/vs-pppoker',
  '/club-commander/college-and-fraternity-poker-nights',
  '/club-commander/bachelor-party-and-private-event-poker',
  '/es/juegos-poker-caseros',
  '/pt/jogos-poker-caseiros',
  '/features/home-poker-games',
  '/tools/home-game-director',
  '/tools/home-game-kit',
  '/compare/best-poker-home-game-apps',
  '/compare/smarter-poker-vs-chips-of-fury',
  '/compare/smarter-poker-vs-pokerrrr-2',
  '/compare/best-free-gto-poker-trainers-2027',
  '/compare/smarter-poker-vs-live-poker-theory',
  '/compare/smarter-poker-vs-pokerstars-learn',
  '/compare/best-poker-trivia-and-quiz-apps',
  '/compare/best-free-poker-bankroll-tracker-apps',
  '/compare/best-poker-dealer-toke-tracker-apps',
  '/compare/best-ai-poker-coaches-2027',
  '/guides/how-to-run-a-poker-home-game-league',
  '/charity',
  '/start/creator',
]);

export const DEFAULT_PRIORITY_PATHS = Object.freeze([
  '/',
  ...ACADEMY_INDEXNOW_PATHS,
  ...WAVE18_DISCOVERY_PATHS,
  '/features',
  '/learn',
  '/facts',
  '/tools',
  '/tools/pot-odds-calculator',
  '/tools/icm-calculator',
  '/tools/poker-odds-calculator',
  '/tools/preflop-ranges',
  '/tools/odds/aa-vs-kk',
  '/authors',
  '/authors/quantitative-solver-desk',
  '/authors/live-venue-intelligence-team',
  '/authors/tournament-icm-research-group',
  '/authors/ai-mcp-protocol-engineering',
  '/compare',
  '/compare/decision-matrix',
  '/rules/texas-holdem',
  '/games/pot-limit-omaha',
  '/poker-rooms/guides/las-vegas',
  '/poker-series/guides/wsop-las-vegas',
  '/research/us-live-poker-room-rake-and-jackpot-benchmark',
  '/hub/events-calendar',
  '/hub/poker-tours',
  '/hub/poker-series',
  '/hub/daily-tournaments',
  '/hub/news',
  '/hub/video-library',
  '/daily-tournaments/tonight',
  '/poker-series/2027',
  '/compare',
  '/learn',
  '/research',
  ...TRIVIA_INDEXNOW_PATHS,
  '/search',
  '/sitemap',
  '/feed.xml',
]);

export const DEFAULT_SITEMAP_SOURCES = Object.freeze([
  'https://smarter.poker/sitemap-core.xml',
  'https://smarter.poker/sitemap-tools.xml',
  'https://smarter.poker/sitemap-compare.xml',
  'https://smarter.poker/sitemap-authority.xml',
]);

export async function collectIndexNowUrls({
  includeSitemaps = false,
  extraUrls = [],
  fetchImpl = globalThis.fetch,
} = {}) {
  const urls = [...DEFAULT_PRIORITY_PATHS, ...extraUrls];
  if (includeSitemaps) {
    for (const smUrl of DEFAULT_SITEMAP_SOURCES) {
      const res = await fetchImpl(smUrl);
      if (!res.ok) continue;
      const xml = await res.text();
      for (const m of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) {
        if (m[1]) urls.push(m[1].trim());
      }
    }
  }
  return buildIndexNowPayload(urls);
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('ping-indexnow.mjs');

if (isCli) {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  const includeSitemaps = args.includes('--sitemaps');
  const extraUrls = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i] === '--url' && args[i + 1]) {
      extraUrls.push(args[i + 1]);
      i += 1;
    }
  }

  collectIndexNowUrls({ includeSitemaps, extraUrls })
    .then(async (payload) => {
      const key = getIndexNowKey();
      console.log(`IndexNow key=${key} keyLocation=${payload.keyLocation} urls=${payload.urlList.length} endpoints=${INDEXNOW_ENDPOINTS.length} dryRun=${dryRun}`);
      const res = await pingIndexNow(payload.urlList, { dryRun });
      console.log(
        JSON.stringify(
          {
            ok: res.ok,
            dryRun: Boolean(res.dryRun),
            count: res.count,
            submittedCount: res.submittedCount ?? (res.dryRun ? 0 : (res.ok ? res.count : 0)),
            status: res.status,
            results: res.results || [],
          },
          null,
          2,
        ),
      );
      if (!res.ok) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
