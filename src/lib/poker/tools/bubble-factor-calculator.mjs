/**
 * Final table bubble factor: defaults, parameter parsing and the solved table
 * shared by the calculator page, its Markdown twin, the share card, the MCP
 * tool and the stream command. The bubble factor itself is computed in
 * src/lib/poker/tools/icm-calculator.mjs (pairwiseBubbleFactor): ICM dollars
 * lost divided by ICM dollars won in one heads-up all-in for the effective
 * stack, where a busted player is paid the next place.
 */
import {
  BUBBLE_FACTOR_METHOD_LINE,
  bubbleFactorMatrix,
  formatBubbleFactor,
  pairwiseBubbleFactor,
  requiredEquityPctFromBubbleFactor,
} from './icm-calculator.mjs';

export { BUBBLE_FACTOR_METHOD_LINE, bubbleFactorMatrix, formatBubbleFactor, pairwiseBubbleFactor, requiredEquityPctFromBubbleFactor };

/** The one default table: every surface starts from these four stacks and prizes. */
export const BUBBLE_FACTOR_DEFAULTS = Object.freeze({
  stacks: Object.freeze([50, 32, 22, 8]),
  payouts: Object.freeze([45000, 30000, 18000, 11000]),
});

function numberOr(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Read s1..s4 / p1..p4 (aliases: hero, villain, stacks=a,b,c,d). A stack must
 * be positive; a prize of 0 is a real value (a place that pays nothing).
 */
export function parseBubbleFactorQuery(q = {}) {
  const d = BUBBLE_FACTOR_DEFAULTS;
  const list = q.stacks !== undefined ? String(q.stacks).split(',').map((v) => v.trim()) : [];
  const rawStacks = [q.s1 ?? q.hero ?? list[0], q.s2 ?? q.villain ?? list[1], q.s3 ?? list[2], q.s4 ?? list[3]];
  const stacks = rawStacks.map((v, i) => {
    const n = numberOr(v, d.stacks[i]);
    return n > 0 ? n : d.stacks[i];
  });
  const payouts = [q.p1, q.p2, q.p3, q.p4].map((v, i) => Math.max(0, numberOr(v, d.payouts[i])));
  return { stacks, payouts };
}

/** The full four-handed table plus the Player 1 versus Player 2 cell the share card quotes. */
export function solveBubbleFactorTable({ stacks, payouts } = {}) {
  const table = bubbleFactorMatrix(stacks ?? [...BUBBLE_FACTOR_DEFAULTS.stacks], payouts ?? [...BUBBLE_FACTOR_DEFAULTS.payouts]);
  return { ...table, heroVsVillain: table.matrix[0]?.[1] ?? null };
}

/**
 * Stream command spot: the hero and villain stacks the viewer typed, placed in
 * seats 1 and 2 of the default table (the other two stacks and the prizes are
 * the defaults unless more stacks are typed). The reply must name the table.
 */
export function solveStreamBubbleFactor(numbers = []) {
  const d = BUBBLE_FACTOR_DEFAULTS;
  const typed = (Array.isArray(numbers) ? numbers : []).map(Number).filter((n) => Number.isFinite(n) && n > 0).slice(0, 4);
  const stacks = d.stacks.map((s, i) => typed[i] ?? s);
  const payouts = [...d.payouts];
  return { stacks, payouts, usedDefaultOthers: typed.length < 4, cell: pairwiseBubbleFactor(stacks, payouts, 0, 1) };
}

/**
 * Bubble factor to required equity reference rows. The bubble factors listed
 * are illustrative inputs; the equity and risk premium are computed from them.
 */
export function bubbleFactorEquityRows(bubbleFactors = [1, 1.35, 1.75, 2.4, 4.5]) {
  return bubbleFactors.map((bf) => {
    const requiredEquityPct = requiredEquityPctFromBubbleFactor(bf);
    return { bubbleFactor: bf, requiredEquityPct, riskPremiumPct: requiredEquityPct - 50 };
  });
}
