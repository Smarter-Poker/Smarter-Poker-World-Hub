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
  classifyTrainingConceptAuthRequest,
  installTrainingConceptNetworkGuard,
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
  rememberPublicTrainingDeals,
  trainingChoiceProblems,
  recordedTableProblems,
  conceptWriteAllowed,
  conceptDeliveryProblems,
  conceptQuestionProblems,
  conceptAnswerProblems,
  trainingDeliveryDiagnostic,
} from '../e2e/fixtures/trainingPushfoldLiveGuard.mjs';
import { pinned, pinnedSource } from './pinned-actions.mjs';

const SUPABASE = 'https://kuklfnapbkmacvwxktbh.supabase.co';
const APP = 'https://smarter.poker';
const CONCEPT_TEST_TITLE = 'psy-003: reviewed Cooler Cage concepts save one answer and advance once';
const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('delivery diagnostics retain the refusal code without URL parameters or private grading', () => {
  const value = trainingDeliveryDiagnostic(`${APP}/api/training/batch-preload?token=private&session=private`, 422, {
    code: 'TRAINING_QUESTION_REVIEW_REQUIRED', error: 'private detail', receipt: 'private',
    correctAnswer: 'a', question: { id: 'private', gradingReceipt: 'private' },
  });
  assert.deepEqual(value, { path: '/api/training/batch-preload', status: 422, code: 'TRAINING_QUESTION_REVIEW_REQUIRED', questionCount: 1 });
  assert.doesNotMatch(JSON.stringify(value), /private|token|session|receipt|correctAnswer/);
  assert.equal(trainingDeliveryDiagnostic('https://evil.example/api/training/batch-preload', 200, {}), null);
  assert.equal(trainingDeliveryDiagnostic(`${APP}/api/auth/session`, 200, {}), null);
  assert.equal(trainingDeliveryDiagnostic('not a URL', 200, {}), null);
  assert.equal(trainingDeliveryDiagnostic(`${APP}/api/training/get-question`, 200, { code: 'private detail' }).code, null);
  assert.equal(trainingDeliveryDiagnostic(`${APP}/api/training/get-question`, 200, { questions: [{}, {}] }).questionCount, 2);
});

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

test('the concept proof refuses third-party reads before the ordinary read classifier', () => {
  const scope = { firstPartyOnly: true };
  for (const method of ['GET', 'HEAD', 'OPTIONS', 'POST']) {
    for (const url of [
      'https://www.redditstatic.com/ads/pixel.js',
      'https://www.reddit.com/api/v2/pixel/conversion',
      'https://connect.facebook.net/en_US/fbevents.js',
      'https://www.googletagmanager.com/gtag/js',
      'https://smarter.poker.evil.example/api/training/get-question',
      'https://evilsmarter.poker/image.webp',
      'https://another-project.supabase.co/rest/v1/profiles',
      'http://smarter.poker/hub/training',
      'https://smarter.poker:8443/hub/training',
      'https://user:password@smarter.poker/hub/training',
      'not a URL',
    ]) assert.equal(classifyTrainingRequest(method, url, {}, scope), 'telemetry', `${method} ${url}`);
  }
  for (const url of [
    `${APP}/hub/training`, `${APP}/images/training/game.webp`,
    'https://ca-static.smarter.poker/cards/4color/As.webp',
    `${SUPABASE}/rest/v1/profiles`,
  ]) assert.equal(classifyTrainingRequest('GET', url, {}, scope), 'read', url);
  assert.equal(classifyTrainingRequest('POST', `${SUPABASE}/auth/v1/token?grant_type=refresh_token`, {}, scope), 'session');
  assert.equal(classifyTrainingRequest('POST', `${SUPABASE}/rest/v1/rpc/fn_club_invite_pending`, {}, scope), 'read');
  assert.equal(classifyTrainingRequest('POST', `${SUPABASE}/rest/v1/rpc/fn_club_invite_claim`, {}, scope), 'outside-write');
  assert.equal(classifyTrainingRequest('POST', `${APP}/api/training/record-question`, {}, scope), 'training-play');
  assert.equal(classifyTrainingRequest('POST', `${APP}/api/diamonds/spend`, {}, scope), 'spend');
  assert.equal(classifyTrainingRequest('PATCH', `${SUPABASE}/rest/v1/profiles`, {}, scope), 'outside-write');
  assert.equal(classifyTrainingRequest('GET', 'https://www.redditstatic.com/ads/pixel.js'), 'read', 'other suite modes retain their existing boundary');
});

test('concept authentication permits only normal auth and reviewed reads while blocking shell rewards', () => {
  for (const grant of ['password', 'refresh_token']) {
    assert.equal(classifyTrainingConceptAuthRequest('POST', `${SUPABASE}/auth/v1/token?grant_type=${grant}`), 'session');
  }
  assert.equal(classifyTrainingConceptAuthRequest('POST', `${APP}/api/auth/mfa/check-trusted`), 'session');
  assert.equal(classifyTrainingConceptAuthRequest('POST', `${SUPABASE}/rest/v1/rpc/get_my_full_profile`), 'read');
  assert.equal(classifyTrainingConceptAuthRequest('POST', `${SUPABASE}/rest/v1/rpc/fn_club_invite_pending`), 'read');
  assert.equal(classifyTrainingConceptAuthRequest('POST', `${SUPABASE}/rest/v1/rpc/fn_club_invite_claim`), 'outside-write');
  assert.equal(classifyTrainingConceptAuthRequest('POST', `${APP}/api/messenger/get-conversations`), 'read');
  for (const pathname of ['/api/rewards/daily-login', '/api/rewards/birthday-reward', '/api/auth/ensure-profile', '/api/rewards/eggs/evaluate']) {
    assert.equal(classifyTrainingConceptAuthRequest('POST', `${APP}${pathname}`), 'shell', pathname);
    assert.equal(classifyTrainingRequest('POST', `${APP}${pathname}`, {}, { firstPartyOnly: true }), 'shell', pathname);
    assert.equal(classifyTrainingConceptAuthRequest('GET', `${APP}${pathname}`), 'read', pathname);
  }
  for (const [method, url] of [
    ['POST', `${APP}/api/training/record-question`],
    ['POST', `${APP}/api/training/save-session`],
    ['POST', `${SUPABASE}/auth/v1/signup`],
    ['POST', `${SUPABASE}/auth/v1/token?grant_type=pkce`],
    ['POST', `${APP}/auth/v1/token?grant_type=refresh_token`],
    ['POST', 'https://ca-static.smarter.poker/rest/v1/rpc/get_my_full_profile'],
    ['PATCH', `${SUPABASE}/rest/v1/profiles`],
  ]) assert.equal(classifyTrainingConceptAuthRequest(method, url), 'outside-write', url);
  assert.equal(classifyTrainingConceptAuthRequest('POST', `${APP}/api/diamonds/spend`), 'spend');
  assert.equal(classifyTrainingConceptAuthRequest('GET', 'https://www.reddit.com/api/v2/pixel/conversion'), 'telemetry');
});

test('the installed concept auth transport aborts before dispatch and closes every socket', async () => {
  const routes = [];
  const sockets = [];
  const browserContext = {
    route: async (pattern, handler) => routes.push({ pattern, handler }),
    routeWebSocket: async (pattern, handler) => sockets.push({ pattern, handler }),
  };
  const report = await installTrainingConceptNetworkGuard(browserContext, { authOnly: true });
  assert.equal(routes[0].pattern, '**/*');
  assert.equal(sockets[0].pattern, '**/*');
  const invoke = async (method, url, body = null) => {
    const outcome = [];
    await routes[0].handler({
      request: () => ({ method: () => method, url: () => url, headers: () => ({}), postData: () => body }),
      fallback: () => outcome.push('next guard'),
      abort: reason => outcome.push(reason),
      continue: () => { throw new Error('the scope guard must not bypass a downstream guard'); },
    });
    return outcome;
  };
  assert.deepEqual(await invoke('GET', 'https://www.reddit.com/api/v2/pixel/conversion?token=secret'), ['blockedbyclient']);
  assert.deepEqual(await invoke('POST', `${APP}/api/rewards/daily-login`), ['blockedbyclient']);
  assert.deepEqual(await invoke('POST', `${APP}/api/rewards/birthday-reward`), ['blockedbyclient']);
  assert.deepEqual(await invoke('POST', `${APP}/api/training/record-question`), ['blockedbyclient']);
  assert.deepEqual(await invoke('POST', `${APP}/api/diamonds/spend`), ['blockedbyclient']);
  assert.deepEqual(await invoke('GET', `${APP}/hub`), ['next guard']);
  assert.deepEqual(await invoke('POST', `${SUPABASE}/auth/v1/token?grant_type=password`), ['next guard']);
  assert.deepEqual(await invoke('POST', `${APP}/api/auth/mfa/check-trusted`), ['next guard']);
  for (const [path, body] of [['front-door', { action: 'sign-in' }], ['sign-in-device', { reason: 'sign_in' }]]) {
    const url = APP + '/api/auth/' + path;
    assert.deepEqual(await invoke('POST', url, JSON.stringify(body)), ['next guard']);
    for (const denied of [null, '{}', '{"action":"signup"}', '{"reason":"seen"}', JSON.stringify({ ...body, extra: true })]) {
      assert.equal(classifyTrainingConceptAuthRequest('POST', url, {}, denied), 'outside-write');
    }
    assert.equal(classifyTrainingConceptAuthRequest('PUT', url, {}, JSON.stringify(body)), 'outside-write');
    assert.equal(classifyTrainingConceptAuthRequest('POST', url + '?x', {}, JSON.stringify(body)), 'outside-write');
    assert.equal(classifyTrainingRequest('POST', url, {}, { firstPartyOnly: true }), 'outside-write');
  }
  let closed = 0;
  for (const url of ['wss://kuklfnapbkmacvwxktbh.supabase.co/realtime/v1/websocket?apikey=secret', 'wss://tracking.example/socket']) {
    await sockets[0].handler({ url: () => url, close: () => { closed += 1; }, connectToServer: () => { throw new Error('socket reached the network'); } });
  }
  assert.equal(closed, 2);
  assert.equal(report.blockedThirdPartyRequests.length, 1);
  assert.equal(report.blockedShell.length, 2);
  assert.equal(report.blockedOutsideWrites.length, 1);
  assert.equal(report.blockedSpend.length, 1);
  assert.equal(report.blockedWebSockets.length, 2);
  assert.doesNotMatch(JSON.stringify(report), /secret|token=|apikey=/);
});

test('concept network scope is installed before sign-in and gameplay without changing other suites', () => {
  const auth = read('e2e/00-auth.setup.ts');
  const spec = read('e2e/training-pushfold-live.spec.ts');
  assert.match(auth, /import \{ installTrainingConceptNetworkGuard \} from '\.\/fixtures\/trainingPushfoldLiveGuard\.mjs'/);
  assert.doesNotMatch(auth, /import\('\.\/fixtures\/trainingPushfoldLiveGuard\.mjs'\)/, 'Playwright must load the mjs guard through its static transform boundary');
  const install = auth.indexOf('installTrainingConceptNetworkGuard(page.context(), { authOnly: true })');
  assert.ok(install > 0 && install < auth.indexOf('await openHubSignedIn(page'), 'auth must be guarded before navigation');
  assert.match(auth, /process\.env\.TRAINING_CONCEPTS_ONLY === '1'\s*\?/);
  assert.match(auth, /trainingConceptNetwork\.blockedSpend[\s\S]*?toEqual\(\[\]\)/);
  assert.match(auth, /trainingConceptNetwork\.blockedOutsideWrites[\s\S]*?toEqual\(\[\]\)/);
  assert.match(auth, /testInfo\.attach\('training-concept-auth-network'/);
  assert.match(spec, /if \(conceptOnly\) guard\.network = await installTrainingConceptNetworkGuard\(page\.context\(\)\);\s*else await installRealtimeSessionGuard/);
  assert.match(spec, /classifyTrainingRequest\(request\.method\(\), request\.url\(\), request\.headers\(\), \{ firstPartyOnly: conceptOnly \}\)/);
  assert.match(read('playwright.training-pushfold-live.config.ts'), /serviceWorkers: 'block'/);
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

// Authored protocol-only observations. These are not approved poker questions.
const choiceDeal = () => ({
  questionId: 'protocol-q', signedDelivery: true, heroPosition: 'CO', bigBlindChips: 100,
  stackVector: [{ position: 'CO', stackChips: 1000, committedChips: 0 }],
  options: [
    { id: 'fold', text: 'Fold' }, { id: 'call', text: 'Call 1 BB' },
    { id: 'raise', text: 'Raise To 2 BB' }, { id: 'allin', text: 'All-In 10 BB' },
  ],
});
const goodQuestion = (overrides = {}, deal = choiceDeal()) => ({
  questionId: deal.questionId, street: 'preflop', playerCount: 9,
  actions: deal.options.map(option => ({ optionId: option.id, action: option.id,
    label: option.text, choiceLabel: option.text, ariaLabel: option.text.replace(/\bBB\b/g, 'big blinds'),
    visible: true, disabled: false })),
  rangeInputs: 0, sizingPresets: [], heroStackBb: 10, heroStackAttribute: '10', heroStackText: '10 BB',
  ...overrides,
});

test('four visible genuine options match the signed delivery; duplicates and padding fail', () => {
  const deal = choiceDeal();
  const facts = goodQuestion();
  assert.deepEqual(trainingChoiceProblems(facts, deal), []);
  const problems = (question = facts, source = deal) => trainingChoiceProblems(question, source).join(' | ');
  assert.match(problems(facts, null), /missing signed server/);
  assert.match(problems(facts, { ...deal, signedDelivery: false }), /missing signed server/);
  assert.match(problems({ ...facts, questionId: 'another' }), /different server question/);
  assert.match(problems({ ...facts, actions: facts.actions.slice(0, 2) }), /exactly four answer buttons, found 2/);
  assert.match(problems({ ...facts, actions: [...facts.actions.slice(0, 3), facts.actions[0]] }), /option IDs are duplicated/);
  assert.match(problems(facts, { ...deal, options: deal.options.slice(0, 2) }), /four distinct genuine options/);
  assert.match(problems(facts, { ...deal, options: [...deal.options.slice(0, 3), deal.options[0]] }), /four distinct genuine options/);
  assert.match(problems(facts, { ...deal, options: deal.options.map((option, i) => i === 3 ? { ...option, text: ' fold  ' } : option) }), /four distinct genuine options/);
  for (const changed of [
    { optionId: 'invented' }, { choiceLabel: 'Check' }, { ariaLabel: 'Check' }, { disabled: true }, { visible: false },
  ]) assert.ok(trainingChoiceProblems({ ...facts, actions: [{ ...facts.actions[0], ...changed }, ...facts.actions.slice(1)] }, deal).length > 0, JSON.stringify(changed));
});

test('a preflop question retains four signed choices, explicit Fold, no sizing controls and the recorded short stack', () => {
  const [mtt, spins] = PUSHFOLD_GAMES;
  assert.deepEqual([mtt.gameId, mtt.minStackBb, mtt.maxStackBb, mtt.playerCount, mtt.tableChip], ['mtt-001', 8, 13, 9, '9-Max']);
  assert.deepEqual([spins.gameId, spins.minStackBb, spins.maxStackBb, spins.playerCount, spins.tableChip], ['spins-004', 6, 12, 3, '3-Max']);
  const deal = choiceDeal();
  assert.deepEqual(pushfoldQuestionProblems(goodQuestion(), mtt, deal), []);
  assert.deepEqual(pushfoldQuestionProblems(goodQuestion({ playerCount: 3 }), spins, deal), []);
  const problem = (overrides, source = deal) => pushfoldQuestionProblems(goodQuestion(overrides), mtt, source).join(' | ');
  assert.match(problem({ actions: goodQuestion().actions.slice(1) }), /no explicit Fold/);
  assert.match(problem({ actions: goodQuestion().actions.map(action => action.action === 'call' ? { ...action, label: 'Call' } : action) }), /explicit call action with its price/);
  assert.match(problem({ rangeInputs: 1 }), /no slider, found 1/);
  assert.match(problem({ sizingPresets: ['button "2.5x"'] }), /no sizing preset row/);
  assert.match(problem({ heroStackBb: NaN }), /could not read the hero stack/);
  assert.match(problem({ playerCount: 2 }), /9-handed table, found 2/);
  assert.match(problem({ street: 'flop' }), /preflop decision/);
  assert.match(problem({}, { ...deal, stackVector: [{ position: 'CO', stackChips: 2000 }] }), /8 to 13 BB, found 20/);
  assert.ok(pushfoldQuestionProblems(null, mtt, deal).length >= 3);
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
  assert.match(job, new RegExp(`uses: ${pinnedSource('actions/upload-artifact@v4')}\\n\\s+with:\\n\\s+name: training-pushfold-live-receipt\\n\\s+path: test-results\\/training-pushfold-live\\/`));
  assert.match(job, new RegExp(`if: always\\(\\)\\n\\s+uses: ${pinnedSource('actions/upload-artifact@v4')}`));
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
  const table = read('src/components/training/games/UniversalDynamicTable.jsx') + read('src/components/training/games/QuestionCardText.jsx');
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
  const legacySpec = spec.split("test('" + CONCEPT_TEST_TITLE + "'")[0];
  assert.equal((legacySpec.match(/await fold\.click\(\)/g) || []).length, 1);
  assert.equal((legacySpec.match(/\.click\(\)/g) || []).length, 14, 'seven play/lobby clicks plus two settings clicks, two glossary clicks, chart, hand inspection and next question');
  // The Pio games answer exactly one question each, the first answer shown.
  assert.equal((legacySpec.match(/await first\.click\(\)/g) || []).length, 1);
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
  assert.match(spec, /\.\.\.pushfoldTableProblems\(question, game, delivered\)/);
  for (const hook of ['data-training-seat-position', 'data-training-seat-folded', 'data-training-seat-action', 'data-preset-active-summary', 'data-training-question-text', 'data-training-structured-question', 'data-training-chart-depth', 'data-training-chart-opener', 'data-club-arena-street-pot-pill']) {
    assert.ok(spec.includes(hook), `spec no longer reads ${hook}`);
    assert.ok(table.includes(hook), `${hook} is no longer on the table`);
  }
  assert.doesNotMatch(spec, /TEST_USER_PASSWORD|console\.log|fullPage: true/);
});

// Independent synthetic table observations exercise source comparisons only.
const recordedFixture = ({ gameId = 'mtt-001', size = 9, hero = 'CO', raise = null, jam = null } = {}) => {
  const order = size === 9 ? ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO']
    : size === 6 ? ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'] : ['BTN', 'SB', 'BB'];
  const history = [];
  const rows = order.map((position, index) => {
    const stackChips = position === hero ? 1200 : 1500 + index * 100;
    let committedChips = position === 'SB' ? 50 : position === 'BB' ? 200 : 0;
    const active = [hero, 'SB', 'BB', raise, jam].includes(position);
    if (!active) history.push({ position, action: 'Fold' });
    if (position === raise) { committedChips = 200; history.push({ position, action: 'Raise', amount: 2 }); }
    if (position === jam) { committedChips = stackChips; history.push({ position, action: 'All-In', amount: stackChips / 100 }); }
    return { position, stackChips, committedChips, active, allIn: position === jam };
  });
  const deal = { ...choiceDeal(), questionId: 'table-q', street: 'preflop', heroPosition: hero,
    tableSize: size, bigBlindChips: 100, bigBlindAnteChips: 100, ante: 1,
    stackVector: rows, actionHistory: history };
  const facts = { questionId: deal.questionId, gameId, street: 'preflop', playerCount: size,
    tableChip: `NLH · ${size}-Max · 12 BB`, prompt: `${size}-Handed Tournament, 12 BB hero stack. ${raise ? `The ${raise === 'CO' ? 'Cutoff' : 'Small Blind'} raises to 2 BB.` : 'What is your best action?'}`,
    subtitle: '', tableText: '1 BB ANTE',
    pot: String(rows.reduce((sum, row) => sum + row.committedChips, 0) / 100),
    actions: goodQuestion().actions,
    seats: rows.map(row => ({ position: row.position, hero: row.position === hero, folded: !row.active,
      stackBb: (row.stackChips - row.committedChips) / 100, stackVisible: true,
      actionText: history.find(action => action.position === row.position)?.action === 'All-In' ? `ALL-IN ${row.stackChips / 100} BB`
        : history.find(action => action.position === row.position)?.action === 'Raise' ? 'RAISE 2 BB'
          : row.active ? '' : 'FOLD' })),
  };
  return { facts, deal };
};

test('prompt depth identifies the hero stack while raisers and all-in actors remain explicit', () => {
  assert.equal(promptOpenerSeat('Under The Gun moves all-in. Everyone folds.'), 'UTG');
  assert.equal(promptOpenerSeat('Folds to the Button, who moves all-in.'), 'BTN');
  assert.equal(promptRaiserSeat('Folds to the Cutoff, who raises to 2 BB.'), 'CO');
  assert.equal(promptOpenerSeat('Folds to the Cutoff, who raises to 2 BB.'), '');
  assert.deepEqual(promptDepthBb('9-Handed Tournament, 12 BB hero stack.'), { depth: 12, source: 'prompt' });
  assert.deepEqual(promptDepthBb('9-Handed, 12 BB Stacks.'), { depth: 12, source: 'prompt' });
  assert.equal(promptDepthBb('What is your action?', '').source, 'none');
});

test('every seat shows its distinct recorded remaining balance, including folded seats', () => {
  const { facts, deal } = recordedFixture();
  assert.deepEqual(recordedTableProblems(facts, deal), []);
  assert.deepEqual(pushfoldTableProblems(facts, PUSHFOLD_GAMES[0], deal), []);
  const problem = (changes = {}, source = deal) => recordedTableProblems({ ...facts, ...changes }, source).join(' | ');
  assert.match(problem({}, { ...deal, signedDelivery: false }), /missing signed server table/);
  assert.match(problem({}, { ...deal, stackVector: deal.stackVector.slice(1) }), /complete recorded seat balances/);
  assert.match(problem({}, { ...deal, stackVector: deal.stackVector.map(row => ({ ...row, stackChips: 2400 })) }), /starting stacks must be distinct/);
  assert.match(problem({}, { ...deal, bigBlindAnteChips: 0 }), /1 BB big blind ante/);
  assert.match(problem({ questionId: 'wrong' }), /table question differs/);
  assert.match(problem({ seats: facts.seats.slice(1) }), /seat count differs/);
  assert.match(problem({ seats: facts.seats.map(seat => ({ ...seat, stackBb: 12 })) }), /remaining stack must be/);
  const folded = facts.seats.find(seat => seat.folded);
  assert.match(problem({ seats: facts.seats.map(seat => seat === folded ? { ...seat, stackVisible: false } : seat) }), /recorded balance is not visible/);
  assert.match(problem({ seats: facts.seats.map(seat => seat === folded ? { ...seat, folded: false } : seat) }), /fold state differs/);
  assert.match(problem({ pot: '1.5' }), /center pot must be 2.5/);
  const invalid = pushfoldTableProblems({ ...facts, tableChip: 'Heads-Up', tableText: 'ICM SPR', subtitle: 'duplicate '.repeat(12) }, PUSHFOLD_GAMES[0], deal).join(' | ');
  for (const expected of [/9-Max/, /heads-up/, /ICM tag/, /SPR number/, /subtitle repeats/]) assert.match(invalid, expected);
});

test('a Call option does not imply an all-in; only recorded state controls the badge', () => {
  const first = recordedFixture();
  assert.ok(first.facts.actions.some(action => action.action === 'call'));
  assert.deepEqual(recordedTableProblems(first.facts, first.deal), []);
  const invented = { ...first.facts, seats: first.facts.seats.map(seat => seat.position === 'BB' ? { ...seat, actionText: 'ALL-IN 17 BB' } : seat) };
  assert.match(recordedTableProblems(invented, first.deal).join(' '), /BB all-in badge differs/);
  const jam = recordedFixture({ hero: 'SB', jam: 'UTG' });
  assert.deepEqual(recordedTableProblems(jam.facts, jam.deal), []);
  const wrong = { ...jam.facts, seats: jam.facts.seats.map(seat => seat.position === 'UTG' ? { ...seat, stackBb: 12, actionText: 'ALL-IN 9 BB' } : seat) };
  const problems = recordedTableProblems(wrong, jam.deal).join(' ');
  assert.match(problems, /UTG remaining stack must be 0/);
  assert.match(problems, /recorded 18 BB amount/);
  const notExhausted = { ...jam.deal, stackVector: jam.deal.stackVector.map(row => row.position === 'UTG' ? { ...row, committedChips: 900 } : row) };
  assert.match(recordedTableProblems(jam.facts, notExhausted).join(' '), /all-in does not exhaust/);
});

test('Resteal Wars retains named raise size, table and ante checks using recorded contributions', () => {
  const game = PUSHFOLD_GAMES.find(game => game.gameId === 'mtt-009');
  const fixture = recordedFixture({ gameId: game.gameId, size: 6, hero: 'BTN', raise: 'CO' });
  assert.deepEqual(pushfoldTableProblems(fixture.facts, game, fixture.deal), []);
  assert.equal(fixture.facts.pot, '4.5');
  const bad = { ...fixture.facts, prompt: '6-Handed Tournament, 12 BB hero stack. The Small Blind raises to 2 BB.',
    pot: '2.5', seats: fixture.facts.seats.map(seat => seat.position === 'CO' ? { ...seat, actionText: 'ALL-IN 17 BB' } : seat) };
  const problems = pushfoldTableProblems(bad, game, fixture.deal).join(' ');
  assert.match(problems, /prompt raiser differs/);
  assert.match(problems, /center pot must be 4.5/);
  assert.match(problems, /CO all-in badge differs/);
  const sb = recordedFixture({ gameId: game.gameId, size: 6, hero: 'BB', raise: 'SB' });
  assert.deepEqual(pushfoldTableProblems(sb.facts, game, sb.deal), []);
  assert.equal(sb.facts.pot, '4');
});

test('PKO, Ante Theft and three-handed game metadata remain explicit', () => {
  const pko = PUSHFOLD_GAMES.find(game => game.gameId === 'mtt-005');
  const ante = PUSHFOLD_GAMES.find(game => game.gameId === 'mtt-011');
  assert.deepEqual([pko.minStackBb, pko.maxStackBb, pko.playerCount], [6, 12, 6]);
  assert.deepEqual([ante.minStackBb, ante.maxStackBb, ante.playerCount], [8, 13, 9]);
  const spins = recordedFixture({ gameId: 'spins-004', size: 3, hero: 'BTN' });
  assert.deepEqual(pushfoldTableProblems(spins.facts, PUSHFOLD_GAMES[1], spins.deal), []);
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


test('observed public choices retain no receipt or answer and reject unsigned or padded delivery', () => {
  const fixture = recordedFixture();
  const question = { id: fixture.deal.questionId, options: choiceDeal().options, scenario: fixture.deal,
    correctAnswer: 'private', _gradingContext: { receipt: `eyJ2IjoyfQ.${'a'.repeat(43)}`, submissionId: 'test-only', snapshotKey: 'test-only' } };
  const observed = new Map();
  rememberPublicTrainingDeals(observed, { questions: [question] });
  const deal = observed.get(question.id);
  assert.equal(deal.signedDelivery, true);
  assert.deepEqual(trainingChoiceProblems(goodQuestion({ questionId: question.id }), deal), []);
  assert.equal(JSON.stringify(deal).includes('eyJ2IjoyfQ'), false);
  assert.equal(JSON.stringify(deal).includes('private'), false);
  rememberPublicTrainingDeals(observed, { question: { ...question, _gradingContext: undefined } });
  assert.match(trainingChoiceProblems(goodQuestion(), observed.get(question.id)).join(' '), /missing signed server/);
  rememberPublicTrainingDeals(observed, { question: { ...question, options: question.options.slice(0, 2) } });
  assert.match(trainingChoiceProblems(goodQuestion({ questionId: question.id }), observed.get(question.id)).join(' '), /four distinct genuine options/);
  const empty = new Map();
  rememberPublicTrainingDeals(empty, { code: 'TRAINING_QUESTION_REVIEW_REQUIRED', questions: [] });
  assert.equal(empty.size, 0);
  assert.match(trainingChoiceProblems(goodQuestion(), empty.get(question.id)).join(' '), /missing signed server/);
});

// Explicit protocol-only content. No production approval, review document or
// real account is loaded to exercise these observation and request guards.
function conceptFixture({ handOrdinal = 1, selectedAnswer = 'a' } = {}) {
  const reviewed = {
    id: 'protocol-only-cooler-concept', gameId: 'psy-003', level: 1,
    question: 'Which Detail Is Known?',
    scenario: { isPsychology: true, description: 'You Noticed That Your Attention Wandered.', context: '', action: '' },
    options: [
      { id: 'a', text: 'Your Attention Wandered' },
      { id: 'b', text: 'Your Next Result Is Guaranteed' },
      { id: 'c', text: 'Every Prior Decision Was Correct' },
      { id: 'd', text: 'The Session Must End In A Win' },
    ],
    correctAnswer: 'a',
    explanation: 'The scenario records wandering attention and does not establish any future result.',
  };
  const submission = {
    submissionId: 'protocol-submission', sessionId: 'protocol-session',
    attemptId: 'protocol-attempt', snapshotKey: 'protocol-snapshot',
    questionId: reviewed.id, gameId: 'psy-003', selectedAnswer,
    sessionTargetHands: 20, handOrdinal: 1, decisionOrdinal: 1,
    countsTowardCompletion: true, practiceOnly: false,
  };
  const deal = {
    questionId: reviewed.id, signedDelivery: true, gameId: 'psy-003', level: 1,
    source: 'PSYCHOLOGY_BANK', sourceClassification: 'CURATED',
    prompt: reviewed.question, description: reviewed.scenario.description, context: '', scenarioAction: '',
    options: structuredClone(reviewed.options), handOrdinal, decisionOrdinal: 1, targetHands: 20,
    solverEvidenceAvailable: false, hasHandData: false, privateGradingExposed: false,
  };
  const facts = {
    gameId: 'psy-003', kind: 'standalone-concept',
    prompt: reviewed.question, scenario: reviewed.scenario.description,
    text: reviewed.scenario.description + ' ' + reviewed.question + ' ' + reviewed.options.map(option => option.text).join(' '),
    tableCount: 0, cardCount: 0, seatCount: 0,
    progress: (handOrdinal - 1) * 5, viewportWidth: 375, overflow: false,
    actions: reviewed.options.map(option => ({
      optionId: option.id, choiceLabel: option.text, visible: true, disabled: false, width: 300, height: 44,
    })),
  };
  const payload = {
    success: true, idempotentReplay: false,
    submissionId: submission.submissionId, sessionId: submission.sessionId,
    attemptId: submission.attemptId, snapshotKey: submission.snapshotKey,
    handOrdinal: 1, decisionOrdinal: 1, countsTowardCompletion: true, practiceOnly: false,
    evidence: {
      isCorrect: selectedAnswer === reviewed.correctAnswer, solverVerified: false, evLossMeasured: false,
      evLoss: 0, selectedFrequency: null, optimalFrequency: null,
    },
    feedback: {
      correctAnswer: reviewed.correctAnswer, explanation: reviewed.explanation, solverVerified: false,
      gtoFrequencies: {}, frequencies: null, rawFrequencies: null, evData: null, actionEVs: null,
    },
  };
  const publicQuestion = {
    id: reviewed.id, gameId: reviewed.gameId, level: reviewed.level, question: reviewed.question,
    scenario: structuredClone(reviewed.scenario), options: structuredClone(reviewed.options),
    source: deal.source, sourceClassification: deal.sourceClassification,
    _gradingContext: {
      receipt: 'protocolOnly.' + 'a'.repeat(43),
      submissionId: submission.submissionId, sessionId: submission.sessionId,
      attemptId: submission.attemptId, snapshotKey: submission.snapshotKey,
      handOrdinal, decisionOrdinal: 1, sessionTargetHands: 20, solverEvidenceAvailable: false,
    },
  };
  return { reviewed, submission, deal, facts, payload, publicQuestion };
}

test('the concept write guard permits delivery and exactly one answer while refusing completion and spending', () => {
  for (const pathname of ['/api/training/get-question', '/api/training/reissue-questions']) {
    for (const answerCount of [0, 1]) assert.equal(conceptWriteAllowed('POST', pathname, answerCount), true);
  }
  assert.equal(conceptWriteAllowed('POST', '/api/training/record-question', 0), true);
  for (const count of [1, 2, -1, undefined, null, '0', NaN]) {
    assert.equal(conceptWriteAllowed('POST', '/api/training/record-question', count), false, String(count));
  }
  for (const method of ['GET', 'PUT', 'PATCH', 'DELETE', 'post']) {
    assert.equal(conceptWriteAllowed(method, '/api/training/record-question', 0), false, method);
  }
  for (const pathname of [
    '/api/training/save-progress', '/api/training/save-session', '/api/training/next-street',
    '/api/diamonds/spend', '/api/training/daily-bonus', '/rest/v1/rpc/award_diamonds_v2',
    '/api/training/record-question/extra', '/api/training/share',
  ]) assert.equal(conceptWriteAllowed('POST', pathname, 0), false, pathname);
});

test('all twenty concept ordinals retain the reviewed delivery and completed-question progress', () => {
  for (let handOrdinal = 1; handOrdinal <= 20; handOrdinal += 1) {
    const { reviewed, deal, facts } = conceptFixture({ handOrdinal });
    assert.deepEqual(conceptDeliveryProblems(deal, reviewed, handOrdinal), [], String(handOrdinal));
    assert.deepEqual(conceptQuestionProblems(facts, deal, reviewed, handOrdinal), [], String(handOrdinal));
  }
  const { reviewed, deal, facts } = conceptFixture({ handOrdinal: 2 });
  assert.equal(facts.progress, 5);
  assert.match(conceptQuestionProblems({ ...facts, progress: 10 }, deal, reviewed, 2).join(' '), /completed questions/);
});

test('concept delivery refuses absent signatures, a different reviewed source and wrong round bindings', () => {
  const { reviewed, deal } = conceptFixture();
  const problems = (change, source = reviewed) => conceptDeliveryProblems({ ...deal, ...change }, source, 1).join(' ');
  assert.match(conceptDeliveryProblems(null, reviewed, 1).join(' '), /missing signed concept/);
  assert.match(problems({ signedDelivery: false }), /missing signed concept/);
  assert.match(problems({}, null), /reviewed concept bank/);
  assert.match(problems({}, { ...reviewed, id: 'another-question' }), /reviewed concept bank/);
  assert.match(problems({}, { ...reviewed, gameId: 'psy-004' }), /reviewed concept bank/);
  for (const changed of [
    { gameId: 'psy-004' }, { level: 2 }, { source: 'SOLVER' },
    { sourceClassification: 'SOLVER_EXACT' }, { solverEvidenceAvailable: true },
    { solverEvidenceAvailable: undefined },
  ]) assert.match(problems(changed), /authored source/, JSON.stringify(changed));
  for (const changed of [{ handOrdinal: 2 }, { decisionOrdinal: 2 }, { targetHands: 19 }, { targetHands: undefined }]) {
    assert.match(problems(changed), /twenty-question round/, JSON.stringify(changed));
  }
  for (const changed of [{ hasHandData: true }, { privateGradingExposed: true }]) {
    assert.match(problems(changed), /hand data or private grading/);
  }
});

test('concept source comparisons refuse changed scenarios, prompts and duplicate or substituted choices', () => {
  const { reviewed, deal, facts } = conceptFixture();
  for (const key of ['prompt', 'description', 'context', 'scenarioAction']) {
    assert.match(conceptDeliveryProblems({ ...deal, [key]: 'Changed content' }, reviewed, 1).join(' '), /differs from its reviewed source/, key);
  }
  for (const options of [
    deal.options.slice(0, 2),
    [...deal.options.slice(0, 3), deal.options[0]],
    deal.options.map((option, index) => index === 3 ? { ...option, text: ' your attention wandered ' } : option),
    deal.options.map((option, index) => index === 0 ? { ...option, text: 'An unsupported substitute' } : option),
    deal.options.map((option, index) => index === 0 ? { ...option, id: 'invented' } : option),
    deal.options.map((option, index) => index === 0 ? { ...option, text: '' } : option),
  ]) assert.match(conceptDeliveryProblems({ ...deal, options }, reviewed, 1).join(' '), /four distinct choices/);
  for (const changed of [{ prompt: 'Different prompt' }, { scenario: 'Different scenario' }]) {
    assert.match(conceptQuestionProblems({ ...facts, ...changed }, deal, reviewed).join(' '), /differs from the signed delivery/);
  }
  for (const value of [deal.prompt, deal.description]) {
    assert.match(conceptQuestionProblems({ ...facts, text: facts.text + ' ' + value }, deal, reviewed).join(' '), /each appear once/);
    assert.match(conceptQuestionProblems({ ...facts, text: facts.text.replace(value, '') }, deal, reviewed).join(' '), /each appear once/);
  }
});

test('the concept screen refuses fabricated hand presentation and solver claims', () => {
  const { reviewed, deal, facts } = conceptFixture();
  for (const changed of [{ tableCount: 1 }, { cardCount: 2 }, { seatCount: 2 }]) {
    assert.match(conceptQuestionProblems({ ...facts, ...changed }, deal, reviewed).join(' '), /fabricated hand data/);
  }
  for (const claim of ['GTO', 'EV', 'PioSOLVER', 'solver', '22.25 BB', 'BTN', 'CO']) {
    assert.match(conceptQuestionProblems({ ...facts, text: facts.text + ' ' + claim }, deal, reviewed).join(' '), /solver claim/, claim);
  }
  for (const changed of [{ gameId: 'psy-004' }, { kind: 'recorded-hand' }]) {
    assert.match(conceptQuestionProblems({ ...facts, ...changed }, deal, reviewed).join(' '), /not a standalone reviewed/);
  }
});

test('concept choices remain distinct, enabled and at least 44px within the phone viewport', () => {
  const { reviewed, deal, facts } = conceptFixture();
  for (const actions of [facts.actions.slice(0, 3), [...facts.actions.slice(0, 3), facts.actions[0]]]) {
    assert.match(conceptQuestionProblems({ ...facts, actions }, deal, reviewed).join(' '), /four distinct answer buttons/);
  }
  for (const changed of [{ optionId: 'invented' }, { choiceLabel: 'Changed answer' }]) {
    assert.match(conceptQuestionProblems({ ...facts, actions: [{ ...facts.actions[0], ...changed }, ...facts.actions.slice(1)] }, deal, reviewed).join(' '), /differs from the signed option/);
  }
  for (const changed of [
    { visible: false }, { disabled: true }, { width: 43 }, { height: 43 },
    { width: NaN }, { height: Infinity }, { width: undefined }, { height: undefined },
  ]) {
    assert.match(conceptQuestionProblems({ ...facts, actions: [{ ...facts.actions[0], ...changed }, ...facts.actions.slice(1)] }, deal, reviewed).join(' '), /touch target/, JSON.stringify(changed));
  }
  for (const changed of [{ viewportWidth: 374 }, { overflow: true }, { overflow: undefined }]) {
    assert.match(conceptQuestionProblems({ ...facts, ...changed }, deal, reviewed).join(' '), /375px viewport/);
  }
  assert.match(conceptQuestionProblems({ ...facts, progress: 5 }, deal, reviewed).join(' '), /completed questions/);
});

test('concept observations flag private grading without retaining answers, explanations or transport credentials', () => {
  const { publicQuestion, reviewed } = conceptFixture();
  const observed = new Map();
  rememberPublicTrainingDeals(observed, { questions: [publicQuestion] });
  const clean = observed.get(reviewed.id);
  assert.deepEqual(conceptDeliveryProblems(clean, reviewed, 1), []);
  assert.equal(clean.privateGradingExposed, false);
  const secretValues = ['private-correct-answer', 'private-correct-text', 'private-explanation'];
  const exposed = {
    ...publicQuestion, correctAnswer: secretValues[0], correctAnswerText: secretValues[1],
    explanation: secretValues[2], gtoFrequencies: { a: 100 }, rawFrequencies: { a: 1 },
  };
  rememberPublicTrainingDeals(observed, { question: exposed });
  const safe = observed.get(reviewed.id);
  assert.equal(safe.signedDelivery, true);
  assert.equal(safe.privateGradingExposed, true);
  assert.match(conceptDeliveryProblems(safe, reviewed, 1).join(' '), /private grading/);
  assert.deepEqual(safe.options, reviewed.options);
  for (const key of ['receipt', '_gradingContext', 'submissionId', 'sessionId', 'attemptId', 'snapshotKey',
    'correctAnswer', 'correctAnswerText', 'explanation', 'gtoFrequencies', 'rawFrequencies']) {
    assert.equal(Object.hasOwn(safe, key), false, key);
  }
  for (const value of [...secretValues, publicQuestion._gradingContext.receipt,
    publicQuestion._gradingContext.submissionId, publicQuestion._gradingContext.sessionId,
    publicQuestion._gradingContext.attemptId, publicQuestion._gradingContext.snapshotKey]) {
    assert.equal(JSON.stringify(safe).includes(value), false, 'private value retained');
  }
  for (const key of ['correctAnswer', 'correctAnswerText', 'explanation', 'frequencies', 'gtoFrequencies', 'rawFrequencies', 'evData', 'actionEVs']) {
    rememberPublicTrainingDeals(observed, { question: { ...publicQuestion, [key]: 'private-marker' } });
    assert.equal(observed.get(reviewed.id).privateGradingExposed, true, key);
    assert.equal(JSON.stringify(observed.get(reviewed.id)).includes('private-marker'), false, key);
  }
  for (const key of ['frequency', 'ev', 'isCorrect']) {
    const options = publicQuestion.options.map((option, index) => index ? option : { ...option, [key]: 'private-option-marker' });
    rememberPublicTrainingDeals(observed, { question: { ...publicQuestion, options } });
    assert.equal(observed.get(reviewed.id).privateGradingExposed, true, key);
    assert.deepEqual(observed.get(reviewed.id).options, reviewed.options);
  }
});

test('concept observation flags invented cards, stacks and positions and refuses missing signed bindings', () => {
  const { publicQuestion, reviewed } = conceptFixture();
  const observe = (question) => {
    const values = new Map();
    rememberPublicTrainingDeals(values, { question });
    return values.get(reviewed.id);
  };
  const unknownSeats = [
    { position: 'UNKNOWN', stackChips: null, stackBb: null, committedChips: 0, active: true },
    { position: 'UNKNOWN', stackChips: null, stackBb: null, committedChips: 0, active: false },
  ];
  const canonicalUnknown = {
    ...publicQuestion, scenario: { ...publicQuestion.scenario, bigBlindChips: null, stackVector: unknownSeats },
  };
  assert.equal(observe(canonicalUnknown).hasHandData, false, 'canonical unknown/null seats are not a recorded hand');
  assert.deepEqual(conceptDeliveryProblems(observe(canonicalUnknown), reviewed, 1), []);
  for (const changed of [{ position: 'BB' }, { stackChips: 0 }, { stackBb: 100 }]) {
    const stackVector = [{ ...unknownSeats[0], ...changed }, unknownSeats[1]];
    assert.equal(observe({ ...canonicalUnknown, scenario: { ...canonicalUnknown.scenario, stackVector } }).hasHandData, true, JSON.stringify(changed));
  }
  for (const [key, value] of [['heroPosition', 'BTN'], ['villainPosition', 'CO'], ['heroStack', 100], ['villainStack', 100], ['pot', 6.5], ['heroCards', ['As', 'Kh']], ['board', ['2c', '3d', '4h']], ['stackVector', [{ stackChips: 10000 }]]]) {
    assert.equal(observe({ ...publicQuestion, scenario: { ...publicQuestion.scenario, [key]: value } }).hasHandData, true, key);
  }
  assert.equal(observe({ ...publicQuestion, heroCards: ['As', 'Kh'] }).hasHandData, true);
  for (const key of ['receipt', 'submissionId', 'snapshotKey']) {
    const deal = observe({ ...publicQuestion, _gradingContext: { ...publicQuestion._gradingContext, [key]: undefined } });
    assert.equal(deal.signedDelivery, false, key);
    assert.match(conceptDeliveryProblems(deal, reviewed, 1).join(' '), /missing signed concept/);
  }
});

test('concept acknowledgments bind either verdict to the exact reviewed answer and normal first decision', () => {
  for (const selectedAnswer of ['a', 'b']) {
    const { payload, submission, reviewed } = conceptFixture({ selectedAnswer });
    assert.deepEqual(conceptAnswerProblems(payload, submission, reviewed), []);
    assert.equal(payload.evidence.isCorrect, selectedAnswer === 'a');
  }
  const { payload, submission, reviewed } = conceptFixture();
  for (const key of ['submissionId', 'sessionId', 'attemptId', 'snapshotKey']) {
    for (const value of ['wrong-binding', undefined, '']) {
      assert.match(conceptAnswerProblems({ ...payload, [key]: value }, submission, reviewed).join(' '), new RegExp('different ' + key));
    }
    assert.match(conceptAnswerProblems(payload, { ...submission, [key]: undefined }, reviewed).join(' '), new RegExp('different ' + key));
  }
  for (const changed of [{ success: false }, { success: undefined }, { idempotentReplay: true }, { idempotentReplay: undefined }]) {
    assert.match(conceptAnswerProblems({ ...payload, ...changed }, submission, reviewed).join(' '), /not newly acknowledged/);
  }
  for (const changed of [
    { gameId: 'psy-004' }, { questionId: 'another-question' }, { sessionTargetHands: 19 },
    { handOrdinal: 2 }, { decisionOrdinal: 2 }, { countsTowardCompletion: false }, { practiceOnly: true },
  ]) assert.match(conceptAnswerProblems(payload, { ...submission, ...changed }, reviewed).join(' '), /first normal concept decision/, JSON.stringify(changed));
  for (const changed of [{ handOrdinal: 2 }, { decisionOrdinal: 2 }, { countsTowardCompletion: undefined }, { countsTowardCompletion: 1 }, { practiceOnly: true }, { practiceOnly: undefined }]) {
    assert.match(conceptAnswerProblems({ ...payload, ...changed }, submission, reviewed).join(' '), /first normal concept decision/, JSON.stringify(changed));
  }
});

test('concept acknowledgments refuse changed verdicts, explanations and solver or measured EV claims', () => {
  const { payload, submission, reviewed } = conceptFixture();
  const problems = (changed) => conceptAnswerProblems({ ...payload, ...changed }, submission, reviewed).join(' ');
  assert.match(conceptAnswerProblems(payload, { ...submission, selectedAnswer: 'invented' }, reviewed).join(' '), /reviewed answer/);
  assert.match(problems({ evidence: { ...payload.evidence, isCorrect: false } }), /reviewed answer/);
  for (const changed of [{ correctAnswer: 'b' }, { explanation: 'An unreviewed explanation' }, { explanation: undefined }]) {
    assert.match(problems({ feedback: { ...payload.feedback, ...changed } }), /reviewed answer/);
  }
  for (const changed of [
    { solverVerified: true }, { evLossMeasured: true }, { solverVerified: undefined }, { evLossMeasured: undefined },
    { selectedFrequency: 0 }, { optimalFrequency: 1 },
  ]) {
    assert.match(problems({ evidence: { ...payload.evidence, ...changed } }), /solver or measured EV/);
  }
  for (const changed of [
    { solverVerified: true }, { gtoFrequencies: { a: 100 } },
    { frequencies: {} }, { rawFrequencies: { a: 1 } }, { evData: { a: 1 } }, { actionEVs: { a: 1 } },
  ]) assert.match(problems({ feedback: { ...payload.feedback, ...changed } }), /solver or measured EV/);
  assert.ok(conceptAnswerProblems(null, submission, reviewed).length > 0);
  assert.ok(conceptAnswerProblems(payload, null, reviewed).length > 0);
});

test('concept-only dispatch reuses the service account and selects exactly eight reviewed concept tests', () => {
  const workflow = read('.github/workflows/e2e-tests.yml');
  const config = read('playwright.training-pushfold-live.config.ts');
  const job = workflow.match(/^  training-pushfold-live:\n[\s\S]*?(?=^  [a-zA-Z0-9_-]+:\n|(?![\s\S]))/m)?.[0] || '';
  assert.match(workflow, /training_concepts_only:\n\s+description:[^\n]*\n\s+type: boolean\n\s+default: false/);
  assert.match(job, /TRAINING_CONCEPTS_ONLY: \$\{\{ inputs\.training_concepts_only && '1' \|\| '0' \}\}/);
  assert.match(job, /if \[ "\$TRAINING_CONCEPTS_ONLY" = 1 \] && \[ "\$TRAINING_SCROLL_WEBKIT" = 1 \]/);
  assert.ok(config.includes('timeout: verifyConceptsOnly ? 120_000 : 240_000'));
  assert.match(config, /const verifyConceptsOnly = process\.env\.TRAINING_CONCEPTS_ONLY === '1'/);
  assert.ok(config.includes('const conceptTitle = /(?:psy-003: reviewed Cooler Cage|psy-001: reviewed Tilt Control|adv-006: reviewed EV Calculations|adv-013: reviewed Combo Counting|psy-019: reviewed Autopilot Escape|psy-020: reviewed Mind Master|psy-011: reviewed Session Stamina|psy-014: reviewed Bankroll Mind|psy-015: reviewed Winners Tilt) concepts save one answer and advance once$/'));
  assert.match(config, /grep: verifyConceptsOnly \? conceptTitle : verifySafariScroll \? \/mtt-001:\/ : undefined/);
  assert.match(config, /grepInvert: verifyConceptsOnly \? undefined : conceptTitle/);
  assert.match(config, /if \(verifyConceptsOnly && verifySafariScroll\) \{\s*throw new Error/);
  assert.doesNotMatch(job, /SERVICE_ROLE|playwright\/\.auth|schedule:/);
});

test('the concept live proof loads review evidence lazily and preserves one-answer sanitized scope', () => {
  const spec = read('e2e/training-pushfold-live.spec.ts');
  const start = spec.indexOf("test('" + CONCEPT_TEST_TITLE + "'");
  assert.ok(start > 0, 'the concept live test must be appended after the existing suites');
  const concept = spec.slice(start);
  const psychology = read('src/components/training/games/PsychologyTiltControlUI.jsx');
  assert.match(psychology, /<GTOQuestionCard/);
  const presenter = psychology + read('src/components/training/GTOQuestionCard.jsx');
  assert.equal((spec.match(new RegExp(CONCEPT_TEST_TITLE, 'g')) || []).length, 1);
  assert.doesNotMatch(spec.slice(0, start), /2026-12-09-cooler-cage\.json/);
  assert.match(concept, /fs\.readFileSync[\s\S]*docs\/training\/reviews\/2026-12-09-cooler-cage\.json/);
  assert.match(concept, /guardPage\(page, undefined, true\)/);
  assert.match(concept, /observePublicTrainingDeals\(page, deliveryResponses\)/);
  assert.match(concept, /name: 'Questions Under Review', exact: true/);
  assert.match(concept, /await awaitingReview\.isVisible\(\)[\s\S]*toBe\(false\)/);
  assert.match(concept, /page\.goto\('\/hub\/training\/arena\/mtt-003\?level=1&hands=20&start=1'/);
  assert.match(concept, /response\.status === 422 && response\.code === 'TRAINING_QUESTION_REVIEW_REQUIRED'/);
  assert.match(concept, /receipt\.unreviewedBank = \{ gameId: 'mtt-003'/);
  assert.match(concept, /conceptDeliveryProblems\(deal, reviewed\.get\(deal\.questionId\), deal\.handOrdinal\)/);
  assert.match(concept, /conceptQuestionProblems\(question, delivered, source, 1\)/);
  assert.match(concept, /conceptQuestionProblems\(nextQuestion, nextDeal, reviewed\.get\(nextDeal\.questionId\), 2\)/);
  assert.match(concept, /conceptAnswerProblems\(payload, submission, source\)/);
  assert.match(concept, /toBe\(20\)/);
  assert.ok(concept.includes('[...deals.keys()].filter(id => reviewed.get(id)?.gameId !== gameId)'));
  assert.ok(concept.includes("await verifyConceptRound(page, testInfo, 'psy-001')"));
  assert.ok(concept.includes("await verifyConceptRound(page, testInfo, 'psy-003')"));
  for (const id of ['adv-006', 'adv-013', 'psy-011', 'psy-014', 'psy-015', 'psy-019', 'psy-020']) {
    assert.ok(concept.includes(`await verifyConceptRound(page, testInfo, '${id}')`));
  }
  assert.match(concept, /toBe\(source\.correctAnswer\)/);
  assert.match(concept, /exactBinding: true/);
  assert.match(concept, /toContainText\('Question 2\/20'\)/);
  assert.match(concept, /toHaveAttribute\('aria-valuenow', '5'\)/);
  assert.equal((concept.match(/expect\(page\.locator\('\[data-play-full-hand-pio\]'\)\)\.toHaveCount\(0\)/g) || []).length, 3,
    'question, result and Next must omit hand practice for cardless concepts');
  assert.match(concept, /guard\.trainingPlay\.filter[\s\S]*toHaveLength\(1\)/);
  assert.match(concept, /process\.env\.TEST_USER_EMAIL \|\| ''/);
  assert.match(concept, /!\s*aliases\.some/);
  assert.match(concept, /receipt\.designatedIdentity = true/);
  assert.ok(concept.includes('writeReceipt(`${slug}-concepts`'));
  assert.equal((concept.match(/\.click\(\)/g) || []).length, 3, 'only optional Start, one answer, and one Next');
  for (const selector of ['data-training-ui="psychology-scenario"', 'data-training-answer-option="true"',
    'data-training-scenario-context="true"', 'data-training-question-kind', 'data-training-option-id',
    'data-training-feedback="verdict"', 'data-training-feedback="explanation"', 'data-training-next-decision']) {
    assert.ok(concept.includes(selector), selector + ' absent from the concept proof');
    assert.ok(presenter.includes(selector), selector + ' absent from the real presenter');
  }
  assert.match(spec, /if \(conceptOnly && !conceptWriteAllowed[\s\S]*?return route\.abort\('blockedbyclient'\)/);
  assert.match(spec, /conceptAnswers \+= 1;[\s\S]*?return route\.continue\(\)/);
  assert.doesNotMatch(concept, /route\.fulfill|page\.request|\.rpc\(|SERVICE_ROLE|TEST_USER_PASSWORD|console\.log/);
  assert.doesNotMatch(concept, /receipt\.[\w]+\s*=\s*(?:payload|submission)\s*;|\.\.\.payload|\.\.\.submission/);
});

test('Combo Counting live guard verifies the signed prompt, exact card notation and no exposed counts', () => {
  const { reviewed, publicQuestion, facts, submission, payload } = conceptFixture();
  const gameId = 'adv-013';
  const question = 'You Hold Kh Qh. The Board Is As Kd 7c. How Many Exact Combinations Remain In {AA, KK, AKs, AKo} After Removing Those Cards?';
  const scenario = { isConceptQuestion: true, isExactArithmetic: true, description: 'Count The Unblocked Two-Card Combinations' };
  const options = [10, 9, 8, 7].map((n, i) => ({ id: 'abcd'[i], text: n + ' Combos' }));
  Object.assign(reviewed, { gameId, question, scenario, options });
  Object.assign(publicQuestion, { gameId, question, scenario, options, source: 'CURATED_SCENARIO' });
  Object.assign(facts, { gameId, scenario: scenario.description, prompt: question.replace('You Hold', 'You Have') });
  facts.text = facts.scenario + ' ' + facts.prompt;
  facts.actions.forEach((action, i) => { action.choiceLabel = options[i].text; });
  const observe = () => {
    const deals = new Map();
    rememberPublicTrainingDeals(deals, { question: publicQuestion });
    return deals.get(reviewed.id);
  };
  const deal = observe();
  assert.deepEqual(conceptQuestionProblems(facts, deal, reviewed), []);
  assert.deepEqual(conceptAnswerProblems(payload, { ...submission, gameId }, reviewed), []);
  assert.ok(conceptQuestionProblems({ ...facts, prompt: facts.prompt.replace('Kh', 'Kd') }, deal, reviewed).length);
  assert.ok(conceptDeliveryProblems({ ...deal, source: 'PSYCHOLOGY_BANK' }, reviewed, 1).length);
  scenario.exactMathMetrics = { total: 10 };
  assert.equal(observe().privateGradingExposed, true);
});

test('shared limits packet keeps all three game identities separate through delivery and grading', () => {
  const { banks, packets } = JSON.parse(read('docs/training/reviews/2026-12-13-session-limits.json'));
  assert.deepEqual(Object.keys(banks).sort(), ['psy-011', 'psy-014', 'psy-015']);
  assert.equal(new Set(packets.map(p => p.question.id)).size, 90);
  for (const gameId of Object.keys(banks)) {
    const selected = packets.filter(p => p.question.gameId === gameId);
    assert.equal(selected.length, 30);
    const other = packets.find(p => p.question.gameId !== gameId).question;
    for (const { question } of selected) {
      const { deal, submission, payload } = conceptFixture();
      Object.assign(deal, {
        gameId, questionId: question.id, prompt: question.question, description: question.scenario.description,
        options: question.options.map(({ id, text }) => ({ id, text })).reverse(),
      });
      Object.assign(submission, { gameId, questionId: question.id, selectedAnswer: question.correctAnswer });
      Object.assign(payload.feedback, { correctAnswer: question.correctAnswer, explanation: question.explanation });
      assert.deepEqual(conceptDeliveryProblems(deal, question, 1), [], question.id);
      assert.deepEqual(conceptAnswerProblems(payload, submission, question), [], question.id);
      assert.ok(conceptDeliveryProblems(deal, other, 1).length);
      assert.ok(conceptAnswerProblems(payload, submission, other).length);
    }
  }
});
