/**
 * EXACT DETERMINISTIC POKER MATH GENERATORS (ZERO HEURISTICS)
 * -----------------------------------------------------------------------------
 * Pure mathematical engines for combinatorics (adv-013 Combo Counting) and
 * Malmuth-Harville ICM late-registration equity (mtt-023 Registration Edge).
 * Every answer is proved analytically from exact card removal or exact ICM
 * tournament equity formulas.
 */

const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
const SUITS = ['c', 'd', 'h', 's'];

/**
 * Exact remaining combinations of `targetClass` (e.g. 'AA', 'AKs', 'AKo', 'KQo')
 * given `deadCards` (board + Hero hole cards).
 */
export function exactRemainingCombos(targetClass, deadCards = []) {
  const dead = new Set((deadCards || []).map((c) => String(c || '').trim()));
  const cls = String(targetClass || '').trim();
  if (cls.length < 2 || cls.length > 3) return null;
  const r1 = cls[0];
  const r2 = cls[1];
  if (!RANKS.includes(r1) || !RANKS.includes(r2)) return null;

  const combos = [];
  if (cls.length === 2 && r1 === r2) {
    for (let i = 0; i < 4; i += 1) {
      for (let j = i + 1; j < 4; j += 1) {
        const c1 = `${r1}${SUITS[i]}`;
        const c2 = `${r2}${SUITS[j]}`;
        if (!dead.has(c1) && !dead.has(c2)) combos.push([c1, c2]);
      }
    }
  } else if (cls.length === 3 && cls[2] === 's' && r1 !== r2) {
    for (const s of SUITS) {
      const c1 = `${r1}${s}`;
      const c2 = `${r2}${s}`;
      if (!dead.has(c1) && !dead.has(c2)) combos.push([c1, c2]);
    }
  } else if (cls.length === 3 && cls[2] === 'o' && r1 !== r2) {
    for (const s1 of SUITS) {
      for (const s2 of SUITS) {
        if (s1 === s2) continue;
        const c1 = `${r1}${s1}`;
        const c2 = `${r2}${s2}`;
        if (!dead.has(c1) && !dead.has(c2)) combos.push([c1, c2]);
      }
    }
  } else {
    return null;
  }

  return {
    handClass: cls,
    count: combos.length,
    combos,
    deadCards: [...dead],
  };
}

/**
 * Exact remaining combinations for a list of hand classes (e.g. value range
 * ['AA', 'KK', 'AKs']) given dead cards.
 */
export function exactRangeComboCount(handClasses, deadCards = []) {
  let total = 0;
  const breakdown = [];
  for (const cls of handClasses || []) {
    const res = exactRemainingCombos(cls, deadCards);
    if (!res) return null;
    total += res.count;
    breakdown.push({ handClass: cls, count: res.count });
  }
  return { total, breakdown };
}

/**
 * Exact Malmuth-Harville ICM equity for a player with `heroStack` against
 * `fieldStacks` over `payouts` (ordered 1st..Kth). Supports up to 10-player
 * exact recursion cleanly, or symmetric-opponent exact Malmuth-Harville
 * reduction for large late-registration MTT fields (N identical opponents of
 * stack S_avg plus Hero of stack S_hero!).
 */
export function exactSymmetricLateRegIcmEquity({
  heroStack,
  opponentCount,
  opponentStack,
  payouts,
}) {
  if (!(heroStack > 0) || !(opponentStack > 0) || !Number.isInteger(opponentCount) || opponentCount < 1) {
    return null;
  }
  const cleanPayouts = (payouts || []).map(Number).filter((p) => Number.isFinite(p) && p > 0);
  if (cleanPayouts.length === 0 || cleanPayouts.length > opponentCount + 1) return null;

  // Dynamic programming over k = remaining places to award, m = remaining opponents
  // Because all remaining opponents have identical stack `opponentStack`, the
  // exact Malmuth-Harville probability of Hero finishing in place `placeIdx`
  // depends ONLY on (placeIdx, opponentsRemaining)!
  const K = cleanPayouts.length;
  let probHeroStillIn = 1.0;
  let heroEquity = 0.0;
  const placeProbs = [];

  for (let place = 0; place < K; place += 1) {
    const remOpp = opponentCount - place;
    const totalChips = heroStack + remOpp * opponentStack;
    const pHeroHere = probHeroStillIn * (heroStack / totalChips);
    placeProbs.push(pHeroHere);
    heroEquity += pHeroHere * cleanPayouts[place];
    // Transition: an opponent takes this place, Hero continues to next place
    probHeroStillIn *= (remOpp * opponentStack) / totalChips;
  }

  const totalPrizePool = cleanPayouts.reduce((s, p) => s + p, 0);
  const chipShare = heroStack / (heroStack + opponentCount * opponentStack);
  const chipEv = chipShare * totalPrizePool;
  const icmEdgePct = chipEv > 0 ? +(((heroEquity - chipEv) / chipEv) * 100).toFixed(2) : 0;

  return {
    heroEquity: +heroEquity.toFixed(4),
    chipEv: +chipEv.toFixed(4),
    icmPremium: +(heroEquity - chipEv).toFixed(4),
    icmEdgePct,
    itmProbPct: +(placeProbs.reduce((s, p) => s + p, 0) * 100).toFixed(2),
    placeProbs: placeProbs.map((p) => +p.toFixed(6)),
  };
}

const COMBO_EXAMPLES = [
  { heroCards: ['Kh', 'Qh'], boardCards: ['As', 'Kd', '7c'], range: ['AA', 'KK', 'AKs', 'AKo'], street: 'flop', heroPosition: 'BTN', villainPosition: 'BB' },
  { heroCards: ['As', 'Jd'], boardCards: ['Ac', 'Kc', '8s', '2d'], range: ['AA', 'KK', '88', 'AKs'], street: 'turn', heroPosition: 'CO', villainPosition: 'BB' },
  { heroCards: ['Qh', 'Jh'], boardCards: ['Ks', 'Qd', '9s', '5c', '2h'], range: ['KK', 'QQ', '99', 'JTs'], street: 'river', heroPosition: 'BTN', villainPosition: 'SB' },
  { heroCards: ['Ts', '9s'], boardCards: ['Jc', 'Td', '4s'], range: ['JJ', 'TT', '44', 'JTs', 'JTo'], street: 'flop', heroPosition: 'BB', villainPosition: 'BTN' },
  { heroCards: ['Ad', 'Qd'], boardCards: ['Kd', 'Td', '6c', '3h'], range: ['KK', 'TT', '66', 'AQo', 'KQs'], street: 'turn', heroPosition: 'BTN', villainPosition: 'CO' },
  { heroCards: ['8h', '8d'], boardCards: ['As', '8c', '7d', '6s', '2c'], range: ['AA', '77', '66', 'T9s', '54s'], street: 'river', heroPosition: 'BB', villainPosition: 'BTN' },
  { heroCards: ['Ks', 'Js'], boardCards: ['Qc', 'Jh', '5s'], range: ['QQ', 'JJ', '55', 'KQs', 'QJs'], street: 'flop', heroPosition: 'HJ', villainPosition: 'BB' },
  { heroCards: ['Ah', '5h'], boardCards: ['9h', '6h', '2d', 'Kc'], range: ['KK', '99', '66', 'A9s', 'K9s'], street: 'turn', heroPosition: 'BTN', villainPosition: 'BB' },
  { heroCards: ['Tc', '8h'], boardCards: ['9s', '8d', '6s'], range: ['99', '88', '66', 'T7s', '97s'], street: 'flop', heroPosition: 'BB', villainPosition: 'BTN' },
  { heroCards: ['Ad', 'Jh'], boardCards: ['Ac', 'Td', '4s', 'Jd'], range: ['AA', 'JJ', 'TT', 'AJs', 'AJo'], street: 'turn', heroPosition: 'CO', villainPosition: 'BTN' },
];
const COMBO_DRILL_SPOTS = Object.freeze([
  ...COMBO_EXAMPLES,
  ...[
    ['AA', 'KK', 'AKs', 'AQs'],
    ['QQ', 'JJ', 'AQo', 'KQs'],
    ['TT', '99', 'JTs', 'T9s'],
    ['KK', 'TT', 'KJs', 'KJo'],
    ['88', '77', 'T9s', '98s', '87s'],
  ].flatMap((range) => COMBO_EXAMPLES.map((example) => ({ ...example, range }))),
]);

// The v3 counting exercise uses only the authored card-removal inputs.
// Preserve the older hand-shaped v2 builder for historical snapshots.
export function comboArithmeticInputs(slot) {
  if (!Number.isInteger(slot) || slot < 0 || slot >= COMBO_DRILL_SPOTS.length) return null;
  const { heroCards, boardCards, range } = COMBO_DRILL_SPOTS[slot];
  return { heroCards: [...heroCards], boardCards: [...boardCards], range: [...range] };
}

const LATE_REG_EXAMPLES = [
  { heroStack: 10000, opponentCount: 9, opponentStack: 25000, payouts: [500, 300, 200], label: '10-Left Bubble Late Reg' },
  { heroStack: 10000, opponentCount: 11, opponentStack: 22000, payouts: [600, 360, 240, 150], label: '12-Left Shallow Late Reg' },
  { heroStack: 15000, opponentCount: 8, opponentStack: 30000, payouts: [450, 275, 175], label: '9-Left Final-Table Bubble Late Reg' },
  { heroStack: 12000, opponentCount: 14, opponentStack: 28000, payouts: [700, 420, 280, 180, 120], label: '15-Left Mid-Stage Late Reg' },
  { heroStack: 8000, opponentCount: 7, opponentStack: 20000, payouts: [400, 250, 150], label: '8-Left Turbo Late Reg' },
  { heroStack: 10000, opponentCount: 19, opponentStack: 30000, payouts: [800, 500, 320, 220, 160], label: '20-Left Max-Late-Reg Entry' },
];
const LATE_REG_DRILL_SPOTS = Object.freeze([
  ...LATE_REG_EXAMPLES,
  ...[0.28, 0.36, 0.46, 0.58, 0.69, 0.82, 0.95, 1.12, 1.35].flatMap((stackRatio) =>
    LATE_REG_EXAMPLES.map((example) => ({
      ...example,
      heroStack: Math.round(example.opponentStack * stackRatio / 100) * 100,
    }))),
]);

/**
 * Deterministic exact combinatorics drill for adv-013 (Combo Counting).
 */
export function buildComboCountingDrill(index = 0, level = 1) {
  const spot = COMBO_DRILL_SPOTS[Math.abs(index) % COMBO_DRILL_SPOTS.length];
  const dead = [...spot.heroCards, ...spot.boardCards];
  const exact = exactRangeComboCount(spot.range, dead);
  if (!exact) return null;

  const ans = exact.total;
  const distractorSet = new Set([ans]);
  const candidates = [ans + 2, ans + 4, Math.max(1, ans - 2), ans + 3, Math.max(1, ans - 3), ans + 6, ans + 1];
  for (const c of candidates) {
    if (distractorSet.size >= 4) break;
    if (c > 0 && !distractorSet.has(c)) distractorSet.add(c);
  }
  const values = [...distractorSet];
  const shift = (index + level) % values.length;
  const rotated = [...values.slice(shift), ...values.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((v, i) => ({
    id: labels[i],
    text: `${v} Combos`,
    label: `${v} Combos`,
  }));
  const correctIdx = rotated.indexOf(ans);
  const breakdownText = exact.breakdown.map((b) => `${b.handClass}: ${b.count}`).join(', ');
  const answerText = `${ans} Combos`;

  return {
    question: `Holding ${spot.heroCards.join(' ')} on ${spot.boardCards.join(' ')}, how many exact combinations of {${spot.range.join(', ')}} remain in Villain's range after card removal?`,
    heroCards: [...spot.heroCards],
    boardCards: [...spot.boardCards],
    street: spot.street,
    heroPosition: spot.heroPosition,
    villainPosition: spot.villainPosition,
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: answerText,
    explanation: `Exact card-removal count is ${ans} combos (${breakdownText}). Accounting for Hero's ${spot.heroCards.join(' ')} and the ${spot.boardCards.join(' ')} board removes blocked combinations analytically.`,
    exactMetrics: exact,
  };
}

/**
 * Deterministic exact Malmuth-Harville ICM late-registration drill for mtt-023.
 */
export function buildLateRegIcmDrill(index = 0, level = 1) {
  const spot = LATE_REG_DRILL_SPOTS[Math.abs(index) % LATE_REG_DRILL_SPOTS.length];
  const eq = exactSymmetricLateRegIcmEquity(spot);
  if (!eq) return null;

  const comparison = (difference, equity) =>
    `${difference > 0 ? '+' : ''}${difference.toFixed(1)}% ICM Edge ($${equity.toFixed(2)} ICM vs. $${eq.chipEv.toFixed(2)} chip EV)`;
  const ansText = comparison(eq.icmEdgePct, eq.heroEquity);
  const d1 = comparison(eq.icmEdgePct + 4.5, eq.heroEquity + eq.chipEv * 0.045);
  const d2 = comparison(0, eq.chipEv);
  const d3 = comparison(eq.icmEdgePct - 4.5, eq.heroEquity - eq.chipEv * 0.045);
  const raw = [ansText, d1, d2, d3];
  const shift = (index + level) % raw.length;
  const rotated = [...raw.slice(shift), ...raw.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
  const correctIdx = rotated.indexOf(ansText);

  return {
    question: `${spot.label}: You late-register with ${spot.heroStack.toLocaleString()} chips. Each of the ${spot.opponentCount} remaining opponents has ${spot.opponentStack.toLocaleString()} chips. Payouts: $${spot.payouts.join(' / $')}. How does your Malmuth-Harville ICM prize equity compare with your chip EV?`,
    heroCards: ['As', 'Ks'],
    boardCards: [],
    street: 'preflop',
    heroPosition: 'BTN',
    villainPosition: 'BB',
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: ansText,
    explanation: `Malmuth-Harville ICM gives $${eq.heroEquity.toFixed(2)} prize equity and a ${eq.itmProbPct}% chance to cash. Your stack's share of the prize pool is worth $${eq.chipEv.toFixed(2)} in chip EV. Divide the difference by chip EV to compare them: ${eq.icmEdgePct.toFixed(1)}%.`,
    exactMetrics: eq,
  };
}

// ---------------------------------------------------------------------------
// 6-Max 100 BB Preflop Blueprint exact chart drill (cash-001)
// Backed directly by src/config/solverRanges.js (zero heuristics)
// ---------------------------------------------------------------------------
import { RFI, BB_DEFENSE, FOUR_BET } from '../../config/solverRanges.js';

const PREFLOP_BLUEPRINT_SPOTS = Object.freeze([
  { scenario: 'rfi', heroPosition: 'UTG', villainPosition: 'BB', handClass: 'AJo', cards: ['As', 'Jd'], prompt: 'Unopened 6-Max 100 BB cash pot in UTG' },
  { scenario: 'rfi', heroPosition: 'UTG', villainPosition: 'BB', handClass: 'KQo', cards: ['Ks', 'Qd'], prompt: 'Unopened 6-Max 100 BB cash pot in UTG' },
  { scenario: 'rfi', heroPosition: 'UTG', villainPosition: 'BB', handClass: 'J9s', cards: ['Js', '9s'], prompt: 'Unopened 6-Max 100 BB cash pot in UTG' },
  { scenario: 'rfi', heroPosition: 'HJ', villainPosition: 'BB', handClass: 'A9s', cards: ['Ah', '9h'], prompt: 'Unopened 6-Max 100 BB cash pot in HJ' },
  { scenario: 'rfi', heroPosition: 'CO', villainPosition: 'BB', handClass: 'KTo', cards: ['Kd', 'Tc'], prompt: 'Unopened 6-Max 100 BB cash pot in CO' },
  { scenario: 'rfi', heroPosition: 'CO', villainPosition: 'BB', handClass: '76s', cards: ['7h', '6h'], prompt: 'Unopened 6-Max 100 BB cash pot in CO' },
  { scenario: 'rfi', heroPosition: 'BTN', villainPosition: 'BB', handClass: 'A5o', cards: ['Ac', '5d'], prompt: 'Unopened 6-Max 100 BB cash pot on the BTN' },
  { scenario: 'rfi', heroPosition: 'BTN', villainPosition: 'BB', handClass: 'K8s', cards: ['Ks', '8s'], prompt: 'Unopened 6-Max 100 BB cash pot on the BTN' },
  { scenario: 'bb_defense', heroPosition: 'BB', villainPosition: 'BTN', opener: 'BTN', handClass: 'A5s', cards: ['Ad', '5d'], prompt: '6-Max 100 BB cash in BB facing a 2.5 BB BTN open' },
  { scenario: 'bb_defense', heroPosition: 'BB', villainPosition: 'BTN', opener: 'BTN', handClass: 'K9o', cards: ['Kh', '9c'], prompt: '6-Max 100 BB cash in BB facing a 2.5 BB BTN open' },
  { scenario: 'bb_defense', heroPosition: 'BB', villainPosition: 'UTG', opener: 'UTG', handClass: 'QJo', cards: ['Qs', 'Jd'], prompt: '6-Max 100 BB cash in BB facing a 2.5 BB UTG open' },
  { scenario: 'vs3bet', heroPosition: 'BTN', villainPosition: 'BB', handClass: 'AKs', cards: ['As', 'Ks'], prompt: '6-Max 100 BB cash on BTN facing a BB 3-bet to 11 BB' },
]);

export function buildPreflopBlueprintDrill(index = 0, level = 1) {
  const spot = PREFLOP_BLUEPRINT_SPOTS[Math.abs(index) % PREFLOP_BLUEPRINT_SPOTS.length];
  let bestAction = 'Fold';
  let freqSummary = '';
  let actionFreqs = {};

  if (spot.scenario === 'rfi') {
    const raiseFreq = Number(RFI?.[spot.heroPosition]?.[spot.handClass] || 0);
    const foldFreq = Math.max(0, 100 - raiseFreq);
    actionFreqs = { raise: raiseFreq, fold: foldFreq };
    bestAction = raiseFreq >= 50 ? 'Raise 2.5 BB' : 'Fold';
    freqSummary = `Raise 2.5 BB ${raiseFreq}% / Fold ${foldFreq}%`;
  } else if (spot.scenario === 'bb_defense') {
    const entry = BB_DEFENSE?.[spot.opener]?.[spot.handClass] || {};
    const threeBet = Number(entry.threeBet || entry.raise || 0);
    const call = Number(entry.call || 0);
    const fold = Math.max(0, 100 - threeBet - call);
    actionFreqs = { threeBet, call, fold };
    if (threeBet >= call && threeBet >= fold) bestAction = '3-Bet To 11 BB';
    else if (call >= fold) bestAction = 'Call 2.5 BB';
    else bestAction = 'Fold';
    freqSummary = `3-Bet ${threeBet}% / Call ${call}% / Fold ${fold}%`;
  } else {
    const entry = FOUR_BET?.[spot.heroPosition]?.[spot.handClass] || {};
    const fourBet = Number(entry.fourBet || entry.raise || 0);
    const call = Number(entry.call || 0);
    const fold = Math.max(0, 100 - fourBet - call);
    actionFreqs = { fourBet, call, fold };
    if (fourBet >= call && fourBet >= fold) bestAction = '4-Bet To 24 BB';
    else if (call >= fold) bestAction = 'Call 3-Bet';
    else bestAction = 'Fold';
    freqSummary = `4-Bet ${fourBet}% / Call ${call}% / Fold ${fold}%`;
  }

  const rawOptions = spot.scenario === 'rfi'
    ? ['Raise 2.5 BB', 'Fold', 'Limp 1 BB', 'All-In 100 BB']
    : spot.scenario === 'bb_defense'
      ? ['3-Bet To 11 BB', 'Call 2.5 BB', 'Fold', 'All-In 100 BB']
      : ['4-Bet To 24 BB', 'Call 3-Bet', 'Fold', 'Min-Raise'];
  const shift = (index + level) % rawOptions.length;
  const rotated = [...rawOptions.slice(shift), ...rawOptions.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
  const correctIdx = rotated.indexOf(bestAction);

  return {
    question: `${spot.prompt}: You are dealt ${spot.cards.join(' ')} (${spot.handClass}). What is the primary 6-Max 100 BB Preflop Blueprint action?`,
    heroCards: [...spot.cards],
    boardCards: [],
    street: 'preflop',
    heroPosition: spot.heroPosition,
    villainPosition: spot.villainPosition,
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: bestAction,
    explanation: `Canonical 6-Max 100 BB Preflop Blueprint frequencies for ${spot.handClass} in ${spot.heroPosition}: ${freqSummary}. Primary action: ${bestAction}.`,
    exactMetrics: { scenario: spot.scenario, handClass: spot.handClass, frequencies: actionFreqs },
  };
}

// ---------------------------------------------------------------------------
// Tournament Clock Management & M-Ratio Exact Math (mtt-022)
// ---------------------------------------------------------------------------
const CLOCK_EXAMPLES = [
  { stack: 18000, sb: 500, bb: 1000, ante: 1000, nextBb: 1500, label: 'Level 12 -> 13 Transition' },
  { stack: 30000, sb: 1000, bb: 2000, ante: 2000, nextBb: 3000, label: 'Pre-Bubble Blind Jump' },
  { stack: 45000, sb: 1500, bb: 3000, ante: 3000, nextBb: 4000, label: 'In-The-Money Clock Jump' },
  { stack: 12000, sb: 400, bb: 800, ante: 800, nextBb: 1200, label: 'Turbo Short-Stack Orbit Check' },
  { stack: 60000, sb: 2000, bb: 4000, ante: 4000, nextBb: 6000, label: 'Deep-Run Final-2-Tables Jump' },
  { stack: 24000, sb: 800, bb: 1600, ante: 1600, nextBb: 2400, label: 'Direct Money-Bubble Orbit Clock' },
];
const CLOCK_DRILL_SPOTS = Object.freeze([
  ...CLOCK_EXAMPLES,
  ...[5.5, 7.25, 9.5, 11.25, 13.5, 17.25, 21.5, 26.75, 34.5].flatMap((stackBb) =>
    CLOCK_EXAMPLES.map((example) => ({
      ...example,
      stack: Math.round(example.bb * stackBb / 25) * 25,
    }))),
]);

export function exactClockMetrics({ stack, sb, bb, ante, nextBb }) {
  const orbitCost = sb + bb + ante;
  const mRatio = +(stack / orbitCost).toFixed(2);
  const currentBbs = +(stack / bb).toFixed(1);
  const nextBbs = +(stack / nextBb).toFixed(1);
  const bbDrop = +(currentBbs - nextBbs).toFixed(1);
  return { orbitCost, mRatio, currentBbs, nextBbs, bbDrop };
}

export function buildClockManagementDrill(index = 0, level = 1) {
  const spot = CLOCK_DRILL_SPOTS[Math.abs(index) % CLOCK_DRILL_SPOTS.length];
  const m = exactClockMetrics(spot);
  const ansText = `M = ${m.mRatio} orbits (${m.currentBbs} BB now, ${m.nextBbs} BB next level)`;
  const d1 = `M = ${(m.mRatio * 1.4).toFixed(1)} Orbits (${m.currentBbs} BB Dropping To ${(m.nextBbs + 3.5).toFixed(1)} BB Next Level)`;
  const d2 = `M = ${(m.mRatio * 0.65).toFixed(1)} Orbits (${m.currentBbs} BB Dropping To ${Math.max(2, m.nextBbs - 3.5).toFixed(1)} BB Next Level)`;
  const d3 = `M = ${m.currentBbs.toFixed(1)} Orbits (Ante Ignored, Unchanged At ${m.currentBbs} BB)`;
  const raw = [ansText, d1, d2, d3];
  const shift = (index + level) % raw.length;
  const rotated = [...raw.slice(shift), ...raw.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
  const correctIdx = rotated.indexOf(ansText);

  return {
    question: `${spot.label}: You hold ${spot.stack.toLocaleString()} chips at ${spot.sb}/${spot.bb} with a ${spot.ante} big-blind ante. In 4 minutes, blinds rise to ${spot.nextBb / 2}/${spot.nextBb}. What is your current M-ratio, and how many big blinds will your stack have after the increase?`,
    heroCards: ['Ah', 'Qc'],
    boardCards: [],
    street: 'preflop',
    heroPosition: 'CO',
    villainPosition: 'BB',
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: ansText,
    explanation: `One orbit costs ${spot.sb} + ${spot.bb} + ${spot.ante} = ${m.orbitCost.toLocaleString()} chips. Dividing your stack by that cost gives an M-ratio of ${m.mRatio}. At the new big blind of ${spot.nextBb}, the same stack is worth ${m.nextBbs} BB.`,
    exactMetrics: m,
  };
}

// ---------------------------------------------------------------------------
// 3-Way Multi-way Postflop Exact MDF & Pot-Odds Math (cash-016)
// ---------------------------------------------------------------------------
const MULTIWAY_EXAMPLES = [
  { pot: 12, bet: 4, board: ['Kd', '8s', '3c'], heroCards: ['Qs', 'Js'], label: '3-Way 33% Pot Flop C-Bet' },
  { pot: 12, bet: 6, board: ['Ah', '9d', '4s'], heroCards: ['Kc', '9c'], label: '3-Way 50% Pot Flop C-Bet' },
  { pot: 15, bet: 10, board: ['Jc', 'Td', '6h'], heroCards: ['Qc', 'Tc'], label: '3-Way 67% Pot Flop C-Bet' },
  { pot: 10, bet: 10, board: ['Qs', '7s', '2d'], heroCards: ['As', '7h'], label: '3-Way Pot-Sized Flop Bet' },
  { pot: 18, bet: 9, board: ['9h', '8h', '3d', '2c'], heroCards: ['Ah', '9c'], label: '3-Way Half-Pot Turn Barrel' },
  { pot: 20, bet: 15, board: ['Ks', 'Qd', '7c', '4h'], heroCards: ['Kd', 'Ts'], label: '3-Way 75% Pot Turn Bet' },
];
const MULTIWAY_DRILL_SPOTS = Object.freeze([
  ...MULTIWAY_EXAMPLES,
  ...[0.25, 0.3, 0.4, 0.45, 0.55, 0.6, 0.8, 0.9, 1.15].flatMap((betFraction) =>
    MULTIWAY_EXAMPLES.map((example, index) => {
      const pot = index === 1 ? 13 : example.pot;
      return {
        ...example,
        pot,
        label: example.board.length === 3 ? '3-Way Flop Bet' : '3-Way Turn Bet',
        bet: Math.round(2 * pot * betFraction) / 2,
      };
    })),
]);

export function exactThreeWayMdf({ pot, bet }) {
  // Total alpha = bet / (pot + bet); 2 symmetric defenders each fold sqrt(alpha)
  // so total fold prob = (sqrt(alpha))^2 = alpha -> per-player MDF = 1 - sqrt(alpha).
  const alpha = bet / (pot + bet);
  const totalMdfPct = +((1 - alpha) * 100).toFixed(1);
  const perPlayerMdfPct = +((1 - Math.sqrt(alpha)) * 100).toFixed(1);
  const firstCallerEqPct = +((bet / (pot + 2 * bet)) * 100).toFixed(1);
  const secondCallerEqPct = +((bet / (pot + 3 * bet)) * 100).toFixed(1);
  return { totalMdfPct, perPlayerMdfPct, firstCallerEqPct, secondCallerEqPct };
}

export function buildMultiwayPostflopDrill(index = 0, level = 1) {
  const spot = MULTIWAY_DRILL_SPOTS[Math.abs(index) % MULTIWAY_DRILL_SPOTS.length];
  const m = exactThreeWayMdf(spot);
  const ansText = `${m.perPlayerMdfPct}%`;
  const d1 = `${m.totalMdfPct}%`;
  const d2 = `${(m.totalMdfPct / 2).toFixed(1)}%`;
  const d3 = `${Math.min(95, +(m.totalMdfPct + 12).toFixed(1))}%`;
  const raw = [ansText, d1, d2, d3];
  const shift = (index + level) % raw.length;
  const rotated = [...raw.slice(shift), ...raw.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
  const correctIdx = rotated.indexOf(ansText);

  return {
    question: `${spot.label} on ${spot.board.join(' ')}: Villain bets ${spot.bet} BB into a ${spot.pot} BB pot with two defenders left. If they defend independently at the same rate, how often must each defend to make a zero-equity bluff break even?`,
    heroCards: [...spot.heroCards],
    boardCards: [...spot.board],
    street: spot.board.length === 3 ? 'flop' : 'turn',
    heroPosition: 'BB',
    villainPosition: 'CO',
    pot: spot.pot,
    toCall: spot.bet,
    action: `CO bets ${spot.bet} BB`,
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: ansText,
    explanation: `The bluff breaks even when both defenders fold ${(100 - m.totalMdfPct).toFixed(1)}% of the time together. Because the defenders fold independently at the same rate, take the square root of that fraction to get each player's fold rate. Subtract it from 100% to get a ${m.perPlayerMdfPct}% defense rate per player.`,
    exactMetrics: m,
  };
}

// ---------------------------------------------------------------------------
// PLO4 Pot-Limit Max Raise & Wrap-Out Exact Math (cash-005 & mtt-018)
// ---------------------------------------------------------------------------
const PLO4_CASH_EXAMPLES = [
  { type: 'max_raise', potBefore: 14, villainBet: 10, dead: 0, heroCards: ['As', 'Ks', 'Jd', 'Td'], board: ['Qh', '9s', '4c'], label: 'PLO4 Flop Pot-Sized Check-Raise' },
  { type: 'max_raise', potBefore: 24, villainBet: 18, dead: 0, heroCards: ['Ah', 'Kh', 'Qd', 'Jd'], board: ['Ts', '8h', '3h'], label: 'PLO4 Flop Pot-Sized Raise' },
  { type: 'max_raise', potBefore: 6, villainBet: 4, dead: 0, heroCards: ['Ac', 'Ad', 'Kc', 'Kd'], board: ['Js', '7c', '2d'], label: 'PLO4 100 BB Flop Pot Raise' },
  { type: 'wrap_outs', heroCards: ['Jd', 'Tc', '9h', '8s'], board: ['7d', '6c', '2s'] },
  { type: 'wrap_outs', heroCards: ['Ah', 'Kd', 'Qh', 'Ts'], board: ['Jc', '9d', '2h'] },
  { type: 'wrap_outs', heroCards: ['Qd', 'Js', 'Th', '8c'], board: ['9d', '7c', '2s'] },
];

// Each pattern has four distinct hole ranks and three distinct flop ranks.
// Moving the ranks up creates new boards without simply recoloring the cards.
const PLO4_WRAP_PATTERNS = [
  { hole: [3, 5, 6, 8], flop: [0, 4, 7] },
  { hole: [2, 3, 4, 6], flop: [0, 1, 5] },
  { hole: [1, 3, 4, 6], flop: [0, 2, 5] },
  { hole: [1, 3, 4, 7], flop: [0, 2, 5] },
  { hole: [1, 2, 4, 6], flop: [0, 3, 5] },
  { hole: [4, 6, 7, 9], flop: [0, 5, 8] },
  { hole: [2, 3, 4, 7], flop: [0, 1, 5] },
  { hole: [1, 3, 4, 5], flop: [0, 2, 6] },
  { hole: [1, 2, 4, 5], flop: [0, 3, 6] },
];
const PLO4_CASH_SPOTS = Object.freeze([
  ...PLO4_CASH_EXAMPLES,
  ...[0, 1, 2].flatMap((shift) => PLO4_WRAP_PATTERNS.flatMap(({ hole, flop }, index) => {
    const potBefore = [5, 8, 10, 12, 14, 16, 19, 22, 26][index];
    return [
      {
        ...PLO4_CASH_EXAMPLES[(index + shift) % 3],
        label: 'PLO4 Flop Raise',
        potBefore,
        villainBet: Math.round(2 * potBefore * [0.35, 0.6, 0.85][shift]) / 2,
      },
      {
        type: 'wrap_outs',
        heroCards: hole.map((rank, card) => RANKS[rank + shift] + SUITS[(card + index + shift) % 4]),
        board: flop.map((rank, card) => RANKS[rank + shift] + SUITS[(card + index + shift + 1) % 4]),
      },
    ];
  })),
]);

export const DISTINCT_MATH_CURRICULUM_SIZE = Math.min(
  COMBO_DRILL_SPOTS.length,
  CLOCK_DRILL_SPOTS.length,
  LATE_REG_DRILL_SPOTS.length,
  MULTIWAY_DRILL_SPOTS.length,
  PLO4_CASH_SPOTS.length,
);

const PLO4_MTT_SPOTS = Object.freeze([
  { potBefore: 4.5, villainBet: 3.5, dead: 0, stackBb: 28, heroCards: ['As', 'Ad', 'Js', 'Ts'], board: ['Kd', '8s', '3c'], label: 'PLO4 MTT 28 BB 3-Bet Pot Sizing' },
  { potBefore: 9, villainBet: 6, dead: 0, stackBb: 35, heroCards: ['Kh', 'Qh', 'Jc', 'Tc'], board: ['9h', '8d', '2h'], label: 'PLO4 MTT 35 BB Flop Pot Raise' },
  { potBefore: 12, villainBet: 8, dead: 0, stackBb: 30, heroCards: ['Ah', 'Qd', 'Jh', '9d'], board: ['Td', '8s', '4h'], label: 'PLO4 MTT 30 BB Combo-Draw Pot Commit' },
  { potBefore: 16, villainBet: 12, dead: 0, stackBb: 40, heroCards: ['Kc', 'Kd', 'Qc', 'Jd'], board: ['Th', '7c', '2d'], label: 'PLO4 MTT 40 BB Turn Pot Raise' },
]);

export function exactPotLimitMaxRaise({ potBefore, villainBet, dead = 0 }) {
  // Legal Pot-Limit max raise TO = 3 * villainBet + potBefore + dead
  // (call villainBet -> pot becomes potBefore + dead + 2*villainBet, then raise by that pot -> total = 3*villainBet + potBefore + dead).
  const potAfterCall = +(potBefore + dead + 2 * villainBet).toFixed(1);
  const maxRaiseTo = +(3 * villainBet + potBefore + dead).toFixed(1);
  return { potAfterCall, maxRaiseTo };
}

export function exactPlo4WrapOuts(straightRanks, deadCards) {
  const dead = new Set(deadCards);
  let outs = 0;
  for (const r of straightRanks) {
    for (const s of SUITS) {
      if (!dead.has(`${r}${s}`)) outs += 1;
    }
  }
  const unseen = 52 - dead.size;
  const turnHitPct = +((outs / unseen) * 100).toFixed(1);
  return { outs, unseen, turnHitPct };
}

const STRAIGHT_RANKS = [
  ['A', '2', '3', '4', '5'],
  ...RANKS.slice(0, -4).map((_, index) => RANKS.slice(index, index + 5)),
];

function omahaFlopStraightRanks(heroCards, flopCards) {
  const rankPairs = (cards) => cards.flatMap((first, index) =>
    cards.slice(index + 1).map((second) => [first[0], second[0]]));
  const holePairs = rankPairs(heroCards);
  const flopPairs = rankPairs(flopCards);
  return RANKS.filter((turnRank) => holePairs.some((holePair) =>
    flopPairs.some((flopPair) => {
      // A turn straight must use two hole cards, two flop cards, and the turn.
      const ranks = new Set([...holePair, ...flopPair, turnRank]);
      return STRAIGHT_RANKS.some((straight) => straight.every((rank) => ranks.has(rank)));
    })));
}

export function buildPlo4CashMathDrill(index = 0, level = 1) {
  const spot = PLO4_CASH_SPOTS[Math.abs(index) % PLO4_CASH_SPOTS.length];
  if (spot.type === 'wrap_outs') {
    const dead = [...spot.heroCards, ...spot.board];
    const straightRanks = omahaFlopStraightRanks(spot.heroCards, spot.board);
    const w = exactPlo4WrapOuts(straightRanks, dead);
    const ansText = `${w.outs} Straight Outs (${w.turnHitPct}% Next-Card Hit Rate)`;
    const d1 = `${w.outs + 3} Straight Outs (${(((w.outs + 3) / w.unseen) * 100).toFixed(1)}% Next-Card Hit Rate)`;
    const d2 = `${Math.max(4, w.outs - 3)} Straight Outs (${((Math.max(4, w.outs - 3) / w.unseen) * 100).toFixed(1)}% Next-Card Hit Rate)`;
    const d3 = `${Math.max(4, w.outs - 6)} Straight Outs (${((Math.max(4, w.outs - 6) / w.unseen) * 100).toFixed(1)}% Next-Card Hit Rate)`;
    const raw = [ansText, d1, d2, d3];
    const shift = (index + level) % raw.length;
    const rotated = [...raw.slice(shift), ...raw.slice(0, shift)];
    const labels = ['a', 'b', 'c', 'd'];
    const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
    const correctIdx = rotated.indexOf(ansText);
    return {
      question: `PLO4: Holding ${spot.heroCards.join(' ')} on ${spot.board.join(' ')}, how many unseen turn cards give you a straight?`,
      heroCards: [...spot.heroCards],
      boardCards: [...spot.board],
      street: 'flop',
      heroPosition: 'BTN',
      villainPosition: 'BB',
      options,
      correctAnswer: labels[correctIdx],
      correctAnswerText: ansText,
      explanation: `The remaining ${straightRanks.join(', ')} cards complete a straight using exactly two hole cards and three board cards. That's ${w.outs} of ${w.unseen} unseen cards (${w.turnHitPct}% on the turn).`,
      exactMetrics: w,
    };
  }
  const pl = exactPotLimitMaxRaise(spot);
  const ansText = `Raise to ${pl.maxRaiseTo} BB`;
  const d1 = `Raise to ${+(spot.potBefore + 2 * spot.villainBet).toFixed(1)} BB`;
  const d2 = `Raise to ${+(spot.potBefore + spot.villainBet).toFixed(1)} BB`;
  const overPotRaise = pl.maxRaiseTo + spot.villainBet;
  const alternativeRaise = overPotRaise > 100 ? pl.maxRaiseTo - spot.villainBet / 2 : overPotRaise;
  const d3 = `Raise to ${+alternativeRaise.toFixed(1)} BB`;
  const raw = [ansText, d1, d2, d3];
  const shift = (index + level) % raw.length;
  const rotated = [...raw.slice(shift), ...raw.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
  const correctIdx = rotated.indexOf(ansText);
  return {
    question: `${spot.label} (PLO4): Into a ${spot.potBefore} BB pot on ${spot.board.join(' ')}, Villain bets ${spot.villainBet} BB. What is the exact maximum legal Pot-Limit raise size?`,
    heroCards: [...spot.heroCards],
    boardCards: [...spot.board],
    street: 'flop',
    heroPosition: 'BTN',
    villainPosition: 'BB',
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: ansText,
    explanation: `In Pot-Limit Omaha, calling ${spot.villainBet} BB builds a ${pl.potAfterCall} BB pot, so the maximum raise TO is 3 x ${spot.villainBet} + ${spot.potBefore} = ${pl.maxRaiseTo} BB.`,
    exactMetrics: pl,
  };
}

export function buildPlo4MttMathDrill(index = 0, level = 1) {
  const spot = PLO4_MTT_SPOTS[Math.abs(index) % PLO4_MTT_SPOTS.length];
  const pl = exactPotLimitMaxRaise(spot);
  const capped = pl.maxRaiseTo >= spot.stackBb;
  const effectiveMax = capped ? spot.stackBb : pl.maxRaiseTo;
  const sprAfter = capped ? 0 : +((spot.stackBb - pl.maxRaiseTo) / (spot.potBefore + 2 * pl.maxRaiseTo)).toFixed(2);
  const ansText = capped
    ? `All-In ${spot.stackBb} BB (Pot-Limit Max ${pl.maxRaiseTo} BB Exceeds Effective Stack)`
    : `Pot Raise To ${pl.maxRaiseTo} BB (Remaining SPR ${sprAfter})`;
  const d1Raw = +(spot.potBefore + spot.villainBet).toFixed(1);
  const d1Size = d1Raw >= spot.stackBb ? +(spot.stackBb - 6).toFixed(1) : d1Raw;
  const d2Raw = +(2 * spot.villainBet + spot.potBefore).toFixed(1);
  const d2Capped = d2Raw >= spot.stackBb;
  const d2Size = d2Capped ? +(spot.stackBb - 4).toFixed(1) : d2Raw;
  const d3Raw = +(effectiveMax * 0.65).toFixed(1);
  const d3Size = d3Raw >= spot.stackBb ? +(spot.stackBb - 8).toFixed(1) : d3Raw;
  const d1 = `Raise To ${d1Size} BB (Prior Pot + Bet Only)`;
  const d2 = d2Capped
    ? `Raise To ${d2Size} BB (Leave 4 BB Behind)`
    : `Raise To ${d2Size} BB (2x Bet + Prior Pot)`;
  const d3 = `Raise To ${d3Size} BB (65% Of Legal Max)`;
  const raw = [ansText, d1, d2, d3];
  const shift = (index + level) % raw.length;
  const rotated = [...raw.slice(shift), ...raw.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
  const correctIdx = rotated.indexOf(ansText);

  return {
    question: `${spot.label} (PLO4 MTT, ${spot.stackBb} BB Effective): Pot is ${spot.potBefore} BB on ${spot.board.join(' ')} and Villain bets ${spot.villainBet} BB. What is the exact legal Pot-Limit maximum raise and resulting stack commitment?`,
    heroCards: [...spot.heroCards],
    boardCards: [...spot.board],
    street: 'flop',
    heroPosition: 'BTN',
    villainPosition: 'BB',
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: ansText,
    explanation: `Legal Pot-Limit max raise TO is 3 x ${spot.villainBet} + ${spot.potBefore} = ${pl.maxRaiseTo} BB against a ${spot.stackBb} BB effective stack${capped ? ', putting Hero all-in cleanly.' : `, leaving an exact SPR of ${sprAfter}.`}`,
    exactMetrics: { ...pl, stackBb: spot.stackBb, capped, sprAfter },
  };
}

// The same authored problem supplies the generator, cache admission and the
// signed-in release check. Older snapshots remain independently recoverable.
const FINITE_MATH_DRILLS = Object.freeze({
  'adv-013': buildComboCountingDrill,
  'cash-005': buildPlo4CashMathDrill,
  'cash-016': buildMultiwayPostflopDrill,
  'mtt-022': buildClockManagementDrill,
  'mtt-023': buildLateRegIcmDrill,
});

export function buildFiniteMathDrill(gameId, slot, level) {
  return FINITE_MATH_DRILLS[gameId]?.(slot, level) || null;
}
