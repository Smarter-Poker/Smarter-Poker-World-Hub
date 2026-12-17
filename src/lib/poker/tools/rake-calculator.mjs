/**
 * Live cash rake: the one place the rake calculator's numbers are computed.
 *
 * Hourly rake paid is an ESTIMATE by nature. Nobody can know it without
 * tracking every pot, so this module defines the estimate in the open, from
 * stated inputs only:
 *
 *   rake per raked pot   = min(average raked pot x rake %, cap) + promo drop
 *   raked pots per hour  = hands per hour x share of hands that are raked
 *   table rake per hour  = raked pots per hour x rake per raked pot
 *   player rake per hour = table rake per hour / players          (equal shares)
 *                          or, when the player states how many raked pots
 *                          they win per hour, that count x rake per raked pot
 *   BB/100               = player rake per hour / big blind / hands per hour x 100
 *   timed seat per hour  = 2 x the half-hour charge
 *
 * There is no hidden factor. Until 2026-12-17 the page used `cap x 0.82 +
 * promo`, the MCP tool `cap x 0.86 + promo`, the Markdown twin `cap + promo`,
 * and the rake percentage input was read and never used. Every surface (the
 * page, its Markdown twin, the solved-spot card, the MCP tool and the `!rake`
 * stream command) now calls solveRakeSpot.
 *
 * What the estimate leaves out (callers must say so next to the numbers): the
 * rake rule is applied to the AVERAGE raked pot, not to each pot's own size;
 * equal shares assume every seat wins raked pots equally often; tips, comps
 * and rakeback are not included.
 */

export const RAKE_DEFAULTS = Object.freeze({
  bigBlind: 5,
  rakePercent: 10,
  rakeCap: 6,
  promoDrop: 2,
  handsPerHour: 28,
  rakedHandSharePct: 70,
  /** Used only when no average raked pot is supplied: this many big blinds. */
  avgRakedPotBigBlinds: 16,
  players: 9,
  timeChargeHalfHour: 7,
});

/** One line, shown next to the numbers on every surface. */
export const RAKE_MODEL_LINE =
  'Estimate: Rake Per Raked Pot = The Smaller Of (Average Raked Pot x Rake %) And The Cap, Plus The Promo Drop. Table Rake = Hands Per Hour x Share Of Hands Raked x Rake Per Raked Pot. Your Share = Table Rake / Players (Equal Shares) Unless You Enter Your Own Raked Pots Won.';

export const RAKE_NOT_MODELLED_LINE =
  'Not Modelled: Each Pot\'s Own Size (The Rule Is Applied To The Average Raked Pot), Unequal Shares Between Seats, Tips, Comps And Rakeback.';

/**
 * Parse a number and KEEP a legitimate zero. Blank, missing or non-numeric
 * input returns the fallback; 0 returns 0.
 */
export function numberOr(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

const first = (...values) => values.find((v) => v !== undefined && v !== null && !(typeof v === 'string' && v.trim() === ''));

/**
 * Map any surface's parameter names onto the module's input names. Accepts the
 * page's URL keys (bb, pct, cap, promo, hph, share, avgpot, players, pots,
 * time), the long names the Markdown renderer has always taken, and the MCP
 * tool's snake_case arguments.
 */
export function rakeInputsFromQuery(q = {}) {
  const src = q || {};
  return {
    bigBlind: first(src.bigBlind, src.bb, src.big_blind_dollars),
    rakePercent: first(src.rakePercent, src.pct, src.rake_percent),
    rakeCap: first(src.rakeCap, src.cap, src.rake_cap_dollars),
    promoDrop: first(src.promoDrop, src.promo, src.promo_drop_dollars),
    handsPerHour: first(src.handsPerHour, src.hph, src.hands_per_hour),
    rakedHandSharePct: first(src.rakedHandSharePct, src.share, src.raked_hand_share_percent),
    avgRakedPot: first(src.avgRakedPot, src.avgpot, src.average_raked_pot_dollars),
    players: first(src.players, src.players_at_table),
    potsWonPerHour: first(src.potsWonPerHour, src.pots, src.raked_pots_won_per_hour),
    timeChargeHalfHour: first(src.timeChargeHalfHour, src.time, src.timeCharge, src.time_charge_half_hour_dollars),
  };
}

/**
 * Solve one rake spot. Every returned number is plain arithmetic on the
 * cleaned inputs, which are returned too so a surface can print exactly what
 * was used.
 */
export function solveRakeSpot(input = {}) {
  const raw = rakeInputsFromQuery(input);
  const d = RAKE_DEFAULTS;

  const bigBlindRaw = numberOr(raw.bigBlind, d.bigBlind);
  const bigBlind = bigBlindRaw > 0 ? bigBlindRaw : d.bigBlind;
  const rakePercent = clamp(numberOr(raw.rakePercent, d.rakePercent), 0, 100);
  const rakeCap = Math.max(0, numberOr(raw.rakeCap, d.rakeCap));
  const promoDrop = Math.max(0, numberOr(raw.promoDrop, d.promoDrop));
  const handsPerHour = clamp(numberOr(raw.handsPerHour, d.handsPerHour), 1, 1000);
  const rakedHandSharePct = clamp(numberOr(raw.rakedHandSharePct, d.rakedHandSharePct), 0, 100);
  const avgRakedPotSupplied = numberOr(raw.avgRakedPot, null);
  const avgRakedPot = avgRakedPotSupplied === null
    ? bigBlind * d.avgRakedPotBigBlinds
    : Math.max(0, avgRakedPotSupplied);
  const players = clamp(Math.round(numberOr(raw.players, d.players)), 2, 10);
  const timeChargeHalfHour = Math.max(0, numberOr(raw.timeChargeHalfHour, d.timeChargeHalfHour));

  const percentRakePerPot = avgRakedPot * (rakePercent / 100);
  const capBinds = percentRakePerPot > rakeCap;
  const cappedRakePerPot = Math.min(percentRakePerPot, rakeCap);
  const rakePerRakedPot = cappedRakePerPot + promoDrop;

  const rakedPotsPerHour = handsPerHour * (rakedHandSharePct / 100);
  const tableRakePerHour = rakedPotsPerHour * rakePerRakedPot;

  // The player's own count of raked pots won, when stated, replaces the equal
  // share. It cannot exceed the raked pots the table deals in an hour.
  const ownPotsSupplied = numberOr(raw.potsWonPerHour, null);
  const usesOwnPots = ownPotsSupplied !== null;
  const ownPotsClean = usesOwnPots ? Math.max(0, ownPotsSupplied) : null;
  const ownPotsCapped = usesOwnPots && ownPotsClean > rakedPotsPerHour;
  const playerRakedPotsPerHour = usesOwnPots
    ? Math.min(ownPotsClean, rakedPotsPerHour)
    : rakedPotsPerHour / players;

  const hourlyPotRake = playerRakedPotsPerHour * rakePerRakedPot;
  const hourlyPotRakeBb = hourlyPotRake / bigBlind;
  const potRakeBbPer100 = (hourlyPotRakeBb / handsPerHour) * 100;

  const hourlyTimeCharge = timeChargeHalfHour * 2;
  const hourlyTimeChargeBb = hourlyTimeCharge / bigBlind;
  const timeChargeBbPer100 = (hourlyTimeChargeBb / handsPerHour) * 100;

  const hourlyDiff = hourlyPotRake - hourlyTimeCharge;
  const cheaperModel = hourlyDiff === 0
    ? 'Neither (Equal Cost)'
    : hourlyDiff > 0
      ? 'Timed Seat Collection'
      : 'Percentage Pot Drop Rake';

  return {
    inputs: {
      bigBlind,
      rakePercent,
      rakeCap,
      promoDrop,
      handsPerHour,
      rakedHandSharePct,
      avgRakedPot,
      avgRakedPotIsDefault: avgRakedPotSupplied === null,
      players,
      potsWonPerHour: usesOwnPots ? playerRakedPotsPerHour : null,
      timeChargeHalfHour,
    },
    shareBasis: usesOwnPots ? 'own-pots' : 'equal-shares',
    ownPotsCapped,
    percentRakePerPot,
    capBinds,
    cappedRakePerPot,
    rakePerRakedPot,
    rakedPotsPerHour,
    tableRakePerHour,
    playerRakedPotsPerHour,
    hourlyPotRake,
    hourlyPotRakeBb,
    potRakeBbPer100,
    annualPotRake1000Hours: hourlyPotRake * 1000,
    hourlyTimeCharge,
    hourlyTimeChargeBb,
    timeChargeBbPer100,
    tableTimeChargePerHour: hourlyTimeCharge * players,
    annualTimeCharge1000Hours: hourlyTimeCharge * 1000,
    hourlyDiff,
    hourlyDiffAbs: Math.abs(hourlyDiff),
    annualDiff1000Hours: Math.abs(hourlyDiff) * 1000,
    cheaperModel,
  };
}

/** Dollars without trailing ".00": 6 -> "6", 6.5 -> "6.50". */
export function formatRakeDollars(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/** Plain number without trailing zeros: 3.50 -> "3.5", 28 -> "28". */
export function formatRakeNumber(n, digits = 2) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return String(Number(v.toFixed(digits)));
}

/** Words for how the player's share was reached, for any surface. */
export function rakeShareBasisLabel(spot) {
  return spot.shareBasis === 'own-pots'
    ? `Your Own ${formatRakeNumber(spot.playerRakedPotsPerHour)} Raked Pots Won Per Hour`
    : `Equal Shares Across ${spot.inputs.players} Players`;
}

/**
 * The INPUTS of the reference table. These are example structures, not a
 * survey of any room: a room's posted rake is the only authority for what it
 * charges. Every result shown beside them is computed by solveRakeSpot.
 */
export const RAKE_EXAMPLE_STRUCTURES = Object.freeze([
  Object.freeze({
    id: 'pct-1-3',
    label: '$1/$3 Percentage Drop',
    rule: '10% Up To $5 Cap + $2 Promo Drop',
    kind: 'pot',
    inputs: Object.freeze({ bigBlind: 3, rakePercent: 10, rakeCap: 5, promoDrop: 2, avgRakedPot: 45, timeChargeHalfHour: 0 }),
  }),
  Object.freeze({
    id: 'pct-2-5',
    label: '$2/$5 Percentage Drop',
    rule: '10% Up To $6 Cap + $2 Promo Drop',
    kind: 'pot',
    inputs: Object.freeze({ bigBlind: 5, rakePercent: 10, rakeCap: 6, promoDrop: 2, avgRakedPot: 80, timeChargeHalfHour: 0 }),
  }),
  Object.freeze({
    id: 'flat-5-5',
    label: '$5/$5 Flat Drop',
    rule: 'Flat $7 Drop + $1 Jackpot Drop On Every Raked Pot',
    kind: 'pot',
    // A flat drop is a 100% rake with a $7 cap: min(pot, 7) is 7 for any pot of $7 or more.
    inputs: Object.freeze({ bigBlind: 5, rakePercent: 100, rakeCap: 7, promoDrop: 1, avgRakedPot: 80, timeChargeHalfHour: 0 }),
  }),
  Object.freeze({
    id: 'time-2-5',
    label: '$2/$5 Timed Seat',
    rule: '$6.50 Per Half Hour, No Pot Drop',
    kind: 'time',
    inputs: Object.freeze({ bigBlind: 5, rakePercent: 0, rakeCap: 0, promoDrop: 0, avgRakedPot: 80, timeChargeHalfHour: 6.5 }),
  }),
  Object.freeze({
    id: 'time-5-10',
    label: '$5/$10 Timed Seat',
    rule: '$8 Per Half Hour, No Pot Drop',
    kind: 'time',
    inputs: Object.freeze({ bigBlind: 10, rakePercent: 0, rakeCap: 0, promoDrop: 0, avgRakedPot: 160, timeChargeHalfHour: 8 }),
  }),
]);

/** Table pace every reference row shares, stated in the table caption. */
export const RAKE_REFERENCE_PACE = Object.freeze({ handsPerHour: 28, rakedHandSharePct: 70, players: 9 });

export const RAKE_REFERENCE_CAPTION =
  `Example Structures, Not A Survey Of Any Room. Every Row Assumes ${RAKE_REFERENCE_PACE.handsPerHour} Hands Per Hour, ${RAKE_REFERENCE_PACE.rakedHandSharePct}% Of Hands Raked, ${RAKE_REFERENCE_PACE.players} Players And Equal Shares. Check Your Room's Posted Rake.`;

/** Reference rows, each one solved by solveRakeSpot from its stated inputs. */
export function rakeReferenceRows() {
  return RAKE_EXAMPLE_STRUCTURES.map((s) => {
    const spot = solveRakeSpot({ ...s.inputs, ...RAKE_REFERENCE_PACE });
    const isTime = s.kind === 'time';
    return {
      id: s.id,
      label: s.label,
      rule: s.rule,
      kind: s.kind,
      avgRakedPot: spot.inputs.avgRakedPot,
      rakePerRakedPot: isTime ? 0 : spot.rakePerRakedPot,
      tablePerHour: isTime ? spot.tableTimeChargePerHour : spot.tableRakePerHour,
      playerPerHour: isTime ? spot.hourlyTimeCharge : spot.hourlyPotRake,
      bbPer100: isTime ? spot.timeChargeBbPer100 : spot.potRakeBbPer100,
      spot,
    };
  });
}

/** One sentence every text surface can print for a spot. */
export function rakeSummarySentence(spot) {
  const i = spot.inputs;
  return `$${formatRakeDollars(i.bigBlind)} Big Blind, ${formatRakeNumber(i.rakePercent)}% Up To $${formatRakeDollars(i.rakeCap)} + $${formatRakeDollars(i.promoDrop)} Promo Drop, $${formatRakeDollars(i.avgRakedPot)} Average Raked Pot, ${formatRakeNumber(i.handsPerHour)} Hands/Hr With ${formatRakeNumber(i.rakedHandSharePct)}% Raked: Estimated $${spot.hourlyPotRake.toFixed(2)}/Hr Pot Rake (${spot.potRakeBbPer100.toFixed(2)} BB/100, ${rakeShareBasisLabel(spot)}) Vs $${spot.hourlyTimeCharge.toFixed(2)}/Hr Timed Seat (${spot.timeChargeBbPer100.toFixed(2)} BB/100).`;
}
