/**
 * Heads-up push or fold calculator: the one place its numbers come from.
 *
 * Every figure is read from the generated Nash table (see pushFoldTables.mjs):
 * the Nash equilibrium of the game in which the small blind may only push all
 * in or fold and the big blind may only call or fold, chip EV, computed by
 * fictitious play over exactly enumerated preflop all-in equity.
 *
 * What the model leaves out (callers must say so next to the numbers): limps
 * and small raises, ICM and pay jumps, bounties, and stacks above 20 big
 * blinds. A few hands mix at the true equilibrium; the stored range rounds
 * each of them to push or fold and the cost of that rounding is reported as
 * epsilonBb.
 */
import {
  ANTE_LABELS,
  HAND_GRID,
  HEADS_UP_NASH_META,
  PUSH_FOLD_MAX_STACK_BB,
  PUSH_FOLD_MIN_STACK_BB,
  headsUpNashSpot,
  normalizeAnte,
  normalizeStackBb,
} from './pushFoldTables.mjs';

export { normalizeAnte, normalizeStackBb, ANTE_LABELS, PUSH_FOLD_MAX_STACK_BB, PUSH_FOLD_MIN_STACK_BB };

export const HEADS_UP_METHOD_LINE =
  'Method: Nash Equilibrium Of Heads-Up Push Or Fold (Chip EV), Computed By Fictitious Play Over Exactly Enumerated Preflop All-In Equity (Every Hand Against Every Hand Over All 1,712,304 Boards).';
export const HEADS_UP_NOT_MODELLED_LINE =
  'Not Modelled: Limps And Small Raises, ICM And Pay Jumps, Bounties, Stacks Above 20 BB. Hands That Mix At Equilibrium Are Rounded To Push Or Fold.';

/** 'SB_PUSH' or 'BB_CALL'. Accepts the lower-case route and MCP spellings. */
export function normalizeHeadsUpRole(value, fallback = 'SB_PUSH') {
  const raw = String(value ?? '').trim().toLowerCase();
  if (raw === 'bb_call' || raw === 'bb' || raw === 'call') return 'BB_CALL';
  if (raw === 'sb_push' || raw === 'sb' || raw === 'push' || raw === 'btn') return 'SB_PUSH';
  return fallback;
}

/**
 * @param {{stackBb?:number|string, role?:string, ante?:number|string}} input
 */
export function solveHeadsUpPushFold({ stackBb, role, ante } = {}) {
  const spot = headsUpNashSpot(normalizeStackBb(stackBb, 10), normalizeAnte(ante, 'none'));
  const safeRole = normalizeHeadsUpRole(role);
  const active = safeRole === 'BB_CALL' ? spot.call : spot.push;
  // Dead money before the push: both blinds plus the ante.
  const deadPotBb = 1.5 + spot.deadAnteBb;
  // Big blind calls (stack - 1) to win a final pot of 2 x stack + ante.
  const callPriceBb = spot.stackBb - 1;
  const finalPotBb = 2 * spot.stackBb + spot.deadAnteBb;
  const bbRequiredEquityPct = Math.round((callPriceBb / finalPotBb) * 1000) / 10;
  return {
    stackBb: spot.stackBb,
    role: safeRole,
    roleLabel: safeRole === 'BB_CALL' ? 'Big Blind Call Vs All-In' : 'Small Blind Push',
    ante: spot.ante,
    anteLabel: spot.anteLabel,
    deadAnteBb: spot.deadAnteBb,
    deadPotBb,
    bbRequiredEquityPct,
    pushPct: spot.push.pct,
    pushCombos: spot.push.combos,
    pushRange: spot.push.range,
    callPct: spot.call.pct,
    callCombos: spot.call.combos,
    callRange: spot.call.range,
    actionPct: active.pct,
    actionCombos: active.combos,
    actionRange: active.range,
    epsilonBb: spot.epsilonBb,
    grid: HAND_GRID.map((cell) => ({
      label: cell.label,
      combos: cell.combos,
      push: spot.push.flags[cell.index],
      call: spot.call.flags[cell.index],
      active: active.flags[cell.index],
    })),
  };
}

/** One row per stack for a reference table. Generated, never typed in. */
export function headsUpReferenceRows(stacks = [3, 5, 8, 10, 12, 15, 20], ante = 'none') {
  return stacks.map((stackBb) => {
    const r = solveHeadsUpPushFold({ stackBb, ante });
    return { stackBb: r.stackBb, ante: r.ante, pushPct: r.pushPct, callPct: r.callPct, pushRange: r.pushRange, callRange: r.callRange };
  });
}

export function headsUpSummaryText({ stackBb, role, ante } = {}) {
  const r = solveHeadsUpPushFold({ stackBb, role, ante });
  return `Heads-Up Push Or Fold Nash At ${r.stackBb} BB (${r.anteLabel}): Small Blind Pushes ${r.pushPct.toFixed(1)}% (${r.pushCombos} Combos), Big Blind Calls ${r.callPct.toFixed(1)}% (${r.callCombos} Combos).`;
}

export const HEADS_UP_EQUITY_CHECKS = HEADS_UP_NASH_META.equityChecks;
