/**
 * Tournament ICM: the one place ICM dollar equity and ICM bubble factors are
 * computed for the calculator pages, their Markdown twins, the share cards,
 * the MCP tools and the stream commands.
 *
 * Model: Malmuth-Harville. First place is drawn in proportion to chips, then
 * second place among the players left, and so on. The enumeration itself lives
 * in src/engines/ICMCalculator.js (exact for up to ICM_EXACT_MAX_PLAYERS
 * players); this module adds what every surface needs around it:
 *   - a player with no chips is OUT and collects the prize for the place they
 *     finished in (the lowest places), instead of being silently valued at 0;
 *   - payouts beyond the number of players are not paid and are not counted;
 *   - every answer carries its method, so a sampled result above the exact
 *     limit is labelled a simulation estimate with its trial count;
 *   - one pairwise bubble factor used by every surface.
 *
 * What the model leaves out (say so next to the numbers): blinds and antes,
 * position, future hands and skill. The bubble factor is one heads-up all-in
 * for the effective stack with no dead money.
 */
import {
  calculateICM,
  describeICMMethod,
  ICM_EXACT_MAX_PLAYERS,
  ICM_MONTE_CARLO_TRIALS,
} from '../../../engines/ICMCalculator.js';

export { ICM_EXACT_MAX_PLAYERS, ICM_MONTE_CARLO_TRIALS };

export const ICM_METHOD_LINE =
  'Method: Malmuth-Harville ICM, Enumerated Exactly. Not Modelled: Blinds And Antes, Position, Future Hands And Skill.';

export const BUBBLE_FACTOR_METHOD_LINE =
  'Method: Bubble Factor = ICM Dollars Lost / ICM Dollars Won In One Heads-Up All-In For The Effective Stack; A Busted Player Is Paid The Next Place. Not Modelled: Dead Money, Blinds, Position And Skill.';

/** Parse "50000, 30000 20000" or an array into finite numbers at or above `min`. */
export function parseNumberList(input, { min = 0, strictlyAboveMin = false, max = Infinity } = {}) {
  const parts = Array.isArray(input) ? input : String(input ?? '').split(/[\s,;]+/);
  const out = [];
  for (const part of parts) {
    if (part === '' || part === null || part === undefined) continue;
    const n = Number(part);
    if (!Number.isFinite(n)) continue;
    if (strictlyAboveMin ? n <= min : n < min) continue;
    out.push(n);
    if (out.length >= max) break;
  }
  return out;
}

function cleanStacks(stacks) {
  if (!Array.isArray(stacks)) throw new TypeError('icm: stacks must be an array');
  return stacks.map((s) => {
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? n : 0;
  });
}

function cleanPayouts(payouts, places) {
  const list = Array.isArray(payouts) ? payouts : [];
  const out = [];
  for (let i = 0; i < places; i += 1) {
    const n = Number(list[i]);
    out.push(Number.isFinite(n) && n > 0 ? n : 0);
  }
  return out;
}

/**
 * How the equities for these stacks are produced.
 * @returns {{ method: 'exact'|'monte_carlo_estimate', trials: number|null, activePlayers: number, label: string }}
 */
export function icmMethod(stacks) {
  const info = describeICMMethod(cleanStacks(stacks));
  return {
    ...info,
    label:
      info.method === 'exact'
        ? 'Exact Malmuth-Harville ICM'
        : `Simulation Estimate (${info.trials.toLocaleString('en-US')} Seeded Trials Of The Malmuth-Harville Model, Not Exact)`,
  };
}

/**
 * ICM dollar equity for every listed player.
 *
 * One prize per listed player, best place first; missing places pay 0 and
 * prizes beyond the number of players are ignored. Players with no chips are
 * already out: they hold the lowest places and split those prizes equally.
 */
export function icmEquities(stacks, payouts) {
  const all = cleanStacks(stacks);
  const n = all.length;
  const prizes = cleanPayouts(payouts, n);
  const out = new Array(n).fill(0);
  const live = [];
  const busted = [];
  all.forEach((s, i) => (s > 0 ? live : busted).push(i));
  const k = live.length;
  if (busted.length > 0) {
    let pool = 0;
    for (let place = k; place < n; place += 1) pool += prizes[place];
    for (const i of busted) out[i] = pool / busted.length;
  }
  if (k === 0) return out;
  const liveEquities = calculateICM(live.map((i) => all[i]), prizes.slice(0, k));
  live.forEach((i, idx) => {
    out[i] = liveEquities[idx] || 0;
  });
  return out;
}

/**
 * Full ICM table for a list of stacks and a prize ladder in dollars.
 */
export function solveIcm({ stacks, payouts } = {}) {
  const all = cleanStacks(Array.isArray(stacks) ? stacks : []);
  const n = all.length;
  const prizes = cleanPayouts(payouts, n);
  const equities = icmEquities(all, prizes);
  const totalChips = all.reduce((a, b) => a + b, 0);
  const totalPrizePool = prizes.reduce((a, b) => a + b, 0);
  const method = icmMethod(all);
  return {
    stacks: all,
    payouts: prizes,
    paidPlaces: prizes.filter((p) => p > 0).length,
    totalChips,
    totalPrizePool,
    method: method.method,
    trials: method.trials,
    methodLabel: method.label,
    players: all.map((stack, i) => {
      const chipShare = totalChips > 0 ? stack / totalChips : 0;
      return {
        seat: i + 1,
        stack,
        chipSharePct: chipShare * 100,
        chipEvDollars: chipShare * totalPrizePool,
        icmDollars: equities[i],
        icmSharePct: totalPrizePool > 0 ? (equities[i] / totalPrizePool) * 100 : 0,
      };
    }),
  };
}

/**
 * Turn the ICM page's share parameters into stacks and a dollar ladder.
 * The page writes `payouts` as percentages together with `prizePool`; older
 * links and the Markdown twin pass `payouts` in dollars. Percentages are
 * recognised only when a prize pool is given and the list totals 100.
 */
export function parseIcmQuery({ stacks, payouts, prizes, prizePool, maxPlayers = ICM_EXACT_MAX_PLAYERS } = {}) {
  const parsedStacks = parseNumberList(stacks, { min: 0, strictlyAboveMin: true, max: maxPlayers });
  let ladder = parseNumberList(payouts ?? prizes, { min: 0 });
  const pool = Number(prizePool);
  let payoutsWerePercent = false;
  if (Number.isFinite(pool) && pool > 0 && ladder.length > 0) {
    const sum = ladder.reduce((a, b) => a + b, 0);
    if (Math.abs(sum - 100) <= 0.5) {
      ladder = ladder.map((pct) => (pct * pool) / 100);
      payoutsWerePercent = true;
    }
  }
  return { stacks: parsedStacks, payouts: ladder.slice(0, Math.max(parsedStacks.length, 0)), payoutsWerePercent };
}

/** Required all-in equity, in percent, for a bubble factor: BF / (BF + 1). */
export function requiredEquityPctFromBubbleFactor(bubbleFactor) {
  const bf = Number(bubbleFactor);
  if (!Number.isFinite(bf) || bf < 0) return null;
  return (bf / (bf + 1)) * 100;
}

/**
 * Bubble factor for player `hero` in one all-in against player `villain`.
 *
 * Both risk the smaller of the two stacks. Winning moves that many chips to
 * the hero, losing moves them to the villain, and whoever is left with no
 * chips is out and is paid the next place. `winBonusDollars` is cash the hero
 * collects only when the villain is eliminated (a knockout bounty).
 *
 * @returns {{ risk:number, baseDollars:number, winDollars:number, loseDollars:number,
 *   gainDollars:number, lossDollars:number, bubbleFactor:number|null,
 *   requiredEquityPct:number|null, riskPremiumPct:number|null, heroCovers:boolean, method:string }}
 */
export function pairwiseBubbleFactor(stacks, payouts, hero, villain, { winBonusDollars = 0 } = {}) {
  const all = cleanStacks(stacks);
  const n = all.length;
  if (!Number.isInteger(hero) || !Number.isInteger(villain) || hero < 0 || villain < 0 || hero >= n || villain >= n || hero === villain) {
    throw new RangeError('icm: hero and villain must be two different listed players');
  }
  if (!(all[hero] > 0) || !(all[villain] > 0)) throw new RangeError('icm: both players need chips');
  if (icmMethod(all).method !== 'exact') {
    throw new RangeError(`icm: bubble factors need exact ICM (at most ${ICM_EXACT_MAX_PLAYERS} players)`);
  }
  const prizes = cleanPayouts(payouts, n);
  const risk = Math.min(all[hero], all[villain]);
  const heroCovers = all[hero] >= all[villain];
  const base = icmEquities(all, prizes)[hero];
  const winStacks = all.slice();
  winStacks[hero] += risk;
  winStacks[villain] -= risk;
  const loseStacks = all.slice();
  loseStacks[hero] -= risk;
  loseStacks[villain] += risk;
  const bonus = heroCovers && Number.isFinite(Number(winBonusDollars)) ? Math.max(0, Number(winBonusDollars)) : 0;
  const win = icmEquities(winStacks, prizes)[hero] + bonus;
  const lose = icmEquities(loseStacks, prizes)[hero];
  const gain = win - base;
  const loss = base - lose;
  const bubbleFactor = gain > 1e-9 ? Math.max(0, loss) / gain : null;
  const requiredEquityPct = bubbleFactor === null ? null : requiredEquityPctFromBubbleFactor(bubbleFactor);
  return {
    risk,
    heroCovers,
    baseDollars: base,
    winDollars: win,
    loseDollars: lose,
    gainDollars: gain,
    lossDollars: loss,
    bubbleFactor,
    requiredEquityPct,
    riskPremiumPct: requiredEquityPct === null ? null : requiredEquityPct - 50,
    method: 'exact',
  };
}

/** Every hero-versus-villain bubble factor. matrix[i][j] is null on the diagonal. */
export function bubbleFactorMatrix(stacks, payouts, { winBonusDollarsByVillain = [] } = {}) {
  const all = cleanStacks(stacks);
  const n = all.length;
  const prizes = cleanPayouts(payouts, n);
  const matrix = [];
  const pairs = [];
  for (let i = 0; i < n; i += 1) {
    const row = [];
    for (let j = 0; j < n; j += 1) {
      if (i === j || !(all[i] > 0) || !(all[j] > 0)) {
        row.push(null);
        continue;
      }
      const cell = {
        heroIndex: i,
        villainIndex: j,
        ...pairwiseBubbleFactor(all, prizes, i, j, { winBonusDollars: winBonusDollarsByVillain[j] || 0 }),
      };
      row.push(cell);
      pairs.push(cell);
    }
    matrix.push(row);
  }
  let highest = null;
  for (const cell of pairs) {
    if (cell.bubbleFactor !== null && (highest === null || cell.bubbleFactor > highest.bubbleFactor)) highest = cell;
  }
  return { stacks: all, payouts: prizes, baseDollars: icmEquities(all, prizes), matrix, pairs, highest };
}

/** "2.23x", or a dash when the hero has nothing to gain. */
export function formatBubbleFactor(bubbleFactor, digits = 2) {
  return bubbleFactor === null || !Number.isFinite(bubbleFactor) ? 'N/A' : `${bubbleFactor.toFixed(digits)}x`;
}
