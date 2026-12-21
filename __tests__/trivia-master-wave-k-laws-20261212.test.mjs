import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';

const { load: loadYaml } = createRequire(import.meta.url)('js-yaml');

import { buildDistractorCoachingNotes, DISTRACTOR_COACHING_TITLE } from '../src/lib/trivia/distractorCoaching.mjs';
import { parsePokerMiniTable } from '../src/lib/trivia/pokerMiniTableParser.mjs';
import { resolveSpotLevelTrainingLink, TRIVIA_STUDY_CATEGORIES, getTrainingSpotForCategory } from '../src/lib/trivia/trainingSpotMap.mjs';
import { isValidTriviaUuid } from '../src/lib/trivia/socialGrowthHelpers.mjs';
import { ELIGIBLE_SERVING_SOURCE } from '../src/lib/trivia/phase3Engine.mjs';
import * as spacedRepetition from '../src/lib/trivia/spacedRepetition.mjs';
import {
  TRIVIA_SYNC_CHANNEL_NAME,
  TRIVIA_SYNC_STORAGE_KEY,
  TRIVIA_SYNC_EVENT_TYPES,
  publishTriviaTabEvent,
  subscribeTriviaTabEvents,
} from '../src/lib/trivia/multiTabSync.mjs';
import {
  buildPostAnswerCommunitySplit,
  fetchCommunitySplitRowsBatched,
} from '../src/lib/trivia/communitySplitRemap.mjs';
import {
  WAVE_K_QUESTIONS,
  validateWaveKBank,
} from '../scripts/trivia/seed-wave-k-plo-mixed-tda-bank.mjs';

const ROOT = process.cwd();
function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

// Exercise the real route validation and query construction without credentials
// or writes. Query builders deliberately expose only then(), as PostgREST does.
function loadBoundedQueryRoute(route, db) {
  const injected = {
    crypto, isValidTriviaUuid, ELIGIBLE_SERVING_SOURCE,
    TRIVIA_STUDY_CATEGORIES, getTrainingSpotForCategory, ...spacedRepetition,
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://trivia-boundary.test' } },
    applyRateLimit: () => true, LIMITS: { read: {}, write: {} }, STUDY_SRS_POST_LIMIT: {},
    reportApiError: () => {}, createClient: () => db,
    serviceRoleKeyOrNull: () => 'local-test-placeholder', SERVICE_ROLE_KEY_MISSING: 'missing',
    getServerUserWithFallback: async () => ({ user: { id: '10000000-0000-4000-8000-000000000001' } }),
  };
  const source = read(`pages/api/trivia/${route}.js`)
    .replace(/^import\s+[\s\S]*?;\s*$/gm, '')
    .replace('export default async function handler', 'async function handler');
  return new Function(...Object.keys(injected), `${source}\nreturn handler;`)(...Object.values(injected));
}

function boundedQueryDb(resolve) {
  const calls = [];
  return {
    calls,
    from(table) {
      const query = { table, limit: Infinity };
      calls.push(query);
      const builder = {
        select() { return builder; }, eq() { return builder; }, order() { return builder; },
        limit(count) { query.limit = count; return builder; },
        in(column, ids) { query.column = column; query.ids = [...ids]; return builder; },
        maybeSingle() { return Promise.resolve(resolve(query)); },
        then(onFulfilled, onRejected) { return Promise.resolve(resolve(query)).then(onFulfilled, onRejected); },
      };
      return builder;
    },
  };
}

async function runBoundedQueryRoute(route, db, request) {
  const response = {
    statusCode: 200, body: null,
    setHeader() {}, status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await loadBoundedQueryRoute(route, db)({ method: 'POST', query: {}, ...request }, response);
  return response;
}

const boundaryIds = Array.from({ length: 500 }, (_, i) => `20000000-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
const boundaryFailure = { data: null, error: { code: 'BOUNDARY_TEST', message: 'Stop before writes' } };

test('Trivia bounded IN exemptions retain the 25-question Coach Deck schema and request limits', async () => {
  assert.match(read('supabase/migrations/20261212180403_trivia_wave_k_tables_rollup_and_indexes.sql'),
    /question_ids uuid\[\] NOT NULL CHECK \(coalesce\(array_length\(question_ids, 1\), 0\) BETWEEN 3 AND 25\)/);
  const deck = { id: boundaryIds[0], slug: 'boundary-deck', question_ids: boundaryIds.slice(0, 25), is_public: true };
  const db = boundedQueryDb(({ table }) => table === 'trivia_coach_decks'
    ? { data: deck, error: null }
    : table === 'trivia_coach_deck_attempts' ? { data: [], error: null } : boundaryFailure);
  let res = await runBoundedQueryRoute('coach-decks', db, {
    body: { action: 'create', title: 'Boundary Deck', questionIds: boundaryIds.slice(0, 26) },
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'invalid_question_count');
  assert.equal(db.calls.length, 0, 'oversized decks stop before a database query');
  for (const request of [
    { body: { action: 'create', title: 'Boundary Deck', questionIds: deck.question_ids } },
    { method: 'GET', query: { slug: deck.slug } },
    { body: { action: 'submit', slug: deck.slug, answers: deck.question_ids.map(questionId => ({ questionId, selectedIndex: 0 })) } },
  ]) {
    res = await runBoundedQueryRoute('coach-decks', db, request);
    assert.equal(res.statusCode, 503, 'the real route reaches the bounded read and preserves its error');
  }
  assert.deepEqual(db.calls.filter(q => q.ids).map(q => q.ids.length), [25, 25, 25]);
  for (const request of [
    { method: 'GET', query: { slug: deck.slug } },
    { body: { action: 'submit', slug: deck.slug, answers: [{ questionId: boundaryIds[0], selectedIndex: 0 }] } },
  ]) {
    const invalidStoredDeckDb = boundedQueryDb(({ table }) => table === 'trivia_coach_decks'
      ? { data: { ...deck, question_ids: boundaryIds.slice(0, 26) }, error: null }
      : boundaryFailure);
    const rejected = await runBoundedQueryRoute('coach-decks', invalidStoredDeckDb, request);
    assert.equal(rejected.statusCode, 409);
    assert.equal(rejected.body.error, 'invalid_question_count');
    assert.deepEqual(invalidStoredDeckDb.calls.map(q => q.table), ['trivia_coach_decks'],
      'oversized stored decks stop before question reads, grades or writes');
  }
});

test('Trivia SRS fallback queries cap seeded misses and local merges at 100 IDs', async () => {
  for (const action of ['seed_misses', 'merge_local']) {
    const db = boundedQueryDb(query => query.table === 'trivia_questions'
      ? { data: query.ids.map(id => ({ id })), error: null } : boundaryFailure);
    const body = action === 'seed_misses'
      ? { action, questionIds: boundaryIds }
      : { action, entries: boundaryIds.slice(0, 100).map(questionId => ({ questionId })) };
    const res = await runBoundedQueryRoute('study-srs', db, { body });
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.error, action === 'seed_misses' ? 'study_srs_seed_failed' : 'study_srs_merge_failed');
    assert.deepEqual(db.calls.filter(q => q.ids).map(q => q.ids.length), [50, 50, 100]);
  }
  const db = boundedQueryDb(() => boundaryFailure);
  const res = await runBoundedQueryRoute('study-srs', db, {
    body: { action: 'merge_local', entries: boundaryIds.slice(0, 101).map(questionId => ({ questionId })) },
  });
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.error, 'merge_limit_exceeded');
  assert.equal(db.calls.length, 0);
});

test('Trivia leak drill fallback keeps 500 due cards and an oversized count within 40/2/15 query bounds', async () => {
  const db = boundedQueryDb(query => {
    if (query.table === 'trivia_user_study_srs') {
      return { data: boundaryIds.map(question_id => ({ question_id, box: 1 })), error: null };
    }
    if (query.table === 'trivia_category_mastery') {
      return { data: TRIVIA_STUDY_CATEGORIES.map(category => ({ category, total_answered: 20, correct_count: 1 })), error: null };
    }
    if (query.table === ELIGIBLE_SERVING_SOURCE) {
      return { data: boundaryIds.slice(0, query.limit).map(id => ({ id, category: TRIVIA_STUDY_CATEGORIES[0] })), error: null };
    }
    return boundaryFailure;
  });
  const res = await runBoundedQueryRoute('study-leak-drill', db, { body: { count: 1000 } });
  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error, 'leak_drill_lookup_failed');
  assert.deepEqual(db.calls.filter(q => q.ids).map(q => q.ids.length), [40, 2, 15]);
});

// ============================================================================
// WAVE K LAW 1 — SQL Scale, O(1) Rollup, Generated-Column Safety & Uniform Service Key
// ============================================================================
test('WAVE K LAW 1: Wave K SQL migrations install O(1) rollup, Coach Decks, RUM, Quests, SLO, Drill, and v2 Operator Edit (no generated question_fingerprint write)', async () => {
  const migTables = read('supabase/migrations/20261212180403_trivia_wave_k_tables_rollup_and_indexes.sql');
  const migRpcs = read('supabase/migrations/20261212180459_trivia_wave_k_rpcs_quests_editor_slo_and_drill.sql');
  const migEditV2 = read('supabase/migrations/20261212182400_trivia_wave_k_operator_edit_v2.sql');
  const ledger = read('supabase/history/installed-after-baseline.json');

  // Tables + O(1) trigger + RLS lockdown
  for (const token of [
    'trivia_question_stats_rollup',
    'trg_trivia_question_stats_rollup_inc_v1',
    'trivia_coach_decks',
    'trivia_coach_deck_attempts',
    'trivia_rum_samples',
    'ENABLE ROW LEVEL SECURITY',
  ]) {
    assert.match(migTables, new RegExp(token), `Wave K tables migration must define ${token}`);
  }

  // Additive service_role RPCs
  for (const fn of [
    'trivia_question_community_split_v2',
    'trivia_study_leak_drill_v1',
    'trivia_rum_slo_summary_v1',
    'trivia_prune_operational_telemetry_v1',
    'trivia_integrity_triage_v1',
    'trivia_weekly_quests_summary_v1',
  ]) {
    assert.match(migRpcs, new RegExp(`CREATE FUNCTION public\\.${fn}`), `Wave K RPC migration must define ${fn}`);
    assert.match(migRpcs, new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${fn}.*TO service_role`), `${fn} must grant only to service_role`);
  }

  // Operator edit v2 MUST NOT assign generated column question_fingerprint and MUST delegate to trigger
  assert.match(migEditV2, /CREATE FUNCTION public\.trivia_operator_edit_question_v2/);
  assert.doesNotMatch(
    migEditV2,
    /question_fingerprint\s*=/,
    'trivia_operator_edit_question_v2 must never write to generated column trivia_questions.question_fingerprint',
  );
  assert.match(migEditV2, /trivia_record_question_review_v1/);
  assert.match(migEditV2, /trivia_operator_events_v1/);
  assert.match(migEditV2, /GRANT EXECUTE ON FUNCTION public\.trivia_operator_edit_question_v2.*TO service_role/);

  // All 3 Wave K migrations pinned in installed-after-baseline.json
  for (const name of [
    '20261212180403_trivia_wave_k_tables_rollup_and_indexes.sql',
    '20261212180459_trivia_wave_k_rpcs_quests_editor_slo_and_drill.sql',
    '20261212182400_trivia_wave_k_operator_edit_v2.sql',
  ]) {
    assert.match(ledger, new RegExp(name), `${name} must be pinned in installed-after-baseline.json`);
  }

  // communitySplitRemap prefers trivia_question_community_split_v2. Since
  // ledger 190 it no longer surfaces the people-only humanAnswers /
  // humanCorrectPct: no browser payload separates horses from people.
  const splitSrc = read('src/lib/trivia/communitySplitRemap.mjs');
  assert.match(splitSrc, /trivia_question_community_split_v2/);
  assert.doesNotMatch(splitSrc, /humanAnswers|humanCorrectPct/);

  // Behavioral check: buildPostAnswerCommunitySplit remaps cleanly and drops the people-only columns
  const split = buildPostAnswerCommunitySplit(
    {
      question_id: '11111111-1111-4111-8111-111111111111',
      total_answers: 100,
      correct_pct: 60,
      human_answers: 42,
      human_correct_pct: 50,
      option_pcts: [10, 60, 20, 10],
    },
    [1, 0, 2, 3],
    { optionCount: 4 },
  );
  assert.ok(split);
  assert.equal(split.totalAnswers, 100);
  assert.equal(split.correctPct, 60);
  assert.equal('humanAnswers' in split, false);
  assert.equal('humanCorrectPct' in split, false);
  assert.deepEqual(split.displayOptionPcts, [60, 10, 20, 10]);

  // Behavioral check: fetchCommunitySplitRowsBatched uses v2 RPC safely without throwing on Postgrest-like thenable
  const rpcCalls = [];
  const fakeSb = {
    rpc(name, args) {
      rpcCalls.push({ name, args });
      return {
        then(resolve) {
          resolve({
            data: [{ question_id: '11111111-1111-4111-8111-111111111111', total_answers: 50, c0: 25, c1: 25, c2: 0, c3: 0 }],
            error: null,
          });
        },
      };
    },
  };
  const batched = await fetchCommunitySplitRowsBatched(fakeSb, ['11111111-1111-4111-8111-111111111111']);
  assert.equal(rpcCalls[0]?.name, 'trivia_question_community_split_v2');
  assert.equal(batched.size, 1);

  // study-leak-drill prefers trivia_study_leak_drill_v1, rum-beacon persists into trivia_rum_samples
  assert.match(read('pages/api/trivia/study-leak-drill.js'), /trivia_study_leak_drill_v1/);
  assert.match(read('pages/api/trivia/rum-beacon.js'), /trivia_rum_samples/);

  // Uniform serviceRoleKeyOrNull + explicit rate-limit scope across touched routes
  for (const route of [
    'pages/api/trivia/community-split.js',
    'pages/api/trivia/report-question.js',
    'pages/api/trivia/session-answer.js',
    'pages/api/trivia/session-submit.js',
    'pages/api/trivia/pvp-settle-match.js',
    'pages/api/trivia/weekly-quests.js',
    'pages/api/trivia/coach-decks.js',
    'pages/api/admin/trivia-operations.js',
    'pages/api/admin/trivia-question-reports.js',
    'pages/api/admin/trivia-question-edit.js',
    'pages/api/admin/trivia-slo-and-integrity.js',
  ]) {
    const src = read(route);
    assert.match(src, /serviceRoleKeyOrNull/, `${route} must use serviceRoleKeyOrNull()`);
    assert.doesNotMatch(src, /process\.env\.NEXT_PUBLIC_SUPABASE_ANON_KEY/, `${route} must never fall back to anon key`);
  }
});

// ============================================================================
// WAVE K LAW 2 — Verified 80-Question PLO / Mixed / TDA 2024 / Tour Bank
// ============================================================================
test('WAVE K LAW 2: Wave K 80-question PLO/Mixed/TDA/Tour bank passes 100% deterministic validation, slot balance, and poker truth', () => {
  assert.equal(WAVE_K_QUESTIONS.length, 80, 'Wave K bank must contain exactly 80 verified questions');
  const report = validateWaveKBank(WAVE_K_QUESTIONS);
  assert.equal(report.passed, true, `Wave K bank validation failed: ${JSON.stringify(report.batchErrors || [])}`);
  assert.equal(report.total, 80);
  assert.equal(report.validatorErrorCount, 0);
  assert.equal(report.truthErrorCount, 0);
  assert.deepEqual(report.slotCounts, [20, 20, 20, 20], 'Correct answers must be evenly distributed [20,20,20,20]');
  assert.ok(report.longestCorrectRate <= 0.3, `Longest-correct rate ${report.longestCorrectRate} must be <= 0.30`);

  const countsBySubcat = {};
  for (const q of WAVE_K_QUESTIONS) {
    countsBySubcat[q.subcategory] = (countsBySubcat[q.subcategory] || 0) + 1;
  }
  assert.equal(countsBySubcat.pot_limit_omaha, 40);
  assert.equal(
    (countsBySubcat.mixed_games_plo8 || 0) + (countsBySubcat.mixed_games_stud || 0) + (countsBySubcat.mixed_games_27_td || 0),
    20,
  );
  assert.equal(countsBySubcat.tda_2024_rulings, 15);
  assert.equal(countsBySubcat.weekly_poker_news, 5);
});

// ============================================================================
// WAVE K LAW 3 — Mini-Table SVG Parser, Spot-Level Training Links, Distractor Coaching & Multi-Tab Sync
// ============================================================================
test('WAVE K LAW 3: Poker Mini-Table parser, spot-level training links, distractor coaching, and multi-tab sync behave deterministically', () => {
  // Mini-Table parser handles Hero hand + Board + Position + Stack + Pot cleanly
  const parsed = parsePokerMiniTable(
    'At 30bb effective on the BTN vs BB in a 3-bet pot (18bb), you hold A♠ K♦ on a K♠ 9♥ 4♦ flop. What is the solver-preferred action?',
    { category: 'gto_theory' },
  );
  assert.ok(parsed, 'Mini-table parser should detect renderable poker scenario');
  assert.equal(parsed.heroCards.length, 2);
  assert.equal(parsed.boardCards.length, 3);
  assert.equal(parsed.heroPosition, 'BTN');
  assert.equal(parsed.villainPosition, 'BB');
  assert.equal(parsed.street, 'Flop');

  // Non-hand history questions must NOT falsely render a mini-table
  const historyParsed = parsePokerMiniTable('Who won the 2003 WSOP Main Event after qualifying online?', {
    category: 'poker_history',
  });
  assert.equal(historyParsed, null);

  // Spot-level training link resolver maps granular spots cleanly
  const icmLink = resolveSpotLevelTrainingLink(
    'On the final table ICM bubble facing an UTG open, how should you adjust your calling range?',
    'icm_theory',
  );
  assert.ok(icmLink && typeof icmLink.href === 'string' && icmLink.href.startsWith('/hub/training'));
  assert.match(icmLink.label, /ICM|Bubble|Final Table|Push-Fold|Train/i);

  const ploLink = resolveSpotLevelTrainingLink(
    'In Pot-Limit Omaha 100bb deep, why is A♠ A♦ K♠ J♦ stronger than bare A♠ A♣ 7♦ 2♥?',
    'gto_theory',
    'pot_limit_omaha',
  );
  assert.ok(ploLink && typeof ploLink.href === 'string' && ploLink.href.startsWith('/hub/'));
  assert.match(ploLink.label, /PLO|Omaha/i);

  // Every href declared in trainingSpotMap.mjs must map to a real Next.js page file
  const trainingMapSrc = read('src/lib/trivia/trainingSpotMap.mjs');
  for (const m of trainingMapSrc.matchAll(/href:\s*'([^']+)'/g)) {
    const cleanPath = m[1].split('?')[0];
    const pageExists = [
      `pages${cleanPath}.js`,
      `pages${cleanPath}.jsx`,
      `pages${cleanPath}.tsx`,
      `pages${cleanPath}/index.js`,
      `pages${cleanPath}/index.jsx`,
      `pages${cleanPath}/index.tsx`,
    ].some((rel) => fs.existsSync(path.join(ROOT, rel)));
    assert.equal(pageExists, true, `trainingSpotMap href ${cleanPath} must exist under pages/`);
  }

  // Distractor coaching generates deterministic notes for wrong options without leaking/crashing
  assert.equal(DISTRACTOR_COACHING_TITLE, 'Why The Other Options Miss');
  const notes = buildDistractorCoachingNotes({
    question: 'Facing a half-pot bet on the river, what minimum equity do you need to call?',
    options: ['25% equity', '33% equity', '50% equity', '10% equity'],
    correctIndex: 0,
    explanation: 'Calling 0.5 pot to win 1.5 + 0.5 = 2.0 pot requires 0.5 / 2.0 = 25% equity.',
    category: 'math_odds',
  });
  assert.equal(Array.isArray(notes), true);
  assert.equal(notes.length, 3, 'Should produce 1 coaching note per incorrect distractor');
  for (const n of notes) {
    assert.notEqual(n.index, 0);
    assert.ok(n.reason && n.reason.length >= 24, `Expected full coaching reason, got: ${n.reason}`);
    assert.doesNotMatch(n.reason, /\bCalling 0\.$/, 'Sentence splitter must never truncate on decimal numbers like 0.5');
    assert.doesNotMatch(n.reason, /\u2014|\u2013/, 'Distractor coaching notes must contain zero em-dashes or en-dashes');
  }

  // Multi-tab sync exports stable channel/storage keys and handles Node SSR safely (no window crash)
  assert.equal(TRIVIA_SYNC_CHANNEL_NAME, 'sp-trivia-sync-v1');
  assert.equal(TRIVIA_SYNC_STORAGE_KEY, 'sp-trivia-sync-ping-v1');
  assert.ok(TRIVIA_SYNC_EVENT_TYPES.includes('srs_updated'));
  assert.ok(TRIVIA_SYNC_EVENT_TYPES.includes('diamonds_updated'));
  assert.ok(TRIVIA_SYNC_EVENT_TYPES.includes('preferences_updated'));
  assert.ok(TRIVIA_SYNC_EVENT_TYPES.includes('run_lock_changed'));
  assert.doesNotThrow(() => publishTriviaTabEvent('srs_updated', { count: 1 }));
  const unsub = subscribeTriviaTabEvents(() => {});
  assert.equal(typeof unsub, 'function');
  assert.doesNotThrow(() => unsub());

  // UI wiring checks
  assert.match(read('src/components/trivia/TriviaCardText.jsx'), /TriviaMiniTableSvg/);
  assert.match(read('src/components/trivia/PostSettlementReviewDrawer.jsx'), /resolveSpotLevelTrainingLink/);
  assert.match(read('src/components/trivia/PostSettlementReviewDrawer.jsx'), /buildDistractorCoachingNotes/);
});

// ============================================================================
// WAVE K LAW 4 — Weekly Quests, Coach Decks, Audio Study, Watch Final, PvP Series & Fair-Play Proof, Login Handoff
// ============================================================================
test('WAVE K LAW 4: Weekly Quests, Coach Decks, Audio Study, Watch Final, PvP Series/Proof, Beat-My-Score, and Login Handoff are wired end-to-end', () => {
  // Weekly Quests API + Card + Stats/Achievements mount
  const questsApi = read('pages/api/trivia/weekly-quests.js');
  assert.match(questsApi, /trivia_weekly_quests_summary_v1/);
  assert.match(questsApi, /getServerUserWithFallback/);
  const questsCard = read('src/components/trivia/WeeklyTriviaQuestsCard.jsx');
  assert.match(questsCard, /\/api\/trivia\/weekly-quests/);
  assert.match(read('pages/hub/trivia/stats.js'), /WeeklyTriviaQuestsCard/);
  assert.match(read('pages/hub/trivia/achievements.js'), /WeeklyTriviaQuestsCard/);

  // Coach Decks API (answer-free GET, server-side submit) + group-quiz UI
  const coachApi = read('pages/api/trivia/coach-decks.js');
  assert.match(coachApi, /trivia_coach_decks/);
  assert.match(coachApi, /trivia_coach_deck_attempts/);
  assert.match(coachApi, /action === 'create'/);
  assert.match(coachApi, /action === 'submit'/);
  const groupQuiz = read('pages/hub/trivia/group-quiz.js');
  assert.match(groupQuiz, /\/api\/trivia\/coach-decks/);
  assert.match(groupQuiz, /Save As Coach Deck|Coach Deck/);

  // Hands-Free Audio Study Mode + multi-tab sync in study.js
  const studyPage = read('pages/hub/trivia/study.js');
  assert.match(studyPage, /speechSynthesis/);
  assert.match(studyPage, /publishTriviaTabEvent/);
  assert.match(studyPage, /subscribeTriviaTabEvents/);
  assert.match(studyPage, /resolveSpotLevelTrainingLink/);
  assert.match(studyPage, /buildDistractorCoachingNotes/);

  // Beat My Daily Score challenge banner + 1-tap share link + multi-tab sync
  const modePage = read('pages/hub/trivia/[mode].js');
  assert.match(modePage, /challengeFrom/);
  assert.match(modePage, /targetScore/);
  assert.match(modePage, /publishTriviaTabEvent/);
  assert.match(read('src/components/trivia/TriviaResult.jsx'), /handleCopyChallengeLink/);
  assert.match(read('src/components/trivia/TriviaResult.jsx'), /challengeFrom=/);

  // Watch Final Spectator Panel dynamically mounted in tournaments.js
  assert.match(read('pages/hub/trivia/tournaments.js'), /WatchFinalSpectatorPanel/);
  const watchPanel = read('src/components/trivia/WatchFinalSpectatorPanel.jsx');
  assert.match(watchPanel, /Watch Final|Final Table/);

  // PvP Best-of-3 Series Tracker + Fair-Play Proof SHA-256 JSON download on PvP & Tournaments
  const pvpComp = read('src/components/trivia/pvp/PvpCompetitiveExperience.jsx');
  assert.match(pvpComp, /Best-Of-3|Best Of 3|Series/i);
  assert.match(pvpComp, /Download Fair-Play Proof|fairPlayProof/i);
  const tournSections = read('src/components/trivia/tournaments/TournamentSections.jsx');
  assert.match(tournSections, /Download Fair-Play Proof|fairPlayProof/i);

  // Login handoff conversion callout in pages/auth/login.js
  const loginPage = read('pages/auth/login.js');
  assert.match(loginPage, /readGuestQuizHandoff|trivia_guest_quiz|quizScore|trivia/);
});

// ============================================================================
// WAVE K LAW 5 — Admin Inline Editor (v2 + Curation Authority + Live Validation), RUM SLO & Fair-Play Triage
// ============================================================================
test('WAVE K LAW 5: Admin inline question editor (v2 + curation authority + 3 evaluators) and RUM SLO / Integrity Triage are fail-closed and wired', () => {
  const editApi = read('pages/api/admin/trivia-question-edit.js');
  const sloApi = read('pages/api/admin/trivia-slo-and-integrity.js');
  const adminLaw = read('__tests__/admin-wrapper-requires-the-admin-role.law.test.mjs');

  // Both stay wrapped and registered. Only the editor opts into the exact
  // owner-approved content policy; SLO / Integrity keeps mandatory MFA.
  assert.match(editApi, /withAdminSecondFactor\(handler,\s*\{\s*adminSession:\s*'handler',\s*secondFactor:\s*'trivia-content',\s*triviaContentRoute:\s*'\/api\/admin\/trivia-question-edit'\s*\}\)/);
  assert.match(sloApi, /withAdminSecondFactor\(handler,\s*\{\s*adminSession:\s*'handler'\s*\}\)/);
  assert.match(adminLaw, /pages\/api\/admin\/trivia-question-edit\.js/);
  assert.match(adminLaw, /pages\/api\/admin\/trivia-slo-and-integrity\.js/);

  // Inline editor keeps all 3 validators, verified curation authority and the
  // immutable edit RPC, without inventing a proof for a session-only operation.
  assert.match(editApi, /validateQuestion/);
  assert.match(editApi, /auditTriviaQuestionStructure/);
  assert.match(editApi, /evaluatePokerQuestionTruth/);
  assert.match(editApi, /await requireTriviaQuestionEditor\(req, res, client\)/);
  assert.match(editApi, /p_operator_id: operator\.user\.id/);
  assert.doesNotMatch(editApi, /requireMfaEnrolled|trivia_record_mfa_write_proof_v1/);
  assert.match(editApi, /trivia_operator_edit_question_v2/);
  assert.doesNotMatch(editApi, /trivia_operator_edit_question_v1/);

  // SLO & Integrity API calls the 3 Wave K admin RPCs + MFA gate on writes
  assert.match(sloApi, /trivia_rum_slo_summary_v1/);
  assert.match(sloApi, /trivia_integrity_triage_v1/);
  assert.match(sloApi, /trivia_prune_operational_telemetry_v1/);
  assert.match(sloApi, /requireMfaEnrolled/);

  // Admin UI components wired into admin pages
  const editorModal = read('src/components/trivia/admin/AdminQuestionEditorModal.jsx');
  assert.match(editorModal, /\/api\/admin\/trivia-question-edit/);
  assert.match(read('src/components/trivia/admin/AdminTelemetryAndDigestPanel.jsx'), /AdminQuestionEditorModal/);
  assert.match(read('src/components/trivia/admin/AdminTelemetryAndDigestPanel.jsx'), /batch_apply_human_difficulty/);
  assert.match(read('pages/admin/trivia-pool.js'), /AdminQuestionEditorModal/);

  const sloPanel = read('src/components/trivia/admin/AdminRumSloAndIntegrityPanel.jsx');
  assert.match(sloPanel, /\/api\/admin\/trivia-slo-and-integrity/);
  assert.match(read('pages/admin/trivia-operations.js'), /AdminRumSloAndIntegrityPanel/);
});

// ============================================================================
// WAVE K LAW 6 — oEmbed, Interactive Embed Builder, ES/PT Localized SEO, Sitemaps, Live Proof CLI & E2E
// ============================================================================
test('WAVE K LAW 6: oEmbed 1.0, Interactive Embed Builder, ES/PT localized SEO hubs, sitemaps, live release verifier, and offline E2E are complete', () => {
  // oEmbed 1.0 endpoint (GET-only, public edge cache, zero em-dashes)
  const oembedSrc = read('pages/api/trivia/oembed.js');
  assert.match(oembedSrc, /type:\s*'rich'/);
  assert.match(oembedSrc, /version:\s*'1\.0'/);
  assert.match(oembedSrc, /s-maxage=3600/);
  assert.doesNotMatch(oembedSrc, /\u2014/, 'oEmbed API must contain zero em-dashes');

  // Interactive Embed Builder + link from quiz hub
  const embedsPage = read('pages/hub/trivia/embeds.js');
  assert.match(embedsPage, /\/embed\/trivia-quiz\//);
  assert.match(embedsPage, /\/embed\/trivia-live\//);
  assert.match(embedsPage, /\/api\/trivia\/oembed/);
  assert.match(read('pages/hub/trivia/quiz/index.js'), /\/hub\/trivia\/embeds/);

  // Localized ES & PT Poker Trivia hubs with hreflang + 3Q interactive preview
  const esPage = read('pages/es/poker-trivia.js');
  const ptPage = read('pages/pt/poker-trivia.js');
  assert.match(esPage, /hrefLang="es"/);
  assert.match(esPage, /hrefLang="pt"/);
  assert.match(esPage, /hrefLang="en"/);
  assert.match(ptPage, /hrefLang="pt"/);
  assert.match(ptPage, /hrefLang="es"/);
  assert.match(ptPage, /hrefLang="en"/);

  // Sitemaps include all 3 new public Wave K routes
  for (const sitemapFile of ['pages/sitemap.xml.js', 'src/lib/seo/sitemapBuilders.mjs']) {
    const src = read(sitemapFile);
    assert.match(src, /\/hub\/trivia\/embeds/, `${sitemapFile} must include /hub/trivia/embeds`);
    assert.match(src, /\/es\/poker-trivia/, `${sitemapFile} must include /es/poker-trivia`);
    assert.match(src, /\/pt\/poker-trivia/, `${sitemapFile} must include /pt/poker-trivia`);
  }

  // Live release proof CLI + E2E offline & Wave K specs
  const verifierCli = read('scripts/trivia/verify-trivia-live-release.mjs');
  assert.match(verifierCli, /\/api\/trivia\/oembed/);
  assert.match(verifierCli, /\/hub\/trivia\/embeds/);
  assert.match(verifierCli, /\/es\/poker-trivia/);
  assert.match(verifierCli, /\/pt\/poker-trivia/);
  assert.match(verifierCli, /wave_k_embed_live_compact_no_xfo/);
  assert.match(verifierCli, /wave_k_expected_live_sha/);

  const e2eSpec = read('e2e/trivia-authenticated-e2e.spec.ts');
  assert.match(e2eSpec, /setOffline\(true\)/);
  assert.match(e2eSpec, /\/hub\/trivia\/embeds/);
  assert.match(e2eSpec, /\/es\/poker-trivia/);
  assert.match(e2eSpec, /\/pt\/poker-trivia/);
});

test('WAVE K browser journeys are selected and enforced by the required production-browser gate', () => {
  const config = read('playwright.config.ts');
  assert.match(config, /name: 'trivia-conversion',[\s\S]*?testMatch: \/trivia-authenticated-e2e\\\.spec\\\.ts\$\//);
  const workflow = loadYaml(read('.github/workflows/global-footer-e2e.yml'));
  const owningJob = workflow.jobs['required-browser-gates'];
  assert.ok(owningJob, 'the browser file must be invoked by an actual job');
  const step = owningJob.steps.find((step) => step.run?.includes('e2e/trivia-authenticated-e2e.spec.ts'));
  assert.ok(step, 'the required browser gate must run the conversion journey');
  assert.match(step.run, /--project=trivia-conversion/);
  assert.equal(step['continue-on-error'], undefined, 'browser failure must fail the job');
  assert.equal(owningJob['continue-on-error'], undefined, 'owning job must not suppress browser failure');
  assert.match(step.if, /production_server_ready\.outcome == 'success'/);
  assert.doesNotMatch(step.if, /secrets\.|E2E_TRIVIA_/, 'public journeys must run without credentials');
  const e2eSpec = read('e2e/trivia-authenticated-e2e.spec.ts');
  assert.doesNotMatch(e2eSpec, /fallback-seed|Test Q[1-5]|sp-trivia-offline-quiz-index-v1/,
    'offline persistence must be exercised through the app, not a synthetic fallback');
  assert.match(e2eSpec, /Offline Quiz Complete: 5 Of 5 Correct/);
});

test('settled river review separates winning and split rivers, refusing malformed or contradictory scenarios', async () => {
  const { reviewRiverSpot } = await import('../src/lib/trivia/verifiedMathSolver.mjs');
  const stem = 'The turn board is 5d 5s Qc Tc. You hold 3h 7s and your opponent shows Jc 6d. How many river cards give you the outright winning hand?';
  const result = reviewRiverSpot(stem);
  assert.deepEqual(result.wins, ['3s', '3d', '3c', '7h', '7d', '7c']);
  assert.deepEqual(result.splits, ['Ts', 'Th', 'Td']);
  assert.equal(result.answer, '6');
  assert.equal(new Set(Object.values(result).filter(Array.isArray).flat()).size, 52);
  assert.equal(reviewRiverSpot(stem.replace('6d', 'Qc')), null);
  assert.equal(reviewRiverSpot(stem.replace('6d', '0d')), null);
  assert.equal(reviewRiverSpot(stem + ' One player folded 3s.'), null);
  const equity = 'The turn board is Qd Qh Jh 6d. You hold 9s 7s against 9c Ah, and there are no ties possible. What is your exact chance to win on the river, to the nearest percent?';
  assert.equal(reviewRiverSpot(equity).answer, '7%');
  assert.equal(reviewRiverSpot(equity.replace('Qd Qh Jh 6d. You hold 9s 7s against 9c Ah', '5d 5s Qc Tc. You hold 3h 7s against Jc 6d')), null);
  const drawer = read('src/components/trivia/PostSettlementReviewDrawer.jsx');
  assert.match(drawer, /expanded \? reviewRiverSpot\(question\) : null/);
  assert.match(drawer, /spot\.answer !== answer/);
  assert.match(drawer, /resolveArenaCardUrl\(SUITS\[suit\]/);
});

test('coaching distinguishes signed quantities from cards, rules and actions without guessing EV', () => {
  const note = (options, category) => buildDistractorCoachingNotes({
    options, correctIndex: 0, category, explanation: 'Review this decision in context.',
  })[0];
  assert.equal(note(['-2 BB', '-5 BB']).contrastType, 'numeric_low');
  assert.equal(note(['25% equity', '33% equity']).contrastType, 'numeric_high');
  assert.equal(note(['7d 3c', '9h 3c'], 'famous_hands').contrastType, 'factual_contrast');
  assert.equal(note(['Call', 'Raise'], 'rule_knowledge').contrastType, 'rule_contrast');
  assert.doesNotMatch(note(['Call', 'Fold'], 'gto_theory').reason, /passive|fold equity|stronger holdings/);
});
