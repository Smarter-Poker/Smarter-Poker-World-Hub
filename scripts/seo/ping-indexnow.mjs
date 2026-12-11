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

export const DEFAULT_PRIORITY_PATHS = Object.freeze([
  '/',
  ...ACADEMY_INDEXNOW_PATHS,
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
  ...TRIVIA_INDEXNOW_PATHS,
  '/search',
  '/sitemap',
  '/feed.xml',
]);

export const DEFAULT_SITEMAP_SOURCES = Object.freeze([
  'https://smarter.poker/sitemap-core.xml',
  'https://smarter.poker/sitemap-tools.xml',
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
      console.log(JSON.stringify({ ok: res.ok, dryRun: Boolean(res.dryRun), count: res.count, results: res.results || [] }, null, 2));
      if (!res.ok) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
