/**
 * Pot-Limit Omaha outs: the one place this math is computed.
 *
 * Three different quantities, kept apart on purpose:
 *
 * 1. HIT PROBABILITY (from an out count). Four hole cards plus three flop
 *    cards leave 45 unseen cards on the flop and 44 on the turn:
 *      turn  = outs / 45,  river = outs / 44,
 *      by the river = 1 - C(45 - outs, 2) / C(45, 2).
 *    This is the chance the draw arrives. It is NOT equity: a hit can lose to
 *    a redraw and a miss can still win.
 *
 * 2. OUT COUNTS (from actual cards). countOmahaOuts deals each of the 45
 *    turn cards and asks the evaluator whether hero now holds the target
 *    hand; an out is a NUT out when no two-card holding from the unseen
 *    cards beats hero on that turn. Nothing is typed in.
 *
 * 3. EQUITY (from two actual hands). omahaFlopEquity deals every turn and
 *    river (C(41, 2) = 820 runouts) through the shared evaluator.
 *
 * Left out of (1): redraws, blockers in other players' hands, and money
 * won or lost on later streets.
 */
import {
  parseCardList,
  rankOmaha,
  enumerateEquity,
  cardLabel,
  CATEGORY,
} from './exactShowdown.mjs';
import { hitProbability, numberOr } from './outs-calculator.mjs';

export const PLO_UNSEEN_ON_FLOP = 45;
export const PLO_UNSEEN_ON_TURN = 44;
export const PLO_OUTS_MAX = 30;

export function ploHitProbabilities(outs, unseenOnFlop = PLO_UNSEEN_ON_FLOP) {
  const o = Math.max(0, Math.min(unseenOnFlop - 1, numberOr(outs, 0)));
  return {
    outs: o,
    turn: hitProbability(o, unseenOnFlop, 1),
    river: hitProbability(o, unseenOnFlop - 1, 1),
    flopToRiver: hitProbability(o, unseenOnFlop, 2),
  };
}

const cards = (text) => {
  const parsed = parseCardList(text);
  if (parsed.invalid.length) throw new RangeError(`ploOuts: unreadable card ${parsed.invalid[0]}`);
  return parsed.cards;
};

/** Best hand any two unseen cards can make with this board (the nuts). */
function nutScore(board, unseen) {
  let best = -1;
  for (let i = 0; i < unseen.length - 1; i++) {
    for (let j = i + 1; j < unseen.length; j++) {
      const v = rankOmaha([unseen[i], unseen[j]], board);
      if (v > best) best = v;
    }
  }
  return best;
}

/**
 * Enumerate the 45 turn cards for a four-card hand on a flop.
 *
 * @param {string|number[]} hole Four hole cards.
 * @param {string|number[]} flop Three flop cards.
 * @param {{minCategory?: number}} [opt] The hand hero is drawing to. Default
 *   is a straight or better (CATEGORY.STRAIGHT).
 * @returns {{total:number,nut:number,dirty:number,outs:string[],nutOuts:string[]}}
 */
export function countOmahaOuts(hole, flop, { minCategory = CATEGORY.STRAIGHT } = {}) {
  const h = Array.isArray(hole) ? hole : cards(hole);
  const f = Array.isArray(flop) ? flop : cards(flop);
  if (h.length !== 4 || f.length !== 3) throw new RangeError('ploOuts: need four hole cards and a three-card flop');
  const used = new Set([...h, ...f]);
  if (used.size !== 7) throw new RangeError('ploOuts: each card can be used only once');
  const deck = [];
  for (let id = 0; id < 52; id++) if (!used.has(id)) deck.push(id);
  const outs = [];
  const nutOuts = [];
  for (const turn of deck) {
    const board = [...f, turn];
    const mine = rankOmaha(h, board);
    if ((mine >> 26) < minCategory) continue;
    outs.push(turn);
    const rest = deck.filter((c) => c !== turn);
    if (mine >= nutScore(board, rest)) nutOuts.push(turn);
  }
  return {
    total: outs.length,
    nut: nutOuts.length,
    dirty: outs.length - nutOuts.length,
    outs: outs.map(cardLabel),
    nutOuts: nutOuts.map(cardLabel),
  };
}

/** Exact flop equity of one Omaha hand against another: all 820 runouts. */
export function omahaFlopEquity(hero, villain, flop) {
  const r = enumerateEquity({ hands: [cards(hero), cards(villain)], board: cards(flop), game: 'omaha' });
  return { runouts: r.boards, hero: r.equity[0], villain: r.equity[1] };
}

/**
 * Example hands (an input convention: which cards illustrate each draw).
 * Every count and percentage shown for them is computed, see ploWrapCatalog.
 * `vsHand` is the made hand the example is measured against (top set with
 * two side cards that do not interfere with the draw).
 */
const EXAMPLES = [
  { id: 'wrap13', label: '13-Out Classic Straight Wrap', hole: 'Js Th 9d 4c', flop: '8s 7c 2d', texture: 'Rainbow', vsHand: '8h 8d Ac Kh', vsLabel: 'Top Set' },
  { id: 'wrap16', label: '17-Out Inside And Outside Wrap', hole: 'Qs Jh 8d 6c', flop: 'Ts 9c 2d', texture: 'Rainbow', vsHand: 'Th Td Ac 4h', vsLabel: 'Top Set' },
  { id: 'wrap17', label: '13-Out Broadway Wrap', hole: 'As Kh Jd Tc', flop: 'Qs 9c 3d', texture: 'Rainbow', vsHand: 'Qh Qd 7c 6h', vsLabel: 'Top Set' },
  { id: 'wrap20', label: '20-Out Mega Wrap', hole: 'Qs Jh 8d 7c', flop: 'Ts 9c 2d', texture: 'Rainbow', vsHand: 'Th Td Ac 4h', vsLabel: 'Top Set' },
  { id: 'dsFlushWrap', label: 'Wrap Plus Nut Flush Draw', hole: 'As Js Th 9h', flop: '8s 7s 2h', texture: 'Two-Tone', vsHand: '8h 8d Kc Kd', vsLabel: 'Top Set' },
  { id: 'topSetVsWrap', label: 'Top Set Drawing To A Full House', hole: 'Qs Qh Ad Kc', flop: 'Qd 9s 8c', texture: 'Rainbow', minCategory: CATEGORY.FULL_HOUSE, vsHand: 'Jh Td 7c 6s', vsLabel: 'Flopped Nut Straight' },
  { id: 'overpairFlushVsSet', label: 'Overpair Aces Plus Nut Flush Draw', hole: 'As Ah Ks 4d', flop: 'Js 8s 5c', texture: 'Two-Tone', minCategory: CATEGORY.TRIPS, vsHand: 'Jh Jd 7c 6h', vsLabel: 'Top Set' },
];

const pretty = (text) => cards(text).map(cardLabel).map((c) => c.replace('10', 'T')).join(' ');

let catalogCache = null;
/**
 * The example catalog with every number computed: enumerated out counts,
 * hypergeometric hit probabilities for that count, and exact flop equity
 * against the stated made hand.
 */
export function ploWrapCatalog() {
  if (catalogCache) return catalogCache;
  catalogCache = Object.freeze(EXAMPLES.map((ex) => {
    const counted = countOmahaOuts(ex.hole, ex.flop, { minCategory: ex.minCategory ?? CATEGORY.STRAIGHT });
    const hit = ploHitProbabilities(counted.total);
    const eq = omahaFlopEquity(ex.hole, ex.vsHand, ex.flop);
    return Object.freeze({
      id: ex.id,
      label: ex.label,
      hole: pretty(ex.hole),
      flop: pretty(ex.flop),
      texture: ex.texture,
      exampleHand: `${pretty(ex.hole)} On ${pretty(ex.flop)} ${ex.texture}`,
      totalOuts: counted.total,
      nutOuts: counted.nut,
      dirtyOuts: counted.dirty,
      outCards: counted.outs,
      nutOutCards: counted.nutOuts,
      turnHit: hit.turn,
      flopToRiverHit: hit.flopToRiver,
      vsHand: pretty(ex.vsHand),
      vsLabel: ex.vsLabel,
      equityVsHand: eq.hero,
      runouts: eq.runouts,
    });
  }));
  return catalogCache;
}

export function ploWrapById(id) {
  return ploWrapCatalog().find((w) => w.id === id) || null;
}

/**
 * Solve a spot from out counts. Probabilities are fractions (0 to 1).
 *
 * The price of a call is compared with HIT probabilities for two cards to
 * come, which is the right comparison only for an all-in call on the flop
 * and only as far as the outs are good. Two bounds are reported: every out
 * counted, and nut outs only. No discount factor is applied to dirty outs.
 */
export function solvePloOutsSpot({ outs = 20, nutOuts, pot = 120, bet = 120 } = {}) {
  const total = Math.max(1, Math.min(PLO_OUTS_MAX, Math.round(numberOr(outs, 20))));
  const nut = Math.max(0, Math.min(total, Math.round(numberOr(nutOuts, total))));
  const safePot = Math.max(1, numberOr(pot, 120));
  const safeBet = Math.max(0, numberOr(bet, 120));
  const all = ploHitProbabilities(total);
  const nutOnly = ploHitProbabilities(nut);
  const required = safeBet > 0 ? safeBet / (safePot + 2 * safeBet) : 0;
  // Largest bet B that hit probability p can call: B / (pot + 2B) = p  =>  B = p * pot / (1 - 2p).
  const maxCall = (p) => (p >= 0.5 ? Infinity : (p * safePot) / (1 - 2 * p));
  const clearsOnNutOuts = nutOnly.flopToRiver >= required;
  const clearsOnAllOuts = all.flopToRiver >= required;
  return {
    totalOuts: total,
    nutOuts: nut,
    dirtyOuts: total - nut,
    pot: safePot,
    bet: safeBet,
    turnHit: all.turn,
    riverHit: all.river,
    flopToRiverHit: all.flopToRiver,
    nutFlopToRiverHit: nutOnly.flopToRiver,
    required,
    clearsOnNutOuts,
    clearsOnAllOuts,
    verdict: clearsOnNutOuts ? 'nut-outs-clear' : clearsOnAllOuts ? 'needs-dirty-outs' : 'does-not-clear',
    maxCallOnNutOuts: maxCall(nutOnly.flopToRiver),
    maxCallOnAllOuts: maxCall(all.flopToRiver),
  };
}

/** Reference rows for a list of out counts (computed, nothing typed in). */
export function ploHitReferenceRows(outCounts = [9, 13, 16, 17, 20, 24]) {
  return outCounts.map((o) => {
    const p = ploHitProbabilities(o);
    return {
      outs: o,
      turnPct: (p.turn * 100).toFixed(1),
      riverPct: (p.river * 100).toFixed(1),
      flopToRiverPct: (p.flopToRiver * 100).toFixed(1),
    };
  });
}

export const PLO_OUTS_METHOD_LINE =
  'Method: Hit Probability Is Exact Hypergeometric From 45 Unseen Cards On The Flop And 44 On The Turn; Example Out Counts And Equities Are Enumerated Card By Card. Not Modelled: Redraws And Future Betting. Hit Probability Is Not Equity.';

/** Out count named by the public tools ("13", "17", "20") -> enumerated example. */
const EXAMPLE_BY_OUT_COUNT = { 13: 'wrap13', 17: 'wrap16', 20: 'wrap20' };

/**
 * One answer for the MCP tool and the stream command: hit probabilities for
 * an out count, plus the enumerated example with that many outs when one
 * exists. `flushDraw` cannot be turned into an exact out count without the
 * cards (flush outs overlap straight outs), so it only reports an upper bound.
 */
export function ploWrapAnswer({ outs = 13, flushDraw = 'none', variant = 'plo4' } = {}) {
  const wrapOuts = Math.max(1, Math.min(PLO_OUTS_MAX, Math.round(numberOr(outs, 13))));
  const unseen = String(variant).toLowerCase() === 'plo5' ? 44 : 45;
  const hasFlush = flushDraw && String(flushDraw).toLowerCase() !== 'none';
  const upperBoundOuts = hasFlush ? Math.min(unseen - 1, wrapOuts + 9) : wrapOuts;
  const example = unseen === 45 && !hasFlush ? ploWrapById(EXAMPLE_BY_OUT_COUNT[wrapOuts]) : null;
  const flushExample = hasFlush && unseen === 45 ? ploWrapById('dsFlushWrap') : null;
  return {
    variant: unseen === 44 ? 'plo5' : 'plo4',
    unseenOnFlop: unseen,
    wrapOuts,
    hasFlush: Boolean(hasFlush),
    upperBoundOuts,
    hit: ploHitProbabilities(wrapOuts, unseen),
    upperBoundHit: ploHitProbabilities(upperBoundOuts, unseen),
    example,
    flushExample,
  };
}

/** Markdown table lines for the reference page (computed, nothing typed in). */
export function ploOutsMarkdownTable() {
  const pct = (p) => `${(p * 100).toFixed(1)}%`;
  return [
    '| Example Hand And Flop | Outs (Enumerated) | Nut Outs / Not Nut | Turn Hit % | Flop-To-River Hit % | Exact Flop Equity (820 Runouts) |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...ploWrapCatalog().map(
      (w) => `| **${w.label}**: ${w.exampleHand} | ${w.totalOuts} Outs | ${w.nutOuts} Nut / ${w.dirtyOuts} Not Nut | ${pct(w.turnHit)} | ${pct(w.flopToRiverHit)} | ${pct(w.equityVsHand)} Vs ${w.vsLabel} (${w.vsHand}) |`,
    ),
  ];
}
