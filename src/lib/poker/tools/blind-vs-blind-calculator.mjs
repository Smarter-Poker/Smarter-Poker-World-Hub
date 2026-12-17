/**
 * Blind vs blind calculator: the one place its numbers come from.
 *
 * Two kinds of number, and every surface must keep them apart.
 *
 * EXACT (plain pot arithmetic, no ante):
 *   Big blind required equity facing a small blind open to `size` BB:
 *     call (size - 1) into a final pot of 2 x size       -> (size - 1) / (2 x size)
 *   Minimum defence frequency: the small blind risks (size - 0.5) more to win
 *   the 1.5 BB already in the pot, so an open with no equity breaks even when
 *   the big blind folds (size - 0.5) / (size + 1) of the time
 *                                                         -> MDF = 1.5 / (size + 1)
 *
 * APPROXIMATE (a hand-score rule of thumb, NOT a solver output):
 *   The 13 x 13 chart ranks hands by one score and cuts the list at fixed
 *   thresholds. It is a study aid for which hands sit near the top of each
 *   range. It must never be labelled solver, GTO, equilibrium or exact.
 *
 * Not modelled: rake, antes, postflop play, mixed frequencies, 3-bet sizing,
 * the small blind's response to a 3-bet.
 */
import { HAND_GRID, TOTAL_COMBOS, percentOfHands } from './pushFoldTables.mjs';

export const BVB_STACKS = Object.freeze([25, 50, 100]);
export const BVB_ACTIONS = Object.freeze(['SB_RFI', 'SB_MIXED_LIMP', 'BB_DEFEND', 'BB_ISO_VS_LIMP']);
export const BVB_ACTION_LABELS = Object.freeze({
  SB_RFI: 'Small Blind Raise Or Fold',
  SB_MIXED_LIMP: 'Small Blind Raise, Limp Or Fold',
  BB_DEFEND: 'Big Blind Vs Small Blind Open',
  BB_ISO_VS_LIMP: 'Big Blind Vs Small Blind Limp',
});
export const BVB_MIN_SIZING = 2.0;
export const BVB_MAX_SIZING = 5.0;

export const BVB_CHART_LABEL = 'Approximate Chart (Hand-Score Rule Of Thumb)';
export const BVB_CHART_RULE =
  'Rule Of Thumb: Score = 2.1 x High Card + 1.1 x Low Card (Ace = 14), + 11 For A Pair, + 4.2 If Suited, - 0.7 Per Rank Of Gap. The Score Drops 2.8 Per Big Blind Of Sizing Above 3.0 And Rises 1.2 At 50 BB And 2.2 At 25 BB. A Hand Is Played When Its Score Clears The Cut-Off For The Action.';
export const BVB_METHOD_LINE =
  'Method: Pot Odds And Minimum Defence Frequency Are Exact Pot Arithmetic (No Ante). The Hand Chart Is An Approximate Rule Of Thumb, Not A Solver Output.';
export const BVB_NOT_MODELLED_LINE =
  'Not Modelled: Rake, Antes, Postflop Play, Mixed Frequencies, 3-Bet Sizing, The Small Blind Response To A 3-Bet.';

/** Score cut-offs of the rule of thumb. Named so no surface repeats them. */
export const BVB_CUTOFFS = Object.freeze({
  SB_RFI: Object.freeze({ raise: 24.5 }),
  SB_MIXED_LIMP: Object.freeze({ raise: 28.0, limp: 21.5 }),
  BB_DEFEND: Object.freeze({ raise: 33.5, call: 22.8 }),
  BB_ISO_VS_LIMP: Object.freeze({ raise: 29.0 }),
});

/** Nearest supported depth. A missing or non-numeric value gives `fallback`. */
export function normalizeBvbStack(value, fallback = 100) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  let best = BVB_STACKS[0];
  for (const s of BVB_STACKS) if (Math.abs(s - n) < Math.abs(best - n)) best = s;
  return best;
}

/**
 * One of BVB_ACTIONS. Accepts the page spelling (SB_RFI ...), the Markdown
 * route spelling (sb_first_in, bb_vs_limp, bb_vs_raise) and the short words
 * (limp, raise, 3bet). `sizing` of 'limp_mix' turns a first-in into the mixed
 * limp strategy. There is no chart for the small blind facing a 3-bet, so
 * sb_vs_3bet falls back to the small blind first-in chart.
 */
export function normalizeBvbAction(value, sizing, fallback = 'SB_RFI') {
  const raw = String(value ?? '').trim();
  const up = raw.toUpperCase();
  if (BVB_ACTIONS.includes(up)) return up;
  const low = raw.toLowerCase();
  const limpMix = String(sizing ?? '').toLowerCase() === 'limp_mix';
  if (low === 'bb_vs_limp' || low === 'limp') return 'BB_ISO_VS_LIMP';
  if (low === 'bb_vs_raise' || low === 'raise') return 'BB_DEFEND';
  if (low === 'sb_first_in' || low === 'sb_vs_3bet' || low === '3bet' || low === '') {
    if (low === '' && !limpMix) return fallback;
    return limpMix ? 'SB_MIXED_LIMP' : 'SB_RFI';
  }
  return fallback;
}

/** Open or iso size in big blinds, 2.0 to 5.0. Reads "3.0bb" and plain numbers. */
export function normalizeBvbSizing(value, fallback = 3.0) {
  if (value === undefined || value === null) return fallback;
  const n = parseFloat(String(value));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(BVB_MIN_SIZING, Math.min(BVB_MAX_SIZING, n));
}

/** EXACT. Equity the big blind needs to call an open to `size` BB (no ante). */
export function bbRequiredEquityPct(size) {
  return ((size - 1) / (2 * size)) * 100;
}

/** EXACT. Minimum defence frequency against an open to `size` BB (no ante): pot / (pot + risk). */
export function bbMinimumDefencePct(size) {
  return (1.5 / (size + 1)) * 100;
}

/** EXACT. Pot odds the big blind is laid, as "x : 1". */
export function bbPotOddsRatio(size) {
  return (size + 1) / (size - 1);
}

/** The rule-of-thumb score for one grid cell. */
export function bvbHandScore(row, col, sizing, stackBb) {
  const pair = row === col;
  const suited = row < col;
  const highIdx = Math.min(row, col);
  const lowIdx = Math.max(row, col);
  const strength = (14 - highIdx) * 2.1 + (14 - lowIdx) * 1.1 + (pair ? 11 : 0) + (suited ? 4.2 : 0) - Math.max(0, lowIdx - highIdx - 1) * 0.7;
  const sizeTighten = (sizing - 3.0) * 2.8;
  const depthBonus = stackBb === 25 ? 2.2 : stackBb === 50 ? 1.2 : 0;
  return strength - sizeTighten + depthBonus;
}

/**
 * @param {{stackBb?:number|string, action?:string, sizing?:number|string}} input
 */
export function solveBlindVsBlind({ stackBb, action, sizing } = {}) {
  const stack = normalizeBvbStack(stackBb);
  const act = normalizeBvbAction(action, sizing);
  const size = normalizeBvbSizing(sizing, act === 'SB_MIXED_LIMP' || act === 'BB_ISO_VS_LIMP' ? 3.5 : 3.0);
  const cut = BVB_CUTOFFS[act];

  let raiseCombos = 0;
  let passiveCombos = 0;
  const grid = HAND_GRID.map((cell) => {
    const score = bvbHandScore(cell.row, cell.col, size, stack);
    const suitedBigCardBluff = act === 'BB_DEFEND' && cell.row < cell.col && cell.row <= 2 && cell.col >= 9;
    let cellType = 'FOLD';
    if (score >= cut.raise || suitedBigCardBluff) cellType = 'RAISE';
    else if (act === 'SB_MIXED_LIMP' && score >= cut.limp) cellType = 'LIMP_CALL';
    else if (act === 'BB_DEFEND' && score >= cut.call) cellType = 'LIMP_CALL';
    else if (act === 'BB_ISO_VS_LIMP') cellType = 'CHECK';
    if (cellType === 'RAISE') raiseCombos += cell.combos;
    else if (cellType === 'LIMP_CALL' || cellType === 'CHECK') passiveCombos += cell.combos;
    return { label: cell.label, combos: cell.combos, cellType };
  });

  const raisePct = percentOfHands(raiseCombos);
  const passivePct = percentOfHands(passiveCombos);
  const continuePct = percentOfHands(raiseCombos + passiveCombos);
  const raiseWord = act === 'BB_DEFEND' ? '3-Bet' : act === 'BB_ISO_VS_LIMP' ? 'Iso-Raise' : 'Raise';
  const passiveWord = act === 'BB_DEFEND' ? 'Call' : act === 'BB_ISO_VS_LIMP' ? 'Check' : 'Limp';

  return {
    stackBb: stack,
    action: act,
    actionLabel: BVB_ACTION_LABELS[act],
    sizing: size,
    chartLabel: BVB_CHART_LABEL,
    raiseCombos,
    raisePct,
    passiveCombos,
    passivePct,
    continueCombos: raiseCombos + passiveCombos,
    continuePct,
    foldPct: percentOfHands(TOTAL_COMBOS - raiseCombos - passiveCombos),
    raiseWord,
    passiveWord,
    hasPassive: act !== 'SB_RFI',
    oddsApply: act !== 'BB_ISO_VS_LIMP',
    bbRequiredEquityPct: bbRequiredEquityPct(size),
    bbMdfPct: bbMinimumDefencePct(size),
    bbPotOddsRatio: bbPotOddsRatio(size),
    grid,
  };
}

/** Short chart read-out, always carrying the "approximate" label. */
export function bvbChartLine(input) {
  const r = solveBlindVsBlind(input);
  const passive = r.hasPassive ? `, ${r.passiveWord} ${r.passivePct.toFixed(1)}%` : '';
  return `${r.stackBb} BB ${r.actionLabel} (${r.sizing.toFixed(1)} BB): ${r.raiseWord} ${r.raisePct.toFixed(1)}%${passive}`;
}

export function bvbSummaryText(input) {
  const r = solveBlindVsBlind(input);
  const chart = `Blind Vs Blind, ${bvbChartLine(input)} On The Approximate Hand-Score Chart (Rule Of Thumb, Not A Solver Output).`;
  // Pot odds against an open do not apply when the small blind has only limped.
  if (!r.oddsApply) return chart;
  return `${chart} Facing A ${r.sizing.toFixed(1)} BB Open The Big Blind Needs ${r.bbRequiredEquityPct.toFixed(1)}% Equity To Call And The Minimum Defence Frequency Is ${r.bbMdfPct.toFixed(1)}%.`;
}

/** Reference rows for the four preset nodes. Generated, never typed in. */
export const BVB_REFERENCE_NODES = Object.freeze([
  Object.freeze({ stackBb: 100, action: 'SB_RFI', sizing: 3.0 }),
  Object.freeze({ stackBb: 100, action: 'SB_MIXED_LIMP', sizing: 3.5 }),
  Object.freeze({ stackBb: 50, action: 'BB_DEFEND', sizing: 3.0 }),
  Object.freeze({ stackBb: 25, action: 'BB_ISO_VS_LIMP', sizing: 3.5 }),
]);
export function bvbReferenceRows(nodes = BVB_REFERENCE_NODES) {
  return nodes.map((node) => solveBlindVsBlind(node));
}

/** Pot-odds reference by open size. Generated from the exact formulas. */
export function bvbPotOddsRows(sizes = [2.0, 2.5, 3.0, 3.5, 4.0]) {
  return sizes.map((size) => ({
    sizing: size,
    bbPotOddsRatio: bbPotOddsRatio(size),
    bbRequiredEquityPct: bbRequiredEquityPct(size),
    bbMdfPct: bbMinimumDefencePct(size),
  }));
}
