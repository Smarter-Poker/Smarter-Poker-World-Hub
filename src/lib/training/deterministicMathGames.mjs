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

const COMBO_DRILL_SPOTS = Object.freeze([
  { heroCards: ['Kh', 'Qh'], boardCards: ['As', 'Kd', '7c'], range: ['AA', 'KK', 'AKs', 'AKo'], street: 'flop', heroPosition: 'BTN', villainPosition: 'BB' },
  { heroCards: ['As', 'Jd'], boardCards: ['Ac', 'Kc', '8s', '2d'], range: ['AA', 'KK', '88', 'AKs'], street: 'turn', heroPosition: 'CO', villainPosition: 'BB' },
  { heroCards: ['Qh', 'Jh'], boardCards: ['Ks', 'Qd', '9s', '5c', '2h'], range: ['KK', 'QQ', '99', 'JTs'], street: 'river', heroPosition: 'BTN', villainPosition: 'SB' },
  { heroCards: ['Ts', '9s'], boardCards: ['Jc', 'Td', '4s'], range: ['JJ', 'TT', '44', 'JTs', 'JTo'], street: 'flop', heroPosition: 'BB', villainPosition: 'BTN' },
  { heroCards: ['Ad', 'Qd'], boardCards: ['Kd', 'Td', '6c', '3h'], range: ['KK', 'TT', '66', 'AQo', 'KQs'], street: 'turn', heroPosition: 'BTN', villainPosition: 'CO' },
  { heroCards: ['8h', '8d'], boardCards: ['As', '8c', '7d', '6s', '2c'], range: ['AA', '77', '66', 'T9s', '54s'], street: 'river', heroPosition: 'BB', villainPosition: 'BTN' },
  { heroCards: ['Ks', 'Js'], boardCards: ['Qc', 'Jh', '5s'], range: ['QQ', 'JJ', '55', 'KQs', 'QJs'], street: 'flop', heroPosition: 'HJ', villainPosition: 'BB' },
  { heroCards: ['Ah', '5h'], boardCards: ['9h', '6h', '2d', 'Kc'], range: ['KK', '99', '66', 'A9s', 'K9s'], street: 'turn', heroPosition: 'BTN', villainPosition: 'BB' },
]);

const LATE_REG_DRILL_SPOTS = Object.freeze([
  { heroStack: 10000, opponentCount: 9, opponentStack: 25000, payouts: [500, 300, 200], label: '10-Left Bubble Late Reg' },
  { heroStack: 10000, opponentCount: 11, opponentStack: 22000, payouts: [600, 360, 240, 150], label: '12-Left Shallow Late Reg' },
  { heroStack: 15000, opponentCount: 8, opponentStack: 30000, payouts: [450, 275, 175], label: '9-Left Final-Table Bubble Late Reg' },
  { heroStack: 12000, opponentCount: 14, opponentStack: 28000, payouts: [700, 420, 280, 180, 120], label: '15-Left Mid-Stage Late Reg' },
  { heroStack: 8000, opponentCount: 7, opponentStack: 20000, payouts: [400, 250, 150], label: '8-Left Turbo Late Reg' },
  { heroStack: 10000, opponentCount: 19, opponentStack: 30000, payouts: [800, 500, 320, 220, 160], label: '20-Left Max-Late-Reg Entry' },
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

  const ansPct = Math.round(eq.icmEdgePct);
  const ansText = `+${eq.icmEdgePct.toFixed(1)}% ICM Edge ($${eq.heroEquity.toFixed(2)} ICM Vs $${eq.chipEv.toFixed(2)} Chip EV)`;
  const d1 = `+${(eq.icmEdgePct + 4.5).toFixed(1)}% ICM Edge ($${(eq.heroEquity * 1.045).toFixed(2)} ICM Vs $${eq.chipEv.toFixed(2)} Chip EV)`;
  const d2 = `0.0% ICM Edge ($${eq.chipEv.toFixed(2)} ICM Equals $${eq.chipEv.toFixed(2)} Chip EV)`;
  const d3 = `-${Math.max(1.5, Math.abs(ansPct) * 0.4).toFixed(1)}% Negative ICM Edge ($${(eq.chipEv * 0.96).toFixed(2)} ICM Vs $${eq.chipEv.toFixed(2)} Chip EV)`;
  const raw = [ansText, d1, d2, d3];
  const shift = (index + level) % raw.length;
  const rotated = [...raw.slice(shift), ...raw.slice(0, shift)];
  const labels = ['a', 'b', 'c', 'd'];
  const options = rotated.map((text, i) => ({ id: labels[i], text, label: text }));
  const correctIdx = rotated.indexOf(ansText);

  return {
    question: `${spot.label}: You late-register with ${spot.heroStack.toLocaleString()} chips against ${spot.opponentCount} remaining opponents averaging ${spot.opponentStack.toLocaleString()} chips (payouts $${spot.payouts.join(' / $')}). What is your exact Malmuth-Harville ICM registration premium over chip EV?`,
    heroCards: ['As', 'Ks'],
    boardCards: [],
    street: 'preflop',
    heroPosition: 'BTN',
    villainPosition: 'BB',
    options,
    correctAnswer: labels[correctIdx],
    correctAnswerText: ansText,
    explanation: `Malmuth-Harville ICM gives $${eq.heroEquity.toFixed(2)} prize equity (${eq.itmProbPct}% ITM probability) versus $${eq.chipEv.toFixed(2)} linear chip EV, producing an exact +${eq.icmEdgePct.toFixed(1)}% immediate late-registration ICM premium.`,
    exactMetrics: eq,
  };
}
