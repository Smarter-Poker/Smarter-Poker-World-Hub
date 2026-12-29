// Each pair is one exact, equally weighted combination conditional on the
// final bet. Never infer a range from the cards picked for one showdown.
import { resolveShowdown } from '../../../../lib/academy/showdownEvaluator.js';

export const RIVER_SPOTS = [
  {
    title: 'Top Pair On The Turn', hero: ['As', 'Qs'], board: ['Qh', '8d', '4d', '2s'],
    rivers: ['2c', '9d', 'Jc'],
    hands: [['8s', '8h'], ['4s', '4h'], ['Qc', '8c'], ['Ac', 'Qd'], ['Ad', 'Kd'], ['Jd', 'Td'], ['7d', '6d']],
    cue: 'On A Paired Board, Compare Both Pairs Before You Compare Kickers. Look For Full Houses Too.',
  },
  {
    title: 'An Overpair On The Turn', hero: ['Kc', 'Kh'], board: ['9h', '7s', '6h', '2d'],
    rivers: ['3c', '8s', 'Th'],
    hands: [['8d', '5d'], ['9s', '9c'], ['7h', '7c'], ['Ad', '9d'], ['Ah', 'Qh'], ['Jh', '8h'], ['Ac', '5c']],
    cue: 'Look For Straights Using Just One Hole Card. Even A Missed Flush Draw Can Make A Straight.',
  },
  {
    title: 'Two Draws On The Turn', hero: ['Jc', 'Tc'], board: ['Qc', '9c', '2s', '3d'],
    rivers: ['8c', 'Ks', '4c'],
    hands: [['Ac', '7c'], ['Kc', '6c'], ['Qs', 'Qd'], ['9s', '9h'], ['Jh', 'Td'], ['As', 'Qh'], ['Ad', '5d']],
    cue: 'Check Whether Your Five Best Cards Make A Straight Flush. A Higher Single Club Cannot Beat A Straight Flush.',
  },
];

export const RIVER_BETS = [22, 44, 88, 132];
export const BETTING_ROUNDS = ['Preflop', 'Flop', 'Turn', 'River'];
export const ALL_COMBOS = RIVER_SPOTS[0].hands.map((_, index) => index);
export const RIVER_POT = 88;
const PLAYER_INVESTMENT = [10, 21, 43, 43];
const BOARD_LENGTH = [0, 3, 4, 5];

export function riverAnalysis(spot, river, bet, selected) {
  if (!spot.rivers.includes(river) || !RIVER_BETS.includes(bet) || !selected.length ||
      new Set(selected).size !== selected.length || !selected.every(i => Number.isInteger(i) && spot.hands[i])) {
    throw new Error('Invalid River Decision');
  }
  const board = [...spot.board, river];
  const cases = selected.map(index => {
    const cards = spot.hands[index];
    const result = resolveShowdown(spot.hero, cards, board);
    if (result.error) throw new Error(result.error);
    return { index, cards, ...result };
  });
  const wins = cases.filter(c => c.winner === 'A').length;
  const ties = cases.filter(c => c.winner === 'split').length;
  const share = (wins + ties / 2) / cases.length;
  const afterCall = RIVER_POT + 2 * bet;
  // Compute before dividing so a break-even choice is exactly zero.
  const callEV = ((wins + ties / 2) * afterCall - bet * cases.length) / cases.length;
  return { cases, board, share, wins, ties, afterCall, callEV, breakEven: bet / afterCall };
}

// The SB's two dead chips explain the otherwise asymmetric pot. The same
// effective stack follows both players back through every street on rewind.
export function riverTable(spot, board, bet, round, choice, sample) {
  const river = round === 3;
  const called = river && choice === 'call';
  const folded = river && choice === 'fold';
  const invested = PLAYER_INVESTMENT[round];
  const stack = 43 + bet - invested;
  const pot = 2 + invested * 2 + (river ? bet : 0) + (called ? bet : 0);
  return {
    heroCards: spot.hero,
    communityCards: board.slice(0, BOARD_LENGTH[round]),
    heroStack: called ? 0 : stack,
    pot,
    villains: ['SB', 'BB', 'UTG', 'HJ', 'CO'].map(position => ({
      position,
      folded: position !== 'BB',
      stack: position === 'BB' ? (river ? 0 : stack) : position === 'SB' ? 398 : 400,
    })),
    villainHoleCards: called ? { villain_1: sample.cards } : null,
    foldedSeats: { hero: folded },
    street: called ? 'showdown' : BETTING_ROUNDS[round].toLowerCase(),
    activeActorKey: river && !choice ? 'hero' : null,
    streetBets: river && !choice ? { villain_1: bet } : null,
  };
}

// Duplicate deals share a board and price. Score the player's reasoning
// before the sampled showdown so luck cannot change the result.
export function makeRiverRound(random = Math.random) {
  const pick = list => list[Math.floor(random() * list.length)];
  const deals = RIVER_SPOTS.flatMap((spot,index) => spot.rivers.map(river => {
    const selected = ALL_COMBOS.filter(() => random() < 0.72);
    return {index,river,bet:pick(RIVER_BETS),selected:selected.length >= 3 ? selected : [...ALL_COMBOS]};
  }));
  for (let i=deals.length-1; i>0; i--) {
    const other = Math.floor(random() * (i+1));
    [deals[i],deals[other]] = [deals[other],deals[i]];
  }
  return deals;
}

export function gradeRiverRead(deal, decision, read) {
  const {index,river,bet,selected}=deal;
  const {callEV,wins,ties}=riverAnalysis(RIVER_SPOTS[index],river,bet,selected);
  if (!['call','fold'].includes(decision) || !Number.isInteger(read.wins) || !Number.isInteger(read.ties)
    || read.wins < 0 || read.ties < 0 || read.wins + read.ties > selected.length) throw Error('Invalid Range Read');
  const correct = callEV === 0 || (decision === 'call') === (callEV > 0);
  return { correct, counted:read.wins===wins && read.ties===ties, wins,ties,decision,
    missedEV:correct ? 0 : Math.abs(callEV) };
}
