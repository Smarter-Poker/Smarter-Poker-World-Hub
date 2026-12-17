/**
 * Push/fold calculator: the one place its numbers come from.
 *
 * Two kinds of number, and every surface must keep them apart:
 *
 *   Small blind against big blind (everyone else folded) IS the heads-up push
 *   or fold game, so that seat reads the Nash table. model = 'nash'.
 *
 *   Every other seat (button, cutoff, hijack, middle position, under the gun)
 *   has two or more players left to act. Those numbers come from the
 *   single-caller model: an APPROXIMATION in which at most one player calls.
 *   model = 'single-caller'. Never label these Nash, exact, solved or verified.
 *
 * Dead money, M-ratio and the zero-equity fold threshold are plain arithmetic.
 */
import {
  ANTE_LABELS,
  HAND_GRID,
  PUSH_CHART_META,
  PUSH_CHART_POSITIONS,
  headsUpNashSpot,
  normalizeAnte,
  normalizeStackBb,
  singleCallerChartSpot,
} from './pushFoldTables.mjs';

export { normalizeAnte, normalizeStackBb, ANTE_LABELS };

export const PUSH_FOLD_POSITIONS = Object.freeze({
  UTG: Object.freeze({ label: 'Under The Gun (UTG)', playersBehind: 7 }),
  MP: Object.freeze({ label: 'Middle Position (MP)', playersBehind: 5 }),
  HJ: Object.freeze({ label: 'Hijack (HJ)', playersBehind: 4 }),
  CO: Object.freeze({ label: 'Cutoff (CO)', playersBehind: 3 }),
  BTN: Object.freeze({ label: 'Button (BTN)', playersBehind: 2 }),
  SB: Object.freeze({ label: 'Small Blind (SB Vs BB)', playersBehind: 1 }),
});
export const PUSH_FOLD_POSITION_KEYS = Object.freeze(['UTG', 'MP', 'HJ', 'CO', 'BTN', 'SB']);

export const NASH_MODEL_LABEL = 'Heads-Up Nash Equilibrium';
export const CHART_MODEL_LABEL = 'Approximate Chart (Single-Caller Model)';
export const PUSH_FOLD_SB_METHOD_LINE =
  'Small Blind Vs Big Blind: Nash Equilibrium Of Heads-Up Push Or Fold (Chip EV), By Fictitious Play Over Exactly Enumerated Preflop All-In Equity.';
export const PUSH_FOLD_CHART_METHOD_LINE =
  'Other Seats: Approximate Chart, Not A Multi-Player Nash Solve. It Is The Equilibrium Of A Simplified Game In Which At Most One Player Behind Calls And Overcalls Are Ignored.';
export const PUSH_FOLD_NOT_MODELLED_LINE =
  'Not Modelled: Overcalls, Unequal Stacks, Limps And Small Raises, ICM And Pay Jumps, Bounties, Stacks Above 20 BB.';
export const PUSH_CHART_ASSUMPTIONS = PUSH_CHART_META.assumptions;

/** Seat key. "SB Vs BB", "button", "UTG (6-Max)" and similar spellings are accepted. */
export function normalizePushFoldPosition(value, fallback = 'BTN') {
  const raw = String(value ?? '').trim().toUpperCase();
  if (!raw) return fallback;
  const first = raw.split(/[\s(]+/)[0];
  if (PUSH_FOLD_POSITIONS[first]) return first;
  if (first === 'BUTTON') return 'BTN';
  if (first === 'CUTOFF') return 'CO';
  if (first === 'HIJACK') return 'HJ';
  if (first === 'LOJACK' || first === 'LJ') return 'MP';
  return fallback;
}

/**
 * @param {{stackBb?:number|string, position?:string, ante?:number|string}} input
 */
export function solvePushFold({ stackBb, position, ante } = {}) {
  const pos = normalizePushFoldPosition(position);
  const stack = normalizeStackBb(stackBb, 10);
  const anteKey = normalizeAnte(ante, 'bba');
  const isNash = pos === 'SB';
  let push; let bbCall; let epsilonBb; let deadAnteBb; let sbCall = null;
  if (isNash) {
    const spot = headsUpNashSpot(stack, anteKey);
    push = spot.push; bbCall = spot.call; epsilonBb = spot.epsilonBb; deadAnteBb = spot.deadAnteBb;
  } else {
    const spot = singleCallerChartSpot(pos, stack, anteKey);
    push = spot.push; bbCall = spot.bbCall; sbCall = spot.sbCall; epsilonBb = spot.epsilonBb; deadAnteBb = spot.deadAnteBb;
  }
  // Blinds plus ante already in the pot before the push.
  const deadMoneyBb = 1.5 + deadAnteBb;
  const mRatio = stack / deadMoneyBb;
  // A push that never wins at showdown breaks even when folds happen stack / (stack + dead money) of the time.
  const zeroEquityFoldPct = (stack / (stack + deadMoneyBb)) * 100;
  return {
    stackBb: stack,
    position: pos,
    positionLabel: PUSH_FOLD_POSITIONS[pos].label,
    playersBehind: PUSH_FOLD_POSITIONS[pos].playersBehind,
    ante: anteKey,
    anteLabel: ANTE_LABELS[anteKey],
    deadAnteBb,
    model: isNash ? 'nash' : 'single-caller',
    isNash,
    modelLabel: isNash ? NASH_MODEL_LABEL : CHART_MODEL_LABEL,
    methodLine: isNash ? PUSH_FOLD_SB_METHOD_LINE : PUSH_FOLD_CHART_METHOD_LINE,
    shovePct: push.pct,
    shoveCombos: push.combos,
    shoveRange: push.range,
    bbCallPct: bbCall.pct,
    bbCallCombos: bbCall.combos,
    bbCallRange: bbCall.range,
    sbCallPct: sbCall ? sbCall.pct : null,
    sbCallRange: sbCall ? sbCall.range : null,
    epsilonBb,
    deadMoneyBb,
    mRatio,
    riskRewardRatio: mRatio,
    zeroEquityFoldPct,
    grid: HAND_GRID.map((cell) => ({
      label: cell.label,
      combos: cell.combos,
      push: push.flags[cell.index],
      bbCall: bbCall.flags[cell.index],
    })),
  };
}

/** Reference table: one row per seat, one column per stack. Generated, never typed in. */
export function pushFoldReferenceTable(stacks = [5, 8, 10, 12, 15, 20], ante = 'bba') {
  return PUSH_FOLD_POSITION_KEYS.map((position) => {
    const cells = stacks.map((stackBb) => {
      const r = solvePushFold({ stackBb, position, ante });
      return { stackBb: r.stackBb, shovePct: r.shovePct, shoveRange: r.shoveRange };
    });
    const first = solvePushFold({ stackBb: stacks[0], position, ante });
    return { position, positionLabel: first.positionLabel, playersBehind: first.playersBehind, isNash: first.isNash, modelLabel: first.modelLabel, cells };
  });
}

export function pushFoldSummaryText({ stackBb, position, ante } = {}) {
  const r = solvePushFold({ stackBb, position, ante });
  const lead = r.isNash ? 'Heads-Up Nash Push' : 'Approximate Push (Single-Caller Model, Not Nash)';
  return `${r.stackBb} BB At ${r.position} (${r.anteLabel}): ${lead} ${r.shovePct.toFixed(1)}% (${r.shoveCombos} Combos), Big Blind Call ${r.bbCallPct.toFixed(1)}%, M-Ratio ${r.mRatio.toFixed(2)}.`;
}

export { PUSH_CHART_POSITIONS };
