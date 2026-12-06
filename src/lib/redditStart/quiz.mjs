/**
 * Guest hands on /start. The first hand is the Academy Check spot from the
 * Reddit ad. The next two are optional practice before the account gate.
 * Copy stays on chips and tournament life. No casino or gambling wording.
 */

export const START_QUIZ = Object.freeze([
  Object.freeze({
    id: 'bubble-survival',
    kicker: 'Try it yourself',
    prompt: 'You are short on chips near the bubble. What matters most in this spot?',
    options: Object.freeze([
      'The survival value of every chip.',
      'Adding chips as fast as you can.',
      'Only the size of the next pot.',
    ]),
    answerIndex: 0,
    explanation: 'Near the bubble, the chips you lose can end your tournament, and the chips you win are not worth the same amount. The survival value of every chip matters most in this spot.',
  }),
  Object.freeze({
    id: 'bubble-call-price',
    kicker: 'Hand 2',
    prompt: 'You cover the short stack near the bubble. They move all in. What do you price first?',
    options: Object.freeze([
      'The tournament life you lose if you call and lose.',
      'Only the chips you would add.',
      'Only how many players are left.',
    ]),
    answerIndex: 0,
    explanation: 'Calling off a stack near the bubble gives up your whole tournament life. That cost comes before the chips you would add.',
  }),
  Object.freeze({
    id: 'bubble-big-stack',
    kicker: 'Hand 3',
    prompt: 'You are the large stack near the bubble. A medium stack is in the big blind. What is the useful pressure?',
    options: Object.freeze([
      'They are protecting tournament life, so a wide open can fold out hands.',
      'Stack sizes do not change the hand.',
      'You should wait for a monster hand only.',
    ]),
    answerIndex: 0,
    explanation: 'A medium stack near the bubble is protecting tournament life. A wide open uses that pressure. Waiting for a monster hand gives the pressure away.',
  }),
]);

export const START_QUIZ_BY_ID = Object.freeze(
  Object.fromEntries(START_QUIZ.map((hand) => [hand.id, hand])),
);
