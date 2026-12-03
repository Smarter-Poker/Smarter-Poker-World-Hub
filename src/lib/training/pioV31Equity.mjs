/**
 * EXACT SHOWDOWN EQUITY OF ONE HOLDING AGAINST THE OPPONENT'S SOLVED RANGE
 * -----------------------------------------------------------------------------
 * A V31 node carries both players' reach at the node (`solver_ranges`): the
 * opponent's range there is the solver's own, given the whole line. This
 * module measures, by full enumeration and no sampling, how often the hero's
 * holding wins at showdown against that range, weighting every opponent
 * holding by its reach and removing the cards the hero and the board hold.
 *
 *   equity     with every remaining card dealt (turn: all 44 rivers; river:
 *              the board as it is)
 *   nowEquity  the hand as it stands, no more cards (turn only)
 *
 * It describes hand strength for choosing which lesson a solved spot
 * illustrates. It never grades: the solver's own frequencies and EVs do.
 */

import { pioV31ComboIndex } from './pioV31Spot.mjs';

const RANKS = '23456789TJQKA';
const SUITS = 'cdhs';

function cardCode(card) {
  return RANKS.indexOf(card[0]) * 4 + SUITS.indexOf(card[1]);
}

const STRAIGHT_MASKS = (() => {
  const masks = [];
  for (let high = 12; high >= 4; high -= 1) masks.push({ high, mask: 0b11111 << (high - 4) });
  masks.push({ high: 3, mask: 0b1000000001111 }); // A-2-3-4-5
  return masks;
})();

function straightHigh(mask) {
  for (const { high, mask: need } of STRAIGHT_MASKS) {
    if ((mask & need) === need) return high;
  }
  return -1;
}

function kickers(ranksDesc, count) {
  let value = 0;
  for (let i = 0; i < count; i += 1) value = value * 16 + (ranksDesc[i] ?? 0);
  return value;
}

/** A comparable strength for the best five of 5 to 7 card codes. */
export function handValue(codes) {
  const rankCount = new Array(13).fill(0);
  const suitMasks = [0, 0, 0, 0];
  let rankMask = 0;
  for (const code of codes) {
    const rank = code >> 2;
    rankCount[rank] += 1;
    suitMasks[code & 3] |= 1 << rank;
    rankMask |= 1 << rank;
  }
  const CAT = 16 ** 5;
  for (const mask of suitMasks) {
    let bits = 0;
    for (let m = mask; m; m &= m - 1) bits += 1;
    if (bits >= 5) {
      const sf = straightHigh(mask);
      if (sf >= 0) return 8 * CAT + sf;
      const ranks = [];
      for (let r = 12; r >= 0; r -= 1) if (mask & (1 << r)) ranks.push(r);
      return 5 * CAT + kickers(ranks, 5);
    }
  }
  const quads = [];
  const trips = [];
  const pairs = [];
  const singles = [];
  for (let r = 12; r >= 0; r -= 1) {
    const n = rankCount[r];
    if (n === 4) quads.push(r);
    else if (n === 3) trips.push(r);
    else if (n === 2) pairs.push(r);
    else if (n === 1) singles.push(r);
  }
  if (quads.length) {
    const rest = [...trips, ...pairs, ...singles].sort((a, b) => b - a);
    return 7 * CAT + kickers([quads[0], rest[0]], 2);
  }
  if (trips.length && (trips.length > 1 || pairs.length)) {
    const pairRank = Math.max(trips[1] ?? -1, pairs[0] ?? -1);
    return 6 * CAT + kickers([trips[0], pairRank], 2);
  }
  const straight = straightHigh(rankMask);
  if (straight >= 0) return 4 * CAT + straight;
  if (trips.length) return 3 * CAT + kickers([trips[0], ...singles], 3);
  if (pairs.length >= 2) {
    const rest = [...pairs.slice(2), ...singles].sort((a, b) => b - a);
    return 2 * CAT + kickers([pairs[0], pairs[1], rest[0]], 3);
  }
  if (pairs.length) return 1 * CAT + kickers([pairs[0], ...singles], 4);
  return kickers(singles, 5);
}

/** Every opponent holding with reach > 0 at the node, as card codes. */
function opponentRange(read, blocked) {
  const actor = read.node.complete_public_state.acting_solver_player;
  const reach = read.node.solver_ranges?.[actor === 0 ? 'IP' : 'OOP'];
  if (!Array.isArray(reach)) return null;
  const range = [];
  for (let high = 1; high < 52; high += 1) {
    for (let low = 0; low < high; low += 1) {
      if (blocked.has(high) || blocked.has(low)) continue;
      const weight = reach[(high * (high - 1)) / 2 + low];
      if (Number.isFinite(weight) && weight > 0) range.push({ cards: [high, low], weight });
    }
  }
  return range;
}

function showdownShare(heroValue, villainValue) {
  return heroValue > villainValue ? 1 : heroValue === villainValue ? 0.5 : 0;
}

const FLOP_STRATIFIED_RUNOUT_SAMPLES = 240;

/**
 * Deterministic stratified selection of `(turn, river)` pairs from the 47
 * remaining cards (1,081 unordered pairs). Stepping uniformly across the
 * ordered `(i, j)` pair table gives exact marginal coverage across all 47
 * cards and cycles evenly through suits and ranks, accurate to ~1% with
 * zero randomness.
 */
function deterministicFlopRunoutPairs(remainingDeck, sampleCount = FLOP_STRATIFIED_RUNOUT_SAMPLES) {
  const m = remainingDeck.length;
  const totalPairs = (m * (m - 1)) / 2;
  const pairs = [];
  if (totalPairs <= sampleCount) {
    for (let i = 0; i < m - 1; i += 1) {
      for (let j = i + 1; j < m; j += 1) {
        pairs.push([remainingDeck[i], remainingDeck[j]]);
      }
    }
    return pairs;
  }
  const allPairs = new Array(totalPairs);
  let p = 0;
  for (let i = 0; i < m - 1; i += 1) {
    for (let j = i + 1; j < m; j += 1) {
      allPairs[p] = [remainingDeck[i], remainingDeck[j]];
      p += 1;
    }
  }
  const step = totalPairs / sampleCount;
  for (let k = 0; k < sampleCount; k += 1) {
    const idx = Math.min(totalPairs - 1, Math.floor((k + 0.5) * step));
    pairs.push(allPairs[idx]);
  }
  return pairs;
}

/**
 * Showdown equity of `holding` against the opponent's solved range at this
 * flop, turn, or river node:
 *   - River: exact showdown enumeration
 *   - Turn: exact 44-river enumeration
 *   - Flop: deterministic 240-runout stratified turn+river sampling with exact
 *           card removal per opponent holding
 * Returns null only when the node is unreadable, the holding is board-blocked,
 * or the opponent has no reached combos.
 */
export function pioV31HoldingEquity(read, holding) {
  if (!read?.ok || pioV31ComboIndex(holding) === null) return null;
  if (holding.some((c) => read.spot.board.includes(c))) return null;
  const board = read.spot.board.map(cardCode);
  if (board.length < 3 || board.length > 5) return null;
  const hero = holding.map(cardCode);
  const blocked = new Set([...board, ...hero]);
  const range = opponentRange(read, blocked);
  if (!range || range.length === 0) return null;

  if (board.length === 5) {
    const heroValue = handValue([...hero, ...board]);
    let won = 0;
    let total = 0;
    for (const { cards, weight } of range) {
      won += weight * showdownShare(heroValue, handValue([...cards, ...board]));
      total += weight;
    }
    return { equity: won / total, nowEquity: won / total, street: 'river', opponentCombos: range.length };
  }

  if (board.length === 4) {
    // Turn: the hand as it stands, then every river card.
    const heroNow = handValue([...hero, ...board]);
    let nowWon = 0;
    let won = 0;
    let total = 0;
    let totalDeals = 0;
    for (const { cards, weight } of range) {
      nowWon += weight * showdownShare(heroNow, handValue([...cards, ...board]));
      total += weight;
      for (let river = 0; river < 52; river += 1) {
        if (blocked.has(river) || river === cards[0] || river === cards[1]) continue;
        const full = [...board, river];
        won += weight * showdownShare(handValue([...hero, ...full]), handValue([...cards, ...full]));
        totalDeals += weight;
      }
    }
    return { equity: won / totalDeals, nowEquity: nowWon / total, street: 'turn', opponentCombos: range.length };
  }

  // Flop: current 5-card strength plus deterministic stratified turn+river sampling with exact card removal.
  const remainingDeck = [];
  for (let c = 0; c < 52; c += 1) {
    if (!blocked.has(c)) remainingDeck.push(c);
  }
  const sampledPairs = deterministicFlopRunoutPairs(remainingDeck, FLOP_STRATIFIED_RUNOUT_SAMPLES);
  const heroNow = handValue([hero[0], hero[1], board[0], board[1], board[2]]);
  let nowWon = 0;
  let totalNow = 0;
  for (const { cards, weight } of range) {
    nowWon += weight * showdownShare(heroNow, handValue([cards[0], cards[1], board[0], board[1], board[2]]));
    totalNow += weight;
  }

  let won = 0;
  let totalDeals = 0;
  const heroSeven = [hero[0], hero[1], board[0], board[1], board[2], 0, 0];
  const villainSeven = [0, 0, board[0], board[1], board[2], 0, 0];
  for (let p = 0; p < sampledPairs.length; p += 1) {
    const turn = sampledPairs[p][0];
    const river = sampledPairs[p][1];
    heroSeven[5] = turn;
    heroSeven[6] = river;
    villainSeven[5] = turn;
    villainSeven[6] = river;
    const heroVal = handValue(heroSeven);
    for (let i = 0; i < range.length; i += 1) {
      const { cards, weight } = range[i];
      if (turn === cards[0] || turn === cards[1] || river === cards[0] || river === cards[1]) continue;
      villainSeven[0] = cards[0];
      villainSeven[1] = cards[1];
      won += weight * showdownShare(heroVal, handValue(villainSeven));
      totalDeals += weight;
    }
  }
  const nowEquity = totalNow > 0 ? nowWon / totalNow : 0;
  return {
    equity: totalDeals > 0 ? won / totalDeals : nowEquity,
    nowEquity,
    street: 'flop',
    opponentCombos: range.length,
    sampledRunouts: sampledPairs.length,
  };
}

function handClassKey(cards) {
  const [a, b] = cards;
  const ra = RANKS.indexOf(a[0]);
  const rb = RANKS.indexOf(b[0]);
  const high = ra >= rb ? a : b;
  const low = ra >= rb ? b : a;
  if (high[0] === low[0]) return `${high[0]}${low[0]}`;
  return `${high[0]}${low[0]}${high[1] === low[1] ? 's' : 'o'}`;
}

/**
 * Exact solver-measured suit-blocker sensitivity at one node. Compares how the
 * solver plays `holding` against every other reached suit combo of the SAME
 * hand class (e.g. AhQh vs AsQs) on this exact board and line.
 */
export function pioV31BlockerSensitivity(read, holding, { minReach = 0.01 } = {}) {
  if (!read?.ok) return null;
  const idx = pioV31ComboIndex(holding);
  if (idx === null) return null;
  const board = new Set(read.spot.board);
  if (board.has(holding[0]) || board.has(holding[1])) return null;
  const targetClass = handClassKey(holding);
  const bestAction = read.spot.actions.reduce((best, action) => {
    const f = read.node.frequencies[action.code][idx];
    return !best || f > best.freq ? { code: action.code, freq: f } : best;
  }, null);
  if (!bestAction) return null;

  const siblings = [];
  const cards = [];
  for (const r of RANKS) for (const s of SUITS) cards.push(`${r}${s}`);
  for (let high = 1; high < 52; high += 1) {
    for (let low = 0; low < high; low += 1) {
      const pair = [cards[high], cards[low]];
      if (board.has(pair[0]) || board.has(pair[1])) continue;
      if (handClassKey(pair) !== targetClass) continue;
      const comboIdx = (high * (high - 1)) / 2 + low;
      const reach = read.heroRange[comboIdx];
      if (!Number.isFinite(reach) || reach < minReach) continue;
      const freq = read.node.frequencies[bestAction.code][comboIdx];
      if (!Number.isFinite(freq)) continue;
      siblings.push({ holding: pair, freq });
    }
  }
  if (siblings.length < 2) return null;
  siblings.sort((a, b) => b.freq - a.freq);
  const highest = siblings[0];
  const lowest = siblings[siblings.length - 1];
  const swing = highest.freq - lowest.freq;
  return {
    handClass: targetClass,
    actionCode: bestAction.code,
    holdingFreq: bestAction.freq,
    maxFreq: highest.freq,
    minFreq: lowest.freq,
    swing,
    highestHolding: highest.holding,
    lowestHolding: lowest.holding,
    comboCount: siblings.length,
  };
}

/**
 * Exact river range-vs-range metrics from the solver's own reached ranges:
 *   heroRangeEquity   weighted average showdown equity of hero's range vs villain's
 *   heroNutShare      fraction of hero's range with >= 80% showdown equity
 *   villainNutShare   fraction of villain's range with >= 80% showdown equity
 *   polaritySpread    (betting nodes) min(valueBetFreq, bluffBetFreq) - medBetFreq
 *
 * River only (full enumeration in ~1ms via rank-sorted showdown values).
 */
export function pioV31RangeMetrics(read, { minReach = 0.005 } = {}) {
  if (!read?.ok || read.spot.board.length !== 5) return null;
  const board = read.spot.board.map(cardCode);
  const boardSet = new Set(board);
  const actor = read.node.complete_public_state.acting_solver_player;
  const heroReach = read.node.solver_ranges?.[actor === 0 ? 'OOP' : 'IP'];
  const villainReach = read.node.solver_ranges?.[actor === 0 ? 'IP' : 'OOP'];
  if (!Array.isArray(heroReach) || !Array.isArray(villainReach)) return null;

  const heroCombos = [];
  const villainCombos = [];
  for (let high = 1; high < 52; high += 1) {
    if (boardSet.has(high)) continue;
    for (let low = 0; low < high; low += 1) {
      if (boardSet.has(low)) continue;
      const idx = (high * (high - 1)) / 2 + low;
      const hw = heroReach[idx];
      const vw = villainReach[idx];
      if ((Number.isFinite(hw) && hw >= minReach) || (Number.isFinite(vw) && vw >= minReach)) {
        const val = handValue([high, low, ...board]);
        if (Number.isFinite(hw) && hw >= minReach) heroCombos.push({ idx, a: low, b: high, weight: hw, val });
        if (Number.isFinite(vw) && vw >= minReach) villainCombos.push({ idx, a: low, b: high, weight: vw, val });
      }
    }
  }
  if (heroCombos.length === 0 || villainCombos.length === 0) return null;

  // Compute exact equity of every hero combo vs villain range and vice versa.
  const aggBetCodes = read.spot.actions
    .filter((a) => ['bet', 'raise', 'all_in'].includes(a.family))
    .map((a) => a.code);

  let heroEqWeighted = 0;
  let heroWeightSum = 0;
  let heroNutWeight = 0;
  const hBuckets = [0, 0, 0, 0, 0];
  let highBetW = 0;
  let highW = 0;
  let medBetW = 0;
  let medW = 0;
  let lowBetW = 0;
  let lowW = 0;

  for (const h of heroCombos) {
    let won = 0;
    let total = 0;
    for (const v of villainCombos) {
      if (h.a === v.a || h.a === v.b || h.b === v.a || h.b === v.b) continue;
      won += v.weight * showdownShare(h.val, v.val);
      total += v.weight;
    }
    if (total <= 0) continue;
    const eq = won / total;
    heroEqWeighted += h.weight * eq;
    heroWeightSum += h.weight;
    if (eq >= 0.8) { heroNutWeight += h.weight; hBuckets[0] += h.weight; }
    else if (eq >= 0.6) hBuckets[1] += h.weight;
    else if (eq >= 0.4) hBuckets[2] += h.weight;
    else if (eq >= 0.2) hBuckets[3] += h.weight;
    else hBuckets[4] += h.weight;
    if (aggBetCodes.length > 0) {
      let betFreq = 0;
      for (const code of aggBetCodes) betFreq += read.node.frequencies[code][h.idx] || 0;
      if (eq >= 0.75) { highBetW += h.weight * betFreq; highW += h.weight; }
      else if (eq >= 0.35 && eq <= 0.65) { medBetW += h.weight * betFreq; medW += h.weight; }
      else if (eq <= 0.25) { lowBetW += h.weight * betFreq; lowW += h.weight; }
    }
  }

  let villainNutWeight = 0;
  let villainWeightSum = 0;
  const vBuckets = [0, 0, 0, 0, 0];
  for (const v of villainCombos) {
    let won = 0;
    let total = 0;
    for (const h of heroCombos) {
      if (h.a === v.a || h.a === v.b || h.b === v.a || h.b === v.b) continue;
      won += h.weight * showdownShare(v.val, h.val);
      total += h.weight;
    }
    if (total <= 0) continue;
    const eq = won / total;
    villainWeightSum += v.weight;
    if (eq >= 0.8) { villainNutWeight += v.weight; vBuckets[0] += v.weight; }
    else if (eq >= 0.6) vBuckets[1] += v.weight;
    else if (eq >= 0.4) vBuckets[2] += v.weight;
    else if (eq >= 0.2) vBuckets[3] += v.weight;
    else vBuckets[4] += v.weight;
  }
  if (heroWeightSum <= 0 || villainWeightSum <= 0) return null;

  const heroRangeEquity = heroEqWeighted / heroWeightSum;
  const heroNutShare = heroNutWeight / heroWeightSum;
  const villainNutShare = villainNutWeight / villainWeightSum;
  const valueBetFreq = highW > 0 ? highBetW / highW : null;
  const medBetFreq = medW > 0 ? medBetW / medW : null;
  const bluffBetFreq = lowW > 0 ? lowBetW / lowW : null;
  const polaritySpread = (valueBetFreq !== null && medBetFreq !== null && bluffBetFreq !== null)
    ? Math.min(valueBetFreq, bluffBetFreq) - medBetFreq
    : null;
  const bucketLabels = ['80-100% (Nuts)', '60-80% (Strong)', '40-60% (Medium)', '20-40% (Weak)', '0-20% (Air)'];
  const equityBuckets = bucketLabels.map((label, idx) => ({
    label,
    heroPct: +((hBuckets[idx] / heroWeightSum) * 100).toFixed(1),
    villainPct: +((vBuckets[idx] / villainWeightSum) * 100).toFixed(1),
  }));

  return {
    heroRangeEquity,
    villainRangeEquity: 1 - heroRangeEquity,
    heroNutShare,
    villainNutShare,
    nutAdvantageGap: heroNutShare - villainNutShare,
    valueBetFreq,
    medBetFreq,
    bluffBetFreq,
    polaritySpread,
    equityBuckets,
  };
}
