import { isFixedFlopGame } from './pioV31GameIds.mjs';
/**
 * Read only the exact server-delivered hand. Presentation is not grading authority:
 * answer submission and continuation always go through the signed attempt APIs.
 */
export function exactTrainingCards(value) {
  const tokens = Array.isArray(value) ? value : typeof value === 'string'
    ? value.trim().split(/[\s,|/]+/).filter(Boolean).flatMap((part) => {
        if (!/^(?:(?:10|[2-9TJQKA])[shdc])+$/i.test(part)) return [part];
        return part.match(/(?:10|[2-9TJQKA])[shdc]/gi) || [];
      })
    : [];
  if (!tokens.length || tokens.some((card) => !/^(?:10|[2-9TJQKA])[shdc]$/i.test(String(card)))) return [];
  return tokens.map((card) => String(card).replace(/^10/, 'T').slice(0, -1).toUpperCase() + String(card).slice(-1).toLowerCase());
}

function amount(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : null;
}

export function reviewedHandPresentation(question, { showFeedback = false, multiStreetActive = false } = {}) {
  const scenario = question?.scenario || {};
  const hero = exactTrainingCards(question?.heroCards ?? scenario.heroCards ?? scenario.heroHand);
  const board = exactTrainingCards(question?.boardCards ?? scenario.boardCards ?? scenario.board);
  const street = String(scenario.street || question?.street || '').toLowerCase();
  const boardCount = { flop: 3, turn: 4, river: 5 }[street];
  const uniqueCards = new Set([...hero, ...board]).size === hero.length + board.length;
  const validCards = hero.length === 2 && boardCount === board.length && uniqueCards;
  const options = Array.isArray(question?.options) ? question.options : [];
  const validOptions = options.length === 4
    && options.every((option) => option && typeof option.id === 'string' && option.id.trim()
      && typeof option.text === 'string' && option.text.trim())
    && new Set(options.map((option) => option.id)).size === 4
    && new Set(options.map((option) => option.text.trim().toLowerCase())).size === 4;
  const context = question?._gradingContext;
  const signed = Boolean(context?.attemptId && context?.snapshotKey);
  const heroStart = amount(scenario.heroStack);
  const villainStart = amount(scenario.villainStack);
  const pot = amount(scenario.pot);
  const explicit = scenario.solverTableExplicit === true;
  const heroCommitted = explicit ? amount(scenario.heroCommittedTotal) : 0;
  const villainCommitted = explicit ? amount(scenario.villainCommittedTotal) : 0;
  const validBalances = heroStart !== null && villainStart !== null && pot !== null
    && heroCommitted !== null && villainCommitted !== null
    && heroCommitted <= heroStart && villainCommitted <= villainStart;
  const playable = signed && validCards && validOptions && validBalances;
  const selected = options.find((option) => option.id === question?.selectedAnswer);
  const folded = /^(?:f|fold|simple_fold)$/i.test(String(question?.selectedAnswer || ''))
    || /^fold\b/i.test(selected?.text || '');
  const complete = showFeedback && (folded || street === 'river');
  return {
    playable,
    hero,
    board,
    street,
    options: playable ? options : [],
    heroPosition: scenario.heroPosition || 'Hero',
    villainPosition: scenario.villainPosition || 'Opponent',
    heroRemaining: validBalances ? heroStart - heroCommitted : null,
    villainRemaining: validBalances ? villainStart - villainCommitted : null,
    livePot: validBalances ? pot + heroCommitted + villainCommitted : null,
    toCall: amount(scenario.toCall ?? scenario.facingBet),
    canContinue: playable && showFeedback && multiStreetActive && !complete,
    complete,
    folded,
  };
}

// These are frequency bands, not estimates of how costly the move was.
// An RNG session can contain both assigned rolls and regular decisions.
export const FLOP_FREQUENCY_LABELS = Object.freeze({
  best: '20%+ or RNG Hit',
  correct: '5% to Under 20%',
  inaccuracy: '1% to Under 5%',
  wrong: 'Rare or RNG Miss',
  blunder: 'Rare vs. 80%+',
});

export function flopFrequencyFeedback(gameId, question) {
  const grade = question?.frequencyGrade;
  if (!isFixedFlopGame(gameId) || typeof grade?.isCorrect !== 'boolean') return null;
  const rng = grade.mode === 'rng-adherence';
  if (!rng && grade.mode !== 'solver-decision') return null;
  const target = rng ? grade.assignedAction : question.correctAnswer;
  if (!question.options?.some(option => option.id === target)) return null;
  const verdict = rng
    ? (grade.isCorrect ? 'Correct. Matched the assigned roll' : 'Incorrect. Missed the assigned roll')
    : (grade.isCorrect ? 'Correct. Meets the 5% frequency threshold' : 'Incorrect. Below the 5% frequency threshold');
  return { target, verdict, heading: rng ? 'Assigned Roll' : 'Most Frequent' };
}
