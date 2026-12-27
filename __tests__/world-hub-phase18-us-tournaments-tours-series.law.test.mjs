import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  US_STATE_REGISTRY,
  ACTIVE_DAILY_TOURNAMENT_STATE_CODES,
  findUsStateByParam,
  getActiveDailyTournamentStates,
  dailyTournamentsStatePath,
  formatVenueTypeLabel,
} from '../src/lib/seo/usDailyTournamentStates.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 18: daily-tournaments API selects poker_venues.venue_type and eliminates Unknown venueType fallback', () => {
  const src = read('pages/api/poker/daily-tournaments.js');
  assert.match(
    src,
    /\.select\(['"][^'"]*\bvenue_type\b[^'"]*['"]\)/,
    'daily-tournaments.js must select venue_type from poker_venues',
  );
  assert.ok(
    src.includes("venueType: dbInfo.venue_type || venueInfo.type || 'Unknown'"),
    'daily-tournaments.js must prefer dbInfo.venue_type over static JSON fallback',
  );
  assert.ok(
    src.includes('blind_levels: t.blind_levels ?? null'),
    'daily-tournaments.js compact serializer must preserve blind_levels',
  );
  assert.ok(
    src.includes('source_url: t.source_url ?? null'),
    'daily-tournaments.js compact serializer must preserve source_url',
  );
});

test('Phase 18: poker/tours API deduplicates alias tour codes (e.g. RRPT -> ROUGHRIDER) into canonical registry codes', () => {
  const src = read('pages/api/poker/tours.js');
  assert.ok(
    src.includes('const canonicalByCode = new Map();'),
    'pages/api/poker/tours.js must deduplicate alias rows into canonicalByCode',
  );
  assert.ok(
    src.includes('canonicalByCode.set(canonicalCode'),
    'pages/api/poker/tours.js must merge duplicate tour records under canonicalCode',
  );
});

test('Phase 18: US Daily Tournaments state registry covers all 50 states + DC and 38 active nightly states', () => {
  assert.equal(US_STATE_REGISTRY.length, 51, 'US_STATE_REGISTRY must cover all 50 states + DC');
  assert.ok(ACTIVE_DAILY_TOURNAMENT_STATE_CODES.length >= 38, 'Must cover at least 38 active U.S. nightly tournament states');
  assert.equal(findUsStateByParam('NV')?.slug, 'nevada');
  assert.equal(findUsStateByParam('texas')?.code, 'TX');
  assert.equal(dailyTournamentsStatePath('FL'), '/daily-tournaments/florida');
  assert.equal(formatVenueTypeLabel('card_room'), 'Card Room');
  assert.equal(getActiveDailyTournamentStates().length, ACTIVE_DAILY_TOURNAMENT_STATE_CODES.length);
});

test('Phase 18: National & State /daily-tournaments hubs and /api/ai/daily-tournaments are built with required schema and gates', () => {
  const idxSrc = read('pages/daily-tournaments/index.js');
  const stateSrc = read('pages/daily-tournaments/[state].js');
  const aiSrc = read('pages/api/ai/daily-tournaments.js');

  for (const [name, src] of [
    ['pages/daily-tournaments/index.js', idxSrc],
    ['pages/daily-tournaments/[state].js', stateSrc],
  ]) {
    assert.ok(src.includes('<SmarterAccountUnlockGate'), `${name} must render SmarterAccountUnlockGate`);
    assert.ok(
      src.includes('variant="video-drill"') || src.includes('variant="live-venue-intel"'),
      `${name} must use valid variant="video-drill" or variant="live-venue-intel"`,
    );
    assert.ok(src.includes("'@type': 'ItemList'"), `${name} must emit ItemList JSON-LD`);
    assert.ok(src.includes("'@type': 'FAQPage'"), `${name} must emit FAQPage JSON-LD`);
    assert.ok(src.includes("'@type': 'BreadcrumbList'"), `${name} must emit BreadcrumbList JSON-LD`);
    assert.ok(!src.includes('—'), `${name} must not contain raw em dashes`);
  }

  assert.ok(stateSrc.includes("'@type': 'SportsEvent'"), 'state daily tournaments page must emit SportsEvent JSON-LD');
  assert.ok(aiSrc.includes('applyRateLimit(req, res, LIMITS.read)'), '/api/ai/daily-tournaments must be rate-limited');
  assert.ok(aiSrc.includes('searchTerm('), '/api/ai/daily-tournaments must sanitize search input');
});

test('Phase 18: Sitemaps, llms.txt, llms-full.txt, and live SEO canary are wired for /daily-tournaments', () => {
  const smT = read('pages/sitemap-tournaments.xml.js');
  const sm = read('pages/sitemap.xml.js');
  const llms = read('public/llms.txt');
  const llmsFull = read('public/llms-full.txt');
  const canary = read('scripts/seo/verify-live-seo-surface.mjs');

  assert.ok(smT.includes('getActiveDailyTournamentStates'), 'sitemap-tournaments.xml.js must publish all active state daily tournament hubs');
  assert.ok(sm.includes('getActiveDailyTournamentStates'), 'sitemap.xml.js must publish all active state daily tournament hubs');
  assert.ok(llms.includes('https://smarter.poker/daily-tournaments'), 'llms.txt must list /daily-tournaments');
  assert.ok(llms.includes('https://smarter.poker/api/ai/daily-tournaments'), 'llms.txt must list /api/ai/daily-tournaments');
  assert.ok(llmsFull.includes('https://smarter.poker/daily-tournaments'), 'llms-full.txt must list /daily-tournaments');
  assert.ok(canary.includes('phase18-us-daily-tournaments-state-hubs'), 'canary must include check #59');
  assert.ok(canary.includes('phase18-daily-tournaments-venue-type-and-ai-api'), 'canary must include check #60');
});
