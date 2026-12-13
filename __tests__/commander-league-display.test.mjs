import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  parseScoringConfig,
  getScoringLabel,
  getScoringFormulaInfo,
  computeProjectedChampionshipStack,
  formatPrizePoolSummary,
  formatQualificationRule,
  formatStackConversionRule,
  formatFundingRule,
  getDealChopLabel,
  getReentryLabel,
  formatOrdinal,
  formatCurrency,
  formatShortDate,
  resolveRankDelta,
  findCutLineIndex,
  normalizeSecondaryAward,
  safeText,
} from '../src/lib/commanderLeagueDisplay.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

test('parseScoringConfig handles null, empty, malformed JSON, arrays, and legacy strings safely', () => {
  for (const input of [null, undefined, '', '   ', '{not-json', [1, 2, 3]]) {
    const cfg = parseScoringConfig(input);
    assert.equal(typeof cfg.formula.label, 'string');
    assert.equal(typeof getScoringLabel(input), 'string');
    assert.ok(Array.isArray(cfg.points_by_place) && cfg.points_by_place.length >= 1);
  }

  assert.equal(getScoringLabel('points'), 'Placement Table');
  assert.equal(getScoringLabel('bounty'), 'Bounty / KO');
  assert.equal(getScoringLabel('chips'), 'Chip Count');
  assert.equal(getScoringLabel('custom'), 'Custom Points');

  const bountyCfg = parseScoringConfig('bounty');
  assert.equal(bountyCfg.formula_type, 'bounty_ko');
  assert.equal(bountyCfg.per_knockout, 25);
});

test('parseScoringConfig supports legacy flat place-map objects', () => {
  const legacyObj = { first: 100, second: 70, third: 50, fourth: 35 };
  const cfg = parseScoringConfig(legacyObj);
  assert.equal(cfg.isLegacy, true);
  assert.equal(cfg.formula_type, 'placement_table');
  assert.deepEqual(
    cfg.points_by_place.map(r => [r.place, r.label, r.points]),
    [
      [1, '1st', 100],
      [2, '2nd', 70],
      [3, '3rd', 50],
      [4, '4th', 35],
    ]
  );
});

test('parseScoringConfig parses full v2 structured JSONB objects and JSON-encoded strings', () => {
  const v2 = {
    version: 2,
    formula_type: 'logarithmic_gpi',
    game_variant: 'NLH',
    cadence: 'weekly',
    participation: 10,
    per_knockout: 15,
    final_table_bonus: 20,
    itm_bonus: 10,
    early_bird_bonus: 5,
    gpi_scale: 45,
    field_size_multiplier: true,
    buyin_multiplier: true,
    points_by_place: { 1: 200, 2: 120, 3: 85, 4: 60 },
    best_n_events: 10,
    drop_lowest_n: 2,
    min_events_to_qualify: 4,
    tiebreakers: ['wins', 'cashes', 'earnings', 'best_finish'],
    funding_source: 'withholding',
    withholding_pct: 10,
    payout_structure: [
      { place: 1, pct: 50, label: '1st Place + Trophy' },
      { place: 2, pct: 30, label: '2nd Place' },
      { place: 3, pct: 20, label: '3rd Place' },
    ],
    championship_enabled: true,
    championship_name: 'Q4 Championship Freeroll',
    championship_qualify_mode: 'top_n_points',
    championship_qualify_count: 18,
    championship_stack_mode: 'base_plus_bonus',
    championship_base_stack: 20000,
    championship_chips_per_point: 100,
    deal_chop_rule: 'icm_average',
    reentry_rule: 'attendance_once',
  };

  for (const raw of [v2, JSON.stringify(v2)]) {
    const cfg = parseScoringConfig(raw);
    assert.equal(cfg.isLegacy, false);
    assert.equal(cfg.formula_type, 'logarithmic_gpi');
    assert.equal(getScoringLabel(raw), 'GPI / POY Formula');
    assert.equal(getScoringFormulaInfo(raw).label, 'GPI / POY Formula (Field + Buy-In)');
    assert.equal(cfg.participation, 10);
    assert.equal(cfg.per_knockout, 15);
    assert.equal(cfg.final_table_bonus, 20);
    assert.equal(cfg.itm_bonus, 10);
    assert.equal(cfg.early_bird_bonus, 5);
    assert.equal(cfg.best_n_events, 10);
    assert.equal(cfg.drop_lowest_n, 2);
    assert.equal(cfg.min_events_to_qualify, 4);
    assert.equal(cfg.points_by_place[0].points, 200);
    assert.equal(cfg.tiebreakers.length, 4);
    assert.equal(cfg.tiebreakers[0].label, 'Most 1st-Place Wins');
    assert.equal(cfg.payout_structure.length, 3);
    assert.equal(cfg.championship_enabled, true);
    assert.equal(cfg.championship_name, 'Q4 Championship Freeroll');
    assert.equal(formatQualificationRule(cfg), 'Top 18 Leaderboard Players (Min 4 Events)');
    assert.equal(formatStackConversionRule(cfg), '20,000 Base + 100 Chips Per Point');
    assert.equal(formatFundingRule(cfg), '10% Buy-In Withholding Per Entry');
    assert.equal(getDealChopLabel(cfg), 'Average Points Among Chopping Players');
    assert.equal(getReentryLabel(cfg), 'Attendance Once, Best Finish Counts');
  }
});

test('computeProjectedChampionshipStack handles all three stack modes and disabled state', () => {
  assert.equal(computeProjectedChampionshipStack(300, { championship_enabled: false }), null);
  assert.equal(
    computeProjectedChampionshipStack(420, {
      championship_enabled: true,
      championship_stack_mode: 'base_plus_bonus',
      championship_base_stack: 20000,
      championship_chips_per_point: 100,
    }),
    62000
  );
  assert.equal(
    computeProjectedChampionshipStack(420, {
      championship_enabled: true,
      championship_stack_mode: 'points_to_chips',
      championship_chips_per_point: 150,
    }),
    63000
  );
  assert.equal(
    computeProjectedChampionshipStack(420, {
      championship_enabled: true,
      championship_stack_mode: 'equal_stacks',
      championship_base_stack: 25000,
    }),
    25000
  );
});

test('formatPrizePoolSummary handles accrued vs guaranteed combinations', () => {
  const both = formatPrizePoolSummary({ prize_pool: 5000, accrued_prize_pool: 3250 });
  assert.equal(both.primaryText, '$3,250 Accrued');
  assert.equal(both.detailText, '$5,000 GTD');
  assert.equal(both.displayTotal, 5000);

  const accruedOnly = formatPrizePoolSummary({ prize_pool: 0, accrued_prize_pool: 1800 });
  assert.equal(accruedOnly.primaryText, '$1,800 Accrued');
  assert.equal(accruedOnly.detailText, '');

  const gtdOnly = formatPrizePoolSummary({ prize_pool: 2500 });
  assert.equal(gtdOnly.primaryText, '$2,500 GTD');
  assert.equal(gtdOnly.detailText, '');

  const none = formatPrizePoolSummary({ prize_pool: 0, accrued_prize_pool: 0 });
  assert.equal(none.primaryText, '');
});

test('resolveRankDelta, findCutLineIndex, normalizeSecondaryAward, and formatting helpers', () => {
  assert.equal(resolveRankDelta({ rank_delta: 3 }, 2), 3);
  assert.equal(resolveRankDelta({ previous_rank: 7 }, 4), 3);
  assert.equal(resolveRankDelta({ previous_rank: 2 }, 5), -3);
  assert.equal(resolveRankDelta({}, 5), null);

  const standings = [
    { player_id: 'p1', qualified: true, clinched: true },
    { player_id: 'p2', qualified: true, clinched: false },
    { player_id: 'p3', qualified: false, clinched: false },
    { player_id: 'p4', qualified: false, clinched: false },
  ];
  assert.equal(
    findCutLineIndex(standings, { championship_enabled: true, championship_qualify_mode: 'top_n_points', championship_qualify_count: 2 }),
    1
  );
  assert.equal(findCutLineIndex(standings, { championship_enabled: false }), 1);
  assert.equal(findCutLineIndex([{ qualified: true }], { championship_enabled: true }), -1);

  const climber = normalizeSecondaryAward({ player_name: 'Alex', rank_delta: 6 }, 'Spots');
  assert.equal(climber.player_name, 'Alex');
  assert.equal(climber.metricText, '+6 Spots');

  const hunter = normalizeSecondaryAward({ player_name: 'Sam', knockouts: 14 }, 'KOs');
  assert.equal(hunter.metricText, '14 KOs');

  assert.equal(normalizeSecondaryAward(null, 'Pts'), null);
  assert.equal(normalizeSecondaryAward({ points: 10 }, 'Pts'), null);

  assert.equal(formatOrdinal(1), '1st');
  assert.equal(formatOrdinal(2), '2nd');
  assert.equal(formatOrdinal(3), '3rd');
  assert.equal(formatOrdinal(11), '11th');
  assert.equal(formatOrdinal(21), '21st');
  assert.equal(formatCurrency(5000), '$5,000');
  assert.equal(formatCurrency(125.5), '$125.50');
  assert.equal(formatShortDate(null), 'TBD');
  assert.equal(formatShortDate('invalid-date'), 'TBD');
  assert.equal(safeText({ nested: true }, 'Fallback'), 'Fallback');
});

test('league player pages never iterate raw scoring_system JSONB and wire public-standings with 404 fallback', () => {
  const listSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/commander/leagues/index.js'), 'utf8');
  const detailSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/commander/leagues/[id].js'), 'utf8');

  assert.match(listSrc, /commanderLeagueDisplay/);
  assert.match(detailSrc, /commanderLeagueDisplay/);
  assert.doesNotMatch(detailSrc, /Object\.entries\(\s*league\.scoring_system/);
  assert.match(detailSrc, /\/api\/commander\/leagues\/\$\{id\}\/public-standings/);
  assert.match(detailSrc, /standingsRes\.status === 404/);
  assert.match(detailSrc, /\/api\/commander\/leagues\/\$\{id\}\/standings/);
});
