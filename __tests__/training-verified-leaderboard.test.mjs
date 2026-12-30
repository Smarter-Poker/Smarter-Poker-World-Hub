import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { SourceTextModule, SyntheticModule } from 'node:vm';

import {
  getIsoWeekKey,
  getLeaderboardPeriodKey,
} from '../src/lib/training/leaderboardPeriod.mjs';
import {
  getTrainingLeaderboardCategory,
  normalizeTrainingLeaderboardCategory,
} from '../src/lib/training/leaderboardDimensions.mjs';
import {
  LEADERBOARD_MIN_QUESTIONS,
  THIN_BOARD_THRESHOLD,
  isDeletedLeaderboardProfile,
  minQuestionsForPeriod,
  normalizeLeaderboardSort,
  qualificationFor,
  qualificationProgressPercent,
} from '../src/lib/training/leaderboardQualification.mjs';

const migration = readFileSync(new URL(
  '../supabase/migrations/20260907010000_training_server_authoritative_completion.sql',
  import.meta.url,
), 'utf8');
const route = readFileSync(new URL(
  '../pages/api/training/leaderboard.js',
  import.meta.url,
), 'utf8');
const library = readFileSync(new URL('../src/data/TRAINING_LIBRARY.js', import.meta.url), 'utf8');

function response() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    headersSent: false,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; this.headersSent = true; return this; },
  };
}

async function loadRoute({
  rankedRows = [],
  provisionalRows = [],
  correctRows = null,
  profiles = [{ id: '00000000-0000-0000-0000-000000000007', username: 'Viewer' }],
  rankData = {
    myRank: 7,
    myEntry: {
      userId: '00000000-0000-0000-0000-000000000007',
      accuracy: 88.5,
      sessionsCompleted: 3,
      questionsAnswered: 20,
      questionsCorrect: 17,
      gtowScoreAvg: 81,
      bestStreak: 6,
    },
  },
} = {}) {
  const queries = [];
  const rpcCalls = [];
  const client = {
    from(table) {
      const query = { table, filters: [] };
      queries.push(query);
      const builder = {
        select() { return this; },
        eq(column, value) { query.filters.push([column, value]); return this; },
        gte(column, value) { query.filters.push([column, '>=', value]); return this; },
        lt(column, value) { query.filters.push([column, '<', value]); return this; },
        order(column, options) { (query.order ||= []).push([column, options?.ascending]); return this; },
        range(first, last) {
          query.range = [first, last];
          return Promise.resolve({ data: correctRows.slice(first, last + 1), error: null });
        },
        limit(n) {
          query.limit = n;
          if (correctRows !== null && !query.filters.some((f) => f[0] === 'questions_answered')) {
            return Promise.resolve({ data: correctRows.slice(0, n), error: null });
          }
          const sample = query.filters.some((f) => f[1] === '<') ? provisionalRows : rankedRows;
          return Promise.resolve({ data: sample.slice(0, n), error: null });
        },
        in(_column, ids) {
          const idSet = new Set(ids || []);
          return Promise.resolve({
            data: profiles.filter((p) => idSet.has(p.id)),
            error: null,
          });
        },
      };
      return builder;
    },
    rpc(name, args) {
      rpcCalls.push({ name, args });
      return Promise.resolve({
        data: rankData,
        error: null,
      });
    },
  };
  const dependencies = {
    '../../../src/lib/supabaseServerClient': { createClient: () => client },
    '../../../src/utils/trainingApiUtils': {
      sanitizeParam: (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '',
      clampPagination: (value) => ({ limit: Math.max(1, Math.min(Number(value) || 20, 100)) }),
      withTiming: () => {},
    },
    '../../../src/lib/apiErrorHandler': { reportApiError: () => {} },
    '../../../src/lib/serverAuth': {
      getServerUserWithFallback: async () => ({
        user: { id: '00000000-0000-0000-0000-000000000007' },
        error: null,
      }),
    },
    '../../../src/lib/training/leaderboardPeriod.mjs': { getLeaderboardPeriodKey },
    '../../../src/lib/training/leaderboardDimensions.mjs': {
      getTrainingLeaderboardCategory,
      normalizeTrainingLeaderboardCategory,
    },
    '../../../src/lib/training/leaderboardQualification.mjs': {
      minQuestionsForPeriod,
      qualificationFor,
      normalizeLeaderboardSort,
      isDeletedLeaderboardProfile,
    },
  };
  const module = new SourceTextModule(route, { identifier: 'training-leaderboard.js' });
  await module.link(async (specifier) => {
    const exports = dependencies[specifier];
    assert.ok(exports, `unexpected leaderboard dependency: ${specifier}`);
    return new SyntheticModule(Object.keys(exports), function setExports() {
      for (const [name, value] of Object.entries(exports)) this.setExport(name, value);
    });
  });
  await module.evaluate();
  return { handler: module.namespace.default, queries, rpcCalls };
}

test('ISO leaderboard week keys match PostgreSQL IYYY-WIW at year boundaries', () => {
  assert.equal(getIsoWeekKey(new Date('2021-01-01T23:59:59Z')), '2020-W53');
  assert.equal(getIsoWeekKey(new Date('2018-12-31T00:00:00Z')), '2019-W01');
  assert.equal(getIsoWeekKey(new Date('2024-12-31T12:00:00Z')), '2025-W01');
  assert.equal(getLeaderboardPeriodKey('daily', '2025-01-01T01:00:00Z'), '2025-01-01');
  assert.equal(getLeaderboardPeriodKey('monthly', '2025-01-01T01:00:00Z'), '2025-01');
  assert.equal(getLeaderboardPeriodKey('alltime', '2025-01-01T01:00:00Z'), 'alltime');
});

test('verified competition state never reads or accumulates legacy leaderboard rows', () => {
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.training_verified_leaderboard/i);
  assert.match(migration, /REFERENCES auth\.users\(id\) ON DELETE CASCADE/i);
  assert.match(migration, /gtow_score_sum numeric NOT NULL DEFAULT 0/i);
  assert.match(migration, /gtow_score_samples integer NOT NULL DEFAULT 0/i);
  assert.match(migration, /verified\.gtow_score_sum \+ p_gtow_score[\s\S]*verified\.gtow_score_samples \+ 1/i);
  assert.doesNotMatch(migration, /verified\.gtow_score_avg \* verified\.sessions_completed/i);
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.fn_training_verified_leaderboard_record_v2/i);
  assert.equal(
    (migration.match(/PERFORM public\.fn_training_verified_leaderboard_record_v2\(/g) || []).length,
    4,
  );
  assert.doesNotMatch(
    migration.match(/CREATE OR REPLACE FUNCTION public\.fn_complete_training_attempt_v2[\s\S]*?\$function\$;/i)?.[0] || '',
    /PERFORM public\.fn_training_leaderboard_record\(/i,
  );
  assert.match(route, /\.from\('hub_listed_training_verified_leaderboard'\)/);
  assert.doesNotMatch(route, /\.from\('training_leaderboard'\)/);
  assert.match(route, /getLeaderboardPeriodKey\(period, new Date\(\)\)/);
});

test('the canonical 107-game library has a deterministic server-owned category', () => {
  const games = library.split('\n').flatMap((line) => {
    const match = line.match(
      /^\s*\{\s*id:\s*'([^']+)'.*category:\s*'(MTT|CASH|SPINS|PSYCHOLOGY|ADVANCED)'/,
    );
    return match ? [{ id: match[1], category: match[2].toLowerCase() }] : [];
  });
  assert.equal(games.length, 107);
  for (const game of games) {
    assert.equal(getTrainingLeaderboardCategory(game.id), game.category, game.id);
  }
});

test('the API selects exactly one verified overall, game, or category dimension', async () => {
  const { handler, queries } = await loadRoute();
  for (const query of [
    { period: 'alltime', expected: [['dimension_type', 'overall']] },
    {
      period: 'alltime',
      gameId: 'cash-001',
      expected: [['dimension_type', 'game'], ['game_id', 'cash-001']],
    },
    {
      period: 'alltime',
      category: 'psychology',
      expected: [['dimension_type', 'category'], ['category', 'psychology']],
    },
  ]) {
    queries.length = 0;
    const res = response();
    await handler({ method: 'GET', query }, res);
    assert.equal(res.statusCode, 200);
    // One ranked read, then one provisional read when the ranked tier does
    // not fill the page (leaderboardQualification). Both are the same verified
    // dimension; only the questions_answered tier differs.
    assert.equal(queries.length, 2);
    for (const board of queries) {
      assert.equal(board.table, 'hub_listed_training_verified_leaderboard');
      const dimensionFilters = board.filters.filter((f) => f[0] !== 'questions_answered');
      assert.deepEqual(dimensionFilters.slice(-query.expected.length), query.expected);
    }
  }

  for (const query of [
    { period: 'alltime', category: 'not-a-category' },
    { period: 'alltime', gameId: 'not-a-game' },
    { period: 'alltime', gameId: 'cash-001', category: 'cash' },
  ]) {
    queries.length = 0;
    const res = response();
    await handler({ method: 'GET', query }, res);
    assert.equal(res.statusCode, 400);
    assert.equal(queries.length, 0);
  }
});

test('authenticated leaderboard responses expose exact server-ranked viewer state privately', async () => {
  const { handler, queries, rpcCalls } = await loadRoute();
  const res = response();
  await handler({
    method: 'GET',
    headers: { authorization: 'Bearer test-token-at-least-twenty-characters' },
    query: { period: 'weekly', category: 'cash' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.headers['Cache-Control'], 'private, no-store');
  assert.equal(res.body.dimensionType, 'category');
  assert.equal(res.body.dimensionKey, 'cash');
  assert.equal(res.body.myRank, 7);
  assert.equal(res.body.myEntry.userId, '00000000-0000-0000-0000-000000000007');
  assert.equal(rpcCalls.length, 1);
  assert.deepEqual(rpcCalls[0], {
    name: 'fn_training_verified_leaderboard_rank_v3',
    args: {
      p_user_id: '00000000-0000-0000-0000-000000000007',
      p_period_type: 'weekly',
      p_period_key: getLeaderboardPeriodKey('weekly', new Date()),
      p_dimension_type: 'category',
      p_dimension_key: 'cash',
      p_min_questions: 50,
    },
  });
  assert.equal(queries[0].table, 'hub_listed_training_verified_leaderboard');
  assert.equal(queries[1].table, 'hub_listed_training_verified_leaderboard');
  assert.equal(queries.at(-1).table, 'hub_listed_profiles');
});

test('an authenticated user without verified competition state has no fabricated rank', async () => {
  const { handler, rpcCalls } = await loadRoute({ rankData: { myRank: null, myEntry: null } });
  const res = response();
  await handler({
    method: 'GET',
    headers: { authorization: 'Bearer test-token-at-least-twenty-characters' },
    query: { period: 'alltime' },
  }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.myRank, null);
  assert.equal(res.body.myEntry, null);
  assert.equal(rpcCalls.length, 1);
});

test('verified leaderboard storage and writer remain service-only', () => {
  assert.match(
    migration,
    /REVOKE ALL ON public\.training_verified_leaderboard FROM PUBLIC, anon, authenticated/i,
  );
  assert.match(
    migration,
    /GRANT SELECT ON public\.training_verified_leaderboard TO service_role/i,
  );
  assert.match(
    migration,
    /REVOKE ALL ON FUNCTION public\.fn_training_verified_leaderboard_record_v2\([\s\S]*?FROM PUBLIC, anon, authenticated/i,
  );
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.fn_training_verified_leaderboard_record_v2\([\s\S]*?TO service_role/i,
  );
  assert.match(
    migration,
    /REVOKE ALL ON FUNCTION public\.fn_training_verified_leaderboard_rank_v2\([\s\S]*?FROM PUBLIC, anon, authenticated/i,
  );
  assert.match(
    migration,
    /GRANT EXECUTE ON FUNCTION public\.fn_training_verified_leaderboard_rank_v2\([\s\S]*?TO service_role/i,
  );
});

test('accuracy is ranked only over a minimum sample; small samples are provisional and listed after', async () => {
  const row = (id, answered, correct) => ({
    user_id: `00000000-0000-0000-0000-00000000000${id}`,
    sessions_completed: 1,
    questions_answered: answered,
    questions_correct: correct,
    accuracy: Math.round((correct / answered) * 1000) / 10,
    gtow_score_avg: 0,
    best_streak: 0,
  });
  // 738 correct of 820 (90%) is ranked; 1 of 1 (100%) is provisional.
  const { handler, queries } = await loadRoute({
    profiles: [1, 2].map(id => ({ id: row(id, 1, 1).user_id, username: 'Viewer' + id })),
    rankedRows: [row(1, 820, 738)],
    provisionalRows: [row(2, 1, 1)],
  });
  const res = response();
  await handler({ method: 'GET', headers: {}, query: { period: 'alltime', limit: '100' } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.minQuestions, 100);
  assert.deepEqual(res.body.leaderboard.map((e) => [e.rank, e.questionsCorrect, e.qualified]), [[1, 738, true], [2, 1, false]]);
  assert.equal(res.body.leaderboard[1].questionsToQualify, 99);
  const [ranked, provisional] = queries.filter((q) => q.table === 'hub_listed_training_verified_leaderboard');
  assert.deepEqual(ranked.filters.find((f) => f[0] === 'questions_answered'), ['questions_answered', '>=', 100]);
  assert.equal(ranked.order[0][0], 'accuracy');
  assert.deepEqual(provisional.filters.find((f) => f[0] === 'questions_answered'), ['questions_answered', '<', 100]);
  assert.equal(provisional.order[0][0], 'questions_correct');
  assert.equal(provisional.limit, 150);
});

test('deleted accounts are excluded from public boards and viewer rank matches active order', async () => {
  const deletedId = '43b13734-bbd8-4f95-aecd-5a481a7d0fbc';
  const activeId = '00000000-0000-0000-0000-000000000007';
  const provisionalId = '35452bef-898e-4f1f-83db-387e826c4f8a';
  const { handler } = await loadRoute({
    rankedRows: [
      { user_id: deletedId, sessions_completed: 7, questions_answered: 140, questions_correct: 140, accuracy: 100, gtow_score_avg: null, best_streak: 20 },
      { user_id: activeId, sessions_completed: 103, questions_answered: 2060, questions_correct: 738, accuracy: 35.83, gtow_score_avg: null, best_streak: 20 },
    ],
    provisionalRows: [
      { user_id: provisionalId, sessions_completed: 2, questions_answered: 21, questions_correct: 20, accuracy: 95.24, gtow_score_avg: null, best_streak: 13 },
    ],
    profiles: [
      { id: deletedId, username: 'deleted-43b13734bbd8', avatar_url: '' },
      { id: activeId, username: 'smarterpoker', avatar_url: null },
      { id: provisionalId, username: 'Player35452bef8', avatar_url: null },
    ],
    rankData: {
      myRank: 2,
      myEntry: {
        userId: activeId,
        accuracy: 35.83,
        sessionsCompleted: 103,
        questionsAnswered: 2060,
        questionsCorrect: 738,
        gtowScoreAvg: null,
        bestStreak: 20,
      },
    },
  });
  const res = response();
  await handler({
    method: 'GET',
    headers: { authorization: 'Bearer test-token-at-least-twenty-characters' },
    query: { period: 'alltime', limit: '100' },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.sort, 'accuracy');
  assert.deepEqual(
    res.body.leaderboard.map((e) => [e.rank, e.username, e.qualified]),
    [[1, 'smarterpoker', true], [2, 'Player35452bef8', false]],
  );
  assert.equal(res.body.myRank, 1);
  assert.equal(isDeletedLeaderboardProfile({ username: 'deleted-43b13734bbd8' }), true);
  assert.equal(isDeletedLeaderboardProfile({ status: 'deleted', username: 'anything' }), true);
  assert.equal(isDeletedLeaderboardProfile({ username: 'smarterpoker' }), false);
});

test('sort=correct ranks active players by total verified correct answers without a minimum barrier', async () => {
  const deletedId = '43b13734-bbd8-4f95-aecd-5a481a7d0fbc';
  const grinderId = '00000000-0000-0000-0000-000000000007';
  const samplerId = '35452bef-898e-4f1f-83db-387e826c4f8a';
  const { handler, queries } = await loadRoute({
    correctRows: [
      { user_id: grinderId, sessions_completed: 103, questions_answered: 2060, questions_correct: 738, accuracy: 35.83, gtow_score_avg: null, best_streak: 20 },
      { user_id: deletedId, sessions_completed: 7, questions_answered: 140, questions_correct: 140, accuracy: 100, gtow_score_avg: null, best_streak: 20 },
      { user_id: samplerId, sessions_completed: 2, questions_answered: 21, questions_correct: 20, accuracy: 95.24, gtow_score_avg: null, best_streak: 13 },
    ],
    profiles: [
      { id: grinderId, username: 'smarterpoker', avatar_url: null },
      { id: deletedId, username: 'deleted-43b13734bbd8', avatar_url: '' },
      { id: samplerId, username: 'Player35452bef8', avatar_url: null },
    ],
    rankData: {
      myRank: 2,
      myEntry: {
        userId: grinderId,
        accuracy: 35.83,
        sessionsCompleted: 103,
        questionsAnswered: 2060,
        questionsCorrect: 738,
        gtowScoreAvg: null,
        bestStreak: 20,
      },
    },
  });
  const res = response();
  await handler({
    method: 'GET',
    headers: { authorization: 'Bearer test-token-at-least-twenty-characters' },
    query: { period: 'alltime', limit: '100', sort: 'correct' },
  }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.sort, 'correct');
  assert.deepEqual(
    res.body.leaderboard.map((e) => [e.rank, e.username, e.questionsCorrect]),
    [[1, 'smarterpoker', 738], [2, 'Player35452bef8', 20]],
  );
  assert.equal(res.body.myRank, 1);
  const boardQueries = queries.filter((q) => q.table === 'hub_listed_training_verified_leaderboard');
  assert.equal(boardQueries.length, 1);
  assert.equal(boardQueries[0].order[0][0], 'questions_correct');
  assert.equal(normalizeLeaderboardSort('correct'), 'correct');
  assert.equal(normalizeLeaderboardSort('anything-else'), 'accuracy');
  assert.equal(qualificationProgressPercent(21, 100), 21);
  assert.equal(qualificationProgressPercent(150, 100), 100);
  assert.equal(THIN_BOARD_THRESHOLD, 5);
});

test('the rank RPC v3 orders ranked players first and stays service-only', () => {
  const v3 = readFileSync(new URL('../supabase/migrations/20261128060000_training_leaderboard_minimum_sample.sql', import.meta.url), 'utf8');
  assert.match(v3, /CREATE OR REPLACE FUNCTION public\.fn_training_verified_leaderboard_rank_v3\(/);
  assert.match(v3, /WHEN mine\.questions_answered >= params\.min_q THEN\s*better\.questions_answered >= params\.min_q/);
  assert.match(v3, /REVOKE ALL ON FUNCTION public\.fn_training_verified_leaderboard_rank_v3\([\s\S]*?FROM PUBLIC, anon, authenticated/);
  assert.match(v3, /GRANT EXECUTE ON FUNCTION public\.fn_training_verified_leaderboard_rank_v3\([\s\S]*?TO service_role/);
  assert.deepEqual(LEADERBOARD_MIN_QUESTIONS, { daily: 20, weekly: 50, monthly: 100, alltime: 100 });
});

test('a viewer beyond 500 listed players gets the exact correct-answer rank', async () => {
  const mine = '00000000-0000-0000-0000-000000000007';
  const rows = Array.from({ length: 513 }, (_, i) => ({ user_id: 'other-' + i, questions_correct: 600 - i }));
  rows.push({ user_id: mine, questions_correct: 17 });
  const { handler, queries } = await loadRoute({
    correctRows: rows,
    profiles: rows.map(r => ({ id: r.user_id, username: 'Name' })),
  });
  const res = response();
  await handler({ method: 'GET', headers: { authorization: 'Bearer test-token-at-least-twenty-characters' },
    query: { period: 'alltime', sort: 'correct', limit: '10' } }, res);
  assert.equal(res.body.myRank, 514);
  assert.deepEqual(queries.filter(q => q.range).map(q => q.range), [[0, 499], [500, 999]]);
});
