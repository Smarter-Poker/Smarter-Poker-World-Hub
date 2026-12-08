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
  const stated = text.match(/(\d+(?:\.\d+)?)\s*BB\s+(?:stacks|effective)/i)
    || text.match(/(?:with|at)\s+(\d+(?:\.\d+)?)\s*BB/i);
  if (stated) return { depth: Number(stated[1]), source: 'prompt' };
  const fromSubtitle = String(subtitle || '').match(/(?:^|[•·\-])\s*(\d+(?:\.\d+)?)\s*BB\b/i);
  if (fromSubtitle) return { depth: Number(fromSubtitle[1]), source: 'subtitle' };
  return { depth: NaN, source: 'none' };
}

/**
 * Judge the TABLE a push/fold question is drawn on: the right table size,
 * every seat on the chart depth, the all-in seat the prompt names, a pot that
 * holds the all-in, and no ICM tag. `facts` is what the spec read off the page.
 */
export function pushfoldTableProblems(facts, game) {
  const problems = [];
  const chip = String(facts?.tableChip || '');
  if (!chip.includes(game.tableChip)) problems.push(`expected the table chip to say ${game.tableChip}, found "${chip}"`);
  if (/heads[- ]?up/i.test(chip)) problems.push(`the table chip says heads-up for a ${game.playerCount}-handed game: "${chip}"`);
  const seats = Array.isArray(facts?.seats) ? facts.seats : [];
  if (seats.length !== game.playerCount) {
    problems.push(`expected ${game.playerCount} seats on the felt, found ${seats.length}: ${seats.map((seat) => seat.position).join(', ')}`);
  }
  const { depth, source } = promptDepthBb(facts?.prompt, facts?.subtitle);
  if (!Number.isFinite(depth)) {
    problems.push(`neither the prompt nor the subtitle states the stack depth (prompt "${String(facts?.prompt || '').slice(0, 160)}", subtitle "${facts?.subtitle || ''}")`);
    return problems;
  }
  if (source === 'subtitle' && !String(facts.subtitle).toLowerCase().startsWith(`${game.playerCount}-handed`)) {
    problems.push(`the hand facts must name the ${game.playerCount}-handed table: "${facts.subtitle}"`);
  }
  if (Number(facts?.chartDepth) !== depth) problems.push(`the table is drawn for ${facts?.chartDepth} BB but the prompt says ${depth} BB`);
  // Every plate shows what the seat started the hand with: the chart depth.
  const wrongStacks = seats.filter((seat) => Number(seat.stackBb) !== depth);
  if (wrongStacks.length > 0) {
    problems.push(`every seat must show ${depth} BB, found: ${wrongStacks.map((seat) => `${seat.position} ${seat.stackBb} BB`).join(', ')}`);
  }
  const actions = (Array.isArray(facts?.actions) ? facts.actions : []).filter((action) => action?.visible !== false);
  const facingJam = actions.some((action) => pushfoldAnswerKind(action?.action, action?.label) === 'call');
  const allInSeats = seats.filter((seat) => /all[- ]?in/i.test(String(seat.actionText || '')));
  const pot = Number(facts?.pot);
  if (game?.facingRaise) {
    // Resteal Wars: an earlier seat raised, nobody is all-in yet, and the
    // hero's two answers are the re-jam and the fold.
    const named = promptRaiserSeat(facts?.prompt);
    if (!named) problems.push(`the prompt does not say who raised: "${String(facts?.prompt || '').slice(0, 160)}"`);
    if (String(facts?.chartNode || '') !== 'facing_raise') problems.push(`the table is drawn as "${facts?.chartNode || 'nothing'}", not facing a raise`);
    if (facingJam) problems.push('facing a raise, but the answers are labelled as facing an all-in');
    if (allInSeats.length > 0) problems.push(`facing a raise, but ${allInSeats.map((seat) => seat.position).join(', ')} is shown all-in`);
    const raisers = seats.filter((seat) => /\braise\b/i.test(String(seat.actionText || '')));
    if (raisers.length !== 1) {
      problems.push(`expected exactly one raising seat, found ${raisers.length}: ${raisers.map((seat) => `${seat.position} "${seat.actionText}"`).join(', ') || 'none'}`);
    } else {
      const raiser = raisers[0];
      if (named && raiser.position !== named) problems.push(`the prompt says ${named} raised but the felt shows ${raiser.position} raising`);
      if (!new RegExp(`raise\\s+${String(game.raiseToBb).replace('.', '\\.')}\\s*BB`, 'i').test(raiser.actionText)) {
        problems.push(`the raise badge must read RAISE ${game.raiseToBb} BB, found "${raiser.actionText}"`);
      }
      if (raiser.folded) problems.push(`the raising seat ${raiser.position} is drawn folded`);
    }
    if (named && String(facts?.chartOpener || '') !== named) problems.push(`the table names ${facts?.chartOpener || 'nobody'} as the raiser, the prompt names ${named}`);
    if (named && !new RegExp(`raises to ${game.raiseToBb} BB\\b`, 'i').test(facts.prompt)) problems.push(`the prompt must say the raise size is ${game.raiseToBb} BB`);
    // Blinds 1.5 and the 1 BB ante, plus the raise less the blind the raiser had posted.
    const expectedPot = Math.round((2.5 + game.raiseToBb - (named === 'SB' ? 0.5 : 0)) * 100) / 100;
    if (named && Math.abs(pot - expectedPot) > 0.001) problems.push(`facing ${named}'s raise to ${game.raiseToBb} BB the pot must be ${expectedPot} BB, found ${facts?.pot}`);
  } else if (facingJam) {
    const named = promptOpenerSeat(facts?.prompt);
    if (!named) problems.push(`the prompt does not say who moved all-in: "${String(facts?.prompt || '').slice(0, 160)}"`);
    if (allInSeats.length !== 1) {
      problems.push(`expected exactly one all-in seat, found ${allInSeats.length}: ${allInSeats.map((seat) => `${seat.position} "${seat.actionText}"`).join(', ') || 'none'}`);
    } else {
      const jammer = allInSeats[0];
      if (named && jammer.position !== named) problems.push(`the prompt says ${named} moved all-in but the felt shows ${jammer.position} all-in`);
      if (!new RegExp(`all[- ]?in\\s+${String(depth).replace('.', '\\.')}\\s*BB`, 'i').test(jammer.actionText)) {
        problems.push(`the all-in badge must read ALL-IN ${depth} BB, found "${jammer.actionText}"`);
      }
      if (jammer.folded) problems.push(`the all-in seat ${jammer.position} is drawn folded`);
    }
    if (named && String(facts?.chartOpener || '') !== named) problems.push(`the table names ${facts?.chartOpener || 'nobody'} as the all-in seat, the prompt names ${named}`);
    if (facts?.chartNode !== 'facing_jam') problems.push('the table must identify a facing-jam decision');
    if (!(pot >= depth + 2)) problems.push(`facing a ${depth} BB all-in the pot must be at least ${depth + 2} BB, found ${facts?.pot}`);
  } else {
    if (allInSeats.length > 0) problems.push(`first in, but ${allInSeats.map((seat) => seat.position).join(', ')} is shown all-in`);
    if (pot !== 2.5) problems.push(`first in, the pot is the blinds plus the 1 BB ante (2.5 BB), found ${facts?.pot}`);
  }
  if (/\bICM\b/i.test(String(facts?.tableText || ''))) problems.push('the table shows an ICM tag on a chip-EV chart question');
  if (/\bSPR\b/i.test(String(facts?.tableText || ''))) problems.push('the table shows an SPR number on an all-in-or-fold question');
  const subtitle = String(facts?.subtitle || '');
  if (subtitle.length > 80) problems.push(`the subtitle repeats the prompt (${subtitle.length} characters): "${subtitle.slice(0, 120)}"`);
  return problems;
}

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
export function pushfoldQuestionProblems(facts, game) {
  const problems = [];
  const actions = (Array.isArray(facts?.actions) ? facts.actions : []).filter((action) => action?.visible !== false);
  const kinds = actions.map((action) => pushfoldAnswerKind(action?.action, action?.label));
  const visibleLabels = {
    fold: /^fold(?=\s|\d|$)/i,
    allin: /^all[- ]in(?=\s|\d|$)/i,
    call: /^call\s+(?:\$[\d,.]+|[\d,.]+\s*(?:bb|chips))/i,
  };
  for (const [index, action] of actions.entries()) {
    const kind = kinds[index];
    const label = String(action.label || '').trim().replace(/^\d\s*/, '');
    if (visibleLabels[kind] && (action.action !== kind || !visibleLabels[kind].test(label))) {
      problems.push(`expected an explicit ${kind} action${kind === 'call' ? ' with its price' : ''}, found "${action.label}" (data-action ${action.action})`);
    }
  }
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
  const street = new RegExp(`\\b${deal.street}\\s+(?:[2-9tjqka][chds]\\s+)+\\(([\\d.]+) BB Pot\\)`, 'i').exec(felt.prompt);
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
