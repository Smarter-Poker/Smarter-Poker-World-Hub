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
import {
  APP_ORIGIN,
  classifyRequest as classifyReadOnlyRequest,
  describeRequest,
  normaliseSha,
} from './bankrollLiveGuard.mjs';

export { APP_ORIGIN, describeRequest, normaliseSha };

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
// spins-004 the three-handed one.
export const PUSHFOLD_GAMES = Object.freeze([
  Object.freeze({ gameId: 'mtt-001', minStackBb: 8, maxStackBb: 13, playerCount: null }),
  Object.freeze({ gameId: 'spins-004', minStackBb: 6, maxStackBb: 12, playerCount: 3 }),
]);

export function classifyTrainingRequest(method, rawUrl, headers = {}) {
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

/**
 * Which of the two push/fold answers a button is. A first-in decision is
 * labelled Fold and an all-in ("Push", "Raise All-In"); facing an all-in the
 * product asks "Should you call?" and labels the same two answers Yes and No
 * (questionContract.mjs), and those buttons carry a generic data-action. So
 * the label decides, and data-action is only the fallback.
 */
export function pushfoldAnswerKind(dataAction, label) {
  // The button text starts with its keyboard-shortcut digit ("1Fold").
  const text = String(label || '').replace(/^\s*\d\s*/, '').trim().toLowerCase();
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
export function pushfoldQuestionProblems(facts, game) {
  const problems = [];
  const actions = (Array.isArray(facts?.actions) ? facts.actions : []).filter((action) => action?.visible !== false);
  const kinds = actions.map((action) => pushfoldAnswerKind(action?.action, action?.label));
  const found = actions.map((action, index) => `${kinds[index]} (data-action ${action?.action || '?'}, "${action?.label || ''}")`).join(', ') || 'none';
  if (actions.length !== 2) {
    problems.push(`expected exactly two answer buttons, found ${actions.length}: ${found}`);
  } else {
    const other = kinds.filter((kind) => kind !== 'fold');
    if (!kinds.includes('fold') || other.length !== 1 || !['allin', 'call'].includes(other[0])) {
      problems.push(`expected fold plus all-in or fold plus call, found: ${found}`);
    }
  }
  if (Number(facts?.rangeInputs) !== 0) problems.push(`expected no slider, found ${facts?.rangeInputs} input[type=range]`);
  const presets = Array.isArray(facts?.sizingPresets) ? facts.sizingPresets : [];
  if (presets.length > 0) problems.push(`expected no sizing preset row, found: ${presets.join(', ')}`);
  const stack = Number(facts?.heroStackBb);
  if (!Number.isFinite(stack)) {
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
