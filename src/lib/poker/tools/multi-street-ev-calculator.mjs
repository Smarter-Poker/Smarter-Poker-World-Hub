/**
 * Multi-street barrel EV: the one place the three-street bluff tree is computed.
 *
 * Method (a plain decision tree, nothing fitted). Bets are fractions of the
 * pot at the time; a called bet b grows the pot by 1 + 2b:
 *   B1 = P0 x f,  P1 = P0 + 2 B1,  B2 = P1 x t,  P2 = P1 + 2 B2,
 *   B3 = P2 x r,  P3 = P2 + 2 B3
 * With the villain folding f1, f2, f3 of the time on each street and the hero
 * holding equity e when called down, measured from the start of the flop:
 *   EV = f1 P0
 *      + (1-f1) f2 (P0 + B1)
 *      + (1-f1)(1-f2) f3 (P0 + B1 + B2)
 *      + (1-f1)(1-f2)(1-f3) (e P3 - (B1 + B2 + B3))
 * The reference tables use the defender's minimum defence frequency instead of
 * a guessed fold rate: MDF = 1 / (1 + b) per street, multiplied through.
 *
 * What it leaves out: the villain raising, the hero's equity changing street
 * by street (one showdown equity is used), bets capped by the stack, and rake.
 * The fold percentages are the user's own estimates, not solver outputs.
 */

/** Parse a number, keeping a legitimate 0 and falling back only when blank or not numeric. */
export function parseAmount(value, fallback = 0) {
  if (value === null || value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));

export const BARREL_MIN_POT = 0.5;
export const BARREL_DEFAULTS = Object.freeze({
  pot: 6.5, fBet: 33, fFold: 32, tBet: 75, tFold: 42, rBet: 100, rFold: 48, eq: 12,
});

/** Map the page's URL keys (and the short f1/f2/f3 aliases) onto module input, keeping zeros. */
export function parseBarrelQuery(query = {}, defaults = BARREL_DEFAULTS) {
  return {
    pot: Math.max(BARREL_MIN_POT, parseAmount(query.pot ?? query.starting_pot, defaults.pot)),
    fBet: clamp(parseAmount(query.fBet ?? query.f1 ?? query.flop_bet_pct, defaults.fBet), 0, 300),
    fFold: clamp(parseAmount(query.fFold ?? query.flop_fold_pct, defaults.fFold), 0, 100),
    tBet: clamp(parseAmount(query.tBet ?? query.f2 ?? query.turn_bet_pct, defaults.tBet), 0, 300),
    tFold: clamp(parseAmount(query.tFold ?? query.turn_fold_pct, defaults.tFold), 0, 100),
    rBet: clamp(parseAmount(query.rBet ?? query.f3 ?? query.river_bet_pct, defaults.rBet), 0, 300),
    rFold: clamp(parseAmount(query.rFold ?? query.river_fold_pct, defaults.rFold), 0, 100),
    eq: clamp(parseAmount(query.eq ?? query.equity ?? query.hero_equity_pct, defaults.eq), 0, 100),
  };
}

/** Pot and bet sizes for three called streets. Bets are percentages of the pot. */
export function barrelPots(pot, betPcts) {
  const pots = [pot];
  const bets = [];
  let cur = pot;
  for (const b of betPcts) {
    const bet = cur * (b / 100);
    bets.push(bet);
    cur += 2 * bet;
    pots.push(cur);
  }
  return { pots, bets, totalRisked: bets.reduce((a, b) => a + b, 0) };
}

/** Solve the three-barrel line. All percentages are 0 to 100. */
export function solveBarrelLine(input = {}) {
  const q = parseBarrelQuery(input);
  const { pots, bets, totalRisked } = barrelPots(q.pot, [q.fBet, q.tBet, q.rBet]);
  const [P0, P1, P2, P3] = pots;
  const [B1, B2, B3] = bets;
  const f1 = q.fFold / 100;
  const f2 = q.tFold / 100;
  const f3 = q.rFold / 100;
  const e = q.eq / 100;

  const pFlopFold = f1;
  const pTurnFold = (1 - f1) * f2;
  const pRiverFold = (1 - f1) * (1 - f2) * f3;
  const pShowdown = (1 - f1) * (1 - f2) * (1 - f3);

  const ev =
    pFlopFold * P0 +
    pTurnFold * (P0 + B1) +
    pRiverFold * (P0 + B1 + B2) +
    pShowdown * (e * P3 - totalRisked);

  return {
    input: q,
    pots: { flop: P0, turn: P1, river: P2, final: P3 },
    bets: { flop: B1, turn: B2, river: B3 },
    totalRisked,
    branch: { flopFold: pFlopFold, turnFold: pTurnFold, riverFold: pRiverFold, showdown: pShowdown },
    cumulativeFoldPct: (1 - pShowdown) * 100,
    showdownReachPct: pShowdown * 100,
    ev,
    zeroEquityEv: ev - pShowdown * e * P3,
  };
}

/** A line defended at exactly MDF on each street: pot growth, MDFs and what reaches showdown. */
export function mdfLine(pot, betPcts) {
  const { pots, bets, totalRisked } = barrelPots(pot, betPcts);
  const mdfs = betPcts.map((b) => 1 / (1 + b / 100));
  const reach = mdfs.reduce((a, m) => a * m, 1);
  return {
    pots,
    bets,
    totalRisked,
    multiples: pots.map((p) => p / pot),
    mdfPcts: mdfs.map((m) => m * 100),
    reachPct: reach * 100,
    foldPct: (1 - reach) * 100,
  };
}

export const BARREL_REFERENCE_LINES = Object.freeze([
  Object.freeze({ bets: [33, 66, 75], suffix: '' }),
  Object.freeze({ bets: [33, 75, 100], suffix: '' }),
  Object.freeze({ bets: [50, 75, 125], suffix: ' Overbet' }),
]);

export const BARREL_MARKDOWN_LINES = Object.freeze([
  Object.freeze({ bets: [33, 66, 75], name: 'Standard Triple Barrel' }),
  Object.freeze({ bets: [33, 75, 125], name: 'Overbet Polarization' }),
  Object.freeze({ bets: [66, 66, 100], name: 'Big Bet Line' }),
]);

/** Page reference rows (pot growth as multiples of the flop pot), all computed. */
export function barrelReferenceRows() {
  return BARREL_REFERENCE_LINES.map(({ bets, suffix }) => {
    const m = mdfLine(1, bets);
    return {
      line: `${bets[0]}% Flop -> ${bets[1]}% Turn -> ${bets[2]}% River${suffix}`,
      potGrowth: `${m.multiples.map((x, i) => (i === 0 ? '1.0x' : `${x.toFixed(2)}x`)).join(' -> ')} Initial Pot`,
      perStreetMdf: `${m.mdfPcts.map((x) => `${x.toFixed(1)}%`).join(' -> ')} MDF`,
      cumulativeContinue: `${m.reachPct.toFixed(1)}% Of Flop Range Reaches Showdown`,
      cumulativeFold: `${m.foldPct.toFixed(1)}% Folds By The River At MDF`,
      result: m,
    };
  });
}

/** Markdown benchmark rows for a stated starting pot, all computed. */
export function barrelBenchmarkRows(pot = 10) {
  return BARREL_MARKDOWN_LINES.map(({ bets, name }) => {
    const m = mdfLine(pot, bets);
    return {
      label: `${bets[0]}% / ${bets[1]}% / ${bets[2]}% ${name}`,
      riverPot: m.pots[3],
      totalRisked: m.totalRisked,
      reachPct: m.reachPct,
      foldPct: m.foldPct,
    };
  });
}

/** FAQ figures, computed so the prose can never drift from the calculator. */
export function barrelFaqFigures() {
  const folds = solveBarrelLine({ pot: 1, fBet: 33, tBet: 75, rBet: 100, fFold: 30, tFold: 40, rFold: 48, eq: 0 });
  const mdf = mdfLine(1, [33, 75, 100]);
  return {
    cumulativeFoldExamplePct: folds.cumulativeFoldPct,
    mdfPcts: mdf.mdfPcts,
    mdfReachPct: mdf.reachPct,
  };
}

export const BARREL_METHOD_LINE =
  'Method: Three-Street Decision Tree Using Your Fold Estimates, With A Called Bet B Growing The Pot By 1 + 2B. Not Modelled: Raises, Equity Changing By Street, Stack Limits, Rake.';
