/**
 * PURE DETERMINISTIC WAVE 7+8 TRAINING LOGIC (ZERO DB/NEXT IMPORTS)
 * -----------------------------------------------------------------------------
 * Shared pure functions imported by API routes and Node unit tests:
 *   - buildGroundedMatrixAnswer: Matrix-grounded "Ask Jarvis" deterministic Q&A
 *   - computeLeakIndexFromAnswers: Real bb/100 EV-loss handicap & 14-day study plan
 *   - computeEloUpdate: Standard Elo K=32 ranked GTO Blitz rating transition
 */

const HAND_CLASS_RE = /\b([2-9TJQKA]{2}[so]?)\b/g;

export const JARVIS_EDUCATIONAL_LEVELS = Object.freeze(['beginner', 'intermediate', 'advanced']);

export const JARVIS_PROHIBITED_CLAIM_PATTERNS = Object.freeze([
  /\bguaranteed\s+(?:profit|profits|profitable|to\s+win|win|roi|money|returns?)\b/i,
  /\brisk[- ]free\s+(?:profit|play|strategy|money|win)\b/i,
  /\b100%\s+(?:profitable|guaranteed|win\s+rate)\b/i,
  /\b(?:cannot|can't)\s+lose\b/i,
  /\balways\s+wins?\s+in\s+(?:real\s+games|poker|the\s+long\s+run)\b/i,
]);

const INCOMPLETE_INFO_QUERY_RE = /\b(tell|tells|live\s+read|exploit|population|icm|bubble|payout|multiway|3[- ]?way|4[- ]?way|rake|future|turn\s+card|river\s+card|runout|unmodeled|different\s+size|overbet\s+200%|real\s+money|guaranteed|always\s+win)\b/i;

/**
 * T08.11 / T08.08: Verify that an educational Jarvis explanation never makes
 * guaranteed-profit, risk-free, or outcome-certainty claims.
 */
export function validateJarvisExplanationText(text) {
  const value = String(text || '');
  const violations = [];
  for (const pattern of JARVIS_PROHIBITED_CLAIM_PATTERNS) {
    const match = value.match(pattern);
    if (match) violations.push(match[0]);
  }
  return {
    valid: violations.length === 0,
    violations,
  };
}

function normalizeCardList(cards) {
  if (!Array.isArray(cards)) return [];
  return cards.map((c) => String(c || '').trim()).filter(Boolean).sort();
}

/**
 * T08.09 / T08.10: Ensure follow-up questions preserve the immutable hand
 * context and cannot silently alter artifactId, board, holding, or position.
 */
export function validateFollowUpHandContext(actualContext, expectedContext) {
  if (!expectedContext || typeof expectedContext !== 'object') {
    return { valid: true, mismatches: [] };
  }
  const mismatches = [];
  if (expectedContext.artifactId && String(expectedContext.artifactId) !== String(actualContext?.artifactId || '')) {
    mismatches.push('artifactId');
  }
  if (expectedContext.heroPosition && String(expectedContext.heroPosition).toUpperCase() !== String(actualContext?.heroPosition || '').toUpperCase()) {
    mismatches.push('heroPosition');
  }
  if (Array.isArray(expectedContext.board) && expectedContext.board.length > 0) {
    const expBoard = normalizeCardList(expectedContext.board).join(',');
    const actBoard = normalizeCardList(actualContext?.board).join(',');
    if (expBoard !== actBoard) mismatches.push('board');
  }
  if (Array.isArray(expectedContext.holding) && expectedContext.holding.length > 0) {
    const expHolding = normalizeCardList(expectedContext.holding).join(',');
    const actHolding = normalizeCardList(actualContext?.holding).join(',');
    if (expHolding !== actHolding) mismatches.push('holding');
  }
  return {
    valid: mismatches.length === 0,
    mismatches,
  };
}

export const DIAGNOSTIC_PILLARS = Object.freeze([
  { id: 'cbet', label: 'Flop C-Bet & Textures', gameId: 'cash-002', recommendedRoute: '/hub/training/arena/cash-002' },
  { id: 'threebet', label: '3-Bet & 4-Bet Pots', gameId: 'cash-007', recommendedRoute: '/hub/training/arena/cash-007' },
  { id: 'barrels', label: 'Turn Barrels & River Value', gameId: 'cash-004', recommendedRoute: '/hub/training/arena/cash-004' },
  { id: 'mtt_icm', label: 'MTT Squeeze & ICM', gameId: 'mtt-010', recommendedRoute: '/hub/training/arena/mtt-010' },
  { id: 'pushfold', label: 'Nash Push/Fold & PKO', gameId: 'mtt-005', recommendedRoute: '/hub/training/arena/mtt-005' },
]);

export function buildGroundedMatrixAnswer(analysis, questionText, requestedClass = null, options = {}) {
  const q = String(questionText || '').trim();
  const qLower = q.toLowerCase();
  const rawLevel = String(options?.educationalLevel || 'intermediate').trim().toLowerCase();
  const educationalLevel = JARVIS_EDUCATIONAL_LEVELS.includes(rawLevel) ? rawLevel : 'intermediate';
  const { matrix } = analysis;
  const rawMentioned = [...q.matchAll(HAND_CLASS_RE)].map((m) => m[1]);
  const mentionedClasses = rawMentioned.filter((cls) => matrix.grid[cls]);
  const unmodeledRequestedClass = requestedClass && !matrix.grid[requestedClass]
    ? requestedClass
    : (rawMentioned.find((cls) => !matrix.grid[cls]) || null);
  const focusClass = (requestedClass && matrix.grid[requestedClass])
    ? requestedClass
    : (mentionedClasses[0] || analysis.handClass || null);
  const classCell = focusClass ? matrix.grid[focusClass] : null;
  const actionLabelById = Object.fromEntries(matrix.actions.map((a) => [a.id, a.label]));

  const lines = [];
  let uncertaintyDisclosed = false;

  if (unmodeledRequestedClass) {
    uncertaintyDisclosed = true;
    lines.push(
      `Incomplete node coverage: ${unmodeledRequestedClass} has no reached weight in this solved node, so no solver frequency or EV is available for it.`
    );
  }

  if (classCell) {
    const sortedFreqs = Object.entries(classCell.frequencies)
      .filter(([, pct]) => pct > 0)
      .sort((a, b) => b[1] - a[1]);
    const freqParts = sortedFreqs
      .map(([id, pct]) => `${actionLabelById[id] || id}: ${pct}%`)
      .join(', ');
    if (educationalLevel === 'beginner' && sortedFreqs[0]) {
      const [domId, domPct] = sortedFreqs[0];
      lines.push(
        `Core play for ${focusClass}: primary solver action is ${actionLabelById[domId] || domId} (${domPct}%), full mix ${freqParts} (avg EV ${classCell.evBb >= 0 ? '+' : ''}${classCell.evBb} BB across ${classCell.combos} combos).`
      );
    } else {
      lines.push(`${focusClass} (${classCell.combos} combos, avg EV ${classCell.evBb >= 0 ? '+' : ''}${classCell.evBb} BB): ${freqParts}.`);
    }
  }

  if (classCell && Array.isArray(classCell.suitCombos) && classCell.suitCombos.length > 1
    && (/suit|flush|blocker|why|spade|heart|diamond|club|mix|check|bet|call|fold|compare/.test(qLower) || !q)) {
    const domId = classCell.dominantAction;
    const sorted = [...classCell.suitCombos].sort((a, b) => (b.frequencies[domId] || 0) - (a.frequencies[domId] || 0));
    const hi = sorted[0];
    const lo = sorted[sorted.length - 1];
    const spread = Math.round((hi.frequencies[domId] || 0) - (lo.frequencies[domId] || 0));
    if (spread >= 8) {
      lines.push(
        `Suit sensitivity on ${matrix.board.join(' ')}: ${hi.cards.join(' ')} plays ${actionLabelById[domId] || domId} ${hi.frequencies[domId]}% (EV ${hi.evBb} BB) vs ${lo.cards.join(' ')} at ${lo.frequencies[domId]}% (EV ${lo.evBb} BB) - a ${spread}% suit-blocker shift.`
      );
    } else {
      lines.push(`All ${classCell.suitCombos.length} suit combos of ${focusClass} play within ${spread}% of each other on ${matrix.board.join(' ')}.`);
    }
  }

  if (mentionedClasses.length >= 2 && matrix.grid[mentionedClasses[1]] && classCell) {
    const c2 = mentionedClasses[1];
    const cell2 = matrix.grid[c2];
    const top1 = Object.entries(classCell.frequencies || {}).sort((a, b) => b[1] - a[1])[0];
    const top2 = Object.entries(cell2?.frequencies || {}).sort((a, b) => b[1] - a[1])[0];
    if (top1 && top2) {
      lines.push(
        `Comparison with ${c2}: primary line is ${actionLabelById[top2[0]] || top2[0]} ${top2[1]}% (EV ${cell2.evBb >= 0 ? '+' : ''}${cell2.evBb} BB vs ${focusClass} ${classCell.evBb >= 0 ? '+' : ''}${classCell.evBb} BB).`
      );
    }
  }

  if (analysis.rangeAdvantage && (/range|nut|advantage|size|sizing|overbet|check|why|board/.test(qLower) || lines.length < 2)) {
    const ra = analysis.rangeAdvantage;
    const nutText = ra.heroNutSharePct !== null && ra.villainNutSharePct !== null
      ? ` Nut share (>=80% equity): Hero ${ra.heroNutSharePct}% vs Villain ${ra.villainNutSharePct}% (gap ${ra.nutAdvantageGapPct >= 0 ? '+' : ''}${ra.nutAdvantageGapPct}%).`
      : '';
    lines.push(
      `Range equity on ${matrix.board.join(' ')}: ${analysis.heroPosition} ${ra.heroRangeEquityPct}% vs ${analysis.villainPosition} ${ra.villainRangeEquityPct}%.${nutText}`
    );
  }

  if (analysis.potOddsPct != null && (/call|fold|mdf|bluff|odds|defend|catch/.test(qLower) || lines.length < 2)) {
    lines.push(
      `Facing ${matrix.toCallBb} BB into ${matrix.potBb} BB requires ${analysis.potOddsPct}% raw equity; range-wide Minimum Defense Frequency (MDF) is ${analysis.mdfPct}%.`
    );
  }

  if (analysis.topValueBlockedPct != null && Array.isArray(analysis.holding) && analysis.holding.length > 0 && (/block|remov|bluff|value|why/.test(qLower) || lines.length < 3)) {
    lines.push(
      `Card removal: ${analysis.holding.join(' ')} blocks ${analysis.topValueBlockedPct}% of Villain's top-20% value combos (vs ${analysis.totalBlockedPct}% of total range).`
    );
  }

  if (INCOMPLETE_INFO_QUERY_RE.test(qLower)) {
    uncertaintyDisclosed = true;
    lines.push(
      'Model boundary: this single-node equilibrium snapshot does not model live opponent tells, unmodeled bet sizes, or unobserved future runouts, and no strategy guarantees profit under poker variance.'
    );
  }

  if (lines.length === 0) {
    for (const b of (analysis.bullets || []).slice(0, 3)) {
      lines.push(`${b.label}: ${b.detail}`);
    }
  }

  const answer = lines.join(' ');
  const claimCheck = validateJarvisExplanationText(answer);
  if (!claimCheck.valid) {
    throw new Error(`Prohibited Jarvis claim detected: ${claimCheck.violations.join(', ')}`);
  }

  return {
    answer,
    lines,
    focusClass,
    educationalLevel,
    uncertaintyDisclosed,
    immutableContext: {
      board: Array.isArray(matrix?.board) ? [...matrix.board] : [],
      holding: Array.isArray(analysis?.holding) ? [...analysis.holding] : [],
      heroPosition: analysis?.heroPosition || null,
      villainPosition: analysis?.villainPosition || null,
    },
    groundedAuthority: 'SOLVER_EXACT_MATRIX_PACKET',
    suitCombos: classCell?.suitCombos || null,
  };
}

function isIcmTaggedAnswer(row, gid, st) {
  if (st === 'icm') return true;
  if (/^mtt-|icm|pko|push[-_]?fold|short[-_]?stack|bubble/i.test(gid)) return true;
  const meta = `${row?.spot_type || ''} ${row?.game_type || ''} ${row?.category || ''}`;
  return /\b(?:icm|mtt|pko|bubble)\b/i.test(meta);
}

export function computeLeakIndexFromAnswers(rows) {
  const byPosition = {};
  const byStreet = {};
  const byGame = {};
  const icmStats = { hands: 0, correct: 0, measuredEvHands: 0, totalEvLossBb: 0 };
  let totalHands = 0;
  let totalCorrect = 0;
  let measuredEvHands = 0;
  let totalEvLossBb = 0;

  for (const r of rows || []) {
    totalHands += 1;
    if (r.is_correct) totalCorrect += 1;
    const ev = Number(r.ev_loss);
    const measuredAllowed = r.ev_loss_measured === true && r.solver_verified === true && r.ev_loss != null && r.ev_loss !== '';
    const hasEv = measuredAllowed && Number.isFinite(ev) && ev >= 0;
    if (hasEv) {
      measuredEvHands += 1;
      totalEvLossBb += ev;
    }

    const pos = String(r.hero_position || 'UNKNOWN').toUpperCase();
    const st = String(r.street || 'unknown').toLowerCase();
    const gid = String(r.game_id || 'unknown');

    const bump = (map, key) => {
      if (!map[key]) map[key] = { hands: 0, correct: 0, measuredEvHands: 0, totalEvLossBb: 0 };
      map[key].hands += 1;
      if (r.is_correct) map[key].correct += 1;
      if (hasEv) {
        map[key].measuredEvHands += 1;
        map[key].totalEvLossBb += ev;
      }
    };
    bump(byPosition, pos);
    bump(byStreet, st);
    bump(byGame, gid);

    if (isIcmTaggedAnswer(r, gid, st)) {
      icmStats.hands += 1;
      if (r.is_correct) icmStats.correct += 1;
      if (hasEv) {
        icmStats.measuredEvHands += 1;
        icmStats.totalEvLossBb += ev;
      }
    }
  }

  const finalizeMap = (map) => Object.entries(map)
    .map(([key, v]) => ({
      key,
      hands: v.hands,
      accuracyPct: v.hands > 0 ? +((v.correct / v.hands) * 100).toFixed(1) : null,
      evLossBbPer100: v.measuredEvHands > 0 ? +((v.totalEvLossBb / v.measuredEvHands) * 100).toFixed(2) : null,
      measuredEvHands: v.measuredEvHands,
    }))
    .sort((a, b) => (b.evLossBbPer100 ?? -1) - (a.evLossBbPer100 ?? -1));

  const overallBbPer100 = measuredEvHands > 0 ? +((totalEvLossBb / measuredEvHands) * 100).toFixed(2) : null;
  const accuracyPct = totalHands > 0 ? +((totalCorrect / totalHands) * 100).toFixed(1) : null;

  const icmPillar = {
    key: 'icm',
    hands: icmStats.hands,
    accuracyPct: icmStats.hands > 0 ? +((icmStats.correct / icmStats.hands) * 100).toFixed(1) : null,
    evLossBbPer100: icmStats.measuredEvHands > 0 ? +((icmStats.totalEvLossBb / icmStats.measuredEvHands) * 100).toFixed(2) : null,
    measuredEvHands: icmStats.measuredEvHands,
  };

  const finalizedStreets = finalizeMap(byStreet);
  if (icmStats.hands > 0 && !finalizedStreets.some((row) => row.key === 'icm')) {
    finalizedStreets.push(icmPillar);
  }

  const streetLookup = new Map(finalizedStreets.map((row) => [row.key, row]));
  const emptyPillar = (key) => ({
    key,
    hands: 0,
    accuracyPct: null,
    evLossBbPer100: null,
    measuredEvHands: 0,
  });
  const byPillar = {
    preflop: streetLookup.get('preflop') || emptyPillar('preflop'),
    flop: streetLookup.get('flop') || emptyPillar('flop'),
    turn: streetLookup.get('turn') || emptyPillar('turn'),
    river: streetLookup.get('river') || emptyPillar('river'),
    icm: icmPillar,
  };

  const weakGames = finalizeMap(byGame)
    .filter((g) => g.hands >= 2 && g.key && g.key !== 'unknown')
    .sort((a, b) => (a.accuracyPct ?? 100) - (b.accuracyPct ?? 100))
    .slice(0, 5);

  const studyPlan = weakGames.length > 0
    ? weakGames.map((g, idx) => ({
      dayRange: `Days ${idx * 3 + 1}-${Math.min(14, (idx + 1) * 3)}`,
      gameId: g.key,
      focus: `Repair ${g.key} (${g.accuracyPct}% Accuracy${g.evLossBbPer100 !== null ? `, -${g.evLossBbPer100} bb/100` : ''})`,
      href: `/hub/training/arena/${g.key}`,
    }))
    : DIAGNOSTIC_PILLARS.map((p, idx) => ({
      dayRange: `Days ${idx * 3 + 1}-${Math.min(14, (idx + 1) * 3)}`,
      gameId: p.gameId,
      focus: p.label,
      href: p.recommendedRoute,
    }));

  return {
    totalHands,
    accuracyPct,
    measuredEvHands,
    evLossBbPer100: overallBbPer100,
    byPosition: finalizeMap(byPosition),
    byStreet: finalizedStreets,
    byPillar,
    icmPillar,
    studyPlan,
  };
}

export function computeEloUpdate(ratingA, ratingB, scoreA, kFactor = 32) {
  const expectedA = 1 / (1 + Math.pow(10, (ratingB - ratingA) / 400));
  const expectedB = 1 - expectedA;
  const scoreB = 1 - scoreA;
  const nextA = Math.max(100, Math.min(3500, Math.round(ratingA + kFactor * (scoreA - expectedA))));
  const nextB = Math.max(100, Math.min(3500, Math.round(ratingB + kFactor * (scoreB - expectedB))));
  return {
    nextA,
    nextB,
    deltaA: nextA - ratingA,
    deltaB: nextB - ratingB,
  };
}

/**
 * Real-Time Assistance (RTA) protection guardrail for custom solver lookup
 * endpoints. Blocks solver-matrix lookups while the authenticated account is
 * actively seated (not left, not sitting out) at a live Club Arena table.
 */
export function evaluateActiveTableRtaGate(seatRows = []) {
  const activeSeats = (Array.isArray(seatRows) ? seatRows : []).filter((row) => {
    if (!row || typeof row !== 'object') return false;
    if (row.left_at !== null && row.left_at !== undefined) return false;
    if (row.is_sitting_out === true) return false;
    const status = String(row.status || '').trim().toLowerCase();
    if (status === 'left' || status === 'eliminated' || status === 'sitting_out') return false;
    return Boolean(row.table_id || row.id);
  });

  if (activeSeats.length === 0) {
    return { blocked: false, reason: null, activeTableCount: 0 };
  }

  return {
    blocked: true,
    reason: 'ACTIVE_LIVE_TABLE_SEAT',
    activeTableCount: activeSeats.length,
    disclosure: 'Custom solver matrix lookups are paused while your account is actively seated at a live Club Arena table to preserve fair play.',
  };
}
