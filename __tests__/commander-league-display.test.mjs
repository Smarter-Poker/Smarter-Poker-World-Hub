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
  normalizeMySeason,
  buildRankChart,
  formatChancePercent,
  formatRivalRecord,
  validateDisputeMessage,
  normalizeDisputes,
  resolveLeagueTab,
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

test('league player pages never iterate raw scoring_system JSONB and read only public-standings', () => {
  const listSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/commander/leagues/index.js'), 'utf8');
  const detailSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/commander/leagues/[id].js'), 'utf8');

  assert.match(listSrc, /commanderLeagueDisplay/);
  assert.match(detailSrc, /commanderLeagueDisplay/);
  assert.doesNotMatch(detailSrc, /Object\.entries\(\s*league\.scoring_system/);
  assert.match(detailSrc, /\/api\/commander\/leagues\/\$\{id\}\/public-standings/);
  // /leagues/[id]/standings is staff-only: a player page never calls it, not even as a fallback.
  assert.doesNotMatch(detailSrc, /\/api\/commander\/leagues\/\$\{id\}\/standings/);
  assert.match(detailSrc, /classifyLeagueStatus\(standingsRes\.status\)/);
});

test('normalizeMySeason tolerates missing and partial payloads', () => {
  assert.equal(normalizeMySeason(null), null);
  assert.equal(normalizeMySeason([]), null);
  const empty = normalizeMySeason({});
  assert.equal(empty.me, null);
  assert.deepEqual(empty.history, []);
  assert.equal(empty.needed, null);
  assert.equal(empty.projection, null);
  assert.equal(empty.titles, 0);

  const season = normalizeMySeason({
    me: { rank: '4', points: 212.5, player_name: 'Dana', events_played: 6, wins: 1, qualified: true, clinched: false, points_from_cut: 18 },
    history: [{ event_date: '2026-11-03', tournament_name: 'Tuesday Deep Stack', finish_position: 3, points: 40, rank_after: 9 }, null, 'junk'],
    needed: { cut_rank: 18, points_to_cut: 0, finish_needed_next: 4, message: 'Finish 4th Or Better Next Week To Move Inside The Top 18' },
    rivals: [{ player_name: 'Chris', rank: 3, points: 220, ahead: 5, behind: 2 }, { player_name: '' }],
    projection: { make_final_pct: 87.4, win_season_pct: 6.2, simulations: 5000 },
    badges: [{ id: 'b1', label: 'First Win', description: 'Won A League Event' }, { id: 'b2' }],
    alerts: [{ type: 'rank', message: 'You Moved Up 3 Spots' }, { type: 'x', message: '' }],
    titles: 2,
  });
  assert.equal(season.me.rank, 4);
  assert.equal(season.me.points_from_cut, 18);
  assert.equal(season.history.length, 1);
  assert.equal(season.history[0].rank_after, 9);
  assert.equal(season.needed.finish_needed_next, 4);
  assert.equal(season.rivals.length, 1);
  assert.equal(season.badges.length, 1);
  assert.equal(season.alerts.length, 1);
  assert.equal(season.titles, 2);
  assert.equal(normalizeMySeason({ needed: { message: '   ' } }).needed, null);
});

test('buildRankChart inverts rank so a better rank sits higher', () => {
  assert.equal(buildRankChart([]), null);
  assert.equal(buildRankChart([{ rank_after: null }]), null);

  const chart = buildRankChart(
    [{ rank_after: 20 }, { rank_after: 12 }, { rank_after: null }, { rank_after: 4 }],
    { width: 100, height: 60, padding: 10 }
  );
  assert.equal(chart.points.length, 3);
  assert.equal(chart.bestRank, 4);
  assert.equal(chart.worstRank, 20);
  assert.equal(chart.points[0].x, 10);
  assert.equal(chart.points[2].x, 90);
  assert.equal(chart.points[0].y, 50);
  assert.equal(chart.points[2].y, 10);
  assert.ok(chart.points[1].y < chart.points[0].y);
  assert.equal(chart.polyline, '10,50 50,30 90,10');

  const single = buildRankChart([{ rank_after: 7 }], { width: 100, height: 60, padding: 10 });
  assert.deepEqual(single.points[0], { x: 50, y: 30, rank: 7 });
});

test('formatChancePercent and formatRivalRecord read cleanly', () => {
  assert.equal(formatChancePercent(87.4), '87%');
  assert.equal(formatChancePercent(0), '0%');
  assert.equal(formatChancePercent(0.4), 'Under 1%');
  assert.equal(formatChancePercent(99.6), 'Over 99%');
  assert.equal(formatChancePercent(100), '100%');
  assert.equal(formatChancePercent(140), '100%');
  assert.equal(formatChancePercent(null), '--');
  assert.equal(formatChancePercent('abc'), '--');

  assert.equal(formatRivalRecord({ ahead: 5, behind: 2 }), 'Ahead 5 / Behind 2');
  assert.equal(formatRivalRecord(null), 'Ahead 0 / Behind 0');
});

test('dispute helpers mirror the Commander API rules', () => {
  assert.equal(validateDisputeMessage('too short').ok, false);
  assert.equal(validateDisputeMessage('   a    b   ').ok, false);
  assert.equal(validateDisputeMessage(null).ok, false);
  const good = validateDisputeMessage('  My   3rd place   points are missing  ');
  assert.equal(good.ok, true);
  assert.equal(good.text, 'My 3rd place points are missing');
  assert.equal(validateDisputeMessage('x'.repeat(900)).text.length, 600);

  assert.deepEqual(normalizeDisputes(null), { disputes: [], hasOpen: false });
  const { disputes, hasOpen } = normalizeDisputes([
    { id: 'd1', message: 'Wrong points', status: 'resolved', resolution: 'Fixed', resolved_by: 'Director' },
    { id: 'd2', message: 'Still wrong', status: 'open' },
    { id: 'd3', message: '' },
  ]);
  assert.equal(disputes.length, 2);
  assert.equal(disputes[0].status, 'resolved');
  assert.equal(hasOpen, true);
});

test('resolveLeagueTab lands a signed-in player on My Season unless they picked a tab', () => {
  const validTabs = new Set(['mine', 'standings', 'events', 'awards', 'scoring']);
  assert.equal(resolveLeagueTab({ persistedTab: 'events', pickedThisVisit: false, hasMySeason: true, validTabs }), 'mine');
  assert.equal(resolveLeagueTab({ persistedTab: 'events', pickedThisVisit: true, hasMySeason: true, validTabs }), 'events');
  assert.equal(resolveLeagueTab({ persistedTab: 'events', pickedThisVisit: false, hasMySeason: false, validTabs }), 'events');
  assert.equal(resolveLeagueTab({ persistedTab: 'mine', pickedThisVisit: true, hasMySeason: false, validTabs }), 'standings');
  assert.equal(resolveLeagueTab({ persistedTab: 'bogus', pickedThisVisit: false, hasMySeason: false, validTabs }), 'standings');
});

test('league detail page wires My Season and Question My Points to the Commander API', () => {
  const detailSrc = fs.readFileSync(path.join(ROOT, 'pages/hub/commander/leagues/[id].js'), 'utf8');
  assert.match(detailSrc, /\/api\/commander\/leagues\/\$\{id\}\/my-season/);
  assert.match(detailSrc, /\/api\/commander\/leagues\/\$\{leagueId\}\/dispute/);
  assert.match(detailSrc, /label: 'My Season'/);
  assert.match(detailSrc, /Chance To Make The Final/);
  assert.match(detailSrc, /Chance To Win The Season/);
  assert.doesNotMatch(detailSrc, /\.single\(\)/);
});
