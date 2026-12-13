/**
 * LIGHTWEIGHT ADAPTIVE STUDY CURRICULUM BUILDER
 * -----------------------------------------------------------------------------
 * Zero-bloat extraction of `buildAdaptiveStudyCurriculum` with exact parity to
 * `wave13Engines.mjs`, without pulling the 2,600-line engine bundle into hub
 * and daily-plan client chunks.
 */

import { TRAINING_LIBRARY } from '../../data/TRAINING_LIBRARY.js';

const DEFAULT_CANONICAL_IDS = new Set(TRAINING_LIBRARY.map((g) => g.id));

function sanitizeText(text) {
  return String(text ?? '')
    .replace(/[\u2014\u2013]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function clamp(val, min, max) {
  const n = Number(val);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function roundTo(val, decimals = 2) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function resolveDifficulty(accuracyPct) {
  const acc = Number(accuracyPct);
  if (!Number.isFinite(acc)) return 'grouped';
  if (acc < 65) return 'simple';
  if (acc <= 82) return 'grouped';
  return 'exact';
}

function handsPerMinute(diff) {
  if (diff === 'simple') return 2.0;
  if (diff === 'exact') return 1.2;
  return 1.5;
}

function toTitleLabel(str) {
  return sanitizeText(str)
    .split(/\s+/)
    .map((w) => {
      if (!w) return '';
      if (/^(GTO|BB|SB|BTN|CO|HJ|MP|UTG|ICM|EV|SM-2|3-Bet|4-Bet|C-Bet)$/i.test(w)) {
        return w.toUpperCase().replace('3-BET', '3-Bet').replace('4-BET', '4-Bet').replace('C-BET', 'C-Bet');
      }
      return `${w[0].toUpperCase()}${w.slice(1)}`;
    })
    .join(' ');
}

export function buildAdaptiveStudyCurriculum({
  leaks = [],
  sm2Queue = [],
  recentSessions = [],
  clubArenaLeaks = [],
  targetMinutes = 15,
  library = null,
} = {}) {
  const canonicalIds = Array.isArray(library) && library.length > 0
    ? new Set(library.map((g) => g?.id).filter(Boolean))
    : DEFAULT_CANONICAL_IDS;

  const budgetMin = Math.round(clamp(targetMinutes, 5, 120));
  const safeLeaks = Array.isArray(leaks) ? leaks : [];
  const safeSm2 = Array.isArray(sm2Queue) ? sm2Queue : [];
  const safeSessions = Array.isArray(recentSessions) ? recentSessions : [];
  const safeClubLeaks = Array.isArray(clubArenaLeaks) ? clubArenaLeaks : [];

  const sessionAccByGame = {};
  const allAccs = [];
  for (const s of safeSessions) {
    if (!s || typeof s !== 'object') continue;
    const acc = Number(s.accuracyPct ?? s.accuracy);
    if (Number.isFinite(acc)) {
      allAccs.push(clamp(acc, 0, 100));
      if (s.gameId) sessionAccByGame[String(s.gameId)] = clamp(acc, 0, 100);
    }
  }
  const avgRecentAcc = allAccs.length > 0
    ? allAccs.reduce((sum, a) => sum + a, 0) / allAccs.length
    : 72;

  const resolveGameId = (rawId, context = {}, fallback = 'cash-002') => {
    const candidate = String(rawId || '').trim();
    if (candidate && canonicalIds.has(candidate)) return candidate;
    const street = String(context.street || '').toLowerCase();
    const label = String(context.title || context.category || context.label || '').toLowerCase();
    if (/mtt|icm|tournament|push|shove|bubble|squeeze/.test(label)) {
      if (/squeeze/.test(label)) return 'mtt-010';
      if (/icm|bubble|final/.test(label)) return 'mtt-002';
      return 'mtt-001';
    }
    if (street === 'river' || /river|bluff.?catch/.test(label)) return 'cash-012';
    if (street === 'turn' || /turn|barrel|defense/.test(label)) return 'cash-003';
    if (street === 'preflop' || /preflop|3-?bet/.test(label)) return 'cash-007';
    if (/mix/.test(label)) return 'cash-021';
    return canonicalIds.has(fallback) ? fallback : 'cash-002';
  };

  const candidates = [];

  for (let i = 0; i < safeClubLeaks.length; i += 1) {
    const item = safeClubLeaks[i];
    if (!item || typeof item !== 'object') continue;
    const gameId = resolveGameId(item.gameId || item.recommendedGameId, item, 'cash-003');
    const acc = Number.isFinite(Number(item.accuracyPct)) ? Number(item.accuracyPct) : (sessionAccByGame[gameId] ?? 58);
    const evLoss = Number(item.evLossBb ?? item.avgEvLossBb ?? 0.45);
    candidates.push({
      id: `club-leak-${i + 1}`,
      title: toTitleLabel(item.title || item.label || `${item.street || 'Postflop'} Club Arena Leak Drill`),
      gameId,
      accuracyPct: acc,
      priorityScore: 100 + Math.min(40, Math.max(0, evLoss) * 30),
      priorityReason: sanitizeText(`Club Arena Leak: ${roundTo(Math.max(0, evLoss), 2)} BB Avg EV Loss`),
      source: 'club_arena',
    });
  }

  const dueSm2 = safeSm2.filter((c) => c && c.isDue !== false);
  const sm2ByGame = {};
  for (const card of dueSm2) {
    const gid = resolveGameId(card.gameId, card, 'cash-003');
    if (!sm2ByGame[gid]) sm2ByGame[gid] = { count: 0, maxEvLoss: 0, street: card.street || '' };
    sm2ByGame[gid].count += 1;
    sm2ByGame[gid].maxEvLoss = Math.max(sm2ByGame[gid].maxEvLoss, Number(card.maxEvLossBb || 0));
  }
  let sm2Idx = 0;
  for (const [gameId, group] of Object.entries(sm2ByGame)) {
    sm2Idx += 1;
    const cardWord = group.count === 1 ? 'Card' : 'Cards';
    candidates.push({
      id: `sm2-review-${sm2Idx}`,
      title: toTitleLabel(`SM-2 Due Review: ${group.street ? `${group.street} ` : ''}Leak Queue`),
      gameId,
      accuracyPct: sessionAccByGame[gameId] ?? 66,
      priorityScore: 88 + Math.min(25, group.count * 4),
      priorityReason: sanitizeText(`${group.count} Due SM-2 ${cardWord} Ready For Retention Check`),
      source: 'sm2_review',
    });
  }

  for (let i = 0; i < safeLeaks.length; i += 1) {
    const leak = safeLeaks[i];
    if (!leak || typeof leak !== 'object') continue;
    const gameId = resolveGameId(leak.gameId, leak, 'cash-003');
    const acc = Number.isFinite(Number(leak.accuracyPct ?? leak.accuracy))
      ? Number(leak.accuracyPct ?? leak.accuracy)
      : (sessionAccByGame[gameId] ?? 62);
    const evLoss = Number(leak.evLossBb ?? leak.avgEvLossBb ?? 0.3);
    candidates.push({
      id: `arena-leak-${i + 1}`,
      title: toTitleLabel(leak.title || leak.category || `${leak.position || 'GTO'} ${leak.street || 'Spot'} Repair`),
      gameId,
      accuracyPct: acc,
      priorityScore: 72 + Math.max(0, 80 - acc) * 0.5 + Math.min(20, evLoss * 20),
      priorityReason: sanitizeText(`Arena Telemetry: ${roundTo(acc, 0)}% Accuracy (${roundTo(evLoss, 2)} BB Leak)`),
      source: 'arena_leak',
    });
  }

  if (candidates.length === 0) {
    candidates.push(
      {
        id: 'foundation-1',
        title: 'BTN Vs BB Flop C-Bet Fundamentals',
        gameId: 'cash-002',
        accuracyPct: avgRecentAcc,
        priorityScore: 55,
        priorityReason: 'Core Solver Calibration Across High-Frequency Flop Textures',
        source: 'foundation',
      },
      {
        id: 'foundation-2',
        title: 'Turn Barrel And River Bluff-Catching Drill',
        gameId: 'cash-012',
        accuracyPct: avgRecentAcc,
        priorityScore: 45,
        priorityReason: 'Multi-Street Range Protection And Polarized River Defense',
        source: 'foundation',
      },
    );
  } else if (candidates.length === 1 && budgetMin >= 12) {
    candidates.push({
      id: 'mastery-consolidation',
      title: 'Mixed-Strategy Mastery Consolidation',
      gameId: 'cash-021',
      accuracyPct: Math.min(95, avgRecentAcc + 8),
      priorityScore: 40,
      priorityReason: 'Lock In High-Frequency Solver Lines Across Streets',
      source: 'mastery_progression',
    });
  }

  candidates.sort((a, b) => b.priorityScore - a.priorityScore);
  const deduped = [];
  const seenGames = new Set();
  for (const c of candidates) {
    if (seenGames.has(c.gameId)) continue;
    seenGames.add(c.gameId);
    deduped.push(c);
  }

  const maxBlocks = budgetMin < 10 ? 1 : (budgetMin <= 20 ? 3 : 4);
  const selected = deduped.slice(0, maxBlocks);
  const totalPriority = selected.reduce((s, b) => s + Math.max(10, b.priorityScore), 0);
  let remainingMinutes = budgetMin;

  const blocks = selected.map((item, idx) => {
    const isLast = idx === selected.length - 1;
    const minShare = isLast
      ? Math.max(3, remainingMinutes)
      : Math.max(3, Math.min(remainingMinutes - (selected.length - idx - 1) * 3, Math.round((item.priorityScore / totalPriority) * budgetMin)));
    remainingMinutes = Math.max(0, remainingMinutes - minShare);

    const recommendedDifficulty = resolveDifficulty(item.accuracyPct);
    const targetHands = Math.max(5, Math.round(minShare * handsPerMinute(recommendedDifficulty)));

    return {
      id: item.id,
      title: item.title,
      gameId: item.gameId,
      recommendedDifficulty,
      targetHands,
      estimatedMinutes: minShare,
      priorityReason: item.priorityReason,
      source: item.source,
    };
  });

  const totalMinutes = blocks.reduce((s, b) => s + b.estimatedMinutes, 0);
  const totalHands = blocks.reduce((s, b) => s + b.targetHands, 0);
  const leakPenalty = Math.min(35, safeClubLeaks.length * 7 + safeLeaks.length * 4 + dueSm2.length * 2);
  const overallReadinessPct = Math.round(clamp(avgRecentAcc - leakPenalty * 0.45 + 10, 15, 99));

  return {
    blocks,
    totalMinutes,
    totalHands,
    overallReadinessPct,
  };
}

// The lobby can only recommend the exact banks it can launch. Keep evidence
// within a game so arithmetic scores never stand in for solver performance.
export function reviewedStudyChoices(playable, sessions) {
  const scores = new Map();
  const ids = new Set(playable.map(game => game.id));
  for (const session of Array.isArray(sessions) ? sessions : []) {
    const id = session?.game_id ?? session?.gameId;
    if (!ids.has(id)) continue;
    const total = session.hands_played ?? session.total_questions ?? session.questions_answered;
    const correct = session.correct_count ?? session.questions_correct;
    if (!Number.isSafeInteger(total) || !Number.isSafeInteger(correct)
        || total < 1 || correct < 0 || correct > total) continue;
    const score = scores.get(id) || { total: 0, correct: 0 };
    score.total += total;
    score.correct += correct;
    scores.set(id, score);
  }
  const choices = playable.map(game => ({ game, score: scores.get(game.id) ?? null }));
  const rank = ({ score }) => score ? score.correct / score.total : 1;
  const categoryOrder = new Set();
  // Introduce each available subject before repeating one on a cold start.
  const firstBySubject = new Set();
  for (const { game } of choices) {
    if (!categoryOrder.has(game.category)) firstBySubject.add(game.id);
    categoryOrder.add(game.category);
  }
  return choices.sort((a, b) => rank(a) - rank(b)
    || Number(Boolean(b.score)) - Number(Boolean(a.score))
    || Number(firstBySubject.has(b.game.id)) - Number(firstBySubject.has(a.game.id)));
}
