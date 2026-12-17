/**
 * Live table selection: ONE rule-of-thumb estimate for every surface.
 *
 * There is no standard formula that turns "how many recreational players and
 * how deep" into a win rate. What this module holds is a stated rule of
 * thumb, so every surface must show its output as a "Rule-Of-Thumb Estimate"
 * with TABLE_RULE_TEXT beside it, and must never present it as an exact,
 * measured or expected-value figure.
 *
 * The page, the Markdown route, the share card, the MCP tool and the !table
 * stream command used to carry four different scoring formulas, so one table
 * was graded B, C/D, S and A at the same time. They all call tableEstimate().
 *
 * The rule (TABLE_RULE holds the constants):
 *   depth factor = (average stack in BB / 100) ^ 0.42, held between 0.55 and 1.55
 *   before rake  = (1.8 + 2.15 x recreational players) x depth factor
 *                  + 2.8 x straddle share of hands + 2.4 x bomb pots per orbit
 *   rake         = 3.3 raked pots won per hour x rake cap ($) / big blind ($)
 *   estimate     = before rake - rake, in BB per hour
 * The tier letter is read off that one number with the cut-offs in TABLE_TIERS.
 */

export const TABLE_STAKES = Object.freeze([
  Object.freeze({ id: '1_2', label: '$1/$2 No-Limit Holdem', bb: 2 }),
  Object.freeze({ id: '1_3', label: '$1/$3 No-Limit Holdem', bb: 3 }),
  Object.freeze({ id: '2_5', label: '$2/$5 No-Limit Holdem', bb: 5 }),
  Object.freeze({ id: '5_10', label: '$5/$10 No-Limit Holdem', bb: 10 }),
]);

export const TABLE_DEFAULTS = Object.freeze({ stake: '2_5', recs: 5, depth: 220, straddle: 65, bomb: 1, rake: 6 });

export const TABLE_RULE = Object.freeze({
  baseBbHr: 1.8,
  perRecBbHr: 2.15,
  depthExponent: 0.42,
  depthFactorMin: 0.55,
  depthFactorMax: 1.55,
  fullStraddleBbHr: 2.8,
  perBombPotBbHr: 2.4,
  rakedPotsWonPerHour: 3.3,
});

/** Cut-offs on the one estimate, in BB per hour, highest first. */
export const TABLE_TIERS = Object.freeze([
  Object.freeze({ letter: 'S', label: 'S-Tier Whale Table', minBbHr: 13 }),
  Object.freeze({ letter: 'A', label: 'A+ Must Stay', minBbHr: 9 }),
  Object.freeze({ letter: 'B', label: 'B Solid Grind', minBbHr: 5.5 }),
  Object.freeze({ letter: 'C', label: 'C Marginal Rake Trap', minBbHr: 2.5 }),
  Object.freeze({ letter: 'F', label: 'F Immediate Table Change', minBbHr: -Infinity }),
]);

export const TABLE_RULE_TEXT =
  'Rule Of Thumb: (1.8 + 2.15 Per Recreational Player) x Depth Factor + 2.8 x Straddle Share + 2.4 Per Bomb Pot Per Orbit, Minus Rake Of 3.3 Capped Pots Per Hour. Depth Factor = (Avg Stack / 100 BB) ^ 0.42, Held Between 0.55 And 1.55. All In BB Per Hour.';

export const TABLE_TIER_TEXT =
  'Tier Cut-Offs On The Estimate: S At 13+ BB/Hr, A At 9+, B At 5.5+, C At 2.5+, F Below 2.5.';

/** Short form for chat commands, built from the same constants. */
export const TABLE_RULE_SHORT = `Rule: (${TABLE_RULE.baseBbHr} + ${TABLE_RULE.perRecBbHr} Per Rec) x Depth Factor + Straddle And Bomb Pot Bonuses - ${TABLE_RULE.rakedPotsWonPerHour} Capped Pots/Hr; ${TABLE_TIERS.filter((t) => Number.isFinite(t.minBbHr)).map((t) => `${t.letter} ${t.minBbHr}+`).join(', ')}, Else F`;

export const TABLE_METHOD_LINE =
  'Method: A Stated Rule Of Thumb, Not A Measured Win Rate. It Leaves Out Your Own Skill Edge, Seat Position, Opponent Tendencies Beyond A Head Count, And Game Format.';

/** Parse a number, keeping a legitimate 0. Blank, missing or non-numeric gives the fallback. */
export function tableNum(value, fallback, min = -Infinity, max = Infinity) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

export function tableTierFor(netBbHr) {
  return TABLE_TIERS.find((t) => netBbHr >= t.minBbHr) || TABLE_TIERS[TABLE_TIERS.length - 1];
}

/**
 * @param {object} input
 * @param {string} [input.stake] Stake id ("2_5"); sets the big blind unless `bb` is given.
 * @param {number} [input.bb] Big blind in dollars.
 * @param {number} [input.recs] Recreational (loose) players at the table, 0 to 8.
 * @param {number} [input.depth] Average stack in big blinds.
 * @param {number} [input.straddle] Share of hands straddled, percent 0 to 100.
 * @param {number} [input.bomb] Bomb pots per orbit, 0 to 3.
 * @param {number} [input.rake] Rake cap plus promo drop, dollars per raked pot.
 */
export function tableEstimate(input = {}) {
  const d = TABLE_DEFAULTS;
  const r = TABLE_RULE;
  const stakeObj = TABLE_STAKES.find((s) => s.id === String(input.stake ?? '').trim());
  const defaultStake = TABLE_STAKES.find((s) => s.id === d.stake);
  const stake = stakeObj ? stakeObj.id : d.stake;
  const bb = tableNum(input.bb, (stakeObj || defaultStake).bb, 0.01, 100000);
  const recs = Math.round(tableNum(input.recs, d.recs, 0, 8));
  const depth = tableNum(input.depth, d.depth, 30, 500);
  const straddle = tableNum(input.straddle, d.straddle, 0, 100);
  const bomb = tableNum(input.bomb, d.bomb, 0, 3);
  const rake = tableNum(input.rake, d.rake, 0, 50);

  const depthFactor = Math.min(r.depthFactorMax, Math.max(r.depthFactorMin, Math.pow(depth / 100, r.depthExponent)));
  const grossBbHr =
    (r.baseBbHr + recs * r.perRecBbHr) * depthFactor + (straddle / 100) * r.fullStraddleBbHr + bomb * r.perBombPotBbHr;
  const rakeDollarsHr = r.rakedPotsWonPerHour * rake;
  const rakeBbHr = rakeDollarsHr / bb;
  const netBbHr = grossBbHr - rakeBbHr;
  const tier = tableTierFor(netBbHr);

  return {
    stake,
    bb,
    recs,
    depth,
    straddle,
    bomb,
    rake,
    depthFactor,
    grossBbHr,
    rakeDollarsHr,
    rakeBbHr,
    netBbHr,
    netDollarsHr: netBbHr * bb,
    rakeSharePct: grossBbHr > 0 ? Math.min(100, (rakeBbHr / grossBbHr) * 100) : 100,
    tierLetter: tier.letter,
    tierLabel: tier.label,
  };
}
