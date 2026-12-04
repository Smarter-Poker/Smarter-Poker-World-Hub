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
  promptDepthBb,
  promptOpenerSeat,
  promptRaiserSeat,
  pushfoldQuestionProblems,
  pushfoldResultProblems,
  pushfoldTableProblems,
  solverTableProblems,
  solverAccountingProblems,
  rememberPublicPioDeals,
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
  // What the arena actually renders: the shortcut digit after the label.
  assert.equal(pushfoldAnswerKind('bet', 'Yes1'), 'call');
  assert.equal(pushfoldAnswerKind('bet', 'No2'), 'fold');
  assert.equal(pushfoldAnswerKind('allin', 'All-In1'), 'allin');
  assert.equal(pushfoldAnswerKind('fold', 'Fold2'), 'fold');
  assert.equal(pushfoldAnswerKind('bet', 'Not Sure1'), 'other');
  assert.equal(pushfoldAnswerKind('bet', 'Bet 33% Pot'), 'other');
  assert.equal(pushfoldAnswerKind('raise', '1Raise 2.5 BB'), 'other');
  assert.equal(pushfoldAnswerKind('fold', ''), 'fold');
  assert.equal(pushfoldAnswerKind(null, null), 'other');
});

const goodQuestion = (overrides = {}) => ({
  street: 'preflop',
  playerCount: 9,
  actions: [{ action: 'allin', label: '1All-in' }, { action: 'fold', label: '2Fold' }],
  rangeInputs: 0,
  sizingPresets: [],
  heroStackBb: 10,
  heroStackAttribute: '10',
  heroStackText: '10 BB',
  ...overrides,
});

test('a push/fold question is two answers, no sizing controls and a short stack', () => {
  const [mtt, spins] = PUSHFOLD_GAMES;
  assert.deepEqual([mtt.gameId, mtt.minStackBb, mtt.maxStackBb, mtt.playerCount, mtt.tableChip], ['mtt-001', 8, 13, 9, '9-Max']);
  assert.deepEqual([spins.gameId, spins.minStackBb, spins.maxStackBb, spins.playerCount, spins.tableChip], ['spins-004', 6, 12, 3, '3-Max']);
  assert.deepEqual(pushfoldQuestionProblems(goodQuestion(), mtt), []);
  assert.match(pushfoldQuestionProblems(goodQuestion({ actions: [{ action: 'bet', label: '1Yes' }, { action: 'bet', label: '2No' }] }), mtt).join(' '), /explicit call action with its price/);
  for (const label of ['1Call $800', 'Call 800 CHIPS1', 'Call 8 BB2']) {
    assert.deepEqual(pushfoldQuestionProblems(goodQuestion({ actions: [{ action: 'call', label }, { action: 'fold', label: 'Fold2' }] }), mtt), []);
  }
  assert.match(pushfoldQuestionProblems(goodQuestion({ actions: [{ action: 'call', label: 'Call' }, { action: 'fold', label: 'Fold2' }] }), mtt).join(' '), /explicit call action with its price/);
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
  assert.match(problem({ playerCount: 2 }), /9-handed table, found 2 players/);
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
  // One answer per game, and only the scoped mobile drill advances once.
  assert.equal((spec.match(/await fold\.click\(\)/g) || []).length, 1);
  assert.equal((spec.match(/\.click\(\)/g) || []).length, 14, 'seven play/lobby clicks plus two settings clicks, two glossary clicks, chart, hand inspection and next question');
  // The Pio games answer exactly one question each, the first answer shown.
  assert.equal((spec.match(/await first\.click\(\)/g) || []).length, 1);
  assert.match(spec, /const SOLVER_GAMES = \[\s*\{ gameId: 'cash-025', tableSizes: \[2, 6\] \},\s*\{ gameId: 'cash-007', tableSizes: \[6\] \},\s*\{ gameId: 'cash-008', tableSizes: \[6\] \},\s*\{ gameId: 'cash-010', tableSizes: \[9\] \},\s*\{ gameId: 'cash-015', tableSizes: \[6\] \},\s*\{ gameId: 'cash-004', tableSizes: \[2, 6, 9\] \},\s*\{ gameId: 'spins-003', tableSizes: \[3\] \},\s*\{ gameId: 'spins-010', tableSizes: \[3\] \},\s*\{ gameId: 'mtt-003' \},\s*\{ gameId: 'mtt-010', tableSizes: \[9\] \},\s*\{ gameId: 'mtt-019', tableSizes: \[9\] \},\s*\{ gameId: 'spins-002', tableSizes: \[3\] \},\s*\{ gameId: 'adv-003', tableSizes: \[6\] \},\s*\];/);
  assert.match(spec, /solverTableProblems\(question, game\)/);
  assert.match(spec, /solverAccountingProblems\(question, deals\.get\(questionId\)\)/);
  for (const attribute of ['data-training-question-id', 'data-training-live-pot', 'data-training-chip-seat-index', 'data-training-chip-amount']) {
    assert.ok(table.includes(attribute) && spec.includes(attribute), attribute);
  }
  assert.match(spec, /toHaveText\('Solver Spots'\)/);
  assert.match(spec, /toMatch\(\/solver\/i\)/);
  // The intro is optional: the arena may go straight to the first question.
  assert.match(spec, /await expect\(start\.or\(table\)\.first\(\)/);
  assert.match(spec, /if \(introShown\) \{/);
  assert.match(spec, /\.\.\.pushfoldTableProblems\(question, game\)/);
  for (const hook of ['data-training-seat-position', 'data-training-seat-folded', 'data-training-seat-action', 'data-preset-active-summary', 'data-training-question-text', 'data-training-question-context', 'data-training-chart-depth', 'data-training-chart-opener', 'data-club-arena-street-pot-pill']) {
    assert.ok(spec.includes(hook), `spec no longer reads ${hook}`);
    assert.ok(table.includes(hook), `${hook} is no longer on the table`);
  }
  assert.doesNotMatch(spec, /TEST_USER_PASSWORD|console\.log|fullPage: true/);
});

// What the two live screens of 2026-11-30 showed, as the spec reads them.
const nineHandedSeats = (stack = 12) => ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'].map((position) => ({
  position, hero: position === 'SB', folded: !['SB', 'BB', 'UTG'].includes(position), stackBb: stack,
  actionText: position === 'UTG' ? 'ALL-IN 12 BB' : '',
}));
const goodJamTable = (overrides = {}) => ({
  tableChip: 'NLH · 9-Max · 12 BB',
  prompt: '9-Handed, 1 BB Ante, 12 BB Stacks. Under The Gun Moves All-In First To Act. Everyone Folds To You In The Small Blind; The Big Blind Is Still To Act. You Have AKs. Should You Call?',
  subtitle: 'SMALL BLIND • VS UNDER THE GUN ALL-IN • 12 BB • PREFLOP',
  seats: nineHandedSeats(),
  actions: [{ action: 'bet', label: '1Yes' }, { action: 'bet', label: '2No' }],
  pot: '14.5',
  chartDepth: 12,
  chartOpener: 'UTG',
  chartNode: 'facing_jam',
  tableText: '1 BB ANTE',
  ...overrides,
});

test('the prompt is read for who moved all-in and how deep the stacks are', () => {
  assert.equal(promptOpenerSeat('9-handed, 1 BB ante, 12 BB stacks. Under The Gun moves all-in first to act. Everyone folds to you in the Small Blind; the Big Blind is still to act.'), 'UTG');
  assert.equal(promptOpenerSeat('3-Handed, 1 BB Ante, 9 BB Stacks. Folds To The Small Blind, Who Moves All-In. You Are In The Big Blind And Close The Action.'), 'SB');
  assert.equal(promptOpenerSeat('Folds to MP+1, who moves all-in. Everyone folds to you in the Big Blind.'), 'MP+1');
  assert.equal(promptOpenerSeat('Folds to the Button, who moves all-in. The Small Blind folds. You are in the Big Blind.'), 'BTN');
  assert.equal(promptOpenerSeat('Action Folds To The Small Blind, Who Raises All-In. You Have 62s. Should You Call?'), 'SB');
  assert.equal(promptOpenerSeat('Action folds to you in CO at 12 BB effective. Push or Fold?'), '');
  assert.deepEqual(promptDepthBb('9-Handed, 1 BB Ante, 12 BB Stacks. Under The Gun...'), { depth: 12, source: 'prompt' });
  assert.deepEqual(promptDepthBb('Action folds to you in CO at 9.5 BB effective.'), { depth: 9.5, source: 'prompt' });
  assert.deepEqual(promptDepthBb('Every Stack Started The Hand With 12 BB. Under The Gun...'), { depth: 12, source: 'prompt' });
  assert.deepEqual(promptDepthBb('Action Folds To The Small Blind, Who Raises All-In.', 'BIG BLIND • VS SMALL BLIND ALL-IN • 9 BB • PREFLOP'), { depth: 9, source: 'subtitle' });
  assert.equal(promptDepthBb('Should you call?', 'PREFLOP').source, 'none');
});

test('the table must be the chart: size chip, equal stacks, the named all-in seat, a pot with the all-in in it', () => {
  const [mtt, spins] = PUSHFOLD_GAMES;
  assert.deepEqual(pushfoldTableProblems(goodJamTable(), mtt), []);
  const compact = goodJamTable({
    prompt: 'UTG moves all-in. You hold A♠ K♠ (small blind). Call or fold?',
    subtitle: '9-handed · 12 BB stacks · 1 BB ante',
    actions: [{ action: 'call', label: 'Call 1,150 CHIPS' }, { action: 'fold', label: 'Fold' }],
  });
  assert.deepEqual(pushfoldTableProblems(compact, mtt), []);
  assert.match(pushfoldTableProblems({ ...compact, subtitle: '9-handed · 11 BB stacks · 1 BB ante' }, mtt).join(' '), /drawn for 12 BB but the prompt says 11 BB/);
  const problem = (overrides, game = mtt) => pushfoldTableProblems(goodJamTable(overrides), game).join(' | ');

  // The live nine-handed screen: made-up stacks, "ALL-IN 9 BB", a 2.5 BB pot, SPR and ICM REF.
  const live = nineHandedSeats().map((seat, index) => ({ ...seat, stackBb: seat.hero ? 12 : [50, 0, 23, 45, 59, 26, 21, 24, 50][index], actionText: seat.position === 'UTG' ? 'ALL-IN 9 BB' : '' }));
  const seen = problem({
    seats: live, pot: '2.5', tableText: '1 BB ANTE SPR: 4.8 ICM',
    prompt: '9-Handed Table, 1 BB Big-Blind Ante, Every Stack Started The Hand With 12 BB. Under The Gun Is First To Act And Moves All-In. Everyone Between Folds. You Are In The Small Blind, With The Big Blind Still To Act Behind You. You Have AKs. Should You Call?',
    subtitle: 'SMALL BLIND • VS UNDER THE GUN • 9-HANDED TABLE, 1 BB BIG-BLIND ANTE, EVERY STACK STARTED THE HAND WITH 12 BB. UNDER THE GUN IS FIRST TO ACT AND MOVES ALL-IN. • PREFLOP',
  });
  assert.match(seen, /every seat must show 12 BB, found: .*UTG 45 BB/);
  assert.match(seen, /all-in badge must read ALL-IN 12 BB, found "ALL-IN 9 BB"/);
  assert.match(seen, /pot must be at least 14 BB, found 2\.5/);
  assert.match(seen, /ICM tag/);
  assert.match(seen, /SPR number/);
  assert.match(seen, /subtitle repeats the prompt/);

  // The live three-handed screen: "Heads-Up", two seats, the jammer called the button.
  const twoSeats = [
    { position: 'BTN/SB', hero: false, folded: false, stackBb: 31, actionText: 'ALL-IN' },
    { position: 'BB', hero: true, folded: false, stackBb: 9, actionText: '' },
  ];
  const spinsSeen = pushfoldTableProblems(goodJamTable({
    tableChip: 'NLH · Heads-Up · 9 BB', seats: twoSeats, pot: '2.5', chartDepth: 9, chartOpener: null, tableText: '1 BB ANTE SPR: 3.6',
    prompt: 'Action Folds To The Small Blind, Who Raises All-In. You Have 62s. Should You Call?',
    subtitle: 'BIG BLIND • VS BUTTON • ACTION FOLDS TO THE SMALL BLIND, WHO RAISES ALL-IN • PREFLOP',
  }), spins).join(' | ');
  assert.match(spinsSeen, /table chip to say 3-Max, found "NLH · Heads-Up · 9 BB"/);
  assert.match(spinsSeen, /says heads-up for a 3-handed game/);
  assert.match(spinsSeen, /expected 3 seats on the felt, found 2/);
  assert.match(spinsSeen, /neither the prompt nor the subtitle states the stack depth/);

  // The fixed three-handed table passes.
  assert.deepEqual(pushfoldTableProblems(goodJamTable({
    tableChip: 'NLH · 3-Max · 9 BB', chartDepth: 9, chartOpener: 'SB', pot: '11',
    prompt: '3-Handed, 1 BB Ante, 9 BB Stacks. Folds To The Small Blind, Who Moves All-In. You Are In The Big Blind And Close The Action. You Have 62s. Should You Call?',
    subtitle: 'BIG BLIND • VS SMALL BLIND ALL-IN • 9 BB • PREFLOP',
    seats: [
      { position: 'BTN', hero: false, folded: true, stackBb: 9, actionText: '' },
      { position: 'SB', hero: false, folded: false, stackBb: 9, actionText: 'ALL-IN 9 BB' },
      { position: 'BB', hero: true, folded: false, stackBb: 9, actionText: '' },
    ],
  }), spins), []);

  // One fault at a time.
  assert.match(problem({ seats: nineHandedSeats().map((seat) => (seat.position === 'UTG' ? { ...seat, actionText: '' } : seat.position === 'CO' ? { ...seat, actionText: 'ALL-IN 12 BB' } : seat)) }), /prompt says UTG moved all-in but the felt shows CO all-in/);
  assert.match(problem({ chartOpener: 'BTN' }), /table names BTN as the all-in seat, the prompt names UTG/);
  assert.match(problem({ chartDepth: 10 }), /drawn for 10 BB but the prompt says 12 BB/);
  assert.match(problem({ pot: '13.9' }), /at least 14 BB, found 13\.9/);
  assert.match(problem({ seats: nineHandedSeats().map((seat) => (seat.position === 'UTG' ? { ...seat, folded: true } : seat)) }), /all-in seat UTG is drawn folded/);
  assert.match(problem({ seats: nineHandedSeats().slice(0, 6) }), /expected 9 seats on the felt, found 6/);

  // First in: nobody is all-in and the pot is the blinds plus the ante.
  const firstIn = goodJamTable({
    prompt: 'Action Folds To You In The Cutoff At 12 BB Effective. You Have A5s. Push Or Fold?',
    subtitle: 'CUTOFF • FIRST IN • 12 BB • PREFLOP',
    actions: [{ action: 'allin', label: '1Push All-In' }, { action: 'fold', label: '2Fold' }],
    seats: nineHandedSeats().map((seat) => ({ ...seat, hero: seat.position === 'CO', actionText: '' })),
    pot: '2.5', chartOpener: null,
  });
  assert.deepEqual(pushfoldTableProblems(firstIn, mtt), []);
  assert.match(pushfoldTableProblems({ ...firstIn, pot: '14.5' }, mtt).join(' | '), /first in, the pot is the blinds plus the 1 BB ante \(2\.5 BB\), found 14\.5/);
});

test('Resteal Wars: the table shows the named raiser at 2 BB, nobody all-in, and the blinds, ante and raise in the pot', () => {
  const resteal = PUSHFOLD_GAMES.find((game) => game.gameId === 'mtt-009');
  assert.deepEqual([resteal.minStackBb, resteal.maxStackBb, resteal.playerCount, resteal.tableChip, resteal.facingRaise], [12, 25, 6, '6-Max', true]);
  const prompt = '6-handed, 1 BB ante, 15 BB stacks. Folds to the Cutoff, who raises to 2 BB. You are in the Button. You hold A5s. Every reply to the raise is all-in or fold: Push or Fold?';
  assert.equal(promptRaiserSeat(prompt), 'CO');
  assert.equal(promptRaiserSeat('6-handed, 1 BB ante, 12 BB stacks. Under The Gun raises to 2 BB first to act. You are in the Big Blind.'), 'UTG');
  assert.equal(promptOpenerSeat(prompt), '', 'a raise is not an all-in');
  const seats = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map((position) => ({
    position, hero: position === 'BTN', folded: ['UTG', 'HJ'].includes(position), stackBb: 15,
    actionText: position === 'CO' ? 'RAISE 2 BB' : '',
  }));
  const good = {
    tableChip: 'NLH · 6-Max · 15 BB', seats, pot: '4.5', chartNode: 'facing_raise', chartDepth: 15, chartOpener: 'CO',
    prompt, subtitle: 'BUTTON • VS CUTOFF RAISE TO 2 BB • 15 BB • PREFLOP', tableText: '1 BB ANTE',
  };
  assert.deepEqual(pushfoldTableProblems(good, resteal), []);
  const bad = pushfoldTableProblems({
    ...good, pot: '2.5', chartNode: 'first_in', chartOpener: 'HJ',
    seats: seats.map((seat) => (seat.position === 'CO' ? { ...seat, actionText: 'ALL-IN 15 BB' } : seat)),
  }, resteal).join(' | ');
  assert.match(bad, /not facing a raise/);
  assert.match(bad, /CO is shown all-in/);
  assert.match(bad, /expected exactly one raising seat, found 0/);
  assert.match(bad, /names HJ as the raiser, the prompt names CO/);
  assert.match(bad, /pot must be 4\.5 BB, found 2\.5/);
  // The small blind's raise already holds his 0.5 blind: the pot is 4 BB.
  const sbPrompt = '6-handed, 1 BB ante, 20 BB stacks. Folds to the Small Blind, who raises to 2 BB. You are in the Big Blind. You hold K9o. Every reply to the raise is all-in or fold: Push or Fold?';
  const sbSeats = seats.map((seat) => ({ ...seat, hero: seat.position === 'BB', folded: !['SB', 'BB'].includes(seat.position), stackBb: 20, actionText: seat.position === 'SB' ? 'RAISE 2 BB' : '' }));
  assert.deepEqual(pushfoldTableProblems({
    ...good, prompt: sbPrompt, seats: sbSeats, pot: '4', chartDepth: 20, chartOpener: 'SB',
    subtitle: 'BIG BLIND • VS SMALL BLIND RAISE TO 2 BB • 20 BB • PREFLOP',
  }, resteal), []);
});

test('PKO Bounty Hunter (mtt-005) and Ante Theft (mtt-011) are checked by the live push/fold guard', () => {
  const pko = PUSHFOLD_GAMES.find((game) => game.gameId === 'mtt-005');
  assert.deepEqual([pko.minStackBb, pko.maxStackBb, pko.playerCount, pko.tableChip], [6, 12, 6, '6-Max']);
  const pkoSeats = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'].map((position) => ({
    position, hero: position === 'BB', folded: ['UTG', 'HJ', 'BTN', 'SB'].includes(position), stackBb: 10,
    actionText: position === 'CO' ? 'ALL-IN 10 BB' : '',
  }));
  const pkoCall = {
    tableChip: 'NLH · 6-Max · 10 BB', seats: pkoSeats, pot: '12.5', chartNode: 'facing_jam', chartDepth: 10, chartOpener: 'CO',
    prompt: '6-handed, 1 BB ante, 10 BB stacks. PKO (+2.5 BB cash bounty per knockout). Folds to the Cutoff, who moves all-in. Everyone folds to you in the Big Blind, and you close the action. You hold KTs. Should you call?',
    subtitle: 'BIG BLIND • VS CUTOFF ALL-IN • 10 BB • PREFLOP', tableText: '1 BB ANTE Bounty: 2.5 BB (Scenario)',
    actions: [{ action: 'call', label: 'Yes', visible: true }, { action: 'fold', label: 'No', visible: true }],
  };
  assert.deepEqual(pushfoldTableProblems(pkoCall, pko), []);

  const ante = PUSHFOLD_GAMES.find((game) => game.gameId === 'mtt-011');
  assert.deepEqual([ante.minStackBb, ante.maxStackBb, ante.playerCount, ante.tableChip], [8, 13, 9, '9-Max']);
});


test('the Pio felt must match the specific dealt table, including the five-handed Bubble ICM solve', () => {
  const game = { gameId: 'mtt-003' };
  const bubble = { prompt: '5-Handed Tournament, 22.25 BB Stacks, Bubble ICM (5 Left, 4 Paid: 43.12 / 24.76 / 17.9 / 14.22), No Ante.',
    playerCount: 5, seats: Array(5).fill({}) };
  assert.deepEqual(solverTableProblems(bubble, game), []);
  assert.match(solverTableProblems({ ...bubble, playerCount: 6, seats: Array(6) }, game).join(' '), /prompt says 5-handed/);
  assert.match(solverTableProblems({ ...bubble, seats: Array(4) }, game).join(' '), /draws 4 seats/);
  assert.match(solverTableProblems({ ...bubble, prompt: 'Bubble ICM (5 Left, 4 Paid)' }, game).join(' '), /does not state/);
  assert.match(solverTableProblems({ prompt: '9-Handed Tournament', playerCount: 9, seats: Array(9) }, game).join(' '), /no eligible/);
  assert.match(solverTableProblems({ prompt: '5-Handed Cash', playerCount: 5, seats: Array(5) }, game).join(' '), /no eligible/);
  const headsUp = { prompt: 'Heads-Up Cash, 82.75 BB Stacks, No Rake.', playerCount: 2, seats: Array(2) };
  assert.deepEqual(solverTableProblems(headsUp, { gameId: 'cash-004' }), []);
  assert.match(solverTableProblems(headsUp, { gameId: 'cash-010', tableSizes: [9] }).join(' '), /no eligible/);
});


test('the Bubble ICM public deal owns the felt pot, raise totals, call odds and both remaining stacks', () => {
  const deal = { street: 'flop', tableSize: 5, pot: 5, toCall: 7.5, heroPosition: 'BTN', heroStack: 20,
    heroCommittedTotal: 7.5, villainPosition: 'BB', villainStack: 20, villainCommittedTotal: 15 };
  const felt = { street: 'flop', playerCount: 5, pot: '5', livePot: '27.5', tableText: 'Odds: 21%',
    prompt: '5-Handed Tournament. Flop Qs Td 2c (5 BB Pot): The Big Blind Bets 2.5 BB, You Raise To 7.5 BB, The Big Blind Raises To 15 BB.',
    seats: [{ hero: true, position: 'BTN', folded: false, stackBb: 12.5, committed: 7.5 },
      { hero: false, position: 'BB', folded: false, stackBb: 5, committed: 15 }] };
  assert.deepEqual(solverAccountingProblems(felt, deal), []);
  const bad = solverAccountingProblems({ ...felt, pot: '6', livePot: null, tableText: 'Odds: 56%',
    seats: [{ ...felt.seats[0], stackBb: 20, committed: 0 }, { ...felt.seats[1], stackBb: 45, committed: 2.5 }] }, deal);
  for (const label of ['center pot', 'pot including current bets', 'call pot odds', 'BTN chips behind', 'BB chips behind', 'BB chips committed']) {
    assert.ok(bad.some(problem => problem.startsWith(label)), label);
  }
  const jam = { ...deal, villainCommittedTotal: 20, toCall: 12.5 };
  assert.deepEqual(solverAccountingProblems({ ...felt, livePot: '32.5', tableText: 'Odds: 28%', seats: [
    felt.seats[0], { ...felt.seats[1], stackBb: 0, committed: 20 },
  ] }, jam), []);
});


test('the heads-up button posts the small blind and the three-handed button has its own seat', () => {
  for (const [tableSize, heroPosition, heroSeat, villainPosition, villainSeat] of [
    [2, 'SB', 'BTN/SB', 'BB', 'BB'], [2, 'BB', 'BB', 'BTN', 'BTN/SB'], [2, 'BTN/SB', 'BTN/SB', 'BB', 'BB'],
    [3, 'SB', 'SB', 'BTN', 'BTN'], [3, 'BTN', 'BTN', 'BB', 'BB'], [3, 'BTN/SB', 'BTN', 'SB', 'SB'],
  ]) {
    const deal = { tableSize, street: 'turn', heroPosition, villainPosition, heroStack: 9, villainStack: 13, heroCommittedTotal: 0, villainCommittedTotal: 0, pot: 4.5, toCall: 0 };
    const felt = { playerCount: tableSize, street: 'turn', prompt: 'Turn 5s (4.5 BB Pot).', pot: '4.5', livePot: '4.5', tableText: '', seats: [
      { hero: true, position: heroSeat, stackBb: 9, committed: 0 }, { hero: false, position: villainSeat, stackBb: 13, committed: 0 },
    ] };
    assert.deepEqual(solverAccountingProblems(felt, deal), []);
    assert.match(solverAccountingProblems({ ...felt, seats: [{ ...felt.seats[0], position: villainSeat }, felt.seats[1]] }, deal).join(' '), /missing active/);
  }
});


test('single, batch and reissued public deals use the canonical question ID and only retain felt inputs', () => {
  const scenario = { solverTableExplicit: true, street: 'flop', pot: 5, heroPosition: 'BB', villainPosition: 'SB', tableSize: 2,
    heroStack: 20, villainStack: 20, heroCommittedTotal: 0, villainCommittedTotal: 4, toCall: 4 };
  const deal = { id: 'public-question', _gradingContext: { submissionId: 'different-id' }, scenario };
  const remembered = new Map();
  for (const envelope of [{ question: deal }, { questions: [deal] }]) {
    remembered.clear();
    rememberPublicPioDeals(remembered, envelope);
    assert.deepEqual([...remembered.keys()], ['public-question']);
    const { solverTableExplicit, ...expected } = scenario;
    assert.deepEqual(remembered.get(deal.id), expected);
  }
});
