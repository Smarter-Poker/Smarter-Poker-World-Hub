/**
 * Honest fallback curriculum for a Training contract whose solver row is
 * missing, corrupt, off-subject, or not provenance-sealed.
 *
 * These are poker-concept questions, not numerical solver outputs. They keep
 * a game playable without transplanting a solve from another position or
 * inventing frequencies/EVs. Every question is explicitly tagged curated and
 * contains four meaningful alternatives.
 */

import { buildEvArithmeticQuestion, EV_ARITHMETIC_REVISION } from './evArithmetic.mjs';
import { buildComboArithmeticQuestion, COMBO_ARITHMETIC_REVISION } from './comboArithmetic.mjs';
import { trainingActionPrompt } from './decisionCoaching.mjs';
import { evaluateTrainingSpotWithHorseBrain } from './horseBrainTrainingAdapter.js';
import { isDefaultPlo4Game } from './trainingPresets.mjs';
import { conceptFitsPokerRules, distinctMathCurriculumSuffix, distinctMathQuestionId } from './cacheContract.mjs';
import {
  DISTINCT_MATH_CURRICULUM_SIZE,
  buildFiniteMathDrill,
  buildPreflopBlueprintDrill,
  buildPlo4MttMathDrill,
} from './deterministicMathGames.mjs';

const FACTS = {
  rfi: {
    label: 'Raise First In', street: 'preflop',
    definition: 'Making the first voluntary raise after action folds to you',
    sequence: 'Players before you fold, then you choose whether to make the first raise',
    inputs: 'Position, effective stack, table format, and ante structure',
    principle: 'Open wider in later position because fewer players remain behind',
  },
  bb_defense: {
    label: 'Big Blind Defense', street: 'preflop',
    definition: 'Responding from the Big Blind after another player opens',
    sequence: 'An opener raises, action folds to the Big Blind, and the Big Blind responds',
    inputs: 'Opener position, raise size, effective stack, and rake or ante structure',
    principle: 'Compare pot odds and range interaction before folding, calling, or raising',
  },
  vs3bet: {
    label: 'Facing A 3-Bet', street: 'preflop',
    definition: 'Responding after your opening raise is reraised',
    sequence: 'You open, an opponent 3-bets, and action returns to you',
    inputs: 'Both positions, 3-bet size, effective stack, and the ranges involved',
    principle: 'Continue with a range that accounts for position, blockers, and stack geometry',
  },
  cold_call: {
    label: 'Cold Call', street: 'preflop',
    definition: 'Calling an open without previously investing voluntarily in the pot',
    sequence: 'One player opens, action reaches an uninvested player, and that player calls',
    inputs: 'Opener range, players behind, position, stack depth, and rake',
    principle: 'Account for squeeze risk and positional disadvantage before calling',
  },
  '4bet': {
    label: '4-Bet Decision', street: 'preflop',
    definition: 'Choosing a response after the sequence includes an open and a 3-bet',
    sequence: 'A player opens, another player 3-bets, and the next raise would be a 4-bet',
    inputs: 'Opening and 3-betting positions, blockers, sizing, and effective stack',
    principle: 'Build a continuing range before choosing value hands and bluff candidates',
  },
  squeeze: {
    label: 'Squeeze', street: 'preflop',
    definition: 'Reraising after an open and at least one caller',
    sequence: 'One player opens, another calls, and a later player considers reraising',
    inputs: 'Opener and caller ranges, players behind, position, sizing, and stack depth',
    principle: 'Use the caller’s capped range and the dead money without ignoring the opener',
  },
  cbet: {
    label: 'Continuation Bet', street: 'flop',
    definition: 'Betting the Flop after being the preflop aggressor',
    sequence: 'You raise preflop, an opponent calls, and action reaches your Flop decision',
    inputs: 'Board texture, range advantage, position, stack-to-pot ratio, and sizing',
    principle: 'Choose checks and bets for the range interaction, not merely because you raised preflop',
  },
  check_raise: {
    label: 'Check-Raise', street: 'flop',
    definition: 'Checking, facing a bet, and then raising on the same street',
    sequence: 'You check, an opponent bets, and action returns to you with the option to raise',
    inputs: 'Bet size, board texture, value region, bluff candidates, and stacks behind',
    principle: 'Pair credible value with bluffs that have equity or useful blockers',
  },
  turn_barrel: {
    label: 'Turn Barrel', street: 'turn',
    definition: 'Betting the Turn after betting the Flop',
    sequence: 'You bet the Flop, receive a call, and consider betting the Turn',
    inputs: 'Turn-card effect, range shift, remaining stacks, pot size, and opponent continues',
    principle: 'Barrel cards that improve your range story or add equity to your bluffs',
  },
  turn_probe: {
    label: 'Turn Probe', street: 'turn',
    definition: 'Betting the Turn after the preflop aggressor checks back the Flop',
    sequence: 'The preflop aggressor checks back the Flop, then you consider leading the Turn',
    inputs: 'Flop check-back range, Turn card, position, pot size, and remaining stacks',
    principle: 'Attack capped check-back ranges selectively rather than leading every Turn',
  },
  river_bluff: {
    label: 'River Bluff', street: 'river',
    definition: 'Betting the River with a hand that expects folds from better hands',
    sequence: 'Earlier action reaches the River, your hand has little showdown value, and you consider betting',
    inputs: 'Blockers, missed draws, value combinations, bet size, and opponent range',
    principle: 'Choose bluff combinations that block calls and avoid blocking folds',
  },
  river_bluff_catcher: {
    label: 'River Bluff Catch', street: 'river',
    definition: 'Calling with a hand that mainly beats bluffs and loses to value bets',
    sequence: 'An opponent bets the River and your hand beats bluffs but little value',
    inputs: 'Pot odds, blockers, opponent value region, bluff region, and bet size',
    principle: 'Call only when the available bluffs and price justify defending',
  },
  river_value: {
    label: 'River Value Bet', street: 'river',
    definition: 'Betting the River expecting enough worse hands to call',
    sequence: 'Action reaches the River and you consider betting a made hand for a call',
    inputs: 'Worse calling hands, better hands, blockers, bet size, and opponent range',
    principle: 'Choose a size that worse hands can call while respecting the stronger region',
  },
  icm: {
    label: 'Tournament ICM Decision', street: 'preflop',
    definition: 'Evaluating tournament chips through their non-linear effect on prize equity',
    sequence: 'A tournament decision is evaluated using stacks, positions, and the actual payout structure',
    inputs: 'Every relevant stack, remaining players, positions, blinds, antes, and payouts',
    principle: 'Risk premiums can make a profitable chip decision lose tournament prize equity',
  },
  plo8_scoop: {
    label: 'PLO8 Two-Way Scoop & Quartering Defense', street: 'flop',
    definition: 'Evaluating both High and 8-or-better Low pot halves in 4-card Omaha Hi-Lo split pots',
    sequence: 'Three low-eligible flop cards appear in PLO8 and players contest both the High and Low halves of the pot',
    inputs: 'Nut-low counterfeiting risk, high redraws, two-hole-card requirement, and pot-limit geometry',
    principle: 'Never commit stack equity with a bare dry nut-low without counterfeiting protection or high equity redraws',
  },
  fixed_limit_cap: {
    label: 'Fixed-Limit Small/Big Bet & 4-Raise Cap Geometry', street: 'turn',
    definition: 'Navigating Fixed-Limit betting transitions where the structured bet doubles from 1 Small Bet to 1 Big Bet on the Turn',
    sequence: 'Flop action closes in small bets and Turn action opens at double increment with a 4-raise street cap',
    inputs: 'Pot odds in big bets, 4-raise cap boundary, implied odds to the river, and showdown equity requirement',
    principle: 'Protect equity on the Flop-to-Turn big-bet transition and recognize when pot odds mandate a river showdown call',
  },
};

const ALIASES = {
  '3bet': 'vs3bet',
  river_bluff_catcher: 'river_bluff_catcher',
  plo8_hilo: 'plo8_scoop',
  fixed_limit: 'fixed_limit_cap',
};

const STREET_BOARD = {
  preflop: [],
  flop: ['Qs', '7d', '2c'],
  turn: ['Qs', '7d', '2c', 'Jh'],
  river: ['Qs', '7d', '2c', 'Jh', '4s'],
};

const VARIANT_HERO_CARDS = {
  nlh: [
    ['As', 'Kd'],
    ['Ah', 'Kc'],
    ['Ks', 'Qd'],
    ['Ad', 'Jc'],
    ['Qd', 'Qc'],
    ['8h', '3d'],
  ],
  plo4: [
    ['As', 'Ks', 'Qh', 'Jd'],
    ['Ah', 'Kh', 'Tc', '9c'],
    ['Ad', 'Kd', 'Qc', 'Jc'],
    ['As', 'Ah', 'Ks', 'Kh'],
    ['Qd', 'Qc', '7h', '7c'],
    ['8h', '6c', '5d', '3h'],
  ],
  plo5: [
    ['As', 'Ks', 'Qh', 'Jd', 'Tc'],
    ['Ah', 'Kh', 'Qc', 'Jc', '9d'],
    ['Ad', 'Kd', 'Qh', 'Ts', '9s'],
    ['As', 'Ah', 'Ks', 'Kh', 'Qd'],
    ['Qd', 'Qc', '7h', '7c', 'Ac'],
    ['8h', '6c', '5d', '3h', '2d'],
  ],
  plo6: [
    ['As', 'Ks', 'Qh', 'Jd', 'Tc', '9h'],
    ['Ah', 'Kh', 'Qc', 'Jc', '9d', '8d'],
    ['Ad', 'Kd', 'Qh', 'Ts', '9s', '8c'],
    ['As', 'Ah', 'Ks', 'Kh', 'Qd', 'Jc'],
    ['Qd', 'Qc', '7h', '7c', 'Ac', 'Kc'],
    ['8h', '6c', '5d', '3h', '2d', '9c'],
  ],
  plo8: [
    ['As', '2s', '3h', 'Kh'],
    ['Ah', '2h', '4c', 'Kc'],
    ['Ad', '2d', '5c', 'Jc'],
    ['As', '3s', '4h', 'Qh'],
    ['Ah', '2h', '3c', 'Td'],
    ['Ac', '2d', '6c', 'Kd'],
  ],
};



function normalizedTopic(topic) {
  const key = String(topic || '').toLowerCase();
  return ALIASES[key] || (FACTS[key] ? key : 'rfi');
}

function rotateOptions(values, answer, offset) {
  const shift = ((offset % values.length) + values.length) % values.length;
  const rotated = [...values.slice(shift), ...values.slice(0, shift)];
  const options = rotated.map((text, index) => ({ id: String.fromCharCode(97 + index), text }));
  return { options, correctAnswer: options.find((option) => option.text === answer)?.id || 'a' };
}

function alternatives(topic, field, variant = 0) {
  const keys = Object.keys(FACTS).filter((key) => key !== topic);
  const start = Math.max(0, Object.keys(FACTS).indexOf(topic)) + variant * 2;
  return [0, 1, 2].map((step) => FACTS[keys[(start + step * 3) % keys.length]][field]);
}

const PROMPT_TEMPLATES = [
  [
    'Which description correctly identifies a %s spot?',
    'Which statement most accurately defines a %s decision?',
    'Which explanation matches the meaning of %s?',
    'Which concept summary describes %s?',
    'Which wording distinguishes a %s spot from nearby decisions?',
    'Which description captures the defining feature of %s?',
    'Which answer gives the sound definition of %s?',
  ],
  [
    'Which action history creates the %s decision being studied?',
    'Which sequence of actions reaches a %s spot?',
    'Which betting history correctly sets up %s?',
    'Which chronology belongs to a %s decision?',
    'Which prior action is required before the spot is called %s?',
    'Which sequence distinguishes %s from a different node?',
    'Which action order produces the decision known as %s?',
  ],
  [
    'Which information is essential before choosing a strategy in this %s spot?',
    'Which inputs must be known to study %s responsibly?',
    'Which set of facts is required to evaluate %s?',
    'Which context is indispensable for a sound %s decision?',
    'Which information belongs in a complete %s model?',
    'Which inputs prevent an unsupported conclusion about %s?',
    'Which details are necessary before analyzing %s?',
  ],
  [
    'Which principle best guides a sound %s strategy?',
    'Which strategic rule is most useful when studying %s?',
    'Which principle should anchor a disciplined %s decision?',
    'Which strategic idea applies most directly to %s?',
    'Which guideline avoids a common error in %s spots?',
    'Which principle supports a coherent %s range?',
    'Which strategic lesson belongs to %s?',
  ],
];

function buildPrompt(fact, style, variant) {
  const templates = PROMPT_TEMPLATES[style] || PROMPT_TEMPLATES[0];
  return templates[variant % templates.length].replace('%s', fact.label);
}

function fieldForStyle(style) {
  return ['definition', 'sequence', 'inputs', 'principle'][style] || 'definition';
}

export function generateCuratedPokerConceptBatch({
  gameId,
  level,
  count,
  gameConfig,
  spotTypes = [],
  stackDepths = [],
  positions = [],
  targetStreet = null,
  seenIds = [],
}) {
  const family = String(gameConfig?.pioGameType || 'unknown');
  const explicitVariant = String(gameConfig?.variant || '').trim().toLowerCase();
  const hasExplicitVariant = ['nlh', 'plo4', 'plo5', 'plo6', 'plo8'].includes(explicitVariant);
  const effectiveVariant = hasExplicitVariant
    ? explicitVariant
    : family === 'plo_5card'
      ? 'plo5'
      : family === 'plo_6card'
        ? 'plo6'
        : family === 'plo8' || family === 'plo_hilo'
          ? 'plo8'
          : (family.includes('plo') || isDefaultPlo4Game(gameId))
            ? 'plo4'
            : 'nlh';
  const isPloVariant = effectiveVariant.startsWith('plo');
  const requestedStreet = String(targetStreet || '').toLowerCase();
  const forcedStreet = ['preflop', 'flop', 'turn', 'river'].includes(requestedStreet)
    ? requestedStreet
    : String(gameConfig?.pioStreet || '').toLowerCase();
  const explicitStructure = String(gameConfig?.bettingStructure || '').trim().toLowerCase();
  const isFixedLimit = explicitStructure === 'fixed_limit';
  const allowExactMath = !isFixedLimit && !forcedStreet;
  const mathRevision = allowExactMath ? distinctMathCurriculumSuffix(String(gameId).toLowerCase(), effectiveVariant) : '';
  if (mathRevision === COMBO_ARITHMETIC_REVISION || mathRevision === EV_ARITHMETIC_REVISION) {
    const build = mathRevision === EV_ARITHMETIC_REVISION ? buildEvArithmeticQuestion : buildComboArithmeticQuestion;
    const seen = new Set(seenIds || []);
    const wanted = Math.max(1, Math.min(Number(count) || 1, DISTINCT_MATH_CURRICULUM_SIZE));
    const questions = [];
    for (let slot = 0; slot < DISTINCT_MATH_CURRICULUM_SIZE && questions.length < wanted; slot++) {
      const question = build(slot);
      if (question && !seen.has(question.id)) questions.push(question);
    }
    return questions;
  }
  const requested = family.includes('_icm')
    ? ['icm']
    : (spotTypes.length > 0 ? spotTypes.map(normalizedTopic) : ['rfi']);
  const fitsRules = (topic) => conceptFitsPokerRules(topic, effectiveVariant, explicitStructure);
  const streetCompatible = requested.filter(topic => fitsRules(topic) && (!forcedStreet || FACTS[topic]?.street === forcedStreet));
  const topics = streetCompatible.length ? streetCompatible : Object.keys(FACTS).filter(topic =>
    fitsRules(topic) && (!forcedStreet || FACTS[topic].street === forcedStreet));
  if (topics.length === 0) return [];

  const effectivePositions = Array.isArray(positions) && positions.length > 0
    ? positions
    : Array.isArray(gameConfig?.targetPositions) && gameConfig.targetPositions.length > 0
      ? gameConfig.targetPositions
      : [];
  const questions = [];
  const wanted = Math.max(1, Math.min(Number(count) || 1, mathRevision ? DISTINCT_MATH_CURRICULUM_SIZE : 25));
  const excludedIds = new Set((seenIds || []).map(String));
  // Exact curriculum slots own their question identities. Cycling the same
  // finite pool with fresh IDs would let repeated problems fill one attempt.
  const maxCandidates = mathRevision ? DISTINCT_MATH_CURRICULUM_SIZE : wanted + excludedIds.size + 100;
  for (let index = 0; index < maxCandidates && questions.length < wanted; index += 1) {
    const topic = topics[index % topics.length];
    const fact = FACTS[topic];
    const style = Math.floor(index / topics.length) % 4;
    const variant = Math.floor(index / (topics.length * 4));
    const field = fieldForStyle(style);
    const street = forcedStreet || fact.street;
    const boardCards = topic === 'plo8_scoop' && street === 'flop'
      ? ['8s', '7d', '2c']
      : (STREET_BOARD[street] || []);
    const heroPosition = effectivePositions[index % Math.max(effectivePositions.length, 1)] || (topic === 'bb_defense' ? 'BB' : 'BTN');
    const villainPosition = heroPosition === 'BB' ? 'BTN' : 'BB';
    const stackDepth = Number(stackDepths[index % Math.max(stackDepths.length, 1)] || gameConfig?.pioStackDepth || 100);
    const gIdLower = String(gameId || '').toLowerCase();
    const isPkoGame = gIdLower === 'mtt-005' || gIdLower === 'mtt-020' || family.includes('pko');
    const isIcmGame = ['mtt-001', 'mtt-002', 'mtt-003', 'mtt-004', 'mtt-006', 'mtt-007', 'mtt-010', 'mtt-011', 'mtt-012', 'mtt-013', 'mtt-017', 'mtt-023'].includes(gIdLower)
      || gIdLower.startsWith('sng-')
      || family.includes('_icm');
    const isTournamentConcept = isPkoGame
      || isIcmGame
      || gIdLower.startsWith('mtt-')
      || gIdLower.startsWith('spins-')
      || gIdLower === 'final-table-sim'
      || gIdLower === 'tournament-prep'
      || topic === 'icm'
      || ['mtt', 'tournament', 'sng', 'spins'].includes(String(gameConfig?.format || '').toLowerCase());
    const tournamentAnteBb = isTournamentConcept ? 1 : 0;
    const basePot = street === 'preflop' ? (['rfi', 'icm'].includes(topic) ? 1.5 : 4.5)
      : street === 'flop' ? 6 : street === 'turn' ? 14 : 30;
    const pot = Number((basePot + tournamentAnteBb).toFixed(1));

    const cardPresets = VARIANT_HERO_CARDS[effectiveVariant] || VARIANT_HERO_CARDS.nlh;
    const heroCards = isPloVariant || hasExplicitVariant
      ? cardPresets[index % cardPresets.length]
      : ['As', 'Kd'];

    const isExploitGame = ['adv-003', 'adv-015', 'adv-016', 'cash-020'].includes(gIdLower);

    const pkoBountyBb = isPkoGame ? [5, 7.5, 10, 12.5, 15][index % 5] : null;
    const icmBubbleFactor = isPkoGame
      ? +(1.12 + (index % 4) * 0.08).toFixed(2)
      : isIcmGame
        ? +(1.35 + (index % 5) * 0.15).toFixed(2)
        : 1.0;
    const exploitProfile = isExploitGame
      ? ['Calling Station', 'Aggro 3-Bettor', 'Tight-Passive Nit', 'Capped Turn Reg'][index % 4]
      : null;
    const exploitStats = isExploitGame
      ? [
          { vpip: 44, pfr: 11, threeBet: 3, sampleHands: 420 },
          { vpip: 34, pfr: 29, threeBet: 14, sampleHands: 610 },
          { vpip: 16, pfr: 13, threeBet: 5, sampleHands: 510 },
          { vpip: 26, pfr: 21, threeBet: 8, sampleHands: 380 },
        ][index % 4]
      : null;

    const toCallBb = ['bb_defense', 'vs3bet', 'cold_call', '4bet', 'squeeze', 'check_raise', 'river_bluff_catcher'].includes(topic)
      ? (street === 'preflop' ? 2.5 : Number((pot * 0.5).toFixed(1)))
      : 0;

    const brainEval = evaluateTrainingSpotWithHorseBrain({
      variant: effectiveVariant,
      bettingStructure: explicitStructure || undefined,
      format: gameConfig?.format || undefined,
      street,
      heroCards,
      board: boardCards,
      heroPosition,
      villainPosition,
      pot,
      toCall: toCallBb,
      effectiveStackBb: stackDepth,
      isTournament: isPkoGame || isIcmGame,
      isICM: isIcmGame,
      isPKO: isPkoGame,
      bountyBb: pkoBountyBb,
      bubbleFactor: icmBubbleFactor,
      villainStats: exploitStats,
      villainArchetype: exploitProfile,
    });

    // Exact analytical math & canonical chart drills covering all 7 non-Pio/non-Nash-chart
    // games (107/107 exact coverage: adv-013, mtt-023, cash-001, mtt-022, cash-016, cash-005, mtt-018).
    // Respect explicit variant switches (e.g. NLH / PLO5 / PLO6 / PLO8) and explicit targetStreet leak filters.
    const exactMathDrill = mathRevision
      ? buildFiniteMathDrill(gIdLower, index, level)
      : allowExactMath && gIdLower === 'cash-001' && effectiveVariant === 'nlh'
        ? buildPreflopBlueprintDrill(index, level)
        : allowExactMath && gIdLower === 'mtt-018' && effectiveVariant === 'plo4'
          ? buildPlo4MttMathDrill(index, level)
          : null;

    // The horse brain plays hands; it does not know the solved answer to
    // one. It used to supply the answer key here whenever a session named
    // its variant, which is how a 20 BB button raise with AJo was marked
    // wrong against an all-in (2026-11-29). A graded action decision needs a
    // solver row or a computed chart. Without one, this bank asks the concept
    // question, whose answer is a definition and is true.
    const useBrainActionChoices = false;
    const fallbackAnswer = exactMathDrill ? exactMathDrill.correctAnswerText : fact[field];
    const fallbackChoices = exactMathDrill
      ? { options: exactMathDrill.options, correctAnswer: exactMathDrill.correctAnswer }
      : rotateOptions(
          [fallbackAnswer, ...alternatives(topic, field, variant)], fallbackAnswer, index + level,
        );
    const finalOptions = useBrainActionChoices ? brainEval.options : fallbackChoices.options;
    const finalCorrectAnswer = useBrainActionChoices ? brainEval.correctAnswer : fallbackChoices.correctAnswer;
    const finalAnswerText = useBrainActionChoices ? brainEval.correctAnswerText : fallbackAnswer;
    const effectiveHeroCards = exactMathDrill?.heroCards || heroCards;
    const effectiveBoardCards = exactMathDrill?.boardCards || boardCards;
    const effectiveStreet = exactMathDrill?.street || street;
    const effectiveHeroPos = exactMathDrill?.heroPosition || heroPosition;
    const effectiveVillainPos = exactMathDrill?.villainPosition || villainPosition;

    const variantSuffix = hasExplicitVariant ? `_${effectiveVariant}` : '';
    const structSuffix = isFixedLimit ? '_fl' : '';
    const posSuffix = Array.isArray(effectivePositions) && effectivePositions.length === 1
      ? `_${String(heroPosition).toLowerCase()}`
      : '';
    const id = mathRevision
      ? distinctMathQuestionId(gameId, level, index, mathRevision)
      : `curated_${gameId}${variantSuffix}${structSuffix}${posSuffix}_L${level}_${topic}_${style}_${index}`;
    if (excludedIds.has(id)) continue;
    const variantTitle = isFixedLimit
      ? `Fixed-Limit ${effectiveVariant.toUpperCase()} (1 BB / 2 BB Cap 4)`
      : effectiveVariant === 'plo8'
        ? 'PLO8 (Hi-Lo 8-or-Better)'
        : effectiveVariant === 'plo6'
          ? '6-Card PLO (Pot-Limit)'
          : effectiveVariant === 'plo5'
            ? '5-Card PLO (Pot-Limit)'
            : effectiveVariant === 'plo4'
              ? '4-Card PLO (Pot-Limit)'
              : "No-Limit Hold'em";
    const resolvedBettingStructure = ['no_limit', 'pot_limit', 'fixed_limit'].includes(explicitStructure)
      ? explicitStructure
      : (isPloVariant ? 'pot_limit' : 'no_limit');
    questions.push({
      id,
      type: 'PIO',
      source: 'CURATED_SCENARIO',
      dataQuality: 'CURATED',
      evidenceDisclosure: 'Expert-authored poker concept; no solver-exact frequency or EV is claimed.',
      question: exactMathDrill
        ? exactMathDrill.question
        : useBrainActionChoices
          ? trainingActionPrompt({ variant: effectiveVariant, bettingStructure: resolvedBettingStructure, street, heroPosition })
          : ((isFixedLimit || isPloVariant) ? `[${variantTitle}] ` : '') + buildPrompt(fact, style, variant),
      scenario: {
        isConceptQuestion: true,
        isActionDrill: Boolean(useBrainActionChoices),
        street: effectiveStreet,
        variant: effectiveVariant,
        holeCardCount: effectiveHeroCards.length,
        bettingStructure: resolvedBettingStructure,
        board: effectiveBoardCards.join(''),
        boardCards: effectiveBoardCards,
        action: exactMathDrill?.action ?? fact.sequence,
        context: exactMathDrill
          ? `${variantTitle} · Exact Analytical Math Drill.`
          : `${variantTitle} · Concept calibration for ${fact.label}.`,
        description: fact.definition,
        heroPosition: effectiveHeroPos,
        villainPosition: effectiveVillainPos,
        heroStack: stackDepth,
        villainStack: stackDepth,
        stackDepth,
        pot: exactMathDrill?.pot ?? pot,
        toCall: exactMathDrill?.toCall ?? toCallBb,
        gameType: family,
        spotType: topic,
        ...(exactMathDrill?.exactMetrics ? { exactMathMetrics: exactMathDrill.exactMetrics } : {}),
        ...(brainEval?.ok
          ? {
              brainEvaluation: brainEval.brainEvaluation,
              madeHandCategory: brainEval.madeHandCategory,
              potLimitSizing: brainEval.potLimitSizing,
            }
          : {}),
        ...(isPkoGame
          ? {
              isPKO: true,
              bountyBb: pkoBountyBb,
              bubbleFactor: icmBubbleFactor,
              payoutPressure: 'PKO Bounty Compression',
            }
          : {}),
        ...(isIcmGame
          ? {
              isICM: true,
              bubbleFactor: icmBubbleFactor,
              payoutPressure: [
                'Direct Money Bubble',
                'Final Table Pay Jump',
                'Satellite Ticket Bubble',
                'Laddering Pressure',
              ][index % 4],
            }
          : {}),
        ...(isExploitGame
          ? {
              villainProfile: exploitProfile,
              villainStats: exploitStats,
            }
          : {}),
      },
      heroCards: effectiveHeroCards,
      boardCards: effectiveBoardCards,
      options: finalOptions,
      correctAnswer: finalCorrectAnswer,
      correctAnswerText: finalAnswerText,
      explanation: exactMathDrill
        ? `${exactMathDrill.explanation} This answer comes from the curated concept curriculum.`
        : useBrainActionChoices
          ? `${brainEval.explanation} This answer comes from the curated concept curriculum.`
          : `${finalAnswerText}. ${fact.principle}. (${variantTitle}). This answer comes from the curated concept curriculum.`,
      ...(useBrainActionChoices ? { structuredExplanation: brainEval.structuredExplanation } : {}),
      level,
    });
  }
  return questions;
}

export default generateCuratedPokerConceptBatch;
