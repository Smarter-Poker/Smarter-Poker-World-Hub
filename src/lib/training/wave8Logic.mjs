/**
 * PURE DETERMINISTIC WAVE 7+8 TRAINING LOGIC (ZERO DB/NEXT IMPORTS)
 * -----------------------------------------------------------------------------
 * Shared pure functions imported by API routes and Node unit tests:
 *   - buildGroundedMatrixAnswer: Matrix-grounded "Ask Jarvis" deterministic Q&A
 *   - computeLeakIndexFromAnswers: Real bb/100 EV-loss handicap & 14-day study plan
 *   - computeEloUpdate: Standard Elo K=32 ranked GTO Blitz rating transition
 */

const HAND_CLASS_RE = /\b([2-9TJQKA]{2}[so]?)\b/g;

export const DIAGNOSTIC_PILLARS = Object.freeze([
  { id: 'cbet', label: 'Flop C-Bet & Textures', gameId: 'cash-002', recommendedRoute: '/hub/training/arena/cash-002' },
  { id: 'threebet', label: '3-Bet & 4-Bet Pots', gameId: 'cash-007', recommendedRoute: '/hub/training/arena/cash-007' },
  { id: 'barrels', label: 'Turn Barrels & River Value', gameId: 'cash-004', recommendedRoute: '/hub/training/arena/cash-004' },
  { id: 'mtt_icm', label: 'MTT Squeeze & ICM', gameId: 'mtt-010', recommendedRoute: '/hub/training/arena/mtt-010' },
  { id: 'pushfold', label: 'Nash Push/Fold & PKO', gameId: 'mtt-005', recommendedRoute: '/hub/training/arena/mtt-005' },
]);

export function buildGroundedMatrixAnswer(analysis, questionText, requestedClass = null) {
  const q = String(questionText || '').trim();
  const qLower = q.toLowerCase();
  const { matrix } = analysis;
  const mentionedClasses = [...q.matchAll(HAND_CLASS_RE)]
    .map((m) => m[1])
    .filter((cls) => matrix.grid[cls]);
  const focusClass = (requestedClass && matrix.grid[requestedClass])
    ? requestedClass
    : (mentionedClasses[0] || analysis.handClass || null);
  const classCell = focusClass ? matrix.grid[focusClass] : null;
  const actionLabelById = Object.fromEntries(matrix.actions.map((a) => [a.id, a.label]));

  const lines = [];

  if (classCell) {
    const freqParts = Object.entries(classCell.frequencies)
      .filter(([, pct]) => pct > 0)
      .sort((a, b) => b[1] - a[1])
      .map(([id, pct]) => `${actionLabelById[id] || id}: ${pct}%`)
      .join(', ');
    lines.push(`${focusClass} (${classCell.combos} combos, avg EV ${classCell.evBb >= 0 ? '+' : ''}${classCell.evBb} BB): ${freqParts}.`);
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

  if (lines.length === 0) {
    for (const b of (analysis.bullets || []).slice(0, 3)) {
      lines.push(`${b.label}: ${b.detail}`);
    }
  }

  return {
    answer: lines.join(' '),
    lines,
    focusClass,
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
