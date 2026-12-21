/**
 * Home Game Tournament Director: the one place its numbers are computed.
 *
 * The page (pages/tools/home-game-director.js), the share card
 * (src/lib/seo/solvedSpotEngine.js) and the Markdown twin
 * (src/lib/seo/markdownIngestion.mjs, served by pages/api/hub-tool-markdown.js)
 * all import this module, so one set of inputs gives one prize pool, one
 * average stack and one payout ladder everywhere.
 *
 * Model, stated plainly:
 *   - Prize pool = (entries + rebuys + add-ons) x buy-in. Every rebuy and every
 *     add-on costs one buy-in and adds one starting stack. No fee is held back.
 *   - Average stack = chips in play / players remaining.
 *   - M = average stack / (small blind + big blind + big blind ante).
 *   - Payout places always fit the field: a place is never paid to a seat that
 *     does not exist, and at least one player finishes outside the money
 *     whenever there are three or more players.
 *   - The split percentages are a stated house convention (not a regulation).
 *     Amounts are rounded with the largest-remainder method so the places add
 *     up to the prize pool exactly.
 *
 * Not modelled: rake or dealer fees, bounties, chops and deals, differently
 * priced or sized add-ons.
 */

/** Shared defaults: page, share card and Markdown route all read these. */
export const HOME_GAME_DIRECTOR_DEFAULTS = Object.freeze({
  players: 9,
  buyin: 50,
  rebuys: 3,
  addons: 4,
  stack: 20000,
  levelMins: 20,
});

export const HOME_GAME_DIRECTOR_LIMITS = Object.freeze({
  players: Object.freeze([2, 200]),
  buyin: Object.freeze([1, 100000]),
  rebuys: Object.freeze([0, 500]),
  addons: Object.freeze([0, 500]),
  stack: Object.freeze([1000, 1000000]),
  levelMins: Object.freeze([5, 90]),
});

export const HOME_GAME_DIRECTOR_BLIND_LEVELS = Object.freeze(
  [
    [100, 200],
    [200, 400],
    [300, 600],
    [400, 800],
    [500, 1000],
    [600, 1200],
    [800, 1600],
    [1000, 2000],
    [1500, 3000],
    [2000, 4000],
    [3000, 6000],
    [5000, 10000],
  ].map(([sb, bb], i) => Object.freeze({ level: i + 1, sb, bb, ante: bb }))
);

/**
 * The split rule, by field size. `minPlayers` is the smallest field the row
 * applies to; the last matching row wins. Percentages are whole numbers that
 * add to 100.
 */
export const HOME_GAME_PAYOUT_RULES = Object.freeze([
  Object.freeze({ minPlayers: 2, maxPlayers: 2, percents: Object.freeze([100]), rule: 'Heads-Up: Winner Takes All' }),
  Object.freeze({ minPlayers: 3, maxPlayers: 3, percents: Object.freeze([65, 35]), rule: '3 Players: Top 2 Paid 65% / 35%' }),
  Object.freeze({ minPlayers: 4, maxPlayers: 14, percents: Object.freeze([50, 30, 20]), rule: '4 To 14 Players: Top 3 Paid 50% / 30% / 20%' }),
  Object.freeze({ minPlayers: 15, maxPlayers: null, percents: Object.freeze([45, 27, 16, 12]), rule: '15 Or More Players: Top 4 Paid 45% / 27% / 16% / 12%' }),
]);

const ORDINALS = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th'];

/**
 * Parse a number from a URL value or an input box. A legitimate 0 is kept;
 * only a missing, blank or non-numeric value falls back.
 */
export function numberOr(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'string' && value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function clampField(key, value, round = true) {
  const [min, max] = HOME_GAME_DIRECTOR_LIMITS[key];
  const n = numberOr(value, HOME_GAME_DIRECTOR_DEFAULTS[key]);
  const clamped = Math.max(min, Math.min(max, n));
  return round ? Math.round(clamped) : clamped;
}

/** Normalise every director input with the shared defaults and limits. */
export function normalizeDirectorInputs(raw = {}) {
  return {
    players: clampField('players', raw.players),
    buyin: clampField('buyin', raw.buyin, false),
    rebuys: clampField('rebuys', raw.rebuys),
    addons: clampField('addons', raw.addons),
    stack: clampField('stack', raw.stack),
    levelMins: clampField('levelMins', raw.levelMins),
  };
}

/** The split rule row for a field size. */
export function payoutRuleFor(players) {
  const n = Math.max(2, Math.round(numberOr(players, HOME_GAME_DIRECTOR_DEFAULTS.players)));
  let chosen = HOME_GAME_PAYOUT_RULES[0];
  for (const row of HOME_GAME_PAYOUT_RULES) {
    if (n >= row.minPlayers) chosen = row;
  }
  return chosen;
}

/**
 * Largest-remainder (Hamilton) apportionment of `totalUnits` whole units by
 * whole-number `weights`. Every share is floor(total x weight / sum) and the
 * units left over go one each to the largest fractional remainders, earlier
 * places first on a tie. The shares always add to `totalUnits`.
 */
export function allocateLargestRemainder(totalUnits, weights) {
  const total = Math.round(Number(totalUnits));
  if (!Number.isFinite(total) || total < 0) throw new RangeError('allocateLargestRemainder: total must be a non-negative whole number');
  if (!Array.isArray(weights) || weights.length === 0) throw new TypeError('allocateLargestRemainder: weights must be a non-empty array');
  const w = weights.map((x) => Math.round(Number(x)));
  if (w.some((x) => !Number.isFinite(x) || x < 0)) throw new RangeError('allocateLargestRemainder: weights must be non-negative whole numbers');
  const sum = w.reduce((a, b) => a + b, 0);
  if (sum <= 0) throw new RangeError('allocateLargestRemainder: weights must not all be zero');
  const shares = w.map((x) => Math.floor((total * x) / sum));
  const remainders = w.map((x, i) => ({ i, r: (total * x) % sum }));
  let left = total - shares.reduce((a, b) => a + b, 0);
  remainders.sort((a, b) => b.r - a.r || a.i - b.i);
  for (let k = 0; left > 0; k += 1, left -= 1) shares[remainders[k % remainders.length].i] += 1;
  return shares;
}

/**
 * Payout ladder for a pool and a field size. Whole dollars when the pool is a
 * whole number of dollars, cents otherwise. The amounts add to the pool.
 */
export function directorPayouts(pool, players) {
  const rule = payoutRuleFor(players);
  const poolCents = Math.round(Number(pool) * 100);
  const wholeDollars = poolCents % 100 === 0;
  const units = wholeDollars ? poolCents / 100 : poolCents;
  const shares = allocateLargestRemainder(units, [...rule.percents]);
  // Rounding never lets a lower place out-earn a higher one.
  shares.sort((a, b) => b - a);
  return shares.map((share, i) => ({
    place: `${ORDINALS[i]} Place (${rule.percents[i]}%)`,
    position: i + 1,
    percent: rule.percents[i],
    amount: wholeDollars ? share : share / 100,
  }));
}

/** Every number the director shows, from one set of inputs. */
export function computeHomeGameDirector(raw = {}) {
  const inputs = normalizeDirectorInputs(raw);
  const { players, buyin, rebuys, addons, stack, levelMins } = inputs;
  const playersRemaining = Math.max(1, Math.min(players, Math.round(numberOr(raw.playersRemaining, players)) || players));
  const levelIdx = Math.max(
    0,
    Math.min(HOME_GAME_DIRECTOR_BLIND_LEVELS.length - 1, Math.round(numberOr(raw.levelIdx, 0)))
  );

  const totalEntryUnits = players + rebuys + addons;
  const prizePool = Math.round(totalEntryUnits * buyin * 100) / 100;
  const totalChipsInPlay = totalEntryUnits * stack;
  const avgStackChips = Math.round(totalChipsInPlay / playersRemaining);

  const activeBlind = HOME_GAME_DIRECTOR_BLIND_LEVELS[levelIdx];
  const nextBlind = HOME_GAME_DIRECTOR_BLIND_LEVELS[Math.min(HOME_GAME_DIRECTOR_BLIND_LEVELS.length - 1, levelIdx + 1)];
  const orbitCost = activeBlind.sb + activeBlind.bb + activeBlind.ante;

  const rule = payoutRuleFor(players);
  return {
    inputs,
    playersRemaining,
    totalEntryUnits,
    prizePool,
    totalChipsInPlay,
    avgStackChips,
    avgStackBb: avgStackChips / activeBlind.bb,
    avgMRatio: avgStackChips / orbitCost,
    activeBlind,
    nextBlind,
    payoutRule: rule.rule,
    placesPaid: rule.percents.length,
    payouts: directorPayouts(prizePool, players),
  };
}

/** Dollar text: no cents for whole dollars, two decimals otherwise. */
export function formatDirectorDollars(amount) {
  const n = Number(amount) || 0;
  const whole = Math.abs(n - Math.round(n)) < 0.005;
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 })}`;
}

export const HOME_GAME_DIRECTOR_MODEL_LINE =
  'Method: Prize Pool = (Entries + Rebuys + Add-Ons) x Buy-In. Places Fit The Field And Are Rounded By Largest Remainder So They Add Up To The Pool. Not Modelled: Rake, Bounties, Deals.';
