import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  PNM_DATE_RANGES,
  PNM_VENUE_TYPES,
  PNM_CARD_CLUB_TYPES,
  PNM_CACHE_TTLS,
  normalizeDistanceUnit,
  milesToKm,
  formatDistance,
} from '../src/lib/poker-near-me/constants.mjs';
import {
  levenshteinDistance,
  resolveNicknameQuery,
  suggestDidYouMean,
  parseSmartDiscoveryQuery,
} from '../src/lib/poker-near-me/smartSearch.mjs';
import {
  estimateTournamentDuration,
  computeOverlayIndicator,
} from '../src/lib/poker-near-me/tournamentValue.mjs';
import { renderVenueCompareMarkdown } from '../src/lib/seo/markdownIngestion.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Phase 5 Law 1: LiveGamesFeed sort bar & VenueOfflineBanner meet >=44px touch target contract', () => {
  const lgf = read('src/components/poker-near-me/LiveGamesFeed.jsx');
  const sortIdx = lgf.indexOf('data-testid="live-games-sort-bar"');
  assert.ok(sortIdx !== -1, 'LiveGamesFeed must render live-games-sort-bar');
  const sortBlock = lgf.slice(sortIdx, sortIdx + 1200);
  assert.match(sortBlock, /minHeight:\s*44\b/, 'LiveGamesFeed sort buttons must use minHeight: 44');
  assert.doesNotMatch(sortBlock, /minHeight:\s*36\b/, 'LiveGamesFeed sort buttons must never regress to 36px');

  const banner = read('src/components/poker-near-me/VenueOfflineBanner.jsx');
  assert.doesNotMatch(banner, /minHeight:\s*['"]36px['"]/, 'VenueOfflineBanner controls must meet >=44px');
  assert.match(banner, /data-testid="save-state-offline-btn"/, 'VenueOfflineBanner must support 1-tap Save State Offline');
});

test('Phase 5 Law 2: Canonical PNM constants & Mi/Km distance unit conversion work deterministically', () => {
  assert.ok(PNM_DATE_RANGES.includes('30days') && PNM_DATE_RANGES.includes('today'));
  assert.equal(PNM_VENUE_TYPES.CARD_ROOM, 'card_room');
  assert.ok(PNM_CARD_CLUB_TYPES.includes('card_room') && PNM_CARD_CLUB_TYPES.includes('poker_club'));
  assert.ok(PNM_CACHE_TTLS.OFFLINE_STATE_PACK_MS >= 24 * 60 * 60 * 1000);
  assert.equal(normalizeDistanceUnit('KM'), 'km');
  assert.equal(normalizeDistanceUnit('unknown'), 'mi');
  assert.ok(Math.abs(milesToKm(10) - 16.09344) < 0.001);
  assert.equal(formatDistance(5.2, 'mi'), '5.2 mi');
  assert.equal(formatDistance(5.2, 'km'), '8.4 km');
  assert.match(formatDistance(0.1, 'mi'), /ft$/);
  assert.match(formatDistance(0.3, 'km'), /m$/);

  const hmBar = read('src/components/poker-near-me/HomeMarketBar.jsx');
  assert.match(hmBar, /aria-label="Distance Unit"/, 'HomeMarketBar must expose Mi/Km Distance Unit toggle');
  assert.match(hmBar, /min-height:\s*44px/, 'HomeMarketBar unit toggle buttons must be >=44px');
});

test('Phase 5 Law 3: Fuzzy typo search, regional landmarks, Did You Mean, / shortcut & aria-live work', () => {
  assert.equal(levenshteinDistance('belagio', 'bellagio'), 1);
  const typo = resolveNicknameQuery('belagio');
  assert.equal(typo.resolved, 'Bellagio');
  assert.equal(typo.fuzzyMatched, true);

  const typo2 = resolveNicknameQuery('borgta');
  assert.equal(typo2.resolved, 'Borgata Hotel Casino & Spa');
  assert.equal(typo2.fuzzyMatched, true);

  const suggestions = suggestDidYouMean('venetain', ['Las Vegas', 'Atlantic City'], 3);
  assert.ok(suggestions.includes('The Venetian Resort'), 'suggestDidYouMean must catch venetain -> The Venetian Resort');

  const strip = parseSmartDiscoveryQuery('PLO tonight on the strip');
  assert.equal(strip.corridor, 'Las Vegas');
  assert.equal(strip.stateCode, 'NV');
  assert.equal(strip.gameFamily, 'PLO');

  const dfw = parseSmartDiscoveryQuery('tournaments in metroplex');
  assert.equal(dfw.corridor, 'Dallas / DFW');
  assert.equal(dfw.stateCode, 'TX');

  const gso = read('src/components/poker-near-me/GlobalSearchOverlay.jsx');
  assert.match(gso, /data-testid="gso-did-you-mean"/, 'GlobalSearchOverlay must render Did You Mean suggestions on zero results');
  assert.match(gso, /e\.key === '\/'/, 'GlobalSearchOverlay must support / keyboard focus shortcut');
  assert.match(gso, /aria-live="polite"/, 'GlobalSearchOverlay must announce results via aria-live="polite"');
});

test('Phase 5 Law 4: Self-serve Embed Configurator, Poker Passport OG Card & Best Night Forecast are wired', () => {
  const claimCard = read('src/components/poker-near-me/VenueOwnerClaimCard.jsx');
  assert.match(claimCard, /data-testid="venue-embed-configurator"/);
  assert.match(claimCard, /data-testid="copy-embed-code-btn"/);
  assert.match(claimCard, /(?:event_type:\s*'embed_copy'|trackPnmAttribution\('embed_copy')/);
  assert.doesNotMatch(claimCard, /minHeight:\s*['"]40px['"]/);

  const passportApi = read('pages/api/og/passport-card.js');
  assert.match(passportApi, /ImageResponse/);
  assert.match(passportApi, /runtime:\s*'edge'/);
  assert.match(passportApi, /SMARTER\.POKER ROOM PASSPORT/);

  const passportCard = read('src/components/poker-near-me/PokerPassportCard.jsx');
  assert.match(passportCard, /\/api\/og\/passport-card\?/);
  assert.match(passportCard, /data-testid="share-passport-btn"/);

  const trends = read('src/components/poker-near-me/VenueActivityTrendsChart.jsx');
  assert.match(trends, /data-testid="pnm-trends-forecast"/);
  assert.match(trends, /Best Night &amp; Best Time:/);
});

test('Phase 5 Law 5: Tournament duration, overlay indicator, Compare 2.0 & ?format=md markdown work', () => {
  const dur = estimateTournamentDuration({
    tournament_name: '$400 Deepstack NLH',
    starting_stack: 30000,
    level_duration_minutes: 30,
  });
  assert.ok(dur && dur.minHours >= 6 && dur.label.includes('Hrs'));

  const hyper = estimateTournamentDuration({ tournament_name: '$100 Hyper Turbo' });
  assert.equal(hyper.pace, 'Hyper Turbo');

  const overlay = computeOverlayIndicator({ guaranteed: 25000, buy_in: 150 });
  assert.ok(overlay && overlay.status === 'high_overlay_potential' && overlay.entriesNeeded >= 120);

  const activeOverlay = computeOverlayIndicator({ guaranteed: 10000, buy_in: 100, current_entries: 65 });
  assert.equal(activeOverlay.status, 'active_overlay');
  assert.equal(activeOverlay.deficit, 3500);

  const md = renderVenueCompareMarkdown(
    [
      { id: 1828, slug: 'bellagio-poker-room', name: 'Bellagio Poker Room', city: 'Las Vegas', state: 'NV', poker_tables: 40, trust_score: 4.8, venue_type: 'casino' },
      { id: 2499, slug: 'the-lodge', name: 'The Lodge Card Club', city: 'Round Rock', state: 'TX', poker_tables: 60, trust_score: 4.7, venue_type: 'poker_club' },
    ],
    { isCustomComparison: true },
  );
  assert.match(md, /# Compare Poker Rooms: Bellagio Poker Room vs The Lodge Card Club/);
  assert.match(md, /Time-Charge Club/);
  assert.match(md, /Pot-Rake Room/);

  const compareSrc = read('pages/hub/poker-near-me/compare.js');
  assert.match(compareSrc, /data-testid="pnm-compare-mode-tabs"/);
  assert.match(compareSrc, /Fee &amp; Rake Model/);
  assert.match(compareSrc, /renderVenueCompareMarkdown/);
});

test('Phase 5 Law 6: Bankroll 1-tap prefill, zero-room fallback, outbound telemetry, offline pack & reduced-motion hold', () => {
  const brSrc = read('pages/hub/bankroll-manager.js');
  assert.match(brSrc, /router\.query\.venue_id/);
  assert.match(brSrc, /router\.query\.buy_in/);
  assert.match(brSrc, /router\.query\.game_type/);
  assert.match(brSrc, /router\.query\.stakes/);

  const logModal = read('src/components/bankroll/LogEntryModal.jsx');
  assert.match(logModal, /poker_venue_id:.*defaultPrefillData\.poker_venue_id/);
  assert.match(logModal, /stakes:.*defaultPrefillData\.stakes/);

  const venuesPanel = read('src/components/poker-near-me/VenuesTabPanel.jsx');
  assert.match(venuesPanel, /data-testid="pnm-zero-room-fallback"/);
  assert.match(venuesPanel, /\/hub\/home-games/);
  assert.match(venuesPanel, /\/hub\/club-arena/);

  const locPage = read('src/components/poker-near-me/PokerNearMeLocationPage.jsx');
  assert.match(locPage, /data-testid="pnm-location-zero-room-fallback"/);

  const telemetry = read('pages/api/poker/search-telemetry.js');
  for (const ev of ['directions_click', 'calendar_subscribe', 'embed_copy', 'claim_click', 'bankroll_prefill']) {
    assert.ok(telemetry.includes(`'${ev}'`), `search-telemetry must allow ${ev}`);
  }

  const offlineCache = read('src/lib/poker-near-me/offlineCache.js');
  assert.match(offlineCache, /export async function prewarmStateOffline/);
  assert.match(offlineCache, /export function listSavedOfflineStates/);

  for (const cssPath of [
    'src/styles/worlds/poker-near-me-console-cards.css',
    'src/styles/worlds/poker-near-me-console-search.css',
    'src/styles/worlds/poker-near-me-smarterdesign.css',
  ]) {
    assert.match(read(cssPath), /prefers-reduced-motion:\s*reduce/, `${cssPath} must include prefers-reduced-motion`);
  }
});
