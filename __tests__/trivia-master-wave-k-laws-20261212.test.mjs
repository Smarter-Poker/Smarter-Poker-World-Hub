import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { buildDistractorCoachingNotes, DISTRACTOR_COACHING_TITLE } from '../src/lib/trivia/distractorCoaching.mjs';
import { parsePokerMiniTable } from '../src/lib/trivia/pokerMiniTableParser.mjs';
import { resolveSpotLevelTrainingLink } from '../src/lib/trivia/trainingSpotMap.mjs';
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

  // communitySplitRemap prefers trivia_question_community_split_v2 and surfaces humanAnswers / humanCorrectPct
  const splitSrc = read('src/lib/trivia/communitySplitRemap.mjs');
  assert.match(splitSrc, /trivia_question_community_split_v2/);
  assert.match(splitSrc, /humanAnswers/);
  assert.match(splitSrc, /humanCorrectPct/);

  // Behavioral check: buildPostAnswerCommunitySplit includes humanAnswers/humanCorrectPct and remaps cleanly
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
  assert.equal(split.humanAnswers, 42);
  assert.equal(split.humanCorrectPct, 50);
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
// WAVE K LAW 5 — Admin Inline Editor (v2 + MFA + Live Validation), RUM SLO & Fair-Play Triage
// ============================================================================
test('WAVE K LAW 5: Admin inline question editor (v2 + MFA + 3 evaluators) and RUM SLO / Integrity Triage are fail-closed and wired', () => {
  const editApi = read('pages/api/admin/trivia-question-edit.js');
  const sloApi = read('pages/api/admin/trivia-slo-and-integrity.js');
  const adminLaw = read('__tests__/admin-wrapper-requires-the-admin-role.law.test.mjs');

  // Both new admin routes wrapped with withAdminSecondFactor(..., { adminSession: 'handler' }) & registered
  assert.match(editApi, /withAdminSecondFactor\(handler,\s*\{\s*adminSession:\s*'handler'\s*\}\)/);
  assert.match(sloApi, /withAdminSecondFactor\(handler,\s*\{\s*adminSession:\s*'handler'\s*\}\)/);
  assert.match(adminLaw, /pages\/api\/admin\/trivia-question-edit\.js/);
  assert.match(adminLaw, /pages\/api\/admin\/trivia-slo-and-integrity\.js/);

  // Inline editor uses all 3 validators + MFA gate + trivia_operator_edit_question_v2
  assert.match(editApi, /validateQuestion/);
  assert.match(editApi, /auditTriviaQuestionStructure/);
  assert.match(editApi, /evaluatePokerQuestionTruth/);
  assert.match(editApi, /requireMfaEnrolled/);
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
