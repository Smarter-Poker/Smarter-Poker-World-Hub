/**
 * Request guard for the training-pushfold-live production suite.
 *
 * The suite signs in as the platform service account, opens the Training
 * lobby and answers ONE question in each of two push/fold games on
 * https://smarter.poker. Answering a training question writes ordinary
 * training progress for that account, and that is all it may write. Every
 * request is classified before it leaves the browser:
 *
 *   read          - GET / HEAD / OPTIONS and the reviewed read-only POSTs and
 *                   RPCs of the bankroll-live guard. Continued.
 *   session       - the Supabase refresh-token grant. Continued.
 *   training-play - a non-GET to one of the Training arena's own play routes
 *                   (listed below; read from the arena's fetch calls).
 *                   Continued and listed in the receipt.
 *   spend         - any non-GET whose path names diamonds, a purchase, a
 *                   store, a gift, a bonus claim or a streak. ABORTED, and
 *                   the run fails: this suite never spends or claims anything.
 *   outside-write - any other non-GET to Supabase REST / RPC / Storage /
 *                   Functions / Auth or to this site's /api/. ABORTED, and the
 *                   run fails with the method and path: the suite touches
 *                   nothing but training play.
 *   shell         - a write the global signed-in shell makes on every page
 *                   (presence, profile ensure, rewards evaluation). ABORTED,
 *                   counted, and does not fail the run.
 *   telemetry     - any other non-GET (analytics beacons). ABORTED, counted.
 *
 * Plain .mjs so __tests__/training-pushfold-live-suite.test.mjs can test it.
 */
import { PIO_V31_GAME_CATALOG } from '../../src/lib/training/pioV31Catalog.mjs';
import { PIO_V31_SERVABLE_DATASETS } from '../../src/lib/training/pioV31Question.mjs';
import {
  APP_ORIGIN,
  classifyRequest as classifyReadOnlyRequest,
  describeRequest,
  normaliseSha,
} from './bankrollLiveGuard.mjs';

export { APP_ORIGIN, describeRequest, normaliseSha };

// The concept proof needs only the app, its Arena artwork origin, and its
// canonical Auth/data project. Keep this explicit: tracker GETs are network
// disclosures too, even though the ordinary live guard calls them reads.
const CONCEPT_ORIGINS = new Set([
  APP_ORIGIN,
  'https://ca-static.smarter.poker',
  'https://kuklfnapbkmacvwxktbh.supabase.co',
]);
const CONCEPT_SUPABASE_ORIGIN = 'https://kuklfnapbkmacvwxktbh.supabase.co';
// pages/hub/index.js invokes both on authenticated shell mount. They remain
// blocked and recorded; they are not actions the concept proof has selected.
const CONCEPT_SHELL_REWARDS = new Set([
  '/api/rewards/daily-login',
  '/api/rewards/birthday-reward',
]);

export function isTrainingConceptFirstPartyUrl(rawUrl) {
  try {
    const url = new URL(rawUrl);
    return url.protocol === 'https:' && !url.username && !url.password
      && CONCEPT_ORIGINS.has(url.origin);
  } catch {
    return false;
  }
}

/** Install before login/navigation; permitted requests retain their own guards. */
export async function installTrainingConceptNetworkGuard(context, { authOnly = false } = {}) {
  const report = {
    firstPartyOnly: true, blockedThirdPartyRequests: [], blockedWebSockets: [],
    blockedShell: [], blockedSpend: [], blockedOutsideWrites: [],
  };
  await context.route('**/*', route => {
    const request = route.request();
    const label = describeRequest(request.method(), request.url());
    if (!isTrainingConceptFirstPartyUrl(request.url())) {
      report.blockedThirdPartyRequests.push(label);
      return route.abort('blockedbyclient');
    }
    if (!authOnly) return route.fallback();
    // Only inspect the two fixed security events. Never read the password
    // exchange, bearer token or a response body into a verification receipt.
    const eventBody = SIGN_IN_EVENTS.has(request.url()) ? request.postData() : null;
    const kind = classifyTrainingConceptAuthRequest(request.method(), request.url(), request.headers(), eventBody);
    if (kind === 'read' || kind === 'session') return route.fallback();
    if (kind === 'shell') report.blockedShell.push(label);
    else if (kind === 'spend') report.blockedSpend.push(label);
    else if (kind === 'telemetry') report.blockedThirdPartyRequests.push(label);
    else report.blockedOutsideWrites.push(label);
    return route.abort('blockedbyclient');
  });
  // The one-answer concept proof does not depend on Realtime. Close all
  // sockets before a server connection, including first-party presence.
  await context.routeWebSocket('**/*', socket => {
    report.blockedWebSockets.push(describeRequest('WEBSOCKET', socket.url()));
    return socket.close();
  });
  return report;
}

// The non-GET routes the arena itself calls while a question is dealt and
// answered (GodModeArena.jsx and its trainer hook, read 2026-11-29).
export const TRAINING_PLAY_WRITES = Object.freeze([
  '/api/training/get-question',
  '/api/training/record-question',
  '/api/training/reissue-questions',
  '/api/training/next-street',
  '/api/training/save-progress',
  '/api/training/save-session',
]);

const SPEND_PATH = /diamond|purchase|checkout|stripe|payment|store|marketplace|unlock|redeem|gift|tip|boost|bonus|streak|freeze|wager|buy/i;

// What each game must deal. mtt-001 is the nine-handed push/fold game,
// spins-004 the three-handed one, mtt-009 (Resteal Wars) the six-handed
// re-jam game: an earlier seat raised to 2 BB and the hero re-jams or folds
// (`facingRaise`). `tableChip` is what the table-size chip above the felt
// must say.
export const PUSHFOLD_GAMES = Object.freeze([
  Object.freeze({ gameId: 'mtt-001', minStackBb: 8, maxStackBb: 13, playerCount: 9, tableChip: '9-Max' }),
  Object.freeze({ gameId: 'spins-004', minStackBb: 6, maxStackBb: 12, playerCount: 3, tableChip: '3-Max' }),
  Object.freeze({ gameId: 'mtt-009', minStackBb: 12, maxStackBb: 25, playerCount: 6, tableChip: '6-Max', facingRaise: true, raiseToBb: 2 }),
  Object.freeze({ gameId: 'mtt-005', minStackBb: 6, maxStackBb: 12, playerCount: 6, tableChip: '6-Max' }),
  Object.freeze({ gameId: 'mtt-011', minStackBb: 8, maxStackBb: 13, playerCount: 9, tableChip: '9-Max' }),
  Object.freeze({ gameId: 'mtt-020', minStackBb: 6, maxStackBb: 15, playerCount: 6, tableChip: '6-Max' }),
]);

const PROMPT_SEATS = Object.freeze([
  ['under the gun +1', 'UTG+1'], ['under the gun+1', 'UTG+1'], ['utg+1', 'UTG+1'],
  ['middle position +1', 'MP+1'], ['middle position+1', 'MP+1'], ['mp+1', 'MP+1'],
  ['under the gun', 'UTG'], ['middle position', 'MP'],
  ['hijack', 'HJ'], ['cutoff', 'CO'], ['small blind', 'SB'], ['button', 'BTN'],
  ['utg', 'UTG'], ['mp', 'MP'], ['hj', 'HJ'], ['co', 'CO'], ['btn', 'BTN'], ['sb', 'SB'],
]);

/** The seat the prompt says moved all-in, or '' when it names none. */
export function promptOpenerSeat(prompt) {
  const sentences = String(prompt || '').toLowerCase().split(/(?<=[.?!])\s+/);
  const sentence = sentences.find((part) => /all[- ]?in/.test(part)) || '';
  const lead = sentence.split(/all[- ]?in/)[0];
  for (const [words, seat] of PROMPT_SEATS) {
    if (lead.split(/[^a-z0-9+]+/).includes(words) || (words.includes(' ') && lead.includes(words))) return seat;
  }
  return '';
}

/** The seat the prompt says raised, or '' when it names none. */
export function promptRaiserSeat(prompt) {
  const sentences = String(prompt || '').toLowerCase().split(/(?<=[.?!])\s+/);
  const sentence = sentences.find((part) => /\braises to\b/.test(part)) || '';
  const lead = sentence.split(/\braises to\b/)[0];
  for (const [words, seat] of PROMPT_SEATS) {
    if (lead.split(/[^a-z0-9+]+/).includes(words) || (words.includes(' ') && lead.includes(words))) return seat;
  }
  return '';
}

/** The stack depth the prompt (or, failing that, the subtitle) states, in BB. */
export function promptDepthBb(prompt, subtitle = '') {
  const text = String(prompt || '');
  const stated = text.match(/(\d+(?:\.\d+)?)\s*BB\s+(?:stacks|effective|hero stack)/i)
    || text.match(/(?:with|at)\s+(\d+(?:\.\d+)?)\s*BB/i);
  if (stated) return { depth: Number(stated[1]), source: 'prompt' };
  const fromSubtitle = String(subtitle || '').match(/(?:^|[•·\-])\s*(\d+(?:\.\d+)?)\s*BB\b/i);
  if (fromSubtitle) return { depth: Number(fromSubtitle[1]), source: 'subtitle' };
  return { depth: NaN, source: 'none' };
}

/** Compare every plate and recorded opponent action with the signed public deal. */
export function recordedTableProblems(facts, deal) {
  if (!deal?.signedDelivery) return ['missing signed server table state'];
  const problems = [];
  const rows = Array.isArray(deal.stackVector) ? deal.stackVector : [];
  const bb = Number(deal.bigBlindChips);
  const seats = Array.isArray(facts?.seats) ? facts.seats : [];
  if (!Number.isSafeInteger(bb) || bb <= 0 || rows.length !== deal.tableSize || rows.length < 2
    || rows.some(row => !row.position || !Number.isInteger(row.stackChips) || row.stackChips <= 0
      || !Number.isInteger(row.committedChips) || row.committedChips < 0 || row.committedChips > row.stackChips)
    || new Set(rows.map(row => row.position)).size !== rows.length) return ['missing complete recorded seat balances'];
  if (new Set(rows.map(row => row.stackChips)).size !== rows.length) problems.push('recorded starting stacks must be distinct');
  if (facts?.questionId !== deal.questionId) problems.push('the table question differs from the signed server deal');
  if (facts?.street !== deal.street || facts?.playerCount !== deal.tableSize || seats.length !== rows.length) problems.push('the felt street or seat count differs from the signed server deal');
  const normalize = position => {
    const seat = String(position || '').toUpperCase();
    return deal.tableSize === 2 && ['BTN', 'BTN/SB', 'SB'].includes(seat) ? 'SB'
      : deal.tableSize === 3 && seat === 'BTN/SB' ? 'BTN' : seat;
  };
  if (new Set(seats.map(seat => normalize(seat.position))).size !== rows.length) problems.push('the felt has duplicate or missing seat positions');
  const history = Array.isArray(deal.actionHistory) ? deal.actionHistory : [];
  for (const row of rows) {
    const seat = seats.find(entry => normalize(entry.position) === normalize(row.position));
    if (!seat) { problems.push(`missing recorded ${row.position} seat`); continue; }
    const remainingBb = (row.stackChips - row.committedChips) / bb;
    if (seat.stackBb == null || !Number.isFinite(Number(seat.stackBb)) || Math.abs(Number(seat.stackBb) - remainingBb) > 0.005) problems.push(`${row.position} remaining stack must be ${remainingBb} BB, found ${seat.stackBb}`);
    if (seat.stackVisible !== true) problems.push(`${row.position} recorded balance is not visible, including folded seats`);
    if (seat.hero !== (normalize(row.position) === normalize(deal.heroPosition))) problems.push(`${row.position} hero flag differs from the signed server deal`);
    if (typeof row.active !== 'boolean' || seat.folded !== !row.active) problems.push(`${row.position} fold state differs from the recorded state`);
    const recorded = history.findLast(entry => normalize(entry.position ?? entry.actor) === normalize(row.position));
    const recordedAction = String(recorded?.action || (row.active === false ? 'fold' : '')).toLowerCase().replace(/[_ -]/g, '');
    const shown = String(seat.actionText || '').toLowerCase();
    // A Call choice never establishes that another player is all-in.
    const allIn = row.allIn === true || recorded?.allIn === true || recordedAction === 'allin';
    if (allIn && (row.active !== true || remainingBb !== 0)) problems.push(`${row.position} recorded all-in does not exhaust its actual stack`);
    if (!seat.hero && /all[- ]?in/i.test(shown) !== allIn) problems.push(`${row.position} all-in badge differs from the recorded action`);
    if (!seat.hero && !allIn && recordedAction && !shown.includes(recordedAction === 'fold' ? 'fold' : recordedAction)) problems.push(`${row.position} action badge differs from the recorded ${recordedAction} action`);
    const amountBb = Number(recorded?.amount ?? recorded?.size ?? recorded?.amountBb);
    if (!seat.hero && recorded && Number.isFinite(amountBb) && amountBb > 0
      && !new RegExp(`\\b${String(amountBb).replace('.', '\\.')}\\s*BB\\b`, 'i').test(shown)) problems.push(`${row.position} action badge must show its recorded ${amountBb} BB amount`);
  }
  const totalCommittedBb = rows.reduce((sum, row) => sum + row.committedChips, 0) / bb;
  const expectedCenter = deal.street === 'preflop' ? totalCommittedBb : Number(deal.pot);
  if (facts?.pot == null || !Number.isFinite(Number(facts.pot)) || Math.abs(Number(facts.pot) - expectedCenter) > 0.005) problems.push(`center pot must be ${expectedCenter} BB from the recorded state, found ${facts?.pot}`);
  if (deal.street !== 'preflop' && (facts?.livePot == null || !Number.isFinite(Number(facts.livePot)) || Math.abs(Number(facts.livePot) - totalCommittedBb) > 0.005)) problems.push(`pot including current bets must be ${totalCommittedBb} BB from recorded contributions`);
  if (/^(mtt|spins)-/.test(String(facts?.gameId || '')) && (deal.bigBlindAnteChips !== bb || Number(deal.ante) !== 1)) problems.push('tournament state must record a 1 BB big blind ante');
  return problems;
}

/** A chart game still proves its table, source line, ante and recorded balances. */
export function pushfoldTableProblems(facts, game, deal) {
  const problems = recordedTableProblems(facts, deal);
  const chip = String(facts?.tableChip || '');
  if (!chip.includes(game.tableChip)) problems.push(`expected the table chip to say ${game.tableChip}, found "${chip}"`);
  if (/heads[- ]?up/i.test(chip)) problems.push(`the table chip says heads-up for a ${game.playerCount}-handed game: "${chip}"`);
  if (facts?.playerCount !== game.playerCount) problems.push(`expected ${game.playerCount} seats on the felt, found ${facts?.playerCount}`);
  const { depth } = promptDepthBb(facts?.prompt, facts?.subtitle);
  const hero = deal?.stackVector?.find(seat => seat.position === deal.heroPosition);
  if (!Number.isFinite(depth)) problems.push('neither the prompt nor the subtitle states the hero starting stack depth');
  else if (!hero || Math.abs(depth - hero.stackChips / deal.bigBlindChips) > 0.005) problems.push('the prompt starting stack differs from the recorded hero stack');
  if (game?.facingRaise) {
    const named = promptRaiserSeat(facts?.prompt);
    const raise = deal?.actionHistory?.findLast(entry => /raise/i.test(String(entry.action)));
    if (!named || named !== (raise?.position ?? raise?.actor)) problems.push('the prompt raiser differs from the recorded raise');
    if (Number(raise?.amount ?? raise?.size ?? raise?.amountBb) !== game.raiseToBb) problems.push(`the recorded raise must be ${game.raiseToBb} BB`);
  }
  const recordedJam = deal?.actionHistory?.findLast(entry => /all[-_ ]?in/i.test(String(entry.action)) || entry.allIn === true);
  if (recordedJam && promptOpenerSeat(facts?.prompt) !== (recordedJam.position ?? recordedJam.actor)) problems.push('the prompt all-in actor differs from the recorded action');
  if (/\bICM\b/i.test(String(facts?.tableText || ''))) problems.push('the table shows an ICM tag on a chip-EV chart question');
  if (/\bSPR\b/i.test(String(facts?.tableText || ''))) problems.push('the table shows an SPR number on a preflop chart question');
  if (String(facts?.subtitle || '').length > 80) problems.push('the subtitle repeats the prompt');
  return problems;
}

export function classifyTrainingRequest(method, rawUrl, headers = {}, { firstPartyOnly = false } = {}) {
  if (firstPartyOnly && !isTrainingConceptFirstPartyUrl(rawUrl)) return 'telemetry';
  if (firstPartyOnly) {
    const url = new URL(rawUrl);
    // Installed public.fn_club_invite_pending() and its join-path helper
    // were inspected on 2026-12-09: both are STABLE SELECT-only functions.
    // The signed-in shell reads the caller's own pending invite on mount.
    if (String(method).toUpperCase() === 'POST' && url.origin === CONCEPT_SUPABASE_ORIGIN
      && url.pathname === '/rest/v1/rpc/fn_club_invite_pending') return 'read';
    if (String(method).toUpperCase() === 'POST' && url.origin === APP_ORIGIN
      && CONCEPT_SHELL_REWARDS.has(url.pathname)) return 'shell';
  }
  const base = classifyReadOnlyRequest(method, rawUrl, headers);
  if (base === 'read' || base === 'session' || base === 'shell' || base === 'telemetry') return base;
  // 'data-write' and the Bankroll Manager's 'provision' are both writes here.
  let url;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'outside-write';
  }
  if (SPEND_PATH.test(url.pathname)) return 'spend';
  if (url.origin === APP_ORIGIN && TRAINING_PLAY_WRITES.includes(url.pathname)) return 'training-play';
  return 'outside-write';
}

const SIGN_IN_EVENTS = new Map([
  [APP_ORIGIN + '/api/auth/front-door', JSON.stringify({ action: 'sign-in' })],
  [APP_ORIGIN + '/api/auth/sign-in-device', JSON.stringify({ reason: 'sign_in' })],
]);

/** Auth setup permits the normal sign-in security checks, never play/rewards. */
export function classifyTrainingConceptAuthRequest(method, rawUrl, headers = {}, eventBody = null) {
  if (!isTrainingConceptFirstPartyUrl(rawUrl)) return 'telemetry';
  const url = new URL(rawUrl);
  const verb = String(method).toUpperCase();
  if (SIGN_IN_EVENTS.has(rawUrl)) {
    return verb === 'POST' && eventBody === SIGN_IN_EVENTS.get(rawUrl) ? 'session' : 'outside-write';
  }
  if (verb === 'POST' && url.origin === CONCEPT_SUPABASE_ORIGIN
    && url.pathname === '/auth/v1/token'
    && ['password', 'refresh_token'].includes(url.searchParams.get('grant_type'))) return 'session';
  // The normal login handler must see the real MFA decision. Never suppress
  // it and rely on the client's error fallback to proceed past authentication.
  if (verb === 'POST' && url.origin === APP_ORIGIN
    && url.pathname === '/api/auth/mfa/check-trusted') return 'session';
  const kind = classifyTrainingRequest(method, rawUrl, headers, { firstPartyOnly: true });
  if (kind === 'training-play' || kind === 'session') return 'outside-write';
  if (kind === 'read' && verb === 'POST'
    && !(url.origin === CONCEPT_SUPABASE_ORIGIN && url.pathname.startsWith('/rest/v1/rpc/'))
    && !(url.origin === APP_ORIGIN && url.pathname.startsWith('/api/'))) return 'outside-write';
  return kind;
}

/** Narrow the concept proof to delivery and one answer, never completion/rewards. */
export function conceptWriteAllowed(method, pathname, answerCount) {
  if (method !== 'POST') return false;
  if (['/api/training/get-question', '/api/training/reissue-questions'].includes(pathname)) return true;
  return pathname === '/api/training/record-question' && answerCount === 0;
}

/**
 * Which of the two push/fold answers a button is. A first-in decision is
 * labelled Fold and an all-in ("Push", "Raise All-In"); facing an all-in the
 * product asks "Should you call?" and labels the same two answers Yes and No
 * (questionContract.mjs), and those buttons carry a generic data-action. So
 * the label decides, and data-action is only the fallback.
 */
export function pushfoldAnswerKind(dataAction, label) {
  // The button text carries its keyboard-shortcut digit. The arena renders
  // it AFTER the label ("Yes1", "No2", "All-In1", "Fold2", read from the
  // live receipts of 2026-12-01); older markup put it first ("1Fold"). Strip
  // either, or "yes1" never matches /^yes\b/ and the label is not read.
  const text = String(label || '').trim().replace(/^\d\s*/, '').replace(/\s*\d$/, '').trim().toLowerCase();
  if (/^no\b/.test(text) || /\bfold\b/.test(text)) return 'fold';
  if (/^yes\b/.test(text) || /\bcall\b/.test(text)) return 'call';
  if (/all[- ]?in|\bpush\b|\bjam\b|\bshove\b/.test(text)) return 'allin';
  const action = String(dataAction || '').toLowerCase();
  return ['fold', 'call', 'allin'].includes(action) ? action : 'other';
}

/**
 * Judge what the table showed for one push/fold question. Returns the list of
 * problems, each one naming what was actually found, so a single CI run says
 * what to fix. `facts` is what the spec read off the page.
 */
const choiceText = value => String(value ?? '').trim().replace(/\s+/g, ' ');

/** Keep public fields only; never retain a grading token or private answer in evidence. */
export function rememberPublicTrainingDeals(deals, payload) {
  for (const question of Array.isArray(payload?.questions) ? payload.questions : [payload?.question]) {
    if (!question?.id) continue;
    const scenario = question.scenario || {};
    const fields = ['street', 'pot', 'heroPosition', 'villainPosition', 'heroStack', 'villainStack',
      'heroCommittedTotal', 'villainCommittedTotal', 'toCall', 'tableSize', 'bigBlindChips', 'bigBlindAnteChips', 'ante'];
    deals.set(String(question.id), {
      ...Object.fromEntries(fields.map(field => [field, scenario[field]])),
      questionId: String(question.id),
      signedDelivery: /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(question._gradingContext?.receipt || '')
        && Boolean(question._gradingContext?.submissionId && question._gradingContext?.snapshotKey),
      options: (Array.isArray(question.options) ? question.options : []).map(option => ({ id: choiceText(option?.id), text: choiceText(option?.text) })),
      stackVector: (Array.isArray(scenario.stackVector) ? scenario.stackVector : []).map(({ position, stackChips, committedChips, active, allIn }) => ({ position, stackChips, committedChips, active, allIn })),
      actionHistory: (Array.isArray(scenario.actionHistory) ? scenario.actionHistory : []).map(({ position, actor, action, amount, size, amountBb, allIn }) => ({ position, actor, action, amount, size, amountBb, allIn })),
      ...(scenario.isPsychology === true || (question.gameId === 'adv-013' && scenario.isExactArithmetic === true) ? {
        gameId: question.gameId, level: question.level,
        prompt: choiceText(question.question), description: choiceText(scenario.description),
        context: choiceText(scenario.context), scenarioAction: choiceText(scenario.action),
        source: question.source, sourceClassification: question.sourceClassification,
        handOrdinal: question._gradingContext?.handOrdinal,
        decisionOrdinal: question._gradingContext?.decisionOrdinal,
        targetHands: question._gradingContext?.sessionTargetHands,
        solverEvidenceAvailable: question._gradingContext?.solverEvidenceAvailable,
        hasHandData: ['heroPosition', 'villainPosition', 'heroStack', 'villainStack', 'heroStackBb', 'villainStackBb', 'pot', 'stackDepth']
          .some(field => scenario[field] != null && scenario[field] !== '')
          || ['heroCards', 'boardCards', 'heroHand', 'board'].some(field =>
            [question[field], scenario[field]].some(value => Array.isArray(value) ? value.length > 0 : Boolean(value)))
          // Canonical curated policies can carry UNKNOWN/null seats. Those
          // contain no recorded hand and must never become a displayed table.
          || (scenario.stackVector || []).some(seat => (seat.position && seat.position !== 'UNKNOWN')
            || seat.stackChips != null || seat.stackBb != null),
        privateGradingExposed: ['correctAnswer', 'correctAnswerText', 'explanation', 'frequencies', 'gtoFrequencies', 'rawFrequencies', 'evData', 'actionEVs']
          .some(field => Object.hasOwn(question, field))
          || Object.hasOwn(scenario, 'exactMathMetrics') || Object.hasOwn(question, 'solverPolicy')
          || (question.options || []).some(option => ['frequency', 'ev', 'isCorrect'].some(field => Object.hasOwn(option, field))),
      } : {}),
    });
  }
}

/** Retain bounded delivery outcomes, never URL parameters, receipts or answer bodies. */
export function trainingDeliveryDiagnostic(rawUrl, status, payload) {
  let url;
  try { url = new URL(rawUrl); } catch { return null; }
  if (url.origin !== APP_ORIGIN || url.username || url.password
    || !['/api/training/get-question', '/api/training/batch-preload', '/api/training/reissue-questions'].includes(url.pathname)) return null;
  const code = typeof payload?.code === 'string' && /^TRAINING_[A-Z0-9_]{1,80}$/.test(payload.code) ? payload.code : null;
  return {
    path: url.pathname,
    status: Number.isInteger(status) && status >= 100 && status <= 599 ? status : null,
    code,
    questionCount: Array.isArray(payload?.questions) ? payload.questions.length : payload?.question ? 1 : 0,
  };
}

/**
 * Observe real API responses on the page's own origin; no requests are mocked.
 * @param {any} page
 * @param {Array<Record<string, unknown>> | null} [diagnostics]
 */
export function observePublicTrainingDeals(page, diagnostics = null) {
  const deals = new Map();
  page.on('response', async response => {
    const url = new URL(response.url());
    if (url.origin !== new URL(page.url()).origin || !['/api/training/get-question', '/api/training/batch-preload', '/api/training/reissue-questions'].includes(url.pathname)) return;
    const payload = await response.json().catch(() => null);
    const diagnostic = trainingDeliveryDiagnostic(response.url(), response.status(), payload);
    if (Array.isArray(diagnostics) && diagnostic && diagnostics.length < 20) diagnostics.push(diagnostic);
    if (response.ok()) rememberPublicTrainingDeals(deals, payload);
  });
  return deals;
}

/** Four visible choices must be the four distinct choices in this signed delivery. */
export function trainingChoiceProblems(facts, deal) {
  if (!deal?.signedDelivery) return ['missing signed server choice delivery'];
  const problems = [];
  const options = Array.isArray(deal.options) ? deal.options : [];
  const actions = (Array.isArray(facts?.actions) ? facts.actions : []).filter(action => action?.visible !== false);
  if (facts?.questionId !== deal.questionId) problems.push('the displayed choices belong to a different server question');
  if (options.length !== 4 || new Set(options.map(option => choiceText(option.id))).size !== 4
    || new Set(options.map(option => choiceText(option.text).toLowerCase())).size !== 4
    || options.some(option => !choiceText(option.id) || !choiceText(option.text))) problems.push('server delivery must contain four distinct genuine options');
  if (actions.length !== 4) problems.push(`expected exactly four answer buttons, found ${actions.length}`);
  if (new Set(actions.map(action => choiceText(action.optionId))).size !== 4) problems.push('rendered option IDs are duplicated or missing');
  for (const action of actions) {
    const option = options.find(entry => entry.id === action.optionId);
    if (!option) problems.push(`rendered option ${action.optionId || '(missing)'} is not in the signed delivery`);
    else {
      if (choiceText(action.choiceLabel) !== option.text) problems.push(`rendered label for ${option.id} differs from its server option`);
      if (choiceText(action.ariaLabel) !== option.text.replace(/\bBB\b/g, 'big blinds')) problems.push(`accessible label for ${option.id} differs from its server option`);
    }
    if (action.disabled === true) problems.push(`rendered option ${action.optionId} is disabled before answering`);
  }
  return problems;
}

/** Inspect each delivered concept without retaining its receipt or private answer. */
export function conceptDeliveryProblems(deal, reviewed, handOrdinal) {
  const problems = [];
  if (!deal?.signedDelivery) return ['missing signed concept delivery'];
  if (!reviewed || reviewed.id !== deal.questionId || !['psy-003', 'psy-001', 'adv-013', 'psy-011', 'psy-014', 'psy-015', 'psy-019', 'psy-020'].includes(reviewed.gameId)) return ['concept is not in the reviewed concept bank'];
  if (deal.gameId !== reviewed.gameId || Number(deal.level) !== 1 || deal.source !== (reviewed.gameId === 'adv-013' ? 'CURATED_SCENARIO' : 'PSYCHOLOGY_BANK')
    || deal.sourceClassification !== 'CURATED' || deal.solverEvidenceAvailable !== false) problems.push('concept delivery has the wrong game, level or authored source');
  if (deal.handOrdinal !== handOrdinal || deal.decisionOrdinal !== 1 || deal.targetHands !== 20) problems.push('concept delivery is not the expected opening hand in a twenty-question round');
  if (deal.hasHandData || deal.privateGradingExposed) problems.push('standalone concept exposed hand data or private grading');
  if (deal.prompt !== choiceText(reviewed.question) || deal.description !== choiceText(reviewed.scenario?.description)
    || deal.context !== choiceText(reviewed.scenario?.context) || deal.scenarioAction !== choiceText(reviewed.scenario?.action)) problems.push('delivered question or scenario differs from its reviewed source');
  const options = Array.isArray(deal.options) ? deal.options : [];
  if (options.length !== 4 || new Set(options.map(option => option.id)).size !== 4
    || new Set(options.map(option => choiceText(option.text).toLowerCase())).size !== 4
    || options.some(option => !option.id || !option.text || !reviewed.options?.some(expected => expected.id === option.id && choiceText(expected.text) === option.text))) problems.push('concept needs four distinct choices matching the reviewed source');
  return problems;
}

/** Compare the standalone screen with its signed delivery and reviewed source packet. */
export function conceptQuestionProblems(facts, deal, reviewed, handOrdinal = 1) {
  const problems = conceptDeliveryProblems(deal, reviewed, handOrdinal);
  if (!deal?.signedDelivery || !reviewed) return problems;
  const options = Array.isArray(deal.options) ? deal.options : [];
  if (facts?.gameId !== reviewed.gameId || facts?.kind !== 'standalone-concept') problems.push('the displayed game is not a standalone reviewed concept');
  const displayedPrompt = reviewed.gameId === 'adv-013' ? deal.prompt?.replace(/^You Hold /, 'You Have ') : deal.prompt;
  if (choiceText(facts?.prompt) !== displayedPrompt || choiceText(facts?.scenario) !== deal.description) problems.push('the displayed question or scenario differs from the signed delivery');
  const text = choiceText(facts?.text);
  for (const value of [displayedPrompt, deal.description]) {
    if (!value || text.split(value).length !== 2) problems.push('the question and recorded scenario must each appear once');
  }
  if (facts?.tableCount !== 0 || facts?.cardCount !== 0 || facts?.seatCount !== 0
    || /\b(?:GTO|EV|PioSOLVER|solver|\d+(?:\.\d+)?\s*BB|BTN|CO)\b/i.test(text)) problems.push('standalone concept shows fabricated hand data or a solver claim');
  const actions = Array.isArray(facts?.actions) ? facts.actions : [];
  if (actions.length !== 4 || new Set(actions.map(action => action.optionId)).size !== 4) problems.push('the concept screen must show four distinct answer buttons');
  for (const action of actions) {
    if (!options.some(option => option.id === action.optionId && option.text === choiceText(action.choiceLabel))) problems.push('a displayed concept choice differs from the signed option');
    if (action.visible !== true || action.disabled !== false || !Number.isFinite(action.height) || !Number.isFinite(action.width)
      || action.height < 44 || action.width < 44) problems.push('a concept choice is hidden, disabled or below its touch target');
  }
  if (facts?.progress !== (handOrdinal - 1) * 5) problems.push('concept progress does not count completed questions');
  if (facts?.viewportWidth !== 375 || facts?.overflow !== false) problems.push('concept screen does not fit the 375px viewport');
  return problems;
}

/** Validate the real acknowledgment in memory; callers retain no binding IDs or tokens. */
export function conceptAnswerProblems(payload, submission, reviewed) {
  const problems = [];
  if (payload?.success !== true || payload?.idempotentReplay !== false) problems.push('concept answer was not newly acknowledged');
  for (const key of ['submissionId', 'sessionId', 'attemptId', 'snapshotKey']) {
    if (!submission?.[key] || payload?.[key] !== submission[key]) problems.push(`answer acknowledgment has a different ${key}`);
  }
  if (!['psy-003', 'psy-001', 'adv-013', 'psy-011', 'psy-014', 'psy-015', 'psy-019', 'psy-020'].includes(reviewed?.gameId) || submission?.gameId !== reviewed.gameId || submission?.questionId !== reviewed?.id
    || submission?.sessionTargetHands !== 20 || submission?.handOrdinal !== 1 || submission?.decisionOrdinal !== 1
    || payload?.handOrdinal !== 1 || payload?.decisionOrdinal !== 1
    || submission?.countsTowardCompletion !== true || payload?.countsTowardCompletion !== true
    || submission?.practiceOnly !== false || payload?.practiceOnly !== false) problems.push('answer acknowledgment is not the first normal concept decision');
  if (!reviewed?.options?.some(option => option.id === submission?.selectedAnswer)
    || payload?.evidence?.isCorrect !== (submission?.selectedAnswer === reviewed?.correctAnswer)
    || payload?.feedback?.correctAnswer !== reviewed?.correctAnswer
    || choiceText(payload?.feedback?.explanation) !== choiceText(reviewed?.explanation)) problems.push('answer verdict or explanation differs from the reviewed answer');
  if (payload?.evidence?.solverVerified !== false || payload?.evidence?.evLossMeasured !== false
    || payload?.feedback?.solverVerified !== false || Object.keys(payload?.feedback?.gtoFrequencies || {}).length
    || payload?.evidence?.selectedFrequency != null || payload?.evidence?.optimalFrequency != null
    || payload?.feedback?.frequencies != null || payload?.feedback?.rawFrequencies != null
    || payload?.feedback?.evData != null || payload?.feedback?.actionEVs != null) problems.push('authored concept feedback claims solver or measured EV evidence');
  return problems;
}

export function pushfoldQuestionProblems(facts, game, deal) {
  const problems = trainingChoiceProblems(facts, deal);
  const actions = (Array.isArray(facts?.actions) ? facts.actions : []).filter(action => action?.visible !== false);
  if (!actions.some(action => pushfoldAnswerKind(action.action, action.label) === 'fold')) problems.push('the delivered preflop decision has no explicit Fold option to grade');
  const visibleLabels = { fold: /^fold(?=\s|\d|$)/i, allin: /^all[- ]in(?=\s|\d|$)/i, call: /^call\s+(?:\$[\d,.]+|[\d,.]+\s*(?:bb|chips))/i };
  for (const action of actions) {
    const kind = pushfoldAnswerKind(action.action, action.label);
    const label = String(action.label || '').trim().replace(/^\d\s*/, '');
    if (visibleLabels[kind] && (action.action !== kind || !visibleLabels[kind].test(label))) problems.push(`expected an explicit ${kind} action${kind === 'call' ? ' with its price' : ''}, found "${action.label}" (data-action ${action.action})`);
  }
  if (Number(facts?.rangeInputs) !== 0) problems.push(`expected no slider, found ${facts?.rangeInputs} input[type=range]`);
  const presets = Array.isArray(facts?.sizingPresets) ? facts.sizingPresets : [];
  if (presets.length > 0) problems.push(`expected no sizing preset row, found: ${presets.join(', ')}`);
  const hero = deal?.stackVector?.find(seat => seat.position === deal.heroPosition);
  const stack = hero ? hero.stackChips / Number(deal.bigBlindChips) : NaN;
  if (!Number.isFinite(Number(facts?.heroStackBb)) || !Number.isFinite(stack)) {
    problems.push(`could not read the hero stack (attribute "${facts?.heroStackAttribute ?? ''}", text "${facts?.heroStackText ?? ''}")`);
  } else if (stack < game.minStackBb || stack > game.maxStackBb) {
    problems.push(`expected a hero stack of ${game.minStackBb} to ${game.maxStackBb} BB, found ${stack} BB (text "${facts?.heroStackText ?? ''}")`);
  }
  if (game.playerCount !== null && Number(facts?.playerCount) !== game.playerCount) {
    problems.push(`expected a ${game.playerCount}-handed table, found ${facts?.playerCount} players`);
  }
  if (String(facts?.street || '') !== 'preflop') problems.push(`expected a preflop decision, found street "${facts?.street ?? ''}"`);
  return problems;
}

/** Judge the graded result shown after the answer. */
export function pushfoldResultProblems(result) {
  const problems = [];
  const verdict = String(result?.verdict || '').trim();
  if (!/^(correct|incorrect)$/i.test(verdict)) {
    problems.push(`expected a Correct or Incorrect result, found "${verdict}" (popup "${result?.popup ?? ''}", label "${result?.label ?? ''}")`);
  }
  const explanation = String(result?.explanation || '').trim();
  if (explanation.length < 20) {
    problems.push(`expected an explanation, found ${explanation.length} characters: "${explanation.slice(0, 120)}"`);
  }
  if (result?.explanationVisible !== true) problems.push('the explanation is in the page but not visible');
  return problems;
}

// The solver question builder starts every line with its validated public table
// size and format. Check that exact deal against both the felt and the catalog.
export function solverTableProblems(question, game) {
  const prompt = String(question.prompt || '');
  const prefix = /^(?:heads-up|(\d+)-handed)\s+(cash|spin|tournament)\b/i.exec(prompt);
  if (!prefix) return ['the solver prompt does not state the table size and format'];
  const dealt = Number(prefix[1] || 2);
  const format = { cash: 'cash', spin: 'spins', tournament: 'mtt' }[prefix[2].toLowerCase()];
  const catalogGame = PIO_V31_GAME_CATALOG[game.gameId];
  if (!catalogGame) return [`unknown Pio catalog game ${game.gameId}`];
  const formats = catalogGame.formats || ['cash'];
  const eligible = Object.values(PIO_V31_SERVABLE_DATASETS).flatMap(dataset => Object.values(dataset.families))
    .filter(family => family.format === format && formats.includes(family.catalogFormat || family.format));
  const problems = [];
  if (!eligible.some(family => family.tableSizes.includes(dealt)) || (game.tableSizes && !game.tableSizes.includes(dealt))) {
    problems.push(`${game.gameId} has no eligible ${dealt}-handed ${prefix[2]} solve`);
  }
  if (question.playerCount !== dealt || question.seats?.length !== dealt) {
    problems.push(`the solver prompt says ${dealt}-handed but the table reports ${question.playerCount} and draws ${question.seats?.length || 0} seats`);
  }
  return problems;
}

export function rememberPublicPioDeals(deals, payload) {
  for (const question of Array.isArray(payload?.questions) ? payload.questions : [payload?.question]) {
    if (!question?.id || !question.scenario?.solverTableExplicit) continue;
    const { street, pot, heroPosition, villainPosition, heroStack, villainStack, heroCommittedTotal, villainCommittedTotal, toCall, tableSize } = question.scenario;
    deals.set(String(question.id), { street, pot, heroPosition, villainPosition, heroStack, villainStack, heroCommittedTotal, villainCommittedTotal, toCall, tableSize });
  }
}

/** Compare the visible amounts against the independently delivered public decision. */
export function solverAccountingProblems(felt, deal) {
  if (!deal || !['flop', 'turn', 'river'].includes(deal.street)) return ['missing postflop solver deal'];
  const problems = [];
  if (deal.street !== felt.street || deal.tableSize !== felt.playerCount) problems.push('the felt street or seat count differs from the public deal');
  const expectAmount = (name, shown, expected) => {
    if (shown == null || !Number.isFinite(Number(shown)) || !Number.isFinite(expected) || Math.abs(Number(shown) - expected) > 0.005) {
      problems.push(`${name} should be ${expected}, found ${shown}`);
    }
  };
  const street = new RegExp(`\\b${deal.street}\\b[^()]*\\(([\\d.]+) BB Pot\\)`, 'i').exec(felt.prompt);
  expectAmount('prompt street-start pot', street?.[1], deal.pot);
  expectAmount('center pot', felt.pot, deal.pot);
  const livePot = deal.pot + deal.heroCommittedTotal + deal.villainCommittedTotal;
  expectAmount('pot including current bets', felt.livePot, livePot);
  const odds = /Odds:\s*(\d+)%/i.exec(felt.tableText);
  if (deal.toCall > 0) expectAmount('call pot odds (%)', odds?.[1], Math.round(100 * deal.toCall / (livePot + deal.toCall)));
  else if (odds) problems.push('pot odds shown with no wager to call');
  for (const [hero, position, start, committed] of [
    [true, deal.heroPosition, deal.heroStack, deal.heroCommittedTotal],
    [false, deal.villainPosition, deal.villainStack, deal.villainCommittedTotal],
  ]) {
    let seatName = position;
    if (deal.tableSize === 2 && ['BTN', 'SB'].includes(position)) seatName = 'BTN/SB';
    if (deal.tableSize === 3 && position === 'BTN/SB') seatName = 'BTN';
    const seat = felt.seats.find(s => s.hero === hero && s.position === seatName);
    if (!seat || seat.folded) problems.push(`missing active ${seatName} seat`);
    expectAmount(`${seatName} chips behind`, seat?.stackBb, start - committed);
    expectAmount(`${seatName} chips committed this street`, seat?.committed, committed);
  }
  return problems;
}
