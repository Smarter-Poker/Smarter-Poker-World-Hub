/**
 * Home Game Chip Set & Setup Calculator: the one place its numbers are computed.
 *
 * The page (pages/tools/home-game-kit.js), its Markdown twin
 * (src/lib/seo/markdownIngestion.mjs), the share card
 * (src/lib/seo/solvedSpotEngine.js) and the MCP tool
 * (src/lib/mcp/mcpServer.mjs, calculate_home_game_chip_set) all import this
 * module. Nothing below is a typed-in result:
 *
 *   - A starting tube is SOLVED from the buy-in and the denominations, and the
 *     solver refuses to return a tube that does not add up to the buy-in.
 *   - A chip case is SPLIT so the colours add up to the case exactly; when the
 *     table needs more chips than the case holds, that is reported as a
 *     shortfall instead of being hidden.
 *   - Hand-ranking odds are COUNTED from the 52-card deck for 5 and 7 cards.
 *
 * Rules of thumb (stated wherever they are shown): the minimum working chips
 * per denomination, the 35/35/20/10 bank split and the 25% bank reserve used
 * to suggest a case size are host conventions, not mathematics.
 *
 * Not modelled: rebuys, add-ons, colour-up races, and chip sets that are not
 * sold in rolls of 25.
 */

export const CHIP_SET_SIZES = Object.freeze([300, 500, 1000]);
export const CHIP_ROLL = 25;
export const BANK_RESERVE_WEIGHTS = Object.freeze([35, 35, 20, 10]);
export const CASE_RESERVE_PERCENT = 25;

export const HOME_GAME_KIT_DEFAULTS = Object.freeze({
  format: 'cash',
  players: 8,
  set: 500,
  preset: 'cash-1-2',
});

/**
 * Preset INPUTS only: the buy-in, the blinds and, per denomination, the unit
 * value and the fewest chips a player should hold of it. `minChips: null`
 * marks the denomination that takes whatever value is left; `bankOnly` marks a
 * colour kept in the bank. Chip counts are solved, never typed here.
 */
const PRESET_INPUTS = [
  {
    id: 'cash-25-50',
    format: 'cash',
    name: '$0.25/$0.50 Cash',
    buyIn: 50,
    smallBlind: 0.25,
    bigBlind: 0.5,
    denominations: [
      { colorName: 'White', unit: 0.25, minChips: 12, colorUp: 'Remains In Play All Night (Fractional Blind)' },
      { colorName: 'Red', unit: 1, minChips: 17, colorUp: 'Primary Workhorse Betting Chip' },
      { colorName: 'Green', unit: 5, minChips: null, colorUp: 'Value And Rebuy Chip' },
      { colorName: 'Black', unit: 25, bankOnly: true, colorUp: 'Bank Reserve For Late-Night Rebuys' },
    ],
  },
  {
    id: 'cash-1-2',
    format: 'cash',
    name: '$1/$2 Cash',
    buyIn: 200,
    smallBlind: 1,
    bigBlind: 2,
    denominations: [
      { colorName: 'White', unit: 1, minChips: 15, colorUp: 'Remains In Play All Night (Blinds And Antes)' },
      { colorName: 'Red', unit: 5, minChips: 15, colorUp: 'Primary Workhorse Postflop Chip' },
      { colorName: 'Green', unit: 25, minChips: null, colorUp: 'Big Bet And Rebuy Stack' },
      { colorName: 'Black', unit: 100, bankOnly: true, colorUp: 'Cage Reserve For Deepstack Rebuys' },
    ],
  },
  {
    id: 't10000',
    format: 'tournament',
    name: 'T10,000 Tournament',
    buyIn: 10000,
    smallBlind: 50,
    bigBlind: 100,
    denominations: [
      { colorName: 'Green', unit: 25, minChips: 12, colorUp: 'Color Up At End Of Level 4 (Before 100/200)' },
      { colorName: 'Black', unit: 100, minChips: 12, colorUp: 'Color Up At End Of Level 8 (Before 500/1,000)' },
      { colorName: 'Purple', unit: 500, minChips: 5, colorUp: 'Color Up At End Of Level 12 (Before 2,000/4,000)' },
      { colorName: 'Yellow', unit: 1000, minChips: null, colorUp: 'Remains In Play Until Final Hand (+ Reserve)' },
    ],
  },
  {
    id: 't25000',
    format: 'tournament',
    name: 'T25,000 Deepstack',
    buyIn: 25000,
    // The smallest chip is T100, so 100/200 is the smallest level that can be posted.
    smallBlind: 100,
    bigBlind: 200,
    denominations: [
      { colorName: 'Black', unit: 100, minChips: 10, colorUp: 'Color Up At End Of Level 6 (Before 500/1,000)' },
      { colorName: 'Purple', unit: 500, minChips: 8, colorUp: 'Color Up At End Of Level 10 (Before 1,500/3,000)' },
      { colorName: 'Yellow', unit: 1000, minChips: 10, colorUp: 'Color Up At End Of Level 14 (Before 5,000/10,000)' },
      { colorName: 'Orange', unit: 5000, minChips: null, colorUp: 'Remains In Play Through Championship Heads-Up' },
    ],
  },
];

const cents = (x) => Math.round(Number(x) * 100);

/** Unit value as text: $0.25, $5.00, T1,000. */
export function formatChipValue(value, format) {
  const n = Number(value) || 0;
  if (format === 'tournament') return `T${n.toLocaleString('en-US')}`;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/** Trim a trailing .0 / .00 from a number of big blinds. */
function tidy(n) {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10);
}

/**
 * Solve a starting tube: how many chips of each denomination add up to the
 * buy-in EXACTLY.
 *
 * `denominations` are in ascending unit order. Each working denomination gets
 * the fewest chips that are at least its `minChips` and leave a remainder the
 * next denomination can pay; the last working denomination (`minChips` null or
 * simply the last one) takes the rest. `bankOnly` denominations get 0.
 *
 * Throws when no exact tube exists, so a tube that does not add up to its
 * buy-in can never be shown.
 */
export function chipTubeForBuyIn(buyIn, denominations) {
  const target = cents(buyIn);
  if (!Number.isFinite(target) || target <= 0) throw new RangeError('chipTubeForBuyIn: buy-in must be positive');
  if (!Array.isArray(denominations) || denominations.length === 0) {
    throw new TypeError('chipTubeForBuyIn: denominations must be a non-empty array');
  }
  const counts = denominations.map(() => 0);
  const working = denominations
    .map((d, index) => ({ index, unit: cents(d.unit), min: d.minChips, bankOnly: Boolean(d.bankOnly) }))
    .filter((d) => !d.bankOnly);
  if (working.length === 0) throw new RangeError('chipTubeForBuyIn: at least one denomination must be issued');
  for (let i = 1; i < working.length; i += 1) {
    if (!(working[i].unit > working[i - 1].unit)) throw new RangeError('chipTubeForBuyIn: denominations must ascend');
  }

  let remaining = target;
  for (let i = 0; i < working.length - 1; i += 1) {
    const { index, unit } = working[i];
    const next = working[i + 1].unit;
    const min = Math.max(0, Math.round(Number(working[i].min) || 0));
    let chosen = null;
    // The remainder modulo the next unit repeats within `next` steps.
    for (let n = min; n <= min + next && n * unit <= remaining; n += 1) {
      if ((remaining - n * unit) % next === 0) {
        chosen = n;
        break;
      }
    }
    if (chosen === null) throw new RangeError('chipTubeForBuyIn: these denominations cannot make the buy-in exactly');
    counts[index] = chosen;
    remaining -= chosen * unit;
  }
  const last = working[working.length - 1];
  if (remaining % last.unit !== 0) throw new RangeError('chipTubeForBuyIn: these denominations cannot make the buy-in exactly');
  counts[last.index] = remaining / last.unit;
  const lastMin = Math.max(0, Math.round(Number(last.min) || 0));
  if (counts[last.index] < lastMin) throw new RangeError('chipTubeForBuyIn: not enough value left for the top denomination');

  const total = counts.reduce((sum, n, i) => sum + n * cents(denominations[i].unit), 0);
  if (total !== target) throw new RangeError('chipTubeForBuyIn: tube does not add up to the buy-in');
  return counts;
}

/** Value of a tube in the buy-in currency (exact to the cent). */
export function chipTubeValue(counts, denominations) {
  return counts.reduce((sum, n, i) => sum + n * cents(denominations[i].unit), 0) / 100;
}

function buildPreset(input) {
  const counts = chipTubeForBuyIn(input.buyIn, input.denominations);
  const stackValue = chipTubeValue(counts, input.denominations);
  const smallestIssued = input.denominations.find((d, i) => counts[i] > 0).unit;
  if (cents(input.smallBlind) % cents(smallestIssued) !== 0) {
    throw new RangeError(`home-game-kit: preset ${input.id} cannot post its small blind with its smallest chip`);
  }
  const bigBlinds = stackValue / input.bigBlind;
  const isCash = input.format === 'cash';
  const stackText = isCash ? formatChipValue(stackValue, 'cash') : `${stackValue.toLocaleString('en-US')} Points`;
  const blindsText = isCash
    ? `${formatChipValue(input.smallBlind, 'cash')}/${formatChipValue(input.bigBlind, 'cash')}`
    : `${input.smallBlind.toLocaleString('en-US')}/${input.bigBlind.toLocaleString('en-US')}`;
  return Object.freeze({
    id: input.id,
    format: input.format,
    name: input.name,
    buyIn: input.buyIn,
    smallBlind: input.smallBlind,
    bigBlind: input.bigBlind,
    stackValueNumber: stackValue,
    bigBlinds,
    label: isCash
      ? `${input.name} ($${tidy(stackValue)} Buy-In)`
      : `${input.name} (${tidy(bigBlinds)} BB At ${blindsText})`,
    stackValue: isCash ? `${stackText} (${tidy(bigBlinds)} BB)` : stackText,
    blindsText,
    denoms: Object.freeze(
      input.denominations.map((d, i) =>
        Object.freeze({
          colorName: d.colorName,
          color: `${d.colorName} (${formatChipValue(d.unit, input.format)})`,
          denomination: formatChipValue(d.unit, input.format),
          unit: d.unit,
          tubeQty: counts[i],
          subValue: (counts[i] * cents(d.unit)) / 100,
          bankOnly: Boolean(d.bankOnly),
          colorUp: d.colorUp,
        })
      )
    ),
  });
}

/** Presets with solved tubes, keyed by id. */
export const CHIP_KIT_PRESETS = Object.freeze(
  Object.fromEntries(PRESET_INPUTS.map((input) => [input.id, buildPreset(input)]))
);

export const CHIP_KIT_PRESET_IDS = Object.freeze(PRESET_INPUTS.map((p) => p.id));

/** Resolve a preset id (any case) with a format-aware fallback. */
export function resolveChipKitPreset(presetId, format) {
  const key = String(presetId ?? '').toLowerCase();
  if (CHIP_KIT_PRESETS[key]) return CHIP_KIT_PRESETS[key];
  return String(format ?? '').toLowerCase() === 'tournament' ? CHIP_KIT_PRESETS.t10000 : CHIP_KIT_PRESETS['cash-1-2'];
}

function largestRemainder(total, weights) {
  const sum = weights.reduce((a, b) => a + b, 0);
  const shares = weights.map((w) => Math.floor((total * w) / sum));
  const order = weights.map((w, i) => ({ i, r: (total * w) % sum })).sort((a, b) => b.r - a.r || a.i - b.i);
  let left = total - shares.reduce((a, b) => a + b, 0);
  for (let k = 0; left > 0; k += 1, left -= 1) shares[order[k % order.length].i] += 1;
  return shares;
}

/**
 * Split a chip case across the colours of a tube.
 *
 * The counts always add up to `setSize`, so no colour can exceed the case.
 * Seated players the case can fully supply get whole tubes; the chips left
 * over are the bank, shared 35/35/20/10 by color (a rule of thumb). Counts
 * are whole rolls of 25 whenever the case allows it. When the table needs more
 * chips than the case holds, `fits` is false and `shortfallChips` says by how
 * many.
 */
export function allocateChipSet({ setSize, players, tubeCounts }) {
  const size = Math.round(Number(setSize));
  const seats = Math.max(1, Math.round(Number(players)));
  if (!Number.isFinite(size) || size <= 0) throw new RangeError('allocateChipSet: set size must be positive');
  const tube = tubeCounts.map((n) => Math.max(0, Math.round(Number(n))));
  const chipsPerPlayer = tube.reduce((a, b) => a + b, 0);
  if (chipsPerPlayer <= 0) throw new RangeError('allocateChipSet: the tube is empty');

  const issued = tube.map((n) => n * seats);
  const totalIssued = chipsPerPlayer * seats;
  const maxPlayersSupported = Math.floor(size / chipsPerPlayer);
  const coveredPlayers = Math.min(seats, maxPlayersSupported);
  const base = tube.map((n) => n * coveredPlayers);
  const baseTotal = chipsPerPlayer * coveredPlayers;
  const weights = tube.map((_, i) => BANK_RESERVE_WEIGHTS[i] ?? BANK_RESERVE_WEIGHTS[BANK_RESERVE_WEIGHTS.length - 1]);

  let setCounts;
  let wholeRolls = false;
  const minRolls = base.map((n) => Math.ceil(n / CHIP_ROLL));
  const minRollTotal = minRolls.reduce((a, b) => a + b, 0);
  if (size % CHIP_ROLL === 0 && minRollTotal * CHIP_ROLL <= size) {
    const extra = largestRemainder(size / CHIP_ROLL - minRollTotal, weights);
    setCounts = minRolls.map((r, i) => (r + extra[i]) * CHIP_ROLL);
    wholeRolls = true;
  } else {
    const extra = largestRemainder(size - baseTotal, weights);
    setCounts = base.map((n, i) => n + extra[i]);
  }

  return {
    setSize: size,
    players: seats,
    chipsPerPlayer,
    totalIssued,
    fits: totalIssued <= size,
    shortfallChips: Math.max(0, totalIssued - size),
    reserveChips: Math.max(0, size - totalIssued),
    maxPlayersSupported,
    coveredPlayers,
    wholeRolls,
    rows: tube.map((n, i) => ({
      tubeQty: n,
      issuedTotal: issued[i],
      setCount: setCounts[i],
      bankCount: Math.max(0, setCounts[i] - issued[i]),
      shortBy: Math.max(0, issued[i] - setCounts[i]),
    })),
  };
}

/**
 * Smallest standard case that covers the starting chips plus a 25% bank
 * reserve (rule of thumb). `coversReserve` is false when even the largest
 * case cannot.
 */
export function recommendedChipCaseSize(totalIssued) {
  const needed = Math.ceil((Math.max(0, Number(totalIssued) || 0) * (100 + CASE_RESERVE_PERCENT)) / 100);
  const size = CHIP_SET_SIZES.find((s) => s >= needed);
  return {
    chipsNeededWithReserve: needed,
    caseSize: size ?? CHIP_SET_SIZES[CHIP_SET_SIZES.length - 1],
    coversReserve: size !== undefined,
  };
}

/** Normalise the kit inputs. `minPlayers`/`maxPlayers` let a surface narrow the seat range. */
export function normalizeKitInputs(raw = {}, { minPlayers = 2, maxPlayers = 30 } = {}) {
  const preset = resolveChipKitPreset(raw.preset, raw.format);
  const n = Number(raw.players);
  const players =
    raw.players === undefined || raw.players === null || String(raw.players).trim() === '' || !Number.isFinite(n)
      ? Math.max(minPlayers, Math.min(maxPlayers, HOME_GAME_KIT_DEFAULTS.players))
      : Math.max(minPlayers, Math.min(maxPlayers, Math.round(n)));
  const set = CHIP_SET_SIZES.includes(Number(raw.set)) ? Number(raw.set) : null;
  return { preset, players, set };
}

/** Everything the kit shows for one scenario. `set` null means "suggest a case". */
export function computeHomeGameKit(raw = {}, options = {}) {
  const { preset, players, set } = normalizeKitInputs(raw, options);
  const tubeCounts = preset.denoms.map((d) => d.tubeQty);
  const chipsPerPlayer = tubeCounts.reduce((a, b) => a + b, 0);
  const suggestion = recommendedChipCaseSize(chipsPerPlayer * players);
  const setSize = set ?? suggestion.caseSize;
  const allocation = allocateChipSet({ setSize, players, tubeCounts });
  return {
    preset,
    players,
    setSize,
    setWasChosen: set !== null,
    suggestion,
    ...allocation,
    rows: preset.denoms.map((d, i) => ({ ...d, ...allocation.rows[i] })),
  };
}

/** "20x $1.00 + 4x $25.00 = $200.00" from a solved preset. */
export function chipTubeFormula(preset) {
  const parts = preset.denoms.filter((d) => d.tubeQty > 0).map((d) => `${d.tubeQty}x ${d.denomination}`);
  return `${parts.join(' + ')} = ${formatChipValue(preset.stackValueNumber, preset.format)}`;
}

/** One-line summary shared by the page, the share card and the save bar. */
export function homeGameKitSummary(kit) {
  const tail = kit.fits
    ? `${kit.totalIssued} Issued, ${kit.reserveChips} Reserve`
    : `${kit.totalIssued} Needed, ${kit.shortfallChips} Short`;
  return `${kit.preset.label} (${kit.players} Players, ${kit.setSize.toLocaleString('en-US')} Chip Set): ${kit.chipsPerPlayer} Chips/Player (${tail})`;
}

export const HOME_GAME_KIT_MODEL_LINE =
  'Method: Each Tube Is Solved To Add Up To The Buy-In Exactly And The Case Split Adds Up To The Case. Rule Of Thumb: Bank Chips Split 35/35/20/10 By Color. Not Modelled: Rebuys, Add-Ons.';

/* ------------------------------------------------------------------------- */
/* Hand-ranking odds, counted from the deck                                   */
/* ------------------------------------------------------------------------- */

export const HAND_CLASS_KEYS = Object.freeze([
  'royalFlush',
  'straightFlush',
  'fourOfAKind',
  'fullHouse',
  'flush',
  'straight',
  'threeOfAKind',
  'twoPair',
  'onePair',
  'highCard',
]);

const CHOOSE4 = [1, 4, 6, 4, 1];
const CHOOSE3 = [1, 3, 3, 1, 0];
// Bit i = rank i, 0 = deuce ... 12 = ace. The wheel is A-2-3-4-5.
const STRAIGHT_MASKS = [
  (1 << 12) | 0b1111,
  ...Array.from({ length: 9 }, (_, low) => 0b11111 << low),
];
const ROYAL_MASK = 0b11111 << 8;

const hasStraight = (mask) => STRAIGHT_MASKS.some((m) => (mask & m) === m);

const countCache = new Map();

/**
 * How many of the C(52, n) n-card hands make each hand class as their best
 * five-card hand, for n from 5 to 7.
 *
 * Method: walk every way to choose how many cards of each rank are held. For
 * each, count the suit choices; the ones that put five or more of the held
 * ranks in one suit are flushes (straight or royal when those suited ranks
 * hold a run), and the rest are classed by rank pattern alone. A straight
 * flush here excludes the royal flush.
 */
export function handClassCounts(cards = 7) {
  const n = Math.round(Number(cards));
  if (!(n >= 5 && n <= 7)) throw new RangeError('handClassCounts: supports 5, 6 or 7 cards');
  if (countCache.has(n)) return countCache.get(n);

  const totals = Object.fromEntries(HAND_CLASS_KEYS.map((k) => [k, 0]));
  const counts = new Array(13).fill(0);

  const classifyRanks = (mask) => {
    let quads = 0;
    let trips = 0;
    let pairs = 0;
    for (const c of counts) {
      if (c === 4) quads += 1;
      else if (c === 3) trips += 1;
      else if (c === 2) pairs += 1;
    }
    if (quads) return 'fourOfAKind';
    if (trips >= 2 || (trips === 1 && pairs >= 1)) return 'fullHouse';
    if (hasStraight(mask)) return 'straight';
    if (trips) return 'threeOfAKind';
    if (pairs >= 2) return 'twoPair';
    if (pairs === 1) return 'onePair';
    return 'highCard';
  };

  const visit = () => {
    const held = [];
    let mask = 0;
    let ways = 1;
    for (let r = 0; r < 13; r += 1) {
      if (counts[r] > 0) {
        held.push(r);
        mask |= 1 << r;
        ways *= CHOOSE4[counts[r]];
      }
    }
    const rankClass = classifyRanks(mask);
    let flushWays = 0;
    if (held.length >= 5) {
      // Choose which held ranks sit in the flush suit (the same for each of 4 suits).
      for (let subset = 0; subset < 1 << held.length; subset += 1) {
        let size = 0;
        let suitedMask = 0;
        let w = 4;
        for (let j = 0; j < held.length; j += 1) {
          const c = counts[held[j]];
          if (subset & (1 << j)) {
            size += 1;
            suitedMask |= 1 << held[j];
            w *= CHOOSE3[c - 1];
          } else {
            w *= CHOOSE3[c];
          }
        }
        if (size < 5 || w === 0) continue;
        flushWays += w;
        if ((suitedMask & ROYAL_MASK) === ROYAL_MASK) totals.royalFlush += w;
        else if (hasStraight(suitedMask)) totals.straightFlush += w;
        else if (rankClass === 'fourOfAKind' || rankClass === 'fullHouse') totals[rankClass] += w;
        else totals.flush += w;
      }
    }
    totals[rankClass] += ways - flushWays;
  };

  const walk = (rank, left) => {
    if (rank === 13) {
      if (left === 0) visit();
      return;
    }
    if (left > (13 - rank) * 4) return;
    for (let c = Math.min(4, left); c >= 0; c -= 1) {
      counts[rank] = c;
      walk(rank + 1, left - c);
    }
    counts[rank] = 0;
  };
  walk(0, n);

  const totalHands = HAND_CLASS_KEYS.reduce((sum, k) => sum + totals[k], 0);
  const result = Object.freeze({ cards: n, totalHands, counts: Object.freeze(totals) });
  countCache.set(n, result);
  return result;
}

/** "1 In 30,940", "1 In 38.5", "1 In 4.26": more digits for more common hands. */
export function formatOneIn(count, total) {
  const x = total / count;
  if (x >= 100) return `1 In ${Math.round(x).toLocaleString('en-US')}`;
  if (x >= 10) return `1 In ${x.toFixed(1)}`;
  return `1 In ${x.toFixed(2)}`;
}

/** Odds text for one hand class with `cards` cards. */
export function handClassOdds(key, cards = 7) {
  const { counts, totalHands } = handClassCounts(cards);
  if (!(key in counts)) throw new RangeError(`handClassOdds: unknown hand class ${key}`);
  return formatOneIn(counts[key], totalHands);
}
