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
  const boardSet = new Set(spot.board.map(cardCode));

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
      let entry = classes.get(cls);
      if (!entry) {
        entry = {
          reachSum: 0,
          combos: 0,
          evWeighted: 0,
          actionWeights: Object.fromEntries(actions.map((a) => [a.id, 0])),
          suitCombos: [],
        };
        classes.set(cls, entry);
      }
      entry.reachSum += reach;
      entry.combos += 1;
      entry.evWeighted += reach * polEv;
      totalRangeWeight += reach;

      const comboFreqs = {};
      for (const a of actions) {
        const f = Number(node.frequencies[a.code][idx]) || 0;
        entry.actionWeights[a.id] += reach * f;
        overallTotals[a.id] += reach * f;
        comboFreqs[a.id] = +(f * 100).toFixed(1);
      }
      entry.suitCombos.push({
        cards: [cardLabel(high), cardLabel(low)],
        reach: +reach.toFixed(3),
        evBb: +polEv.toFixed(2),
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
    const avgEv = +(entry.evWeighted / entry.reachSum).toFixed(2);
    grid[cls] = {
      reach: +entry.reachSum.toFixed(3),
      combos: entry.combos,
      evBb: avgEv,
      dominantAction,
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
    grid,
    legacyGrid,
  };
}

/**
 * Deterministic blocker & current-board strength analysis across all 3 streets.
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

  // Evaluate current-board made hand strength for every reached villain combo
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
      vCombos.push({ val, weight: w, blocked });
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

  // River gets exact showdown metrics; flop/turn gets current-board made-hand edge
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
        if (!Number.isFinite(w) || w <= 0.01) continue;
        hCombos.push({ a: low, b: high, weight: w, val: handValue([high, low, ...board]) });
      }
    }
    if (hCombos.length > 0 && vCombos.length > 0) {
      // Sample-free exact rank comparison using sorted villain values (O((H+V) log V))
      const vVals = vCombos.map((c) => c.val).reverse(); // ascending
      const vW = vCombos.map((c) => c.weight).reverse();
      const prefix = new Array(vVals.length + 1).fill(0);
      for (let i = 0; i < vVals.length; i += 1) prefix[i + 1] = prefix[i] + vW[i];
      const totalV = prefix[vVals.length];
      let hEqSum = 0;
      let hW = 0;
      let hNutW = 0;
      const hBuckets = { nuts: 0, strong: 0, medium: 0, weak: 0, air: 0 };
      const vBuckets = { nuts: 0, strong: 0, medium: 0, weak: 0, air: 0 };
      const addBucket = (b, eq, w) => {
        if (eq >= 0.8) b.nuts += w;
        else if (eq >= 0.6) b.strong += w;
        else if (eq >= 0.4) b.medium += w;
        else if (eq >= 0.2) b.weak += w;
        else b.air += w;
      };
      for (const h of hCombos) {
        let lo = 0; let hi = vVals.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (vVals[mid] < h.val) lo = mid + 1; else hi = mid; }
        const less = prefix[lo];
        let lo2 = lo; let hi2 = vVals.length;
        while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (vVals[mid] <= h.val) lo2 = mid + 1; else hi2 = mid; }
        const tie = prefix[lo2] - less;
        const eq = (less + 0.5 * tie) / totalV;
        hEqSum += h.weight * eq;
        hW += h.weight;
        if (eq >= 0.8) hNutW += h.weight;
        addBucket(hBuckets, eq, h.weight);
      }
      // Symmetric villain nut-share & strength buckets vs Hero's sorted range
      const hSorted = [...hCombos].sort((a, b) => a.val - b.val);
      const hVals = hSorted.map((c) => c.val);
      const hPrefix = new Array(hVals.length + 1).fill(0);
      for (let i = 0; i < hVals.length; i += 1) hPrefix[i + 1] = hPrefix[i] + hSorted[i].weight;
      const totalH = hPrefix[hVals.length] || 1;
      let vNutW = 0;
      for (const v of vCombos) {
        let lo = 0; let hi = hVals.length;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (hVals[mid] < v.val) lo = mid + 1; else hi = mid; }
        const less = hPrefix[lo];
        let lo2 = lo; let hi2 = hVals.length;
        while (lo2 < hi2) { const mid = (lo2 + hi2) >> 1; if (hVals[mid] <= v.val) lo2 = mid + 1; else hi2 = mid; }
        const tie = hPrefix[lo2] - less;
        const vEq = (less + 0.5 * tie) / totalH;
        if (vEq >= 0.8) vNutW += v.weight;
        addBucket(vBuckets, vEq, v.weight);
      }
      if (hW > 0) {
        const heroRangeEquity = hEqSum / hW;
        const heroNutShare = hNutW / hW;
        const villainNutShare = vNutW / totalV;
        const norm = (b, denom) => ({
          nutsPct: +((b.nuts / denom) * 100).toFixed(1),
          strongPct: +((b.strong / denom) * 100).toFixed(1),
          mediumPct: +((b.medium / denom) * 100).toFixed(1),
          weakPct: +((b.weak / denom) * 100).toFixed(1),
          airPct: +((b.air / denom) * 100).toFixed(1),
        });
        rangeMetrics = {
          heroRangeEquity,
          villainRangeEquity: 1 - heroRangeEquity,
          heroNutShare,
          villainNutShare,
          nutAdvantageGap: heroNutShare - villainNutShare,
          equityBuckets: { hero: norm(hBuckets, hW), villain: norm(vBuckets, totalV) },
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
  const hasHolding = Array.isArray(holding) && holding.length === 2 && pioV31ComboIndex(holding) !== null;
  const blockerEdge = computeBlockerAndRangeEdge(read, hasHolding ? holding : null);
  const holdingEq = hasHolding && spot.board.length >= 4 ? pioV31HoldingEquity(read, holding) : null;
  const suitSwing = hasHolding ? pioV31BlockerSensitivity(read, holding) : null;

  const mdfPct = spot.toCallBb > 0
    ? +((spot.potBb - spot.toCallBb) / spot.potBb * 100).toFixed(1)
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

  return {
    holding: hasHolding ? [...holding] : null,
    handClass: hasHolding ? handClassOf(cardCode(holding[0]) > cardCode(holding[1]) ? cardCode(holding[0]) : cardCode(holding[1]), cardCode(holding[0]) > cardCode(holding[1]) ? cardCode(holding[1]) : cardCode(holding[0])) : null,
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
    provenance: {
      potBb: +spot.potBb.toFixed(2),
      effStackBb: Number.isFinite(Number(state.root_behind_chips?.[0]))
        ? +(Number(state.root_behind_chips[0]) / cpb).toFixed(1)
        : spot.stackDepth || null,
      rakePct: +(Number(rakeArr[0] || 0) * 100).toFixed(2),
      rakeCapBb: +(Number(rakeArr[1] || 0) / cpb).toFixed(2),
      tableSize: state.table_size || ctx.table_size || null,
      potType: ctx.pot_type || read.node?.line_proof?.preflop_line?.pot_type || 'srp',
      nodePath: state.node || null,
      textureClass: ctx.texture_class || null,
      nodelockProfile: ctx.nodelock_profile || null,
      nodelockSummary: ctx.nodelock_summary || null,
    },
    bullets,
    matrix,
  };
}
