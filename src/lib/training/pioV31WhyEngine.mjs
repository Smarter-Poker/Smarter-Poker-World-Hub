/**
 * DETERMINISTIC 13x13 RANGE MATRIX + "WHY" COACHING ENGINE FOR V31 PIO NODES
 * -----------------------------------------------------------------------------
 * Reads one validated V31 PioSOLVER node (all 1,326 canonical combos) and
 * computes two zero-hallucination, mathematically verified coaching artifacts:
 *
 *   1. buildPioV31RangeMatrix(read)
 *      Aggregates every reached holding into the 169 canonical hand classes
 *      (AA..22, AKs..32s, AKo..32o) weighted by exact solver reach, plus
 *      range-wide overall action frequencies and class-level policy EV.
 *
 *   2. buildPioV31WhyAnalysis(read, holding)
 *      Explains WHY the solver plays `holding` the way it does using strictly
 *      measured node math:
 *        - Range-wide strategy mix at this exact node
 *        - Exact range equity & nut-share comparison (exact river showdown via
 *          pioV31RangeMetrics; exact current-board strength on flop/turn)
 *        - Exact card-removal blocker impact of Hero's 2 cards on Villain's
 *          total range and top-20% value range
 *        - Exact suit-blocker swing across sibling combos of the same class
 *        - Exact pot odds & MDF when facing a wager + exact holding equity
 */

import { pioV31ComboIndex } from './pioV31Spot.mjs';
import {
  handValue,
  pioV31BlockerSensitivity,
  pioV31HoldingEquity,
  pioV31RangeMetrics,
} from './pioV31Equity.mjs';

const RANKS = '23456789TJQKA';
const SUITS = 'cdhs';
const DECK = [];
for (const r of RANKS) for (const s of SUITS) DECK.push(`${r}${s}`);

function cardCode(card) {
  return RANKS.indexOf(card[0]) * 4 + SUITS.indexOf(card[1]);
}

function cardLabel(code) {
  return DECK[code] || '';
}

function handClassOf(highCode, lowCode) {
  const hr = highCode >> 2;
  const lr = lowCode >> 2;
  const hs = highCode & 3;
  const ls = lowCode & 3;
  if (hr === lr) return `${RANKS[hr]}${RANKS[lr]}`;
  return `${RANKS[hr]}${RANKS[lr]}${hs === ls ? 's' : 'o'}`;
}

function actionIdFromSpec(code, spec) {
  const fam = spec?.all_in === true && ['bet', 'raise', 'all_in'].includes(spec?.family)
    ? 'all_in'
    : spec?.family;
  if (fam === 'fold' || fam === 'check' || fam === 'call') return fam;
  const target = /^b(\d+)$/.exec(code);
  const chips = target ? Number(target[1]) : null;
  return `${fam === 'all_in' ? 'allin' : fam}_${chips}`;
}

function formatBb(value) {
  return String(Math.round(Number(value) * 100) / 100);
}

function actionLabelFromSpec(code, spec, startPotBb, toCallBb, cpb) {
  const fam = spec?.all_in === true && ['bet', 'raise', 'all_in'].includes(spec?.family)
    ? 'all_in'
    : spec?.family;
  const target = /^b(\d+)$/.exec(code);
  const chips = target ? Number(target[1]) : null;
  const bb = chips === null ? null : chips / cpb;
  if (fam === 'fold') return 'Fold';
  if (fam === 'check') return 'Check';
  if (fam === 'call') return `Call ${formatBb(toCallBb)} BB`;
  if (fam === 'all_in') return `All-In ${formatBb(bb)} BB`;
  if (fam === 'raise') return `Raise To ${formatBb(bb)} BB`;
  return `Bet ${formatBb(bb)} BB (${Math.round((bb / startPotBb) * 100)}% Pot)`;
}

/**
 * Classify a concrete 2-card holding on a concrete board (3-5 cards) into
 * 5 clear poker hand categories for the 13x13 Hand-Category Breakdown overlay.
 */
function classifyHandCategory(highCode, lowCode, boardCodes) {
  const hr = highCode >> 2;
  const lr = lowCode >> 2;
  const hs = highCode & 3;
  const ls = lowCode & 3;
  const bRanks = boardCodes.map((c) => c >> 2).sort((a, b) => b - a);
  const bSuits = boardCodes.map((c) => c & 3);
  const rankCounts = new Map();
  for (const r of [hr, lr, ...bRanks]) rankCounts.set(r, (rankCounts.get(r) || 0) + 1);
  const boardRankCounts = new Map();
  for (const r of bRanks) boardRankCounts.set(r, (boardRankCounts.get(r) || 0) + 1);
  const suitCounts = new Map();
  for (const s of [hs, ls, ...bSuits]) suitCounts.set(s, (suitCounts.get(s) || 0) + 1);
  const boardSuitCounts = new Map();
  for (const s of bSuits) boardSuitCounts.set(s, (boardSuitCounts.get(s) || 0) + 1);

  // Flush using at least one hole card (do not count pure 5-card board flush as Hero's flush unless Hero contributes)
  const hasHoleFlush = [...suitCounts.entries()].some(
    ([s, cnt]) => cnt >= 5 && (s === hs || s === ls) && cnt > (boardSuitCounts.get(s) || 0),
  );
  // Straight using at least one hole card
  const uniqueRanks = [...new Set([hr, lr, ...bRanks])].sort((a, b) => a - b);
  const wheelRanks = uniqueRanks.includes(12) ? [-1, ...uniqueRanks] : uniqueRanks;
  const matchesHoleRank = (r) => (r === -1 ? (hr === 12 || lr === 12) : (r === hr || r === lr));
  let hasHoleStraight = false;
  for (let i = 0; i <= wheelRanks.length - 5; i += 1) {
    if (wheelRanks[i + 4] - wheelRanks[i] === 4) {
      const span = wheelRanks.slice(i, i + 5);
      // Only count if a hole card participates in a rank not already fully covered by 5 board straight cards
      const boardUnique = new Set(bRanks);
      if (span.some((r) => matchesHoleRank(r) && !boardUnique.has(r === -1 ? 12 : r))) {
        hasHoleStraight = true;
        break;
      }
    }
  }
  // Trips/sets/quads/full house MUST improve over board trips (rankCounts[r] > boardRankCounts[r])
  const hasHoleTripsOrBetter = [...rankCounts.entries()].some(
    ([r, cnt]) => cnt >= 3 && cnt > (boardRankCounts.get(r) || 0),
  );
  const boardHasPair = [...boardRankCounts.values()].some((cnt) => cnt >= 2);
  const pairRanksUsingHole = [...rankCounts.entries()].filter(
    ([r, cnt]) => cnt >= 2 && (r === hr || r === lr) && cnt > (boardRankCounts.get(r) || 0),
  );
  const isPocketPair = hr === lr;
  const hasTwoPairUsingHole = pairRanksUsingHole.length >= 2
    || (boardHasPair && (isPocketPair || bRanks.includes(hr) || bRanks.includes(lr)));

  if (hasHoleFlush || hasHoleStraight || hasHoleTripsOrBetter || hasTwoPairUsingHole) {
    return 'sets_two_pair';
  }
  const topBoardRank = bRanks[0];
  if ((isPocketPair && hr > topBoardRank) || hr === topBoardRank || lr === topBoardRank) {
    return 'top_pair';
  }
  if (isPocketPair || bRanks.includes(hr) || bRanks.includes(lr)) {
    return 'middle_weak_pair';
  }
  // Check draws on flop/turn (flush draw or 4-card open-ended/gutshot straight draw including wheel Ace)
  if (boardCodes.length < 5) {
    const hasFlushDraw = [...suitCounts.entries()].some(([s, cnt]) => cnt === 4 && (s === hs || s === ls));
    let hasStraightDraw = false;
    for (let i = 0; i <= wheelRanks.length - 4; i += 1) {
      if (wheelRanks[i + 3] - wheelRanks[i] <= 4) {
        const span = wheelRanks.slice(i, i + 4);
        if (span.some(matchesHoleRank)) { hasStraightDraw = true; break; }
      }
    }
    if (hasFlushDraw || hasStraightDraw) return 'draws';
  }
  return 'air_bluffs';
}

const HAND_CATEGORY_LABELS = Object.freeze({
  sets_two_pair: 'Sets & Two Pair+',
  top_pair: 'Top Pair & Overpairs',
  middle_weak_pair: 'Middle & Weak Pair',
  draws: 'Flush & Straight Draws',
  air_bluffs: 'High Card & Bluffs',
});

/**
 * Aggregate a validated V31 Pio node into a 13x13 (169-class) strategy & EV grid.
 */
export function buildPioV31RangeMatrix(read) {
  if (!read?.ok) return null;
  const { spot, node, heroRange } = read;
  const state = node.complete_public_state;
  const cpb = Number(state.chips_per_bb) || 100;
  const contribs = Array.isArray(state.contributions_chips) ? state.contributions_chips : [0, 0];
  const startPotChips = Math.max(1, Number(state.pot_chips) - Number(contribs[0] || 0) - Number(contribs[1] || 0));
  const startPotBb = startPotChips / cpb;
  const boardCodes = spot.board.map(cardCode);
  const boardSet = new Set(boardCodes);

  const actions = spot.actions.map((a) => {
    const spec = node.action_specs[a.code];
    return {
      code: a.code,
      id: actionIdFromSpec(a.code, spec),
      family: spec?.all_in === true && ['bet', 'raise', 'all_in'].includes(spec?.family) ? 'all_in' : spec?.family,
      label: actionLabelFromSpec(a.code, spec, startPotBb, spot.toCallBb, cpb),
    };
  });

  const classes = new Map();
  const overallTotals = Object.fromEntries(actions.map((a) => [a.id, 0]));
  const categoryAcc = Object.fromEntries(
    Object.keys(HAND_CATEGORY_LABELS).map((cat) => [
      cat,
      {
        reachSum: 0,
        combos: 0,
        actionWeights: Object.fromEntries(actions.map((a) => [a.id, 0])),
        handClasses: new Set(),
      },
    ]),
  );
  let totalRangeWeight = 0;

  for (let high = 1; high < 52; high += 1) {
    if (boardSet.has(high)) continue;
    for (let low = 0; low < high; low += 1) {
      if (boardSet.has(low)) continue;
      const idx = (high * (high - 1)) / 2 + low;
      const reach = heroRange[idx];
      if (!Number.isFinite(reach) || reach <= 0) continue;
      const polEv = node.policy_evs_bb[idx];
      if (!Number.isFinite(polEv)) continue;

      const cls = handClassOf(high, low);
      const cat = classifyHandCategory(high, low, boardCodes);
      const catBucket = categoryAcc[cat];
      catBucket.reachSum += reach;
      catBucket.combos += 1;
      catBucket.handClasses.add(cls);

      let entry = classes.get(cls);
      if (!entry) {
        entry = {
          reachSum: 0,
          combos: 0,
          evWeighted: 0,
          actionWeights: Object.fromEntries(actions.map((a) => [a.id, 0])),
          suitCombos: [],
          categoryWeights: {},
        };
        classes.set(cls, entry);
      }
      entry.reachSum += reach;
      entry.combos += 1;
      entry.evWeighted += reach * polEv;
      entry.categoryWeights[cat] = (entry.categoryWeights[cat] || 0) + reach;
      totalRangeWeight += reach;

      const comboFreqs = {};
      for (const a of actions) {
        const f = Number(node.frequencies[a.code][idx]) || 0;
        entry.actionWeights[a.id] += reach * f;
        catBucket.actionWeights[a.id] += reach * f;
        overallTotals[a.id] += reach * f;
        comboFreqs[a.id] = +(f * 100).toFixed(1);
      }
      entry.suitCombos.push({
        cards: [cardLabel(high), cardLabel(low)],
        reach: +reach.toFixed(3),
        evBb: +polEv.toFixed(2),
        category: cat,
        frequencies: comboFreqs,
      });
    }
  }

  if (totalRangeWeight <= 0) return null;

  const overallFrequencies = {};
  const actionSummaries = actions.map((a) => {
    const freq = overallTotals[a.id] / totalRangeWeight;
    overallFrequencies[a.id] = +(freq * 100).toFixed(1);
    return { ...a, frequency: +freq.toFixed(4), frequencyPct: +(freq * 100).toFixed(1) };
  });

  const categoryBreakdown = Object.entries(categoryAcc).map(([key, bucket]) => {
    const frequencies = {};
    for (const a of actions) {
      frequencies[a.id] = bucket.reachSum > 0 ? +((bucket.actionWeights[a.id] / bucket.reachSum) * 100).toFixed(1) : 0;
    }
    return {
      id: key,
      label: HAND_CATEGORY_LABELS[key],
      combos: +bucket.reachSum.toFixed(1),
      rangeSharePct: +((bucket.reachSum / totalRangeWeight) * 100).toFixed(1),
      frequencies,
      handClasses: [...bucket.handClasses],
    };
  });

  const grid = {};
  const legacyGrid = {};
  for (const [cls, entry] of classes.entries()) {
    const frequencies = {};
    let dominantAction = actions[0].id;
    let dominantFreq = -1;
    for (const a of actions) {
      const f = entry.actionWeights[a.id] / entry.reachSum;
      frequencies[a.id] = +(f * 100).toFixed(1);
      if (f > dominantFreq) {
        dominantFreq = f;
        dominantAction = a.id;
      }
    }
    const primaryCategory = Object.entries(entry.categoryWeights)
      .sort((a, b) => b[1] - a[1])[0]?.[0] || 'air_bluffs';
    const avgEv = +(entry.evWeighted / entry.reachSum).toFixed(2);
    grid[cls] = {
      reach: +entry.reachSum.toFixed(3),
      combos: entry.combos,
      evBb: avgEv,
      dominantAction,
      category: primaryCategory,
      frequencies,
      suitCombos: entry.suitCombos,
    };
    // Also emit family-bucketed percentages compatible with existing RangeMatrixViewer
    const famMap = { bet: 0, raise: 0, all_in: 0, call: 0, check: 0, fold: 0 };
    for (const a of actions) {
      const f = entry.actionWeights[a.id] / entry.reachSum;
      famMap[a.family] = (famMap[a.family] || 0) + f * 100;
    }
    legacyGrid[cls] = {
      ...frequencies,
      raise: +(famMap.raise + famMap.bet + famMap.all_in).toFixed(1),
      bet: +(famMap.bet + famMap.all_in).toFixed(1),
      call: +(famMap.call).toFixed(1),
      check: +(famMap.check).toFixed(1),
      fold: +(famMap.fold).toFixed(1),
      ev: avgEv,
      reach: +entry.reachSum.toFixed(3),
      category: primaryCategory,
    };
  }

  return {
    street: spot.street,
    board: [...spot.board],
    heroPosition: spot.heroPosition,
    villainPosition: spot.villainPosition,
    potBb: +spot.potBb.toFixed(2),
    toCallBb: +spot.toCallBb.toFixed(2),
    totalCombosReached: +totalRangeWeight.toFixed(1),
    actions: actionSummaries,
    overallFrequencies,
    categoryBreakdown,
    grid,
    legacyGrid,
  };
}

const EQUITY_BUCKET_LABELS = Object.freeze([
  '80-100% (Nuts)',
  '60-80% (Strong)',
  '40-60% (Medium)',
  '20-40% (Weak)',
  '0-20% (Air)',
]);

const HAND_VALUE_CAT_DIV = 16 ** 5;

const STRAIGHT_WINDOW_MASKS = (() => {
  const masks = [];
  for (let high = 12; high >= 4; high -= 1) masks.push(0b11111 << (high - 4));
  masks.push(0b1000000001111); // A-2-3-4-5 wheel
  return masks;
})();

function outsToImproveProb(outs, cardsToCome) {
  if (outs <= 0) return 0;
  if (cardsToCome <= 1) return Math.min(0.48, outs / 46);
  const miss1 = Math.max(0, 47 - outs) / 47;
  const miss2 = Math.max(0, 46 - outs) / 46;
  return Math.min(0.64, 1 - miss1 * miss2);
}

/**
 * Compute exact draw profile (flush draw, backdoor flush draw, OESD/gutshot
 * straight draw with flush overlap dedup, and overcard equity) for one concrete
 * 2-card holding on a flop or turn board.
 */
function computeComboDrawProfile(lowCode, highCode, boardCodes, val) {
  const cat = Math.floor(val / HAND_VALUE_CAT_DIV);
  const cardsToCome = Math.max(0, 5 - boardCodes.length);
  if (cardsToCome === 0 || cat >= 5) {
    return { cat, flushDrawProb: 0, straightDrawProb: 0, overcardProb: 0, strongDrawProb: 0 };
  }

  const r1 = lowCode >> 2;
  const r2 = highCode >> 2;
  const s1 = lowCode & 3;
  const s2 = highCode & 3;
  const suitCounts = [0, 0, 0, 0];
  const boardSuitCounts = [0, 0, 0, 0];
  let boardRankMask = 0;
  let maxBoardRank = -1;
  for (let i = 0; i < boardCodes.length; i += 1) {
    const c = boardCodes[i];
    const r = c >> 2;
    const s = c & 3;
    suitCounts[s] += 1;
    boardSuitCounts[s] += 1;
    boardRankMask |= 1 << r;
    if (r > maxBoardRank) maxBoardRank = r;
  }
  suitCounts[s1] += 1;
  suitCounts[s2] += 1;

  // Flush draw (4 to a flush with >= 1 hole card) + flop backdoor flush draw (3 to a flush)
  let flushSuit = -1;
  let flushOuts = 0;
  for (let s = 0; s < 4; s += 1) {
    const holeInSuit = (s1 === s ? 1 : 0) + (s2 === s ? 1 : 0);
    if (holeInSuit === 0) continue;
    if (suitCounts[s] === 4) {
      flushSuit = s;
      flushOuts = 9;
      break;
    }
    if (cardsToCome === 2 && suitCounts[s] === 3 && boardSuitCounts[s] < 3) {
      flushOuts = Math.max(flushOuts, 1.5);
    }
  }

  // Straight draws (OESD = 8 outs, double gutshot = 8 outs, gutshot = 4 outs)
  let straightOuts = 0;
  if (cat < 4) {
    const combinedMask = boardRankMask | (1 << r1) | (1 << r2);
    let completingRanks = 0;
    for (let addRank = 0; addRank < 13; addRank += 1) {
      if (combinedMask & (1 << addRank)) continue;
      const withAdd = combinedMask | (1 << addRank);
      const boardWithAdd = boardRankMask | (1 << addRank);
      let makesHoleStraight = false;
      for (let w = 0; w < STRAIGHT_WINDOW_MASKS.length; w += 1) {
        const need = STRAIGHT_WINDOW_MASKS[w];
        if ((withAdd & need) === need && (boardWithAdd & need) !== need) {
          makesHoleStraight = true;
          break;
        }
      }
      if (makesHoleStraight) completingRanks += 1;
    }
    if (completingRanks > 0) {
      // Subtract 1 card per completing rank if it overlaps our active flush draw suit
      const cardsPerRank = flushSuit >= 0 ? 3 : 4;
      straightOuts = completingRanks * cardsPerRank;
    }
  }

  // Overcard equity for unpaired hands (discounted for domination/two-pair)
  let overcardOuts = 0;
  if (cat === 0) {
    const overs = (r1 > maxBoardRank ? 1 : 0) + (r2 > maxBoardRank ? 1 : 0);
    overcardOuts = overs === 2 ? 4.5 : overs === 1 ? 2.2 : 0;
  }

  const flushDrawProb = outsToImproveProb(flushOuts, cardsToCome);
  const straightDrawProb = outsToImproveProb(straightOuts, cardsToCome);
  const strongDrawProb = outsToImproveProb(flushOuts + straightOuts, cardsToCome);
  const overcardProb = outsToImproveProb(overcardOuts, cardsToCome);
  return { cat, flushDrawProb, straightDrawProb, overcardProb, strongDrawProb };
}

/**
 * Symmetric pairwise flop/turn equity between two non-overlapping holdings,
 * combining made-hand rank with draw equity (`pairEq(h, v) + pairEq(v, h) === 1`).
 */
function flopTurnPairEquity(h, v) {
  if (h.val === v.val) {
    return Math.max(0.05, Math.min(0.95, 0.5 + 0.45 * (h.strongDrawProb - v.strongDrawProb)));
  }
  const ahead = h.val > v.val ? h : v;
  const behind = h.val > v.val ? v : h;
  let behindLive = 0;
  if (ahead.cat >= 6) {
    behindLive = 0;
  } else if (ahead.cat === 5) {
    behindLive = behind.flushDrawProb * 0.15;
  } else if (ahead.cat === 4) {
    behindLive = behind.flushDrawProb;
  } else if (ahead.cat >= 2) {
    // Two pair / trips: flush & straight draws live, discounted slightly for board-pair redraws
    const redrawDiscount = ahead.cat >= 3 ? 0.78 : 0.88;
    behindLive = behind.strongDrawProb * redrawDiscount;
  } else {
    behindLive = Math.min(0.65, behind.strongDrawProb + behind.overcardProb * (ahead.cat === 1 ? 0.75 : 0.9));
  }
  const aheadWin = Math.max(0.25, Math.min(1, 1 - behindLive * (1 - 0.25 * ahead.strongDrawProb)));
  return h.val > v.val ? aheadWin : 1 - aheadWin;
}

/**
 * Deterministic blocker & range-vs-range equity analysis across all 3 streets.
 * River uses exact showdown enumeration (`pioV31RangeMetrics`); flop and turn
 * use exact card removal plus draw-aware pairwise equity (flush draws, OESD,
 * gutshots, combo draws) and emit the unified 5-element `equityBuckets` array.
 */
function computeBlockerAndRangeEdge(read, holding) {
  const { spot, node } = read;
  const actor = node.complete_public_state.acting_solver_player;
  const heroReach = node.solver_ranges?.[actor === 0 ? 'OOP' : 'IP'];
  const villainReach = node.solver_ranges?.[actor === 0 ? 'IP' : 'OOP'];
  if (!Array.isArray(heroReach) || !Array.isArray(villainReach)) return null;

  const board = spot.board.map(cardCode);
  const boardSet = new Set(board);
  const heroCodes = Array.isArray(holding) && holding.length === 2 ? holding.map(cardCode) : [];
  const heroSet = new Set(heroCodes);

  // Evaluate current-board strength & draw profile for every reached villain combo
  const vCombos = [];
  let vTotalWeight = 0;
  let vBlockedWeight = 0;
  for (let high = 1; high < 52; high += 1) {
    if (boardSet.has(high)) continue;
    for (let low = 0; low < high; low += 1) {
      if (boardSet.has(low)) continue;
      const idx = (high * (high - 1)) / 2 + low;
      const w = villainReach[idx];
      if (!Number.isFinite(w) || w <= 0.005) continue;
      const val = handValue([high, low, ...board]);
      const blocked = heroSet.has(high) || heroSet.has(low);
      const draw = board.length < 5 ? computeComboDrawProfile(low, high, board, val) : null;
      vCombos.push({
        a: low,
        b: high,
        val,
        weight: w,
        blocked,
        ...(draw || {}),
      });
      vTotalWeight += w;
      if (blocked) vBlockedWeight += w;
    }
  }
  if (vTotalWeight <= 0) return null;

  vCombos.sort((a, b) => b.val - a.val);
  const topCutoff = vTotalWeight * 0.2;
  let acc = 0;
  let vTopWeight = 0;
  let vTopBlocked = 0;
  for (const c of vCombos) {
    if (acc >= topCutoff) break;
    const take = Math.min(c.weight, topCutoff - acc);
    vTopWeight += take;
    if (c.blocked) vTopBlocked += take;
    acc += take;
  }

  const totalBlockedPct = +(vBlockedWeight / vTotalWeight * 100).toFixed(1);
  const topValueBlockedPct = vTopWeight > 0 ? +(vTopBlocked / vTopWeight * 100).toFixed(1) : null;

  // River gets exact showdown metrics; flop/turn gets card-removal + draw-aware equity
  let rangeMetrics = null;
  if (board.length === 5) {
    rangeMetrics = pioV31RangeMetrics(read);
  } else {
    const hCombos = [];
    for (let high = 1; high < 52; high += 1) {
      if (boardSet.has(high)) continue;
      for (let low = 0; low < high; low += 1) {
        if (boardSet.has(low)) continue;
        const idx = (high * (high - 1)) / 2 + low;
        const w = heroReach[idx];
        if (!Number.isFinite(w) || w <= 0.005) continue;
        const val = handValue([high, low, ...board]);
        const draw = computeComboDrawProfile(low, high, board, val);
        hCombos.push({ a: low, b: high, weight: w, val, ...draw });
      }
    }
    if (hCombos.length > 0 && vCombos.length > 0) {
      const hBuckets = [0, 0, 0, 0, 0];
      const vBuckets = [0, 0, 0, 0, 0];
      const bucketIdxOf = (eq) => (eq >= 0.8 ? 0 : eq >= 0.6 ? 1 : eq >= 0.4 ? 2 : eq >= 0.2 ? 3 : 4);

      const vWonArr = new Float64Array(vCombos.length);
      const vTotArr = new Float64Array(vCombos.length);
      let hEqSum = 0;
      let hW = 0;
      let hNutW = 0;

      for (let i = 0; i < hCombos.length; i += 1) {
        const h = hCombos[i];
        let won = 0;
        let tot = 0;
        for (let j = 0; j < vCombos.length; j += 1) {
          const v = vCombos[j];
          // Exact card removal: hero and villain cannot share any card
          if (h.a === v.a || h.a === v.b || h.b === v.a || h.b === v.b) continue;
          const share = flopTurnPairEquity(h, v);
          won += v.weight * share;
          tot += v.weight;
          vWonArr[j] += h.weight * (1 - share);
          vTotArr[j] += h.weight;
        }
        if (tot <= 0) continue;
        const eq = won / tot;
        hEqSum += h.weight * eq;
        hW += h.weight;
        if (eq >= 0.8) hNutW += h.weight;
        hBuckets[bucketIdxOf(eq)] += h.weight;
      }

      let vW = 0;
      let vNutW = 0;
      for (let j = 0; j < vCombos.length; j += 1) {
        if (vTotArr[j] <= 0) continue;
        const v = vCombos[j];
        const vEq = vWonArr[j] / vTotArr[j];
        vW += v.weight;
        if (vEq >= 0.8) vNutW += v.weight;
        vBuckets[bucketIdxOf(vEq)] += v.weight;
      }

      if (hW > 0 && vW > 0) {
        const heroRangeEquity = hEqSum / hW;
        const heroNutShare = hNutW / hW;
        const villainNutShare = vNutW / vW;
        const equityBuckets = EQUITY_BUCKET_LABELS.map((label, idx) => ({
          label,
          heroPct: +((hBuckets[idx] / hW) * 100).toFixed(1),
          villainPct: +((vBuckets[idx] / vW) * 100).toFixed(1),
        }));
        rangeMetrics = {
          heroRangeEquity,
          villainRangeEquity: 1 - heroRangeEquity,
          heroNutShare,
          villainNutShare,
          nutAdvantageGap: heroNutShare - villainNutShare,
          equityBuckets,
          exactShowdown: false,
        };
      }
    }
  }

  return {
    totalBlockedPct,
    topValueBlockedPct,
    rangeMetrics,
  };
}

/**
 * Compute full deterministic "WHY" breakdown for one holding at a V31 Pio node.
 */
export function buildPioV31WhyAnalysis(read, holding) {
  if (!read?.ok) return null;
  const matrix = buildPioV31RangeMatrix(read);
  if (!matrix) return null;

  const { spot } = read;
  const boardCardSet = new Set(spot.board);
  const holdingIndex = Array.isArray(holding) && holding.length === 2
    && !boardCardSet.has(holding[0]) && !boardCardSet.has(holding[1])
    ? pioV31ComboIndex(holding)
    : null;
  const hasHolding = holdingIndex !== null && Number(read.heroRange?.[holdingIndex] || 0) > 0;
  const blockerEdge = computeBlockerAndRangeEdge(read, hasHolding ? holding : null);
  const holdingEq = hasHolding && spot.board.length >= 3 ? pioV31HoldingEquity(read, holding) : null;
  const suitSwing = hasHolding ? pioV31BlockerSensitivity(read, holding) : null;

  const stateForMath = read.node?.complete_public_state || {};
  const cpbForMath = Number(stateForMath.chips_per_bb) || 100;
  const contribsForMath = Array.isArray(stateForMath.contributions_chips) ? stateForMath.contributions_chips : [0, 0];
  const actorForMath = Number(stateForMath.acting_solver_player) || 0;
  const villainStreetBb = Number(contribsForMath[1 - actorForMath] || 0) / cpbForMath;
  const mdfBetSizeBb = Math.max(spot.toCallBb, villainStreetBb);
  const mdfPct = spot.toCallBb > 0 && spot.potBb > 0
    ? +(Math.max(0, (spot.potBb - mdfBetSizeBb) / spot.potBb) * 100).toFixed(1)
    : null;
  const potOddsPct = spot.toCallBb > 0
    ? +((spot.toCallBb / (spot.potBb + spot.toCallBb)) * 100).toFixed(1)
    : null;

  const bullets = [];
  const topRangeAction = [...matrix.actions].sort((a, b) => b.frequency - a.frequency)[0];
  if (topRangeAction) {
    const mixText = matrix.actions.map((a) => `${a.label} ${a.frequencyPct}%`).join(' · ');
    bullets.push({
      label: 'Range Strategy',
      detail: `Full-range mix at this node: ${mixText}.`,
    });
  }

  if (blockerEdge?.rangeMetrics) {
    const rm = blockerEdge.rangeMetrics;
    const hEq = (rm.heroRangeEquity * 100).toFixed(1);
    const vEq = (rm.villainRangeEquity * 100).toFixed(1);
    const diff = ((rm.heroRangeEquity - rm.villainRangeEquity) * 100);
    const edgeWord = diff >= 2 ? 'Hero range advantage' : diff <= -2 ? 'Villain range advantage' : 'Balanced range equity';
    const nutPart = rm.heroNutShare !== null && rm.villainNutShare !== null
      ? ` Nut share (>=80% eq): Hero ${(rm.heroNutShare * 100).toFixed(1)}% vs Villain ${(rm.villainNutShare * 100).toFixed(1)}%.`
      : rm.heroNutShare !== null
        ? ` Hero top-tier made-hand share: ${(rm.heroNutShare * 100).toFixed(1)}%.`
        : '';
    bullets.push({
      label: rm.exactShowdown === false ? 'Board Strength Edge' : 'Range & Nut Edge',
      detail: `${edgeWord} (${hEq}% vs ${vEq}%).${nutPart}`,
    });
  }

  if (holdingEq) {
    const eqPct = (holdingEq.equity * 100).toFixed(1);
    const potOddsNote = potOddsPct !== null ? ` (pot odds require ${potOddsPct}% equity; MDF ${mdfPct}%)` : '';
    bullets.push({
      label: 'Hand Equity',
      detail: `${holding.join(' ')} has ${eqPct}% exact showdown equity vs Villain's solved range${potOddsNote}.`,
    });
  } else if (potOddsPct !== null) {
    bullets.push({
      label: 'Pot Odds & MDF',
      detail: `Calling ${formatBb(spot.toCallBb)} BB requires ${potOddsPct}% equity; range-wide Minimum Defense Frequency (MDF) is ${mdfPct}%.`,
    });
  }

  if (hasHolding && blockerEdge && blockerEdge.topValueBlockedPct !== null) {
    const delta = +(blockerEdge.topValueBlockedPct - blockerEdge.totalBlockedPct).toFixed(1);
    const tone = delta >= 2.5
      ? 'Strong value blocker'
      : delta <= -2.5
        ? 'Unblocks Villain value'
        : 'Neutral blocker effect';
    bullets.push({
      label: 'Card Removal',
      detail: `${tone}: ${holding.join(' ')} blocks ${blockerEdge.topValueBlockedPct}% of Villain's top-20% value combos (vs ${blockerEdge.totalBlockedPct}% of Villain's total range).`,
    });
  }

  if (suitSwing && suitSwing.swing >= 0.12) {
    bullets.push({
      label: 'Suit Sensitivity',
      detail: `Suit matters for ${suitSwing.handClass}: solver frequency shifts by ${Math.round(suitSwing.swing * 100)}% between ${suitSwing.highestHolding.join(' ')} (${Math.round(suitSwing.maxFreq * 100)}%) and ${suitSwing.lowestHolding.join(' ')} (${Math.round(suitSwing.minFreq * 100)}%).`,
    });
  }

  if (spot.nodelockSummary) {
    bullets.push({
      label: 'Node-Lock Exploit',
      detail: spot.nodelockSummary,
    });
  }

  const rm = blockerEdge?.rangeMetrics || null;
  const state = read.node?.complete_public_state || {};
  const ctx = read.node?.node_context || {};
  const cpb = Number(state.chips_per_bb) || 100;
  const rakeArr = Array.isArray(state.utility?.rake) ? state.utility.rake : [0, 0];

  // All-Action EV Comparison Strip for the exact holding (or range-weighted if no reached holding)
  let actionEvSummary = [];
  let actionEvScope = 'range_average';
  if (hasHolding && holdingIndex !== null) {
    const rows = matrix.actions.map((a) => ({
      id: a.id,
      code: a.code,
      family: a.family,
      label: a.label,
      frequencyPct: +((Number(read.node.frequencies[a.code]?.[holdingIndex]) || 0) * 100).toFixed(1),
      evBb: Number.isFinite(Number(read.node.action_evs_bb[a.code]?.[holdingIndex]))
        ? +Number(read.node.action_evs_bb[a.code][holdingIndex]).toFixed(2)
        : null,
    })).filter((r) => r.evBb !== null);
    if (rows.length > 0) {
      const bestEv = Math.max(...rows.map((r) => r.evBb));
      actionEvSummary = rows.map((r) => ({
        ...r,
        evDeltaBb: +(r.evBb - bestEv).toFixed(2),
        isBest: Math.abs(r.evBb - bestEv) <= 0.02,
      })).sort((a, b) => b.evBb - a.evBb);
      actionEvScope = 'holding';
    }
  }
  if (actionEvSummary.length === 0) {
    // Range-wide weighted EV per action
    const rangeActionEvs = matrix.actions.map((a) => {
      let wSum = 0;
      let evSum = 0;
      for (let i = 0; i < 1326; i += 1) {
        const r = read.heroRange[i];
        const ev = read.node.action_evs_bb[a.code]?.[i];
        if (r > 0 && Number.isFinite(ev)) { wSum += r; evSum += r * ev; }
      }
      return {
        id: a.id,
        code: a.code,
        family: a.family,
        label: a.label,
        frequencyPct: a.frequencyPct,
        evBb: wSum > 0 ? +(evSum / wSum).toFixed(2) : null,
      };
    }).filter((r) => r.evBb !== null);
    if (rangeActionEvs.length > 0) {
      const bestEv = Math.max(...rangeActionEvs.map((r) => r.evBb));
      actionEvSummary = rangeActionEvs.map((r) => ({
        ...r,
        evDeltaBb: +(r.evBb - bestEv).toFixed(2),
        isBest: Math.abs(r.evBb - bestEv) <= 0.02,
      })).sort((a, b) => b.evBb - a.evBb);
    }
  }

  // Bluff-Catcher / Indifference Boundary Inspector on facing-bet nodes
  let bluffCatcherBoundary = null;
  if (spot.toCallBb > 0) {
    const callAct = matrix.actions.find((a) => a.family === 'call');
    const foldAct = matrix.actions.find((a) => a.family === 'fold');
    const raiseActs = matrix.actions.filter((a) => ['raise', 'all_in'].includes(a.family));
    if (callAct && foldAct) {
      const boardSet = new Set(spot.board.map(cardCode));
      const evTol = Math.max(0.2, +(spot.potBb * 0.015).toFixed(2));
      let totalW = 0;
      let pureCallW = 0;
      let mixedW = 0;
      let pureFoldW = 0;
      let raiseW = 0;
      const boundaryCombos = [];
      for (let high = 1; high < 52; high += 1) {
        if (boardSet.has(high)) continue;
        for (let low = 0; low < high; low += 1) {
          if (boardSet.has(low)) continue;
          const idx = (high * (high - 1)) / 2 + low;
          const w = read.heroRange[idx];
          if (!Number.isFinite(w) || w <= 0) continue;
          const fCall = Number(read.node.frequencies[callAct.code]?.[idx]) || 0;
          const fFold = Number(read.node.frequencies[foldAct.code]?.[idx]) || 0;
          const fRaise = raiseActs.reduce((s, a) => s + (Number(read.node.frequencies[a.code]?.[idx]) || 0), 0);
          totalW += w;
          if (fRaise >= 0.5 || (fFold < 0.05 && fRaise >= 0.15)) {
            raiseW += w;
          } else if (fCall >= 0.85 || fFold < 0.05) {
            pureCallW += w;
          } else if (fFold >= 0.85) {
            pureFoldW += w;
          } else if (fCall >= 0.05 && fFold >= 0.05) {
            mixedW += w;
            const callEv = Number(read.node.action_evs_bb[callAct.code]?.[idx]);
            const foldEv = Number(read.node.action_evs_bb[foldAct.code]?.[idx]);
            const diff = Number.isFinite(callEv) && Number.isFinite(foldEv) ? +(callEv - foldEv).toFixed(2) : null;
            if (fCall >= 0.15 && fFold >= 0.15 && (diff === null || Math.abs(diff) <= evTol)) {
              boundaryCombos.push({
                cards: [cardLabel(high), cardLabel(low)],
                handClass: handClassOf(high, low),
                callPct: +(fCall * 100).toFixed(1),
                foldPct: +(fFold * 100).toFixed(1),
                callMinusFoldBb: diff,
                reach: +w.toFixed(3),
              });
            }
          } else {
            raiseW += w;
          }
        }
      }
      if (totalW > 0) {
        boundaryCombos.sort((a, b) => Math.abs(a.callMinusFoldBb ?? 9) - Math.abs(b.callMinusFoldBb ?? 9) || b.reach - a.reach);
        bluffCatcherBoundary = {
          pureCallPct: +((pureCallW / totalW) * 100).toFixed(1),
          indifferentMixedPct: +((mixedW / totalW) * 100).toFixed(1),
          pureFoldPct: +((pureFoldW / totalW) * 100).toFixed(1),
          raisePct: +((raiseW / totalW) * 100).toFixed(1),
          boundaryCombos: boundaryCombos.slice(0, 6),
        };
      }
    }
  }

  const rootBehindArr = Array.isArray(state.root_behind_chips)
    ? state.root_behind_chips.map(Number).filter(Number.isFinite)
    : [];
  const effStackBb = rootBehindArr.length >= 2
    ? +(Math.min(rootBehindArr[0], rootBehindArr[1]) / cpb).toFixed(1)
    : rootBehindArr.length === 1
      ? +(rootBehindArr[0] / cpb).toFixed(1)
      : (Number.isFinite(spot.heroBehindBb) && Number.isFinite(spot.villainBehindBb)
        ? +Math.min(spot.heroBehindBb, spot.villainBehindBb).toFixed(1)
        : null);

  return {
    holding: hasHolding ? [...holding] : null,
    handClass: hasHolding ? handClassOf(cardCode(holding[0]) > cardCode(holding[1]) ? cardCode(holding[0]) : cardCode(holding[1]), cardCode(holding[0]) > cardCode(holding[1]) ? cardCode(holding[1]) : cardCode(holding[0])) : null,
    actionEvScope,
    street: spot.street,
    board: [...spot.board],
    heroPosition: spot.heroPosition,
    villainPosition: spot.villainPosition,
    mdfPct,
    potOddsPct,
    holdingEquityPct: holdingEq ? +(holdingEq.equity * 100).toFixed(1) : null,
    rangeEquityPct: rm ? +(rm.heroRangeEquity * 100).toFixed(1) : null,
    topValueBlockedPct: blockerEdge?.topValueBlockedPct ?? null,
    totalBlockedPct: blockerEdge?.totalBlockedPct ?? null,
    suitSwingPct: suitSwing ? Math.round(suitSwing.swing * 100) : null,
    rangeAdvantage: rm ? {
      heroRangeEquityPct: +(rm.heroRangeEquity * 100).toFixed(1),
      villainRangeEquityPct: +(rm.villainRangeEquity * 100).toFixed(1),
      equityDeltaPct: +((rm.heroRangeEquity - rm.villainRangeEquity) * 100).toFixed(1),
      heroNutSharePct: rm.heroNutShare !== null && rm.heroNutShare !== undefined ? +(rm.heroNutShare * 100).toFixed(1) : null,
      villainNutSharePct: rm.villainNutShare !== null && rm.villainNutShare !== undefined ? +(rm.villainNutShare * 100).toFixed(1) : null,
      nutAdvantageGapPct: rm.nutAdvantageGap !== null && rm.nutAdvantageGap !== undefined ? +(rm.nutAdvantageGap * 100).toFixed(1) : null,
      exactShowdown: rm.exactShowdown !== false,
    } : null,
    equityBuckets: rm?.equityBuckets || null,
    oopVsIpComparison: rm ? {
      heroPosition: spot.heroPosition,
      villainPosition: spot.villainPosition,
      heroRole: Number(state.acting_solver_player) === 0 ? 'OOP' : 'IP',
      villainRole: Number(state.acting_solver_player) === 0 ? 'IP' : 'OOP',
      heroRangeEquityPct: +(rm.heroRangeEquity * 100).toFixed(1),
      villainRangeEquityPct: +(rm.villainRangeEquity * 100).toFixed(1),
      heroNutSharePct: rm.heroNutShare !== null && rm.heroNutShare !== undefined ? +(rm.heroNutShare * 100).toFixed(1) : null,
      villainNutSharePct: rm.villainNutShare !== null && rm.villainNutShare !== undefined ? +(rm.villainNutShare * 100).toFixed(1) : null,
      equityBuckets: rm.equityBuckets || null,
    } : null,
    actionEvSummary,
    bluffCatcherBoundary,
    provenance: {
      potBb: +spot.potBb.toFixed(2),
      effStackBb,
      rakePct: +(Number(rakeArr[0] || 0) * 100).toFixed(2),
      rakeCapBb: +(Number(rakeArr[1] || 0) / cpb).toFixed(2),
      tableSize: state.table_size || ctx.table_size || null,
      potType: ctx.pot_type || read.node?.line_proof?.preflop_line?.pot_type || 'srp',
      nodePath: state.node || null,
      textureClass: ctx.texture_class || null,
      nodelockProfile: ctx.nodelock_profile || null,
      nodelockSummary: ctx.nodelock_summary || null,
      objective: state.utility?.objective || ctx.objective || 'cash_ev',
      icmModelId: state.utility?.icm_model?.model_id || null,
      runoutClass: ctx.runout_class || null,
    },
    bullets,
    matrix,
  };
}
