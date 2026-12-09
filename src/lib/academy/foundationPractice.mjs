import { resolveShowdown } from './showdownEvaluator.js';
import { requireLessonIdForTopic } from '../../content/academy/lessonRegistry.mjs';

// Each drill names the lesson it practices by topic (lessonRegistry.mjs).
export const FOUNDATION_DRILLS = {
  showdown: {
    title: 'Your First Showdown', lesson: requireLessonIdForTopic('best-five-cards'), hero: ['As', 'Kd'], opponent: ['Qh', 'Js'],
    board: ['Ac', 'Qd', '8h', '6s', '2c'], pot: 12,
    prompt: 'Both players checked the river. Turn over the hands and compare each player’s best five cards.',
    reason: 'Your ace pairs the ace on the table. Their queen pairs the queen on the table. A pair of aces beats a pair of queens.',
  },
  check: {
    title: 'Check Your Big Blind', lesson: requireLessonIdForTopic('the-five-actions'), hero: ['8h', '5c'], board: [], flop: ['Kd', '6s', '2h'],
    pot: 4, prompt: 'The blinds are 1 and 2. You posted 2. The small blind added 1 to match you. How can you see the flop for free?',
    choices: [['check', 'Check · Add 0'], ['raise', 'Raise To 4 · Add 2']],
    correct: 'check', reason: 'You already matched the highest bet. Checking keeps both players in and puts no more chips into the pot.',
    alternative: 'Raising to 4 is legal, but it costs you another 2. The opponent calls those 2 in this example.',
  },
  fold: {
    title: 'Make a Good Fold', lesson: requireLessonIdForTopic('the-five-actions'), hero: ['Qh', 'Jh'], opponent: ['As', 'Ad'],
    board: ['Kd', '7h', '2h', '4s'], river: '9h', pot: 20, bet: 60,
    prompt: 'Your opponent goes all-in for 60 into a pot of 20. You have 60 left. You think you need a heart to win. Which decision keeps those chips?',
    choices: [['fold', 'Fold · Add 0'], ['call', 'Call · Add 60']], correct: 'fold',
    reason: 'Folding keeps your remaining 60. With one card to come, 9 of 46 unseen cards are hearts (about 20%). Calling needs about 43% to break even.',
    alternative: 'Calling risks your last 60. If only a heart helps, about 20% of river cards help. That falls short of the roughly 43% you need.',
  },
  split: {
    title: 'Share a Split Pot', lesson: requireLessonIdForTopic('break-a-tie'), hero: ['2h', '3d'], opponent: ['5s', '6d'],
    board: ['As', 'Ks', 'Qs', 'Js', 'Ts'], pot: 24,
    prompt: 'Both players stayed to the river. Turn over their cards and decide who gets the 24 chips.',
    reason: 'The five shared spades make an ace-high straight flush for both players. Neither player can improve it with a private card. Each gets 12 of the 24 chips.',
  },
  uncalled: {
    title: 'Return an Uncalled Bet', lesson: requireLessonIdForTopic('what-all-in-means'), hero: ['Ah', 'Kd'],
    board: ['Ac', '9s', '4h', '7d', '2c'], pot: 12, bet: 20,
    prompt: 'The pot held 12. You bet 20 on the river and the other player folded. How much of your own bet comes back uncalled?',
    choices: [['twelve', '12 Chips'], ['twenty', '20 Chips'], ['all', '32 Chips']], correct: 'twenty',
    reason: 'All 20 chips come back because nobody matched them. You win the 12 already in the pot. You collect 32, but only 12 came from the pot.',
  },
};

export function foundationDrillState(id, step, answer) {
  const drill = Object.hasOwn(FOUNDATION_DRILLS, id) ? FOUNDATION_DRILLS[id] : null;
  if (!drill) return null;
  const isShowdown = id === 'showdown' || id === 'split';
  const options = isShowdown ? [['A', 'You Win'], ['B', 'Opponent Wins'], ['split', 'Split the Pot']] : drill.choices;
  const validAnswer = options.some(([key]) => key === answer);
  const result = validAnswer && (step === 'reveal' || step === 'replay');
  const compare = isShowdown && step === 'compare';
  const replay = result && step === 'replay';
  const board = id === 'fold' && replay ? [...drill.board, drill.river] : id === 'check' && result ? drill.flop : drill.board;
  const showOpponent = (isShowdown && (compare || result)) || (id === 'fold' && replay);
  const judgment = showOpponent && board.length === 5 ? resolveShowdown(drill.hero, drill.opponent, board) : null;
  const winningCards = result && judgment ? (judgment.winner === 'B' ? judgment.playerB : judgment.playerA).bestFive : null;
  const correct = result && answer === (judgment && isShowdown ? judgment.winner : drill.correct);
  let pot = drill.pot;
  if (id === 'check' && result && answer === 'raise') pot += 4;
  if (id === 'fold' && (!result || answer === 'call')) pot += drill.bet * (result ? 2 : 1);
  return { drill, options, result, replay, compare, isShowdown, showOpponent, judgment, winningCards, correct, board, pot };
}
