// training-pushfold-live: the signed-in production check of the push/fold
// training games. Pins the request classifier (only the arena's own play
// routes may write; a spend or any other write is blocked and fails), the
// judgement of what a push/fold question and its result must show, the
// workflow wiring (service account, deployed SHA, screenshots uploaded, no
// credential artifact) and the default config's exclusion of the live spec.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PUSHFOLD_GAMES,
  TRAINING_PLAY_WRITES,
  classifyTrainingRequest,
  describeRequest,
  normaliseSha,
  pushfoldAnswerKind,
  pushfoldQuestionProblems,
  pushfoldResultProblems,
} from '../e2e/fixtures/trainingPushfoldLiveGuard.mjs';

const SUPABASE = 'https://kuklfnapbkmacvwxktbh.supabase.co';
const APP = 'https://smarter.poker';
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('reads pass and only the arena play routes may write', () => {
  assert.equal(classifyTrainingRequest('GET', `${APP}/api/training/batch-preload?gameId=mtt-001`), 'read');
  assert.equal(classifyTrainingRequest('GET', `${SUPABASE}/rest/v1/training_question_cache?select=*`), 'read');
  assert.equal(classifyTrainingRequest('GET', `${APP}/api/training/streak`), 'read');
  assert.ok(TRAINING_PLAY_WRITES.length > 0);
  for (const path of TRAINING_PLAY_WRITES) {
    assert.equal(classifyTrainingRequest('POST', `${APP}${path}`), 'training-play', path);
    assert.equal(classifyTrainingRequest('POST', `https://evil.example${path}`), 'telemetry', `${path} on another origin`);
    assert.match(read('src/components/training/GodModeArena.jsx') + read('src/hooks/useGTOTrainer.js'), new RegExp(path.replace(/\//g, '\\/')), `${path} is a route the arena really calls`);
  }
  assert.equal(classifyTrainingRequest('POST', `${SUPABASE}/auth/v1/token?grant_type=refresh_token`), 'session');
});

test('a spend, a claim or any other write is blocked and named', () => {
  for (const url of [
    `${APP}/api/diamonds/spend`,
    `${APP}/api/diamond-store/purchase`,
    `${APP}/api/training/daily-bonus`,
    `${APP}/api/training/streak`,
    `${APP}/api/store/checkout`,
    `${SUPABASE}/rest/v1/rpc/award_diamonds_v2`,
    `${SUPABASE}/rest/v1/rpc/fn_spend_diamonds`,
    `${SUPABASE}/rest/v1/diamond_ledger`,
  ]) {
    assert.equal(classifyTrainingRequest('POST', url), 'spend', url);
  }
  for (const [verb, url] of [
    ['POST', `${APP}/api/training/tournaments`],
    ['POST', `${APP}/api/training/share`],
    ['POST', `${APP}/api/social/post`],
    ['PATCH', `${SUPABASE}/rest/v1/profiles?id=eq.x`],
    ['POST', `${SUPABASE}/rest/v1/rpc/fn_anything`],
    ['POST', `${SUPABASE}/storage/v1/object/avatars/x.png`],
    ['POST', `${SUPABASE}/auth/v1/logout`],
    ['DELETE', `${APP}/api/training/delete-session`],
    // The Bankroll Manager's create-only upsert is not this suite's business.
    ['POST', `${SUPABASE}/rest/v1/bankroll_segments?on_conflict=user_id%2Csegment_type`],
  ]) {
    assert.equal(classifyTrainingRequest(verb, url, { prefer: 'resolution=ignore-duplicates' }), 'outside-write', `${verb} ${url}`);
  }
  assert.equal(classifyTrainingRequest('POST', `${SUPABASE}/rest/v1/rpc/fn_update_presence`), 'shell');
  assert.equal(classifyTrainingRequest('POST', `${APP}/api/auth/ensure-profile`), 'shell');
  assert.equal(classifyTrainingRequest('POST', 'https://us.i.posthog.com/e/'), 'telemetry');
  assert.equal(describeRequest('post', `${APP}/api/training/record-question?token=secret`), 'POST smarter.poker/api/training/record-question');
  assert.equal(normaliseSha('A'.repeat(40)), 'a'.repeat(40));
  assert.equal(normaliseSha('abc123'), null);
});

test('an answer button is read by its label: Fold, an all-in, or Yes and No', () => {
  assert.equal(pushfoldAnswerKind('fold', '2Fold'), 'fold');
  assert.equal(pushfoldAnswerKind('allin', '1Push'), 'allin');
  assert.equal(pushfoldAnswerKind('allin', '1Raise All-In'), 'allin');
  assert.equal(pushfoldAnswerKind('call', '1Call'), 'call');
  // "Should you call?" answers carry a generic data-action; the label decides.
  assert.equal(pushfoldAnswerKind('bet', '1Yes'), 'call');
  assert.equal(pushfoldAnswerKind('bet', '2No'), 'fold');
  assert.equal(pushfoldAnswerKind('bet', 'Bet 33% Pot'), 'other');
  assert.equal(pushfoldAnswerKind('raise', '1Raise 2.5 BB'), 'other');
  assert.equal(pushfoldAnswerKind('fold', ''), 'fold');
  assert.equal(pushfoldAnswerKind(null, null), 'other');
});

const goodQuestion = (overrides = {}) => ({
  street: 'preflop',
  playerCount: 9,
  actions: [{ action: 'allin', label: '1Push' }, { action: 'fold', label: '2Fold' }],
  rangeInputs: 0,
  sizingPresets: [],
  heroStackBb: 10,
  heroStackAttribute: '10',
  heroStackText: '10 BB',
  ...overrides,
});

test('a push/fold question is two answers, no sizing controls and a short stack', () => {
  const [mtt, spins] = PUSHFOLD_GAMES;
  assert.deepEqual([mtt.gameId, mtt.minStackBb, mtt.maxStackBb], ['mtt-001', 8, 13]);
  assert.deepEqual([spins.gameId, spins.minStackBb, spins.maxStackBb, spins.playerCount], ['spins-004', 6, 12, 3]);
  assert.deepEqual(pushfoldQuestionProblems(goodQuestion(), mtt), []);
  assert.deepEqual(pushfoldQuestionProblems(goodQuestion({ actions: [{ action: 'bet', label: '1Yes' }, { action: 'bet', label: '2No' }] }), mtt), []);
  assert.deepEqual(pushfoldQuestionProblems(goodQuestion({ playerCount: 3, heroStackBb: 6 }), spins), []);
  // A hidden button is not an answer the player can see.
  assert.deepEqual(pushfoldQuestionProblems(goodQuestion({
    actions: [...goodQuestion().actions, { action: 'raise', label: 'Raise', visible: false }],
  }), mtt), []);

  const problem = (overrides, game = mtt) => pushfoldQuestionProblems(goodQuestion(overrides), game).join(' | ');
  assert.match(problem({ actions: [...goodQuestion().actions, { action: 'raise', label: '3Raise 2.5 BB' }] }), /exactly two answer buttons, found 3: .*Raise 2\.5 BB/);
  assert.match(problem({ actions: [] }), /found 0: none/);
  assert.match(problem({ actions: [{ action: 'raise', label: '1Raise 2.5 BB' }, { action: 'fold', label: '2Fold' }] }), /fold plus all-in or fold plus call, found: other/);
  assert.match(problem({ actions: [{ action: 'allin', label: '1Push' }, { action: 'call', label: '2Call' }] }), /fold plus all-in or fold plus call/);
  assert.match(problem({ rangeInputs: 1 }), /no slider, found 1/);
  assert.match(problem({ sizingPresets: ['button "2.5x"', 'button "Pot"'] }), /no sizing preset row, found: button "2\.5x", button "Pot"/);
  assert.match(problem({ heroStackBb: 20 }), /8 to 13 BB, found 20 BB/);
  assert.match(problem({ heroStackBb: 7.5 }), /found 7\.5 BB/);
  assert.match(problem({ heroStackBb: NaN, heroStackAttribute: null, heroStackText: null }), /could not read the hero stack/);
  assert.match(problem({ playerCount: 9, heroStackBb: 8 }, spins), /3-handed table, found 9 players/);
  assert.match(problem({ heroStackBb: 13 }, spins), /6 to 12 BB, found 13 BB/);
  assert.match(problem({ street: 'flop' }), /preflop decision, found street "flop"/);
  assert.ok(pushfoldQuestionProblems(null, mtt).length >= 3);
});

test('a result is Correct or Incorrect with a visible explanation', () => {
  const good = { verdict: 'Incorrect', explanation: 'At 10 BB from the cutoff this hand is a profitable all-in.', explanationVisible: true, popup: 'true', label: 'Incorrect Answer Result' };
  assert.deepEqual(pushfoldResultProblems(good), []);
  assert.deepEqual(pushfoldResultProblems({ ...good, verdict: 'Correct' }), []);
  assert.match(pushfoldResultProblems({ ...good, verdict: '' }).join(' | '), /Correct or Incorrect result, found ""/);
  assert.match(pushfoldResultProblems({ ...good, explanation: 'Fold.' }).join(' | '), /expected an explanation, found 5 characters/);
  assert.match(pushfoldResultProblems({ ...good, explanationVisible: false }).join(' | '), /not visible/);
  assert.equal(pushfoldResultProblems(null).length, 3);
});

test('the workflow runs the suite signed in as the service account and pinned to the deployment', () => {
  const wf = read('.github/workflows/e2e-tests.yml');
  assert.match(wf, /options: \[[^\]]*\btraining-pushfold-live\b[^\]]*\]/);
  const job = wf.match(/^  training-pushfold-live:\n[\s\S]*?(?=^  [a-zA-Z0-9_-]+:\n|(?![\s\S]))/m)?.[0] || '';
  assert.ok(job, 'training-pushfold-live job missing');
  assert.match(job, /if: \$\{\{ inputs\.suite == 'training-pushfold-live' \}\}/);
  assert.match(job, /TEST_USER_EMAIL: \$\{\{ vars\.TEST_USER_EMAIL \|\| secrets\.TEST_USER_EMAIL \}\}/);
  assert.match(job, /TEST_USER_PASSWORD: \$\{\{ secrets\.TEST_USER_PASSWORD \}\}/);
  assert.match(job, /TRAINING_PUSHFOLD_LIVE_EXPECTED_SHA: \$\{\{ inputs\.expected_sha \}\}/);
  assert.match(job, /\^\[0-9a-f\]\{40\}\$/);
  assert.match(job, /node --test __tests__\/training-pushfold-live-suite\.test\.mjs/);
  assert.match(job, /npx playwright test --config=playwright\.training-pushfold-live\.config\.ts --project=training-pushfold-live-mobile-375 --workers=1/);
  assert.match(job, /uses: actions\/upload-artifact@v4\n\s+with:\n\s+name: training-pushfold-live-receipt\n\s+path: test-results\/training-pushfold-live\//);
  assert.match(job, /if: always\(\)\n\s+uses: actions\/upload-artifact@v4/);
  assert.doesNotMatch(job, /playwright\/\.auth|SERVICE_ROLE|schedule:/);
  // Manual only: the workflow has no schedule and this job no other trigger.
  assert.doesNotMatch(wf, /^\s*schedule:/m);
});

test('the live spec runs only through its own production config, at 375px, once', () => {
  const base = read('playwright.config.ts');
  assert.equal((base.match(/\/training-pushfold-live\\\.spec\\\.ts\$\//g) || []).length, 2);
  const live = read('playwright.training-pushfold-live.config.ts');
  assert.match(live, /baseURL: 'https:\/\/smarter\.poker'/);
  assert.match(live, /retries: 0/);
  assert.match(live, /workers: 1/);
  assert.match(live, /viewport: \{ width: 375, height: 812 \}/);
  assert.match(live, /trace: 'off'/);
  assert.match(live, /video: 'off'/);
  assert.match(live, /storageState: 'playwright\/\.auth\/user\.json'/);
  assert.match(live, /testMatch: \/training-pushfold-live\\\.spec\\\.ts\$\//);
});

test('the spec reads real selectors, saves viewport screenshots and clicks one answer per game', () => {
  const spec = read('e2e/training-pushfold-live.spec.ts');
  const table = read('src/components/training/games/UniversalDynamicTable.jsx');
  const arena = read('src/components/training/GodModeArena.jsx');
  const lobby = [
    'src/components/training/lobby/TrainingLobbyControls.jsx',
    'src/components/training/lobby/TrainingFiltersSheet.jsx',
    'src/components/training/lobby/TrainingGameCard.jsx',
  ].map(read).join('\n');
  // Every hook the spec relies on exists in the component it is read from.
  for (const [needle, source, name] of [
    ['data-training-ui="club-arena-table"', table, 'table root'],
    ['className="sp-club-gto-actions"', table, 'answer bar'],
    ['data-training-visual-state=', table, 'visual state'],
    ['data-training-player-count=', table, 'player count'],
    ['data-training-street=', table, 'street'],
    ['data-seat-stack-display="true"', table, 'seat stack'],
    ['data-seat-is-hero=', table, 'hero seat flag'],
    ['data-stack-bb=', table, 'stack in BB'],
    ['data-training-result-popup="true"', table, 'result popup'],
    ['data-training-feedback="verdict"', table, 'verdict'],
    ['data-training-feedback="explanation"', table, 'explanation'],
    ['data-selected-action=', table, 'selected action'],
    ['className="sp-arena-lobby__start"', arena, 'start button'],
    ['className="sp-arena-lobby__heading"', arena, 'intro heading'],
    ['data-testid="training-answer-save-error"', arena, 'save error'],
    ['data-open-filters-sheet="true"', lobby, 'filters button'],
    ['data-training-filters-sheet="true"', lobby, 'filter sheet'],
    ["label: 'Question Type'", lobby, 'question type group'],
    ['data-training-game-card=', lobby, 'game card'],
    ['data-training-answer-source=', lobby, 'card label'],
  ]) {
    assert.ok(source.includes(needle), `${name}: ${needle} is no longer in the component`);
  }
  assert.match(read('src/components/poker/ActionButton.jsx'), /data-action=\{action\}/);
  for (const selector of [
    '[data-training-ui="club-arena-table"]', '.sp-club-gto-actions [data-action]', '.sp-arena-lobby__start',
    '[data-seat-stack-display="true"]', 'input[type="range"]', '[data-training-result-popup][data-training-feedback="verdict"]',
    '[data-training-feedback="explanation"]', '[data-open-filters-sheet="true"]', '[data-training-filters-sheet="true"]',
  ]) {
    assert.ok(spec.includes(selector), `spec no longer reads ${selector}`);
  }
  assert.match(spec, /page\.goto\('\/hub\/training', /);
  assert.match(spec, /const arenaPath = `\/hub\/training\/arena\/\$\{game\.gameId\}`;/);
  assert.match(spec, /toContain\('Question Type'\)/);
  assert.match(spec, /toHaveText\('Computed Push\/Fold'\)/);
  assert.match(spec, /page\.screenshot\(\{ path: file, fullPage: false \}\)/);
  assert.match(spec, /saveViewport\(page, testInfo, `\$\{game\.gameId\}-question`\)/);
  assert.match(spec, /saveViewport\(page, testInfo, `\$\{game\.gameId\}-result`\)/);
  assert.match(spec, /route\.abort\('blockedbyclient'\)/);
  assert.match(spec, /expect\(guard\.spend/);
  assert.match(spec, /expect\(guard\.outsideWrites/);
  assert.match(spec, /TRAINING_PUSHFOLD_LIVE_EXPECTED_SHA/);
  // One answer per game, and nothing that moves on, buys or claims.
  assert.equal((spec.match(/await fold\.click\(\)/g) || []).length, 1);
  assert.equal((spec.match(/\.click\(\)/g) || []).length, 5, 'filters, option, show games, start, fold');
  assert.doesNotMatch(spec, /TEST_USER_PASSWORD|console\.log|data-training-next-decision|fullPage: true/);
});
