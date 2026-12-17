/**
 * Tournament M-ratio: the one place M, effective M, Q and the Harrington zone
 * are computed for the calculator page, its Markdown twin, the share card,
 * the MCP tool and the stream command.
 *
 * Formulas (Dan Harrington, Harrington On Hold 'Em Volume II):
 *   M           = stack / (small blind + big blind + antes paid per orbit)
 *   effective M = M x (players at the table / 10)
 *   Q           = stack / average stack
 *   hands until blinded out = M x players at the table (blinds held constant)
 *
 * Zone boundaries, one rule everywhere: a boundary value belongs to the
 * HIGHER zone. Effective M of exactly 20 is Green, exactly 10 is Yellow,
 * exactly 6 is Orange and exactly 1 is Red. Until 2026-12-17 the page put
 * exactly 10 in Orange and exactly 20 in Yellow while every other surface
 * said Yellow and Green.
 *
 * Not modelled: blind increases before the stack is gone, and chips won or
 * lost along the way. The zone advice is a strategy rule of thumb.
 */

export const M_RATIO_DEFAULTS = Object.freeze({
  stack: 24000,
  sb: 400,
  bb: 800,
  ante: 800,
  players: 9,
  avgStack: 35000,
  levelMinutes: 30,
  handsPerHour: 28,
});

export const M_RATIO_METHOD_LINE =
  'Method: M = Stack / (Small Blind + Big Blind + Antes Per Orbit); Effective M = M x Players / 10; Q = Stack / Average Stack. A Boundary Value Belongs To The Higher Zone. Not Modelled: Blind Increases And Chips Won Or Lost Before The Stack Runs Out.';

/** Highest zone first. A zone covers min <= effective M < the min of the zone above. */
export const HARRINGTON_ZONES = Object.freeze([
  Object.freeze({ id: 'green', name: 'Green Zone', min: 20, rangeLabel: 'M 20 And Above' }),
  Object.freeze({ id: 'yellow', name: 'Yellow Zone', min: 10, rangeLabel: 'M 10 To Under 20' }),
  Object.freeze({ id: 'orange', name: 'Orange Zone', min: 6, rangeLabel: 'M 6 To Under 10' }),
  Object.freeze({ id: 'red', name: 'Red Zone', min: 1, rangeLabel: 'M 1 To Under 6' }),
  Object.freeze({ id: 'dead', name: 'Dead Zone', min: 0, rangeLabel: 'M Under 1' }),
]);

/** The zone an effective M falls in. */
export function harringtonZone(effectiveM) {
  const m = Number(effectiveM);
  if (!Number.isFinite(m)) return HARRINGTON_ZONES[HARRINGTON_ZONES.length - 1];
  return HARRINGTON_ZONES.find((z) => m >= z.min) || HARRINGTON_ZONES[HARRINGTON_ZONES.length - 1];
}

/** A number, or the fallback when the value is missing or not numeric. Keeps a typed 0. */
export function numberOr(value, fallback) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

/**
 * @param {object} input stack, sb, bb, ante (total antes per orbit; 0 is a
 *   real value), players, avgStack (alias avg), levelMinutes, handsPerHour.
 */
export function solveMRatio(input = {}) {
  const d = M_RATIO_DEFAULTS;
  const stack = Math.max(1, numberOr(input.stack, d.stack));
  const sb = Math.max(1, numberOr(input.sb ?? input.small_blind, d.sb));
  const bb = Math.max(1, numberOr(input.bb ?? input.big_blind, d.bb));
  const ante = Math.max(0, numberOr(input.ante ?? input.ante_total, bb));
  const players = clamp(Math.round(numberOr(input.players ?? input.players_at_table, d.players)), 2, 10);
  const avgStack = Math.max(1, numberOr(input.avgStack ?? input.avg ?? input.average_stack ?? input.avg_stack, d.avgStack));
  const levelMinutes = clamp(numberOr(input.levelMinutes ?? input.level, d.levelMinutes), 1, 240);
  const handsPerHour = clamp(numberOr(input.handsPerHour ?? input.hph ?? input.hands_per_hour, d.handsPerHour), 1, 200);

  const orbitCost = sb + bb + ante;
  const mRatio = stack / orbitCost;
  const effectiveM = mRatio * (players / 10);
  const qRatio = stack / avgStack;
  const handsBeforeBlindOut = mRatio * players;
  const minutesBeforeBlindOut = (handsBeforeBlindOut / handsPerHour) * 60;

  return {
    stack,
    sb,
    bb,
    ante,
    players,
    avgStack,
    levelMinutes,
    handsPerHour,
    orbitCost,
    stackBb: stack / bb,
    mRatio,
    effectiveM,
    qRatio,
    handsBeforeBlindOut,
    minutesBeforeBlindOut,
    levelsBeforeBlindOut: minutesBeforeBlindOut / levelMinutes,
    zone: harringtonZone(effectiveM),
  };
}

/**
 * Zone reference rows. Big blind equivalents assume a big blind ante, where
 * one orbit costs 2.5 big blinds (0.5 + 1 + 1), so big blinds = M x 2.5.
 */
export function zoneReferenceRows() {
  const fmt = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return HARRINGTON_ZONES.map((zone, i) => {
    const upper = i === 0 ? null : HARRINGTON_ZONES[i - 1].min;
    const lowBb = zone.min * 2.5;
    return {
      id: zone.id,
      name: zone.name,
      rangeLabel: zone.rangeLabel,
      approxBb:
        upper === null
          ? `${fmt(lowBb)} Big Blinds And Above`
          : zone.min === 0
          ? `Under ${fmt(upper * 2.5)} Big Blinds`
          : `${fmt(lowBb)} To Under ${fmt(upper * 2.5)} Big Blinds`,
      orbitWindow:
        upper === null
          ? `${zone.min} Or More Orbits Before Blinding Out`
          : zone.min === 0
          ? `Less Than ${upper} Orbit Before Blinding Out`
          : `${zone.min} To Under ${upper} Orbits Before Blinding Out`,
    };
  });
}
