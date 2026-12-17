/**
 * Straddles and bomb pots: the one place the straddle calculator's numbers
 * are computed.
 *
 * Everything here is exact arithmetic on the stated inputs:
 *
 *   straddled depth   = stack / straddle
 *   dead money        = small blind + big blind + straddle
 *                       + limpers already in x straddle
 *   steal breakeven   = risk / (risk + dead money)
 *                       risk = the raise total, less the raiser's own straddle
 *                       when the raiser is the straddler
 *   flop SPR (opened) = (stack - open) / (open x players to the flop
 *                       + forced bets that folded)
 *   bomb pot pool     = ante x players
 *   bomb pot SPR      = (stack - ante) / pool
 *   call equity       = call / (pool + bet + call)
 *
 * Until 2026-12-17 the page added an invented `VPIP x 2 x straddle` term to
 * the pot before computing the steal breakeven, the MCP tool answered for a
 * different, unstated raiser, and both reference tables carried typed-in flop
 * SPRs that no stated line reproduced. Every surface (the page, its Markdown
 * twin, the solved-spot card, the MCP tool and the `!straddle` stream
 * command) now calls this module.
 *
 * What it leaves out (callers must say so next to the numbers): hand ranges
 * and equity when called, position, rake, and any action after the raise. The
 * straddle TYPE changes who acts when, not any number here.
 */

export const STRADDLE_BLIND_LEVELS = Object.freeze([
  Object.freeze({ id: '1/3', label: '$1/$3 Base Blinds ($6 Straddle)', sb: 1, bb: 3, straddle: 6 }),
  Object.freeze({ id: '2/5', label: '$2/$5 Base Blinds ($10 Straddle)', sb: 2, bb: 5, straddle: 10 }),
  Object.freeze({ id: '5/10', label: '$5/$10 Base Blinds ($20 Straddle)', sb: 5, bb: 10, straddle: 20 }),
]);

export const STRADDLE_TYPES = Object.freeze([
  Object.freeze({ id: 'UTG_2X', label: 'UTG 2x Straddle' }),
  Object.freeze({ id: 'MISSISSIPPI_BTN', label: 'Mississippi Button 2x Straddle' }),
  Object.freeze({ id: 'SLEEPER', label: 'Sleeper Straddle' }),
]);

export const BOMB_FORMATS = Object.freeze([
  Object.freeze({ id: 'SINGLE_NLH', label: 'Single-Board NLH', boards: 1 }),
  Object.freeze({ id: 'DOUBLE_NLH', label: 'Double-Board NLH', boards: 2 }),
  Object.freeze({ id: 'DOUBLE_PLO4', label: 'Double-Board PLO4', boards: 2 }),
  Object.freeze({ id: 'DOUBLE_PLO5', label: 'Double-Board PLO5', boards: 2 }),
]);

export const STRADDLE_DEFAULTS = Object.freeze({
  blinds: '2/5',
  straddleType: 'MISSISSIPPI_BTN',
  stack: 1000,
  limpers: 0,
  /** The steal raise total, as a multiple of the straddle. */
  raiseMultiple: 3.5,
  /** 'straddler' raises on top of the straddle already posted; 'other' has nothing in. */
  raiser: 'straddler',
  bombAnte: 15,
  bombPlayers: 8,
  bombFormat: 'DOUBLE_PLO4',
});

/** One line, shown next to the numbers on every surface. */
export const STRADDLE_MODEL_LINE =
  'Method: Steal Breakeven = Risk / (Risk + Dead Money In The Pot). Flop SPR = Stack Behind / Flop Pot. Call Equity = Call / (Pot + Bet + Call). All Exact Arithmetic On The Inputs Shown.';

export const STRADDLE_NOT_MODELLED_LINE =
  'Not Modelled: Hand Ranges, Equity When Called, Position, Rake And Later Action. Straddle Type Changes Who Acts When, Not These Numbers.';

/** Parse a number and KEEP a legitimate zero. */
export function numberOr(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const first = (...values) => values.find((v) => v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === ''));

/**
 * "2/5" -> { sb: 2, bb: 5, straddle: 10 }; "2/5/20" sets the straddle too.
 * Anything unreadable returns null.
 */
export function parseBlinds(text) {
  const parts = String(text ?? '')
    .replace(/\$/g, '')
    .split('/')
    .map((p) => Number(p.trim()));
  if (parts.length < 2 || parts.length > 3) return null;
  if (parts.some((p) => !Number.isFinite(p) || p <= 0)) return null;
  const [sb, bb, straddle] = parts;
  return { sb, bb, straddle: straddle ?? bb * 2 };
}

const normaliseType = (value) => {
  const t = String(value ?? '').trim().toUpperCase();
  if (!t) return null;
  if (STRADDLE_TYPES.some((s) => s.id === t)) return t;
  if (t === 'UTG') return 'UTG_2X';
  if (t === 'BUTTON' || t === 'BTN' || t === 'MISSISSIPPI') return 'MISSISSIPPI_BTN';
  return null;
};

const normaliseFormat = (value) => {
  const f = String(value ?? '').trim().toUpperCase();
  return BOMB_FORMATS.some((b) => b.id === f) ? f : null;
};

/**
 * Map any surface's parameter names onto the module's input names. Accepts the
 * page's URL keys (blinds, type, stack, limpers, raise, ante, players, board,
 * and the older `format` when it names a bomb pot format), the long names the
 * Markdown renderer has always taken, and the MCP tool's snake_case arguments.
 */
export function straddleInputsFromQuery(q = {}) {
  const src = q || {};
  return {
    blinds: first(src.blinds),
    sb: first(src.sb, src.small_blind),
    bb: first(src.bb, src.big_blind),
    straddle: first(src.straddle, src.straddle_amount),
    straddleType: first(src.straddleType, src.type, src.straddle_type),
    stack: first(src.stack, src.effective_stack_dollars),
    limpers: first(src.limpers, src.limpers_in_pot),
    raiseMultiple: first(src.raiseMultiple, src.raise, src.steal_raise_multiple),
    raiser: first(src.raiser, src.steal_raiser),
    bombAnte: first(src.bombAnte, src.ante, src.bomb_pot_ante_dollars, src.bomb_ante),
    bombPlayers: first(src.bombPlayers, src.players, src.bomb_players),
    bombFormat: first(src.bombFormat, src.board, normaliseFormat(src.format) || undefined),
    boards: first(src.boards),
  };
}

/** Breakeven fold frequency of a bet that risks `risk` to win `pot`. */
export function breakevenFoldFraction(risk, pot) {
  const r = Math.max(0, Number(risk) || 0);
  const p = Math.max(0, Number(pot) || 0);
  if (r + p <= 0) return null;
  return r / (r + p);
}

/** Pot-odds equity needed to call `call` into `pot` that already holds a `bet`. */
export function callEquityFraction(pot, bet, call = bet) {
  const total = Number(pot) + Number(bet) + Number(call);
  if (!(total > 0)) return null;
  return Number(call) / total;
}

/**
 * Flop SPR after one open raise that is called.
 *
 * The line is stated, not assumed silently: a player with nothing posted
 * opens to `openTo`; the LAST forced bet (the straddle, or the big blind with
 * no straddle) calls; any further players to the flop are cold callers with
 * nothing posted; every other forced bet folds and stays in the pot.
 */
export function openedPotFlopSpr({ stack, sb, bb, straddle = 0, openTo, playersToFlop = 2 }) {
  const n = clamp(Math.round(Number(playersToFlop) || 2), 2, 10);
  const forced = [Number(sb) || 0, Number(bb) || 0, Number(straddle) || 0].filter((x) => x > 0);
  const lastForced = forced.length ? forced[forced.length - 1] : 0;
  const foldedForced = forced.reduce((a, b) => a + b, 0) - lastForced;
  const open = Math.max(lastForced, Number(openTo) || 0);
  const pot = open * n + foldedForced;
  const behind = Math.max(0, Number(stack) - open);
  return { playersToFlop: n, openTo: open, flopPot: pot, stackBehind: behind, spr: pot > 0 ? behind / pot : null };
}

/** Bomb pot pool, SPR and the equity needed to call a bet of `betFraction` pot. */
export function solveBombPot({ stack, ante, players, betFraction = 1 }) {
  const safeAnte = Math.max(0, numberOr(ante, STRADDLE_DEFAULTS.bombAnte));
  const safePlayers = clamp(Math.round(numberOr(players, STRADDLE_DEFAULTS.bombPlayers)), 2, 10);
  const stackRaw = numberOr(stack, STRADDLE_DEFAULTS.stack);
  const safeStack = stackRaw > 0 ? stackRaw : STRADDLE_DEFAULTS.stack;
  const pool = safeAnte * safePlayers;
  const stackBehind = Math.max(0, safeStack - safeAnte);
  const spr = pool > 0 ? stackBehind / pool : null;
  // A bet of betFraction x pool, or all-in for less when the stack is shorter.
  const bet = Math.min(stackBehind, pool * betFraction);
  const callEquity = pool > 0 && bet > 0 ? callEquityFraction(pool, bet, bet) : null;
  return { ante: safeAnte, players: safePlayers, stack: safeStack, pool, stackBehind, spr, bet, callEquity };
}

/** Solve one straddle and bomb pot spot. */
export function solveStraddleSpot(input = {}) {
  const raw = straddleInputsFromQuery(input);
  const d = STRADDLE_DEFAULTS;

  const parsed = parseBlinds(raw.blinds);
  const fallback = parseBlinds(d.blinds);
  const sbNum = numberOr(raw.sb, null);
  const bbNum = numberOr(raw.bb, null);
  const sb = sbNum !== null && sbNum > 0 ? sbNum : (parsed || fallback).sb;
  const bb = bbNum !== null && bbNum > 0 ? bbNum : (parsed || fallback).bb;
  const straddleNum = numberOr(raw.straddle, null);
  const straddle = straddleNum !== null && straddleNum > 0
    ? straddleNum
    : parsed && bbNum === null
      ? parsed.straddle
      : bb * 2;
  const blindsLabel = `${sb}/${bb}`;

  const straddleType = normaliseType(raw.straddleType) || d.straddleType;
  const straddleTypeLabel = STRADDLE_TYPES.find((t) => t.id === straddleType).label;

  const stackRaw = numberOr(raw.stack, d.stack);
  const stack = stackRaw > 0 ? stackRaw : d.stack;
  const limpers = clamp(Math.round(numberOr(raw.limpers, d.limpers)), 0, 9);
  const raiseMultiple = clamp(numberOr(raw.raiseMultiple, d.raiseMultiple), 2, 20);
  const raiser = String(raw.raiser ?? d.raiser).toLowerCase() === 'other' ? 'other' : 'straddler';

  const unstraddledBbs = stack / bb;
  const straddledBbs = stack / straddle;
  const forcedDeadMoney = sb + bb + straddle;
  const limperMoney = limpers * straddle;
  const deadMoney = forcedDeadMoney + limperMoney;

  const raiseTotal = straddle * raiseMultiple;
  const risk = raiser === 'straddler' ? raiseTotal - straddle : raiseTotal;
  const breakevenSteal = breakevenFoldFraction(risk, deadMoney);
  // The same raise by a player with nothing posted, for surfaces that show both.
  const breakevenStealOtherRaiser = breakevenFoldFraction(raiseTotal, deadMoney);

  const format = normaliseFormat(raw.bombFormat)
    || (Number(raw.boards) === 1 ? 'SINGLE_NLH' : null)
    || d.bombFormat;
  const formatObj = BOMB_FORMATS.find((f) => f.id === format);
  const bomb = solveBombPot({ stack, ante: raw.bombAnte, players: raw.bombPlayers, betFraction: 1 });

  return {
    inputs: {
      blinds: blindsLabel,
      sb,
      bb,
      straddle,
      straddleType,
      straddleTypeLabel,
      stack,
      limpers,
      raiseMultiple,
      raiser,
      bombAnte: bomb.ante,
      bombPlayers: bomb.players,
      bombFormat: format,
      bombFormatLabel: formatObj.label,
    },
    unstraddledBbs,
    straddledBbs,
    stackReductionFraction: 1 - bb / straddle,
    forcedDeadMoney,
    limperMoney,
    deadMoney,
    raiseTotal,
    risk,
    breakevenSteal,
    breakevenStealPct: breakevenSteal === null ? null : breakevenSteal * 100,
    breakevenStealOtherRaiserPct: breakevenStealOtherRaiser === null ? null : breakevenStealOtherRaiser * 100,
    bombPool: bomb.pool,
    bombStackBehind: bomb.stackBehind,
    bombSpr: bomb.spr,
    bombPotBet: bomb.bet,
    bombPotBetCallEquityPct: bomb.callEquity === null ? null : bomb.callEquity * 100,
    isDoubleBoard: formatObj.boards === 2,
    boards: formatObj.boards,
  };
}

/** Words for the steal line a spot solved, for any surface. */
export function stealLineLabel(spot) {
  const i = spot.inputs;
  const who = i.raiser === 'straddler' ? 'Straddler Raises' : 'A Player With Nothing Posted Raises';
  const limp = i.limpers === 0 ? 'No Limpers' : `${i.limpers} Limper${i.limpers === 1 ? '' : 's'} At $${fmt(i.straddle)}`;
  return `${who} To $${fmt(spot.raiseTotal)} (${fmt(i.raiseMultiple)}x Straddle), Risking $${fmt(spot.risk)} To Win $${fmt(spot.deadMoney)} (${limp})`;
}

function fmt(n, digits = 2) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return String(Number(v.toFixed(digits)));
}

export { fmt as formatStraddleNumber };

/** "12.34" or "N/A" when a ratio is undefined (for example a zero pool). */
export function formatRatio(value, digits = 2) {
  return value === null || value === undefined || !Number.isFinite(value) ? 'N/A' : value.toFixed(digits);
}

/** Open size, as a multiple of the last forced bet, used by the reference rows. */
export const REFERENCE_OPEN_MULTIPLE = 3;

export const STRADDLE_REFERENCE_CAPTION =
  `Flop SPR Rows Assume A Player With Nothing Posted Opens To ${REFERENCE_OPEN_MULTIPLE}x The Last Forced Bet, That Blind Or Straddle Calls, Extra Players Cold Call, And Every Other Forced Bet Folds. Players To The Flop Are Stated In Each Cell.`;

/**
 * Reference rows for one game, every figure computed here. `tacticalNote` is
 * strategy wording, not a number.
 */
export function straddleReferenceRows({ blinds = '2/5', stack = 1000, bombAnte = 15, bombPlayers = 8, altBombAnte = 25 } = {}) {
  const b = parseBlinds(blinds) || parseBlinds(STRADDLE_DEFAULTS.blinds);
  const sprPair = (straddle) => {
    const last = straddle > 0 ? straddle : b.bb;
    const openTo = last * REFERENCE_OPEN_MULTIPLE;
    return {
      openTo,
      headsUp: openedPotFlopSpr({ stack, sb: b.sb, bb: b.bb, straddle, openTo, playersToFlop: 2 }),
      fourWay: openedPotFlopSpr({ stack, sb: b.sb, bb: b.bb, straddle, openTo, playersToFlop: 4 }),
    };
  };
  const sprText = (p) => `${formatRatio(p.headsUp.spr)} Heads Up, ${formatRatio(p.fourWay.spr)} Four Ways (Open To $${fmt(p.openTo)})`;

  const plain = sprPair(0);
  const strad = sprPair(b.straddle);
  const spot = solveStraddleSpot({ blinds, stack });
  const bombA = solveBombPot({ stack, ante: bombAnte, players: bombPlayers });
  const bombB = solveBombPot({ stack, ante: altBombAnte, players: bombPlayers });
  const game = `$${fmt(b.sb)}/$${fmt(b.bb)}`;

  return [
    {
      id: 'unstraddled',
      format: `Unstraddled ${game} On A $${fmt(stack)} Stack`,
      effectiveStack: `${spot.unstraddledBbs.toFixed(1)} Big Blinds`,
      deadMoney: `$${fmt(b.sb + b.bb)} ($${fmt(b.sb)} SB + $${fmt(b.bb)} BB)`,
      flopSpr: sprText(plain),
      sprHeadsUp: plain.headsUp.spr,
      sprFourWay: plain.fourWay.spr,
      tacticalNote: 'Deep Stacks; Speculative Hands Keep Their Implied Odds',
    },
    {
      id: 'utg-straddle',
      format: `UTG 2x Straddle (${game}/$${fmt(b.straddle)} On A $${fmt(stack)} Stack)`,
      effectiveStack: `${spot.straddledBbs.toFixed(1)} Straddled BBs (Down From ${spot.unstraddledBbs.toFixed(1)} BB)`,
      deadMoney: `$${fmt(spot.forcedDeadMoney)} ($${fmt(b.sb)} SB + $${fmt(b.bb)} BB + $${fmt(b.straddle)} UTG)`,
      flopSpr: sprText(strad),
      sprHeadsUp: strad.headsUp.spr,
      sprFourWay: strad.fourWay.spr,
      tacticalNote: 'Treat The Straddle As The New Big Blind; Tighten Speculative Calls',
    },
    {
      id: 'button-straddle',
      format: `Mississippi Button 2x Straddle ($${fmt(b.straddle)} On The Button)`,
      effectiveStack: `${spot.straddledBbs.toFixed(1)} Straddled BBs`,
      deadMoney: `$${fmt(spot.forcedDeadMoney)} (Same Money; The Blinds Act First Pre-Flop)`,
      flopSpr: sprText(strad),
      sprHeadsUp: strad.headsUp.spr,
      sprFourWay: strad.fourWay.spr,
      tacticalNote: 'Blinds Act First On All 4 Streets; The Button Acts Last Throughout',
    },
    {
      id: 'bomb-a',
      format: `Bomb Pot ($${fmt(bombA.ante)} Ante x ${bombA.players} Players)`,
      effectiveStack: `$${fmt(bombA.stackBehind)} Behind Over A $${fmt(bombA.pool)} Flop Pot`,
      deadMoney: `$${fmt(bombA.pool)} In Antes, No Pre-Flop Betting`,
      flopSpr: `${formatRatio(bombA.spr)} (${bombA.players} Players To The Flop)`,
      sprHeadsUp: null,
      sprFourWay: null,
      spr: bombA.spr,
      tacticalNote: 'Multiway By Design; One-Pair Hands Lose Value Against Many Players',
    },
    {
      id: 'bomb-b',
      format: `Bomb Pot ($${fmt(bombB.ante)} Ante x ${bombB.players} Players)`,
      effectiveStack: `$${fmt(bombB.stackBehind)} Behind Over A $${fmt(bombB.pool)} Flop Pot`,
      deadMoney: `$${fmt(bombB.pool)} In Antes, No Pre-Flop Betting`,
      flopSpr: `${formatRatio(bombB.spr)} (${bombB.players} Players To The Flop)`,
      sprHeadsUp: null,
      sprFourWay: null,
      spr: bombB.spr,
      tacticalNote: 'On Two Boards, Winning One Board Heads Up Returns Only Your Own Money',
    },
  ];
}

/** One sentence every text surface can print for a spot. */
export function straddleSummarySentence(spot) {
  const i = spot.inputs;
  return `$${fmt(i.sb)}/$${fmt(i.bb)} With A $${fmt(i.straddle)} ${i.straddleTypeLabel} ($${fmt(i.stack)} Stack): ${spot.straddledBbs.toFixed(1)} Straddled BBs (Down From ${spot.unstraddledBbs.toFixed(1)} BB), $${fmt(spot.deadMoney)} Dead Money, Steal Breakeven ${formatRatio(spot.breakevenStealPct, 1)}% Folds (${stealLineLabel(spot)}). ${i.bombPlayers}-Way $${fmt(i.bombAnte)} Bomb Pot: $${fmt(spot.bombPool)} Pool, Flop SPR ${formatRatio(spot.bombSpr)}.`;
}
