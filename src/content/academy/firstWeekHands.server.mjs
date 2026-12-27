/**
 * POKER ACADEMY: FIRST WEEK AT THE TABLES, THE DAILY HANDS (server only)
 * ===========================================================================
 * One hand to review per day of the First Week plan
 * (src/content/academy/firstWeekPlan.mjs). The key and the explanation stay
 * here; the plan API delivers each hand without them and returns them after
 * the learner completes the day.
 * ===========================================================================
 */

import { createHash } from 'node:crypto';

const RAW = [
  {
    day: 1,
    id: 'fw-1',
    prompt: 'You saved a 60-minute time limit and a stop-loss of 2 buy-ins. After 40 minutes you have lost 2 buy-ins, and you feel the cards are about to turn. What now?',
    options: [
      { id: 'a', label: 'End the session and review a few hands later' },
      { id: 'b', label: 'Play until the 60 minutes are up' },
      { id: 'c', label: 'Buy in once more to win it back' },
    ],
    correctOptionId: 'a',
    explanation: 'The stop-loss is the limit you set before the session so that a bad run would not decide for you. You reached it, so the session ends now, whatever time is left.',
  },
  {
    day: 2,
    id: 'fw-2',
    prompt: 'Six players are seated. Before the flop you are the first to act, right after the big blind, with the king of clubs and seven of diamonds. What is the standard play?',
    visual: { heroCards: ['Kc', '7d'] },
    options: [
      { id: 'a', label: 'Fold' },
      { id: 'b', label: 'Call the big blind' },
      { id: 'c', label: 'Raise' },
    ],
    correctOptionId: 'a',
    explanation: 'King-seven of different suits is a weak hand, and from the first seat five players still act after you. Fold it here and play stronger hands from the early seats.',
  },
  {
    day: 3,
    id: 'fw-3',
    prompt: 'The blinds are 1 and 2 and everyone has 200 chips. Everyone folds to you on the button. You hold the ace of spades and nine of spades. What is the standard play?',
    visual: { heroCards: ['As', '9s'] },
    options: [
      { id: 'a', label: 'Call 2 to see a cheap flop' },
      { id: 'b', label: 'Raise to about 5' },
      { id: 'c', label: 'Go all in for 200' },
      { id: 'd', label: 'Fold' },
    ],
    correctOptionId: 'b',
    explanation: 'Raising ace-nine suited to 5 chips can win the blinds immediately. Limping keeps your position on the button but lets the big blind check for free. If you see a flop here, you act after the blinds.',
  },
  {
    day: 4,
    id: 'fw-4',
    prompt: 'On the turn you have a flush draw with 9 cards that complete it and one card to come. The pot is 100 and your opponent bets 100. Assume only these nine cards win and there are no ties. Do the pot odds alone justify a call?',
    visual: { heroCards: ['Ah', '6h'], board: ['Kh', '9h', '3c', '2d'] },
    options: [
      { id: 'a', label: 'No. You must win a third of the time, and the draw hits only about one time in five' },
      { id: 'b', label: 'Yes. A flush draw is always worth a call' },
      { id: 'c', label: 'Yes. You need to win only one time in ten' },
    ],
    correctOptionId: 'a',
    explanation: 'A call of 100 makes the final pot 300 if there is no more betting. You need 100 divided by 300, or one third. Nine of the 46 unseen cards win, about 19.6%. The direct price favors folding.',
  },
  {
    day: 5,
    id: 'fw-5',
    prompt: 'On the river you hold the ace of hearts and king of diamonds. The board is king of spades, 8 of clubs, 4 of hearts, 2 of diamonds, 6 of spades. Your opponent calls almost every bet and checks to you. What is the best play?',
    visual: { heroCards: ['Ah', 'Kd'], board: ['Ks', '8c', '4h', '2d', '6s'] },
    options: [
      { id: 'a', label: 'Bet for value, about half the pot' },
      { id: 'b', label: 'Check, because they might have a better hand' },
      { id: 'c', label: 'Bet tiny so they fold their weak hands' },
    ],
    correctOptionId: 'a',
    explanation: 'Top pair with the best kicker is a strong hand on this board, and a player who calls a lot will call with many worse hands. Bet so those worse hands pay you.',
  },
  {
    day: 6,
    id: 'fw-6',
    prompt: 'You hold the queen of spades and queen of diamonds. The board is ace of clubs, jack of hearts, 7 of diamonds, 4 of spades, 2 of clubs. You bet the river, and a quiet player who has only called all night raises big. What is usually best?',
    visual: { heroCards: ['Qs', 'Qd'], board: ['Ac', 'Jh', '7d', '4s', '2c'] },
    options: [
      { id: 'a', label: 'Fold' },
      { id: 'b', label: 'Call, because queens are a big pair' },
      { id: 'c', label: 'Raise again' },
    ],
    correctOptionId: 'a',
    explanation: 'With an ace on the board, your queens are one pair that loses to any ace. A sudden big raise from a quiet player usually means a strong hand. Folding one pair here saves chips.',
  },
  {
    day: 7,
    id: 'fw-7',
    prompt: 'In a cash game you got all your chips in before the flop with two aces against two kings, and you lost when a king came on the river. Was your decision a mistake?',
    visual: { heroCards: ['As', 'Ah'], villainCards: ['Kc', 'Kd'] },
    options: [
      { id: 'a', label: 'No. Aces win about four times out of five here, so it was a good decision with a bad result' },
      { id: 'b', label: 'Yes. You lost, so you should have folded' },
      { id: 'c', label: 'Yes. You should never go all in before the flop' },
    ],
    correctOptionId: 'a',
    explanation: 'Judge the decision by what you knew when you made it. Two aces against two kings win roughly 80 percent of the time, so getting the chips in was right. Losing one of these is variance, not a mistake.',
  },
];

export const FIRST_WEEK_HANDS = Object.freeze(RAW.map((hand) => {
  const digest = createHash('sha256').update(JSON.stringify([hand.id, hand.prompt, hand.options])).digest('hex');
  return Object.freeze({ ...hand, versionId: `${hand.id}@${digest}` });
}));

export function firstWeekHandForDay(day) {
  return FIRST_WEEK_HANDS.find((hand) => hand.day === Number(day)) || null;
}

/** A day's hand without its key or explanation. */
export function publicFirstWeekHand(hand) {
  if (!hand) return null;
  return { id: hand.id, day: hand.day, prompt: hand.prompt, visual: hand.visual || null,
    options: hand.options.map((option) => ({ id: option.id, label: option.label })) };
}
