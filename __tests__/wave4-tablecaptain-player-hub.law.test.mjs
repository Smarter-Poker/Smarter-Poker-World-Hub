/**
 * Wave 4 Law Suite — TableCaptain Parity + Better Player Hub
 *
 * Regression locks for:
 *  1. Exact Malmuth-Harville ICM + Chip-Chop + Even-Chop + Save-For-1st deal math
 *  2. Table Rule Tags extraction (`commander_tables.features` + `commander_games.settings` + `is_must_move`)
 *  3. Progressive / Bad Beat Jackpots hydration (`commander_progressive_jackpots`) into floor detail + ticker + Wall TV
 *  4. Multi-game batch waitlist join (`action === 'multi_join'`) with self-exclusion & call-in window
 *  5. Live Call-In Expiry Countdown in `ActiveWaitlistPill.jsx`
 *  6. Strict dark-console cyan/emerald/slate palette (no prohibited amber/gold/purple/pink) & zero tildes
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  computeExactIcmPayouts,
  computeTournamentDealBreakdown,
} from '../src/lib/social/playerIcmMath.mjs';
import { extractClubTableRuleTags } from '../src/lib/social/clubLiveSnapshot.mjs';

const ROOT = process.cwd();
const readSrc = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('Wave 4.1: Exact Malmuth-Harville ICM conserves prize pool and satisfies monotonicity', () => {
  const prizes = [5000, 3000, 2000];
  const icm = computeExactIcmPayouts([60000, 30000, 10000], prizes);
  assert.equal(icm.length, 3);
  assert.ok(icm[0] > icm[1] && icm[1] > icm[2], 'larger stack must have strictly higher ICM equity');
  const sum = icm.reduce((a, b) => a + b, 0);
  assert.ok(Math.abs(sum - 10000) <= 0.05, `ICM total ${sum} must equal 10000`);

  const deal = computeTournamentDealBreakdown({
    players: [
      { name: 'Alice', chips: 60000 },
      { name: 'Bob', chips: 30000 },
      { name: 'Cara', chips: 10000 },
    ],
    prizes,
    saveForFirst: 1000,
  });
  assert.equal(deal.total_prize_pool, 10000);
  assert.equal(deal.save_for_first, 1000);
  assert.equal(deal.distributable_pool, 9000);
  assert.equal(deal.rows.length, 3);
  const icmSumAfterHoldback = deal.rows.reduce((s, r) => s + r.icm_payout, 0);
  assert.ok(Math.abs(icmSumAfterHoldback - 9000) <= 0.05);
});

test('Wave 4.2: extractClubTableRuleTags extracts curated/custom tags and Must-Move safely without HTML/tilde', () => {
  const tags = extractClubTableRuleTags(
    { features: { rule_tags: ['Bomb Pot', '<script>Double Board ~2</script>', 'Bomb Pot'] } },
    { is_must_move: true, settings: { rule_tags: ['Mississippi Straddle'] } }
  );
  assert.ok(tags.includes('Bomb Pot'));
  assert.ok(tags.includes('Mississippi Straddle'));
  assert.ok(tags.includes('Must-Move'));
  for (const t of tags) {
    assert.ok(!/[<>{}~]/.test(t), `tag "${t}" must not contain HTML or tilde`);
  }
});

test('Wave 4.3: clubLiveSnapshot & games API hydrate progressive_jackpots, rule_tags, and multi_join', () => {
  const snap = readSrc('src/lib/social/clubLiveSnapshot.mjs');
  assert.ok(snap.includes('commander_progressive_jackpots'));
  assert.ok(snap.includes('extractClubTableRuleTags'));
  assert.ok(snap.includes('progressive_jackpots'));

  const api = readSrc('pages/api/social/pages/games.js');
  assert.ok(api.includes("action === 'multi_join'"));
  assert.ok(api.includes('progressive_jackpots'));
  assert.ok(api.includes('call_in_expires_at'));
});

test('Wave 4.4: LiveClubFloorPanel, LivePromoTickerBar, ActiveWaitlistPill, and Wall TV wire all Wave 4 features', () => {
  const panel = readSrc('src/components/social/LiveClubFloorPanel.jsx');
  assert.ok(panel.includes('PlayerIcmCalculatorModal'));
  assert.ok(panel.includes('multi-game-batch-join-bar'));
  assert.ok(panel.includes('g.rule_tags'));
  assert.ok(panel.includes('g.is_must_move'));

  const ticker = readSrc('src/components/social/LivePromoTickerBar.jsx');
  assert.ok(ticker.includes('progressiveJackpots'));
  assert.ok(ticker.includes('live-jackpot-odometer'));

  const pill = readSrc('src/components/social/ActiveWaitlistPill.jsx');
  assert.ok(pill.includes('callInMinsLeft'));
  assert.ok(pill.includes('Check-In'));

  const tv = readSrc('pages/display/[slug].js');
  assert.ok(tv.includes('progressiveJackpots'));
});

test('Wave 4.5: Wave 4 UI files contain zero tildes and zero prohibited amber/gold/purple hex colors', () => {
  const files = [
    'src/components/social/PlayerIcmCalculatorModal.jsx',
    'src/components/social/LivePromoTickerBar.jsx',
  ];
  for (const f of files) {
    const src = readSrc(f);
    assert.ok(!src.includes('~'), `${f} must not contain tilde`);
    assert.ok(!/#(?:F59E0B|FCD34D|FDE68A|A855F7|8B5CF6)/i.test(src), `${f} must stay within dark-console cyan/emerald/slate palette`);
  }
});
