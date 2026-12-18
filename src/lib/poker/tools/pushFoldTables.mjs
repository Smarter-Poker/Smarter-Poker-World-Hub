/**
 * Push or fold tables: the one reader of the two generated data files.
 *
 *   src/content/tools/headsUpNash.generated.json
 *     Nash equilibrium of heads-up push or fold (small blind against big
 *     blind), effective stacks 1 to 20 big blinds, with and without a big
 *     blind ante. Computed by fictitious play over preflop all-in equity that
 *     is enumerated exactly (every hand against every hand over all 1,712,304
 *     boards).
 *
 *   src/content/tools/pushChartSingleCaller.generated.json
 *     An APPROXIMATE push chart for seats with two or more players left to
 *     act. It is the equilibrium of a simplified game in which at most one
 *     player calls. It is not a multi-player Nash solve and must never be
 *     labelled as one.
 *
 * Both files are written by scripts/tools/generate-heads-up-nash.mjs and are
 * never edited by hand. Nothing in this module estimates or fits anything: it
 * decodes the stored ranges and counts combinations.
 */
import headsUpData from '../../../content/tools/headsUpNash.generated.json' with { type: 'json' };
import chartData from '../../../content/tools/pushChartSingleCaller.generated.json' with { type: 'json' };

export const HAND_RANKS = Object.freeze(['A', 'K', 'Q', 'J', 'T', '9', '8', '7', '6', '5', '4', '3', '2']);
export const TOTAL_COMBOS = 1326;
export const PUSH_FOLD_MIN_STACK_BB = 1;
export const PUSH_FOLD_MAX_STACK_BB = 20;

/** The 169 starting hands in 13 x 13 grid order (row-major, suited above the diagonal). */
export const HAND_GRID = Object.freeze(
  Array.from({ length: 169 }, (_, index) => {
    const row = Math.floor(index / 13);
    const col = index % 13;
    const pair = row === col;
    const suited = row < col;
    return Object.freeze({
      index,
      row,
      col,
      label: pair
        ? `${HAND_RANKS[row]}${HAND_RANKS[col]}`
        : suited
          ? `${HAND_RANKS[row]}${HAND_RANKS[col]}s`
          : `${HAND_RANKS[col]}${HAND_RANKS[row]}o`,
      combos: pair ? 6 : suited ? 4 : 12,
    });
  }),
);

export const ANTE_LABELS = Object.freeze({
  none: 'No Ante',
  bba: 'Big Blind Ante (1 BB Dead)',
});
export const ANTE_DEAD_BB = Object.freeze({ none: 0, bba: 1 });

export const HEADS_UP_NASH_META = Object.freeze({
  method: headsUpData.method,
  equitySource: headsUpData.equitySource,
  equityChecks: Object.freeze({ ...headsUpData.equityChecks }),
  stackConvention: headsUpData.stackConvention,
  generatedBy: headsUpData.generatedBy,
});
export const PUSH_CHART_META = Object.freeze({
  game: chartData.game,
  notNash: chartData.notNash,
  assumptions: Object.freeze([...chartData.assumptions]),
  method: chartData.method,
  generatedBy: chartData.generatedBy,
});
export const PUSH_CHART_POSITIONS = Object.freeze(
  Object.fromEntries(Object.entries(chartData.positions).map(([k, v]) => [k, v.playersBehind])),
);

/**
 * Whole big blinds from 1 to 20. Returns `fallback` for anything that is not a
 * number, so a missing value is never silently turned into a stack.
 */
export function normalizeStackBb(value, fallback = 10) {
  if (value === undefined || value === null || String(value).trim() === '') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(PUSH_FOLD_MIN_STACK_BB, Math.min(PUSH_FOLD_MAX_STACK_BB, Math.round(n)));
}

/**
 * 'none' or 'bba'. Zero is a value: 0 means no ante. Any positive number (the
 * old per-player percentage links used 10, 12.5, 20 and 25) means the big
 * blind ante. 'bba', 'ante', 'none' and 'no' are accepted as words.
 */
export function normalizeAnte(value, fallback = 'none') {
  if (value === undefined || value === null) return fallback;
  const raw = String(value).trim().toLowerCase();
  if (raw === '') return fallback;
  if (raw === 'bba' || raw === 'ante' || raw === 'mtt_ante') return 'bba';
  if (raw === 'none' || raw === 'no' || raw === 'off') return 'none';
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return n > 0 ? 'bba' : 'none';
}

function decode(hex) {
  const out = new Array(169);
  for (let i = 0; i < 169; i += 1) {
    const nibble = parseInt(hex[i >> 2], 16);
    out[i] = ((nibble >> (3 - (i & 3))) & 1) === 1;
  }
  return out;
}

const decoded = new Map();
function decodeCached(hex) {
  let hit = decoded.get(hex);
  if (!hit) {
    hit = Object.freeze(decode(hex));
    decoded.set(hex, hit);
  }
  return hit;
}

export function countCombos(flags) {
  let combos = 0;
  for (let i = 0; i < 169; i += 1) if (flags[i]) combos += HAND_GRID[i].combos;
  return combos;
}

export function percentOfHands(combos) {
  return Math.round((combos / TOTAL_COMBOS) * 1000) / 10;
}

export function handsOf(flags) {
  const out = [];
  for (let i = 0; i < 169; i += 1) if (flags[i]) out.push(HAND_GRID[i].label);
  return out;
}

/**
 * Standard range shorthand for a set of hands. "22+" and "K5s+" mean every
 * hand from the top of that family down to the one named. A hand outside such
 * a run is listed by itself. The output parses back to exactly the same set
 * with parsePushFoldRangeSet in src/content/tools/pushFoldSpots.mjs.
 */
export function rangeNotation(flags) {
  const has = (row, col) => flags[row * 13 + col];
  const parts = [];
  // pairs
  let run = 0;
  while (run < 13 && has(run, run)) run += 1;
  if (run === 13) parts.push('22+');
  else if (run > 1) parts.push(`${HAND_RANKS[run - 1]}${HAND_RANKS[run - 1]}+`);
  else if (run === 1) parts.push('AA');
  for (let i = run + 1; i < 13; i += 1) if (has(i, i)) parts.push(`${HAND_RANKS[i]}${HAND_RANKS[i]}`);
  // suited, then offsuit, each by high card
  for (const suffix of ['s', 'o']) {
    for (let hi = 0; hi < 12; hi += 1) {
      const inSet = (lo) => (suffix === 's' ? has(hi, lo) : has(lo, hi));
      let end = hi;
      while (end + 1 < 13 && inSet(end + 1)) end += 1;
      if (end > hi + 1) parts.push(`${HAND_RANKS[hi]}${HAND_RANKS[end]}${suffix}+`);
      else if (end === hi + 1) parts.push(`${HAND_RANKS[hi]}${HAND_RANKS[end]}${suffix}`);
      for (let lo = end + 2; lo < 13; lo += 1) {
        if (inSet(lo)) parts.push(`${HAND_RANKS[hi]}${HAND_RANKS[lo]}${suffix}`);
      }
    }
  }
  return parts.length ? parts.join(', ') : 'No Hands';
}

function describe(flags) {
  const combos = countCombos(flags);
  return { flags, combos, pct: percentOfHands(combos), range: rangeNotation(flags), hands: handsOf(flags) };
}

/**
 * Heads-up push or fold Nash equilibrium for one stack and ante.
 * @returns {{stackBb:number, ante:'none'|'bba', anteLabel:string, deadAnteBb:number,
 *   push:{flags:boolean[],combos:number,pct:number,range:string,hands:string[]},
 *   call:{flags:boolean[],combos:number,pct:number,range:string,hands:string[]},
 *   epsilonBb:number}}
 */
export function headsUpNashSpot(stackBb, ante = 'none') {
  const stack = normalizeStackBb(stackBb);
  const anteKey = normalizeAnte(ante);
  const row = headsUpData.spots[anteKey][stack];
  return {
    stackBb: stack,
    ante: anteKey,
    anteLabel: ANTE_LABELS[anteKey],
    deadAnteBb: ANTE_DEAD_BB[anteKey],
    push: describe(decodeCached(row.push)),
    call: describe(decodeCached(row.call)),
    epsilonBb: row.epsilonBb,
  };
}

/**
 * Approximate single-caller push chart for a seat with two or more players
 * left to act. NOT Nash.
 */
export function singleCallerChartSpot(position, stackBb, ante = 'bba') {
  const key = String(position || '').toUpperCase();
  if (!Object.prototype.hasOwnProperty.call(PUSH_CHART_POSITIONS, key)) {
    throw new RangeError(`pushFoldTables: no chart for position ${position}`);
  }
  const stack = normalizeStackBb(stackBb);
  const anteKey = normalizeAnte(ante, 'bba');
  const row = chartData.spots[key][anteKey][stack];
  return {
    position: key,
    playersBehind: PUSH_CHART_POSITIONS[key],
    stackBb: stack,
    ante: anteKey,
    anteLabel: ANTE_LABELS[anteKey],
    deadAnteBb: ANTE_DEAD_BB[anteKey],
    push: describe(decodeCached(row.push)),
    bbCall: describe(decodeCached(row.bbCall)),
    sbCall: describe(decodeCached(row.sbCall)),
    otherCall: row.otherCall ? describe(decodeCached(row.otherCall)) : null,
    epsilonBb: row.epsilonBb,
  };
}

/** Raw stored percentages, for tests that prove the file agrees with its own ranges. */
export function storedPercentages() {
  const out = [];
  for (const [ante, rows] of Object.entries(headsUpData.spots)) {
    for (const [stack, row] of Object.entries(rows)) {
      out.push({ table: 'headsUp', ante, stack: Number(stack), pairs: [[row.pushPct, row.push], [row.callPct, row.call]], epsilonBb: row.epsilonBb });
    }
  }
  for (const [position, byAnte] of Object.entries(chartData.spots)) {
    for (const [ante, rows] of Object.entries(byAnte)) {
      for (const [stack, row] of Object.entries(rows)) {
        out.push({ table: position, ante, stack: Number(stack), pairs: [[row.pushPct, row.push], [row.bbCallPct, row.bbCall], [row.sbCallPct, row.sbCall]], epsilonBb: row.epsilonBb });
      }
    }
  }
  return out.map((entry) => ({ ...entry, pairs: entry.pairs.map(([pct, hex]) => [pct, percentOfHands(countCombos(decodeCached(hex)))]) }));
}
