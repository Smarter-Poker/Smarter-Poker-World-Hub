/**
 * Geometric bet sizing: the one place the geometric pot fraction is computed.
 *
 * Method (closed form, nothing fitted): with pot P, effective stack S behind
 * and n streets, a called bet of g x pot multiplies the pot by (1 + 2g), so
 * betting the same fraction on every street puts exactly the stack in when
 *   (1 + 2g)^n = (P + 2S) / P    =>    g = (((P + 2S) / P)^(1/n) - 1) / 2
 *
 * Three different numbers follow from a bet of g x pot and they must not be
 * confused (the page used to print the second under the label of the third):
 *   MDF, the defender's minimum defence frequency      1 / (1 + g)
 *   alpha, the fold frequency a pure bluff needs       g / (1 + g)
 *   bluff share of a balanced betting range            g / (1 + 2g)
 * The last one makes the caller indifferent: the caller risks g to win 1 + g,
 * so needs to be good g / (1 + 2g) of the time. For a pot-sized bet that is
 * one third, not one half.
 *
 * What it leaves out: whether a geometric line is the best line for a hand or
 * board, raises, and card removal. The bluff share is the single-street
 * indifference figure; earlier streets of a multi-street plan can carry more
 * bluffs because some give up later.
 */

/** Parse a number, keeping a legitimate 0 and falling back only when blank or not numeric. */
export function parseAmount(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export const GEOMETRIC_MIN_POT = 0.5;
export const GEOMETRIC_DEFAULTS = Object.freeze({ pot: 6.5, stack: 97, mode: '3e' });
export const GEOMETRIC_MODES = Object.freeze(['3e', '2e', 'check_2e']);

/** Constant pot fraction that gets `stack` in over `streets` called bets. */
export function geometricFraction(pot, stack, streets) {
  const P = Number(pot);
  const S = Math.max(0, Number(stack));
  const n = Math.max(1, Math.round(Number(streets)));
  if (!(P > 0) || !Number.isFinite(S)) return 0;
  return (Math.pow((P + 2 * S) / P, 1 / n) - 1) / 2;
}

/** Defender's minimum defence frequency against a bet of g x pot. */
export const mdfForBet = (g) => 1 / (1 + g);
/** Alpha: how often a pure bluff of g x pot must work to break even. */
export const alphaForBet = (g) => g / (1 + g);
/** Bluffs as a share of a balanced betting range for a bet of g x pot. */
export const bluffShareForBet = (g) => g / (1 + 2 * g);

/** '3e' -> 3, '2e' and 'check_2e' -> 2. Also accepts a plain street count. */
export function streetsForMode(mode, streets) {
  const m = String(mode ?? '').toLowerCase();
  if (m === '3e') return 3;
  if (m === '2e' || m === 'check_2e') return 2;
  if (m === '1e') return 1;
  const n = Math.round(Number(streets));
  if (Number.isFinite(n) && n >= 1 && n <= 3) return n;
  return 3;
}

/** Map the page's URL keys (pot, stack, mode) and API names onto module input. */
export function parseGeometricQuery(query = {}, defaults = GEOMETRIC_DEFAULTS) {
  const pot = Math.max(GEOMETRIC_MIN_POT, parseAmount(query.pot ?? query.pot_size, defaults.pot));
  const stack = Math.max(0, parseAmount(query.stack ?? query.effectiveStack ?? query.effective_stack, defaults.stack));
  const rawMode = String(query.mode ?? '').toLowerCase();
  const mode = GEOMETRIC_MODES.includes(rawMode) ? rawMode : null;
  const streets = streetsForMode(mode ?? '', query.streets ?? (mode ? undefined : streetsForMode(defaults.mode)));
  return { pot, stack, streets, mode: mode ?? (streets === 3 ? '3e' : streets === 2 ? '2e' : '1e') };
}

const STREET_NAMES = {
  '3e': ['Flop (1st Barrel)', 'Turn (2nd Barrel)', 'River (All-In Barrel)'],
  '2e': ['Turn (1st Geometric Barrel)', 'River (All-In Geometric Barrel)'],
  check_2e: ['Flop Check (0% Bet)', 'Turn (1st Geometric Barrel)', 'River (All-In Geometric Barrel)'],
  '1e': ['River (All-In)'],
};

/**
 * Full geometric plan.
 * @param {{pot:number, stack:number, mode?:string, streets?:number}} input
 */
export function solveGeometric(input = {}) {
  const pot = Math.max(GEOMETRIC_MIN_POT, parseAmount(input.pot, GEOMETRIC_DEFAULTS.pot));
  const stack = Math.max(0, parseAmount(input.stack, GEOMETRIC_DEFAULTS.stack));
  const streets = streetsForMode(input.mode, input.streets);
  const mode = STREET_NAMES[input.mode] ? input.mode : `${streets}e`;
  const g = geometricFraction(pot, stack, streets);

  const rows = [];
  let curPot = pot;
  let curStack = stack;
  const names = STREET_NAMES[mode];
  names.forEach((street, idx) => {
    if (mode === 'check_2e' && idx === 0) {
      rows.push({ street, potBefore: curPot, betFraction: 0, bet: 0, potAfterCall: curPot, remainingStack: curStack });
      return;
    }
    const isLast = idx === names.length - 1;
    const bet = Math.min(curStack, isLast ? curStack : curPot * g);
    const next = curPot + 2 * bet;
    rows.push({ street, potBefore: curPot, betFraction: g, bet, potAfterCall: next, remainingStack: Math.max(0, curStack - bet) });
    curPot = next;
    curStack = Math.max(0, curStack - bet);
  });

  // Comparison line: 33% flop, 75% turn, then whatever is left on the river.
  const flopBet = Math.min(stack, pot * 0.33);
  const potTurn = pot + 2 * flopBet;
  const leftTurn = Math.max(0, stack - flopBet);
  const turnBet = Math.min(leftTurn, potTurn * 0.75);
  const potRiver = potTurn + 2 * turnBet;
  const leftRiver = Math.max(0, leftTurn - turnBet);

  return {
    pot,
    stack,
    streets,
    mode,
    spr: stack / pot,
    fraction: g,
    firstBet: pot * g,
    finalPot: pot + 2 * stack,
    mdf: mdfForBet(g),
    alpha: alphaForBet(g),
    bluffShare: bluffShareForBet(g),
    rows,
    standardLine: {
      flopBet,
      turnBet,
      riverBet: leftRiver,
      riverBetFractionOfPot: potRiver > 0 ? leftRiver / potRiver : 0,
    },
  };
}

export const GEOMETRIC_METHOD_LINE =
  'Method: Closed-Form Geometric Sizing, G = (((P + 2S) / P)^(1/N) - 1) / 2, With MDF = 1 / (1 + G), Alpha = G / (1 + G) And Balanced Bluff Share = G / (1 + 2G). Not Modelled: Raises, Card Removal, Whether This Line Suits The Hand.';
