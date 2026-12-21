/**
 * Isolation raise sizing: the one function /tools/iso-calculator, its Markdown
 * twin, the solved-spot block, the MCP tool `calculate_preflop_isolation_raise`
 * and the stream command `!iso` all call.
 *
 * THE SIZING RULE is a convention, not solver output:
 *
 *   size = base (3 BB online, 4 BB live)
 *        + 1 BB per limper
 *        + out-of-position add (1.0 BB online, 1.5 BB live)
 *        + 0.5 BB at 150 BB or deeper
 *   rounded to the nearest half big blind and capped at the stack.
 *
 * The rest is arithmetic on that size, for a pot that goes heads up (one
 * limper calls, everyone else folds):
 *
 *   dead money before the raise = 1.5 (blinds) + limpers
 *   heads-up flop pot = 2 * size + folded limpers (limpers - 1) + dead blinds
 *     dead blinds = 1.5 in position; 0.5 out of position, where Hero is taken
 *     to be the big blind, so only the small blind is dead.
 *   flop SPR = (stack - size) / heads-up flop pot
 *
 * What the model leaves out: rake, antes, straddles, more than one caller,
 * and Hero raising from the small blind.
 *
 * Until 2026-12-17 the MCP tool always added 1.0 BB out of position and the
 * stream command always counted 1.5 BB of dead blinds, so the same spot read
 * 7.0 BB or 7.5 BB depending on where it was asked.
 */

export function toNumber(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export const ISO_DEFAULTS = Object.freeze({ limpers: 2, pos: 'IP', env: 'live', stackBb: 100, bb: 5 });

/** The stated convention. Change it here and every surface and table follows. */
export const ISO_SIZING_RULE = Object.freeze({
  baseBb: Object.freeze({ online: 3.0, live: 4.0 }),
  perLimperBb: 1.0,
  oopAddBb: Object.freeze({ online: 1.0, live: 1.5 }),
  deepStackBb: 150,
  deepBonusBb: 0.5,
  blindsBb: 1.5,
  smallBlindBb: 0.5,
  maxLimpers: 8,
});

export const ISO_RULE_TEXT =
  'Standard Sizing Rule: 3 BB Online Or 4 BB Live, Plus 1 BB Per Limper, Plus 1.0 BB (Online) Or 1.5 BB (Live) Out Of Position, Plus 0.5 BB At 150 BB Or Deeper. A Convention, Not Solver Output.';

export const ISO_MODEL_LINE =
  'Method: Size Follows The Standard Sizing Rule (A Convention). Flop Pot And SPR Assume One Limper Calls And Everyone Else Folds. Not Modelled: Rake, Antes, Straddles, Multiway Flops. Out Of Position Assumes Hero Is The Big Blind.';

export function normalizeIsoPosition(value) {
  return String(value ?? 'IP').toUpperCase() === 'OOP' ? 'OOP' : 'IP';
}

export function normalizeIsoEnvironment(value, fallback = ISO_DEFAULTS.env) {
  const v = String(value ?? '').toLowerCase();
  if (v === 'online') return 'online';
  if (v === 'live') return 'live';
  return fallback;
}

/**
 * @param {object} input
 * @param {number} input.limpers Limpers ahead of Hero (1 to 8).
 * @param {'IP'|'OOP'} [input.pos] Hero's postflop position.
 * @param {'live'|'online'} [input.env] Game environment.
 * @param {number} [input.stackBb] Effective stack in big blinds.
 * @param {number} [input.bb] Dollar value of one big blind.
 */
export function isoSizing(input = {}) {
  const R = ISO_SIZING_RULE;
  const limpers = clamp(Math.round(toNumber(input.limpers, ISO_DEFAULTS.limpers)), 1, R.maxLimpers);
  const pos = normalizeIsoPosition(input.pos);
  const env = normalizeIsoEnvironment(input.env);
  const stackBb = clamp(toNumber(input.stackBb, ISO_DEFAULTS.stackBb), 10, 500);
  const bb = clamp(toNumber(input.bb, ISO_DEFAULTS.bb), 0.01, 100000);
  const isIp = pos === 'IP';

  const baseBb = R.baseBb[env];
  const limperBb = limpers * R.perLimperBb;
  const oopBb = isIp ? 0 : R.oopAddBb[env];
  const deepBb = stackBb >= R.deepStackBb ? R.deepBonusBb : 0;
  const rawIsoBb = baseBb + limperBb + oopBb + deepBb;
  const isoBb = Math.min(stackBb, Math.round(rawIsoBb * 2) / 2);

  const deadMoneyBb = R.blindsBb + limpers;
  const deadBlindsBb = isIp ? R.blindsBb : R.smallBlindBb;
  const deadUncontestedBb = deadBlindsBb + (limpers - 1);
  const flopPotBb = isoBb * 2 + deadUncontestedBb;
  const remainingStackBb = Math.max(0, stackBb - isoBb);
  const spr = flopPotBb > 0 ? remainingStackBb / flopPotBb : 0;

  const formulaParts = [`${baseBb.toFixed(1)} BB Base`, `${limperBb.toFixed(1)} BB ${limpers === 1 ? 'Limper' : 'Limpers'}`];
  if (oopBb > 0) formulaParts.push(`${oopBb.toFixed(1)} BB OOP`);
  if (deepBb > 0) formulaParts.push(`${deepBb.toFixed(1)} BB Deep`);

  return {
    limpers,
    pos,
    env,
    isIp,
    isLive: env === 'live',
    stackBb,
    bb,
    baseBb,
    limperBb,
    oopBb,
    deepBb,
    rawIsoBb,
    isoBb,
    isoDollars: isoBb * bb,
    deadMoneyBb,
    deadMoneyDollars: deadMoneyBb * bb,
    deadUncontestedBb,
    flopPotBb,
    flopPotDollars: flopPotBb * bb,
    remainingStackBb,
    spr,
    formulaText: `${formulaParts.join(' + ')} = ${isoBb.toFixed(1)} BB`,
    // A range guideline, not a computed result.
    rangeGuideline:
      !isIp || limpers >= 3
        ? 'Top 12% Value Heavy (88+, ATs+, KJs+, QJs, AJo+, KQo)'
        : 'Top 18% Merged Linear (66+, A7s+, K9s+, Q9s+, J9s+, T9s, ATo+, KJo+)',
  };
}

/** Inputs for the page reference table. Results are computed, never typed in. */
export const ISO_BENCHMARK_INPUTS = Object.freeze([
  Object.freeze({ scenario: '1 Limper, Hero In Position (Online 3 BB Base)', limpers: 1, pos: 'IP', env: 'online', stackBb: 100 }),
  Object.freeze({ scenario: '1 Limper, Hero Out Of Position In The Big Blind (Online)', limpers: 1, pos: 'OOP', env: 'online', stackBb: 100 }),
  Object.freeze({ scenario: '2 Limpers, Hero In Position (Live 4 BB Base)', limpers: 2, pos: 'IP', env: 'live', stackBb: 100 }),
  Object.freeze({ scenario: '3 Limpers, Hero Out Of Position In The Big Blind (Live)', limpers: 3, pos: 'OOP', env: 'live', stackBb: 100 }),
  Object.freeze({ scenario: '4 Limpers, Hero In Position (Live, 100 BB)', limpers: 4, pos: 'IP', env: 'live', stackBb: 100 }),
  Object.freeze({ scenario: '4 Limpers, Hero In Position (Live, 200 BB Deep)', limpers: 4, pos: 'IP', env: 'live', stackBb: 200 }),
]);

export function isoBenchmarkRows() {
  return ISO_BENCHMARK_INPUTS.map((row) => ({ scenario: row.scenario, ...isoSizing(row) }));
}

/** Inputs for the Markdown matrix (dollar columns use the stated big blind). */
export const ISO_MARKDOWN_INPUTS = Object.freeze([
  Object.freeze({ label: 'Online 6-Max In Position (BTN/CO)', limpers: 1, pos: 'IP', env: 'online', stackBb: 100, bb: null }),
  Object.freeze({ label: 'Online 6-Max Out Of Position (BB)', limpers: 1, pos: 'OOP', env: 'online', stackBb: 100, bb: null }),
  Object.freeze({ label: 'Live $1/$3 In Position (BTN/CO)', limpers: 2, pos: 'IP', env: 'live', stackBb: 100, bb: 3 }),
  Object.freeze({ label: 'Live $1/$3 Out Of Position (BB)', limpers: 2, pos: 'OOP', env: 'live', stackBb: 100, bb: 3 }),
  Object.freeze({ label: 'Live $2/$5 Family Limp Pot (In Position)', limpers: 4, pos: 'IP', env: 'live', stackBb: 100, bb: 5 }),
]);

const money = (n) => (Number.isInteger(Math.round(n * 100) / 100) ? String(Math.round(n)) : n.toFixed(2));

export function isoMarkdownTableLines() {
  return [
    '| Environment & Position | Number Of Limpers | Standard Rule ISO Raise (BB) | Heads-Up Flop Pot (BB) | Resulting Flop SPR |',
    '| :--- | :--- | :--- | :--- | :--- |',
    ...ISO_MARKDOWN_INPUTS.map((row) => {
      const s = isoSizing({ ...row, bb: row.bb ?? 1 });
      const dollars = (bbAmount) => (row.bb ? ` ($${money(bbAmount * row.bb)})` : '');
      return `| **${row.label}** | ${s.limpers} ${s.limpers === 1 ? 'Limper' : 'Limpers'} | ${s.isoBb.toFixed(1)} BB${dollars(s.isoBb)} | ${s.flopPotBb.toFixed(1)} BB${dollars(s.flopPotBb)} | ${s.spr.toFixed(2)} SPR |`;
    }),
  ];
}

/** One-line stream-command text, computed. */
export function isoStreamLine(input = {}) {
  const s = isoSizing({ stackBb: 100, ...input });
  return `[Smarter.Poker Iso] ${s.limpers} Limper(s) (${s.pos}, ${s.isLive ? 'Live' : 'Online'}): Standard Sizing Rule Raise = ${s.isoBb.toFixed(1)}BB (${s.formulaText}) | HU Flop Pot = ${s.flopPotBb.toFixed(1)}BB (SPR ${s.spr.toFixed(2)} @ ${Math.round(s.stackBb)}BB) | Tool: https://smarter.poker/tools/iso-calculator`;
}
