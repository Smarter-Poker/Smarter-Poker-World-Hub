/**
 * TRAINING GAME WIZARD ENGINE
 * ─────────────────────────────────────────────────────────────────────────────
 * Pure, deterministic multi-step recommendation engine that interviews the
 * player (Format -> Leak/Goal -> Stack Depth -> Skill Level) and ranks all
 * 107 games in TRAINING_LIBRARY with explicit match reasons.
 */

import { buildLobbyGameMeta, getCuratedGameValueRank } from './trainingLobbyFilter.mjs';

export const GAME_WIZARD_STEPS = Object.freeze([
  {
    id: 'format',
    title: 'What Format Are You Playing?',
    subtitle: 'Pick The Poker Game You Want To Improve Most Right Now.',
    options: [
      { id: 'cash', label: 'Cash Games', hint: '6-Max, Deep Stacks & Postflop Edge' },
      { id: 'mtt', label: 'Tournaments (MTT)', hint: 'ICM, Bubbles, Final Tables & Push/Fold' },
      { id: 'spins', label: 'Spins & SNGs', hint: '3-Max Hyper, Endgame & Short Stacks' },
      { id: 'mental', label: 'Mental Game & Tilt', hint: 'Tilt Control, Focus & Variance Discipline' },
      { id: 'any', label: 'All Formats', hint: 'Show The Highest-Impact Games Overall' },
    ],
  },
  {
    id: 'goal',
    title: 'What Are You Trying To Learn Or Fix?',
    subtitle: 'Choose The Specific Spot Or Leak Costing You The Most Chips.',
    options: [
      { id: 'preflop', label: 'Preflop Ranges & Opens', hint: 'RFI, Button Warfare & Blind Defense' },
      { id: 'cbet_postflop', label: 'C-Betting & Postflop Lines', hint: 'Flop Textures, Barrels & Pot Control' },
      { id: 'short_stack_icm', label: 'Push/Fold & ICM Pressure', hint: 'Short Stacks, Bubbles & Final Tables' },
      { id: 'facing_aggression', label: 'Facing Aggression & Bluff Catching', hint: 'Defense Matrix, MDF & Hero Calls' },
      { id: 'threebet_pots', label: '3-Bet, 4-Bet & Squeeze Pots', hint: 'Elevated Pots & Resteal Wars' },
      { id: 'river_value', label: 'Thin Value & River Decisions', hint: 'Value Extraction, Overbets & Sizing' },
      { id: 'exploits_sizing', label: 'Solver Theory & Exploits', hint: 'Blockers, SPR, Ranges & Pool Exploits' },
      { id: 'mental_tilt', label: 'Tilt Control & Discipline', hint: 'Bad Beats, Focus & Bankroll Mindset' },
    ],
  },
  {
    id: 'stack',
    title: 'What Stack Depth Do You Play Most?',
    subtitle: 'We Will Match Drills Built Around Your Typical Effective Stacks.',
    options: [
      { id: 'short', label: 'Short Stack (Under 25 BB)', hint: 'Push/Fold, Resteals & Hyper Endgames' },
      { id: 'medium', label: 'Medium Stack (25-60 BB)', hint: 'Mid-Stage Tournaments & 40 BB Cash' },
      { id: 'deep', label: 'Deep Stack (100+ BB)', hint: 'Full-Ring & 6-Max Multi-Street Poker' },
      { id: 'any', label: 'Any Stack Depth', hint: 'Do Not Restrict By Stack Size' },
    ],
  },
  {
    id: 'level',
    title: 'What Is Your Current Skill Level?',
    subtitle: 'Start At The Exact Difficulty That Challenges Without Overwhelming.',
    options: [
      { id: 'foundation', label: 'Fundamentals (Levels 1-2)', hint: 'Core Essentials & Everyday Winning Spots' },
      { id: 'intermediate', label: 'Intermediate (Level 3)', hint: 'Sharper Ranges, ICM & Postflop Pressure' },
      { id: 'advanced', label: 'Advanced & Solver (Levels 4-5)', hint: 'Deep Theory, Blockers & High-Stakes Lines' },
      { id: 'any', label: 'Show All Levels', hint: 'Rank Purely By Best Topic Fit' },
    ],
  },
]);

const GOAL_KEYWORDS = Object.freeze({
  preflop: /\b(preflop|rfi|open|opener|button|btn|blind|bb|sb|ante|position|limp|straddle|steal)\b/i,
  cbet_postflop: /\b(c-?bet|continuation|flop|texture|barrel|probe|pot control|equity denial|multi-?way|check-?raise|check-?shove|board coverage)\b/i,
  short_stack_icm: /\b(push\/?fold|shove|short stack|icm|bubble|final table|bounty|pko|satellite|ladder|chip & chair|50\/50|endgame|micro-?stack|stop & go|10-20bb|hyper)\b/i,
  facing_aggression: /\b(defense|defend|bluff catch|hero call|facing|donk|mdf|minimum defense|resteal|capped|check-?raise)\b/i,
  threebet_pots: /\b(3-?bet|4-?bet|squeeze|resteal|elevated pot|pre-?flop escalation|3-?max|heads up)\b/i,
  river_value: /\b(river|value|overbet|sizing|geometric|polarized|polarity|triple barrel|thin value)\b/i,
  exploits_sizing: /\b(solver|blocker|node lock|range|frequency|ev |indifference|spr|combo|population|exploit|mixed|gto|polarity|hand lab)\b/i,
  mental_tilt: /\b(tilt|mental|emotional|cooler|pressure|patience|focus|detachment|confidence|fear|ego|stamina|snap|tell|bankroll|variance|study|autopilot|mind)\b/i,
});

const GOAL_LABELS = Object.freeze({
  preflop: 'Preflop Ranges & Positions',
  cbet_postflop: 'C-Betting & Postflop Play',
  short_stack_icm: 'Push/Fold & ICM Spots',
  facing_aggression: 'Facing Aggression & Defense',
  threebet_pots: '3-Bet & Squeeze Pots',
  river_value: 'River & Value Extraction',
  exploits_sizing: 'Solver Theory & Exploits',
  mental_tilt: 'Mental Game & Tilt Control',
});

const FORMAT_LABELS = Object.freeze({
  cash: 'Cash Games',
  mtt: 'Tournaments',
  spins: 'Spins & SNGs',
  mental: 'Mental Game',
});

export function scoreGameForWizard(game, answers = {}, metaMap = null) {
  const meta = metaMap?.get(game.id) || buildLobbyGameMeta(game);
  const haystack = [
    game.id,
    game.name,
    game.focus,
    meta.categoryLabel,
    meta.plaqueLabel,
    ...(game.tags || []),
  ].join(' ');

  let score = 0;
  let maxScore = 0;
  const reasons = [];

  // 1. Format match (strongest filter weight so selected format always leads #1)
  const rawFormat = String(answers.format || 'any').trim().toLowerCase();
  const format = rawFormat === 'psychology' ? 'mental' : rawFormat;
  if (format !== 'any') {
    maxScore += 50;
    const cat = meta.category;
    if (
      (format === 'cash' && cat === 'CASH')
      || (format === 'mtt' && cat === 'MTT')
      || (format === 'spins' && cat === 'SPINS')
      || (format === 'mental' && cat === 'PSYCHOLOGY')
    ) {
      score += 50;
      reasons.push(`Built For ${FORMAT_LABELS[format]}`);
    } else if (cat === 'ADVANCED' && (format === 'cash' || format === 'mtt')) {
      score += 22;
      reasons.push('Applies Directly To Strategy Mastery');
    } else if (format === 'spins' && cat === 'MTT' && (meta.stackBb ?? 100) <= 25) {
      score += 24;
      reasons.push('Short-Stack Crossover Drill');
    }
  }

  // 2. Goal / Leak match
  const goal = answers.goal || 'any';
  if (goal && goal !== 'any') {
    maxScore += 42;
    const pattern = GOAL_KEYWORDS[goal];
    if (goal === 'mental_tilt' && meta.category === 'PSYCHOLOGY') {
      score += 42;
      reasons.push(`Targets ${GOAL_LABELS[goal]}`);
    } else if (pattern && pattern.test(haystack)) {
      score += 42;
      reasons.push(`Targets ${GOAL_LABELS[goal]}`);
    } else if (!game.isCatalogExercise && goal === 'exploits_sizing' && (meta.category === 'ADVANCED' || (game.tags || []).includes('exploitative'))) {
      score += 30;
      reasons.push('Sharpen Solver & Exploitative Edge');
    } else if (!game.isCatalogExercise && meta.category === 'SPINS' && ['cbet_postflop', 'facing_aggression', 'river_value', 'threebet_pots'].includes(goal)) {
      score += 22;
      reasons.push('3-Max Spins Postflop Crossover');
    } else if (goal === 'preflop' && meta.difficulty <= 2 && meta.category !== 'PSYCHOLOGY') {
      score += 14;
    }
  }

  // 3. Stack depth match
  const stack = answers.stack || 'any';
  if (stack !== 'any' && meta.stackBb != null && meta.category !== 'PSYCHOLOGY') {
    maxScore += 20;
    const bb = Number(meta.stackBb) || 40;
    if (
      (stack === 'short' && bb <= 25)
      || (stack === 'medium' && bb > 25 && bb <= 65)
      || (stack === 'deep' && bb >= 80)
    ) {
      score += 20;
      reasons.push(`${bb} BB Stack Depth Fit`);
    } else if (
      (stack === 'short' && bb <= 40)
      || (stack === 'medium' && bb >= 15 && bb <= 100)
      || (stack === 'deep' && bb >= 50)
    ) {
      score += 9;
    }
  }

  // 4. Skill level match
  const level = answers.level || 'any';
  if (level !== 'any') {
    maxScore += 18;
    const d = meta.difficulty;
    if (
      (level === 'foundation' && d <= 2)
      || (level === 'intermediate' && d === 3)
      || (level === 'advanced' && d >= 4)
    ) {
      score += 18;
      reasons.push(`Level ${d} Difficulty Match`);
    } else if (
      (level === 'foundation' && d === 3)
      || (level === 'intermediate' && (d === 2 || d === 4))
      || (level === 'advanced' && d === 3)
    ) {
      score += 8;
    }
  }

  // Curated value tiebreaker included monotonically in both sort score and matchPct
  const valueRank = getCuratedGameValueRank(game.id);
  const valueBonus = Math.max(0, 10 - valueRank * 0.08);
  const freeBonus = meta.vipOnly ? 0 : 2;
  const totalScore = score + valueBonus + freeBonus;
  const totalMax = maxScore + 12;
  const matchPct = maxScore > 0
    ? Math.max(52, Math.min(99, Math.round((totalScore / totalMax) * 100)))
    : Math.max(75, Math.min(99, Math.round(98 - valueRank * 0.2)));

  if (reasons.length === 0) {
    reasons.push('High-Impact Core Training Game');
  }

  return {
    game,
    meta,
    score: totalScore,
    rawScore: score,
    matchPct,
    reasons: reasons.slice(0, 3),
    valueRank,
  };
}

export function rankGamesWithWizard(library, answers = {}, { limit = 5, metaMap = null, getProgress = null, favoriteIds = null } = {}) {
  if (!Array.isArray(library) || library.length === 0) return [];
  const favSet = favoriteIds instanceof Set ? favoriteIds : new Set(favoriteIds || []);
  const scored = library.map((game) => {
    const res = scoreGameForWizard(game, answers, metaMap);
    const progress = typeof getProgress === 'function' ? Math.max(0, Math.min(100, Number(getProgress(game.id)) || 0)) : 0;
    return {
      ...res,
      progress,
      isFavorite: favSet.has(game.id),
      isRecommended: true,
      isLeakTarget: false,
    };
  });

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.valueRank - b.valueRank;
  });

  return limit > 0 ? scored.slice(0, limit) : scored;
}

export function countStrongWizardMatches(library, answers = {}, metaMap = null) {
  if (!Array.isArray(library) || library.length === 0) return 0;
  const hasAny = Object.values(answers || {}).some((v) => v && v !== 'any');
  if (!hasAny) return library.length;
  return library.reduce((acc, game) => {
    const s = scoreGameForWizard(game, answers, metaMap);
    return s.matchPct >= 60 ? acc + 1 : acc;
  }, 0);
}
