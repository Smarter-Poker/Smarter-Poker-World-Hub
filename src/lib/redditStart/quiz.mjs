/**
 * Guest hands on /start. The first hand is the Academy Check spot from the
 * Reddit ad. The next two are optional practice before the signup page.
 * Copy stays on chips and tournament life in Title Case. No gambling wording.
 */

export const START_QUIZ = Object.freeze([
  Object.freeze({
    id: 'bubble-survival',
    kicker: 'Try It Yourself',
    prompt: 'You Are Short On Chips Near The Bubble. What Matters Most In This Spot?',
    options: Object.freeze([
      'The Survival Value Of Every Chip.',
      'Adding Chips As Fast As You Can.',
      'Only The Size Of The Next Pot.',
    ]),
    answerIndex: 0,
    explanation: 'Near The Bubble, The Chips You Lose Can End Your Tournament, And The Chips You Win Are Not Worth The Same Amount. The Survival Value Of Every Chip Matters Most In This Spot.',
  }),
  Object.freeze({
    id: 'bubble-call-price',
    kicker: 'Hand 2',
    prompt: 'You Cover The Short Stack Near The Bubble. They Move All In. What Do You Price First?',
    options: Object.freeze([
      'The Tournament Life You Lose If You Call And Lose.',
      'Only The Chips You Would Add.',
      'Only How Many Players Are Left.',
    ]),
    answerIndex: 0,
    explanation: 'Calling Off A Stack Near The Bubble Gives Up Your Whole Tournament Life. That Cost Comes Before The Chips You Would Add.',
  }),
  Object.freeze({
    id: 'bubble-big-stack',
    kicker: 'Hand 3',
    prompt: 'You Are The Large Stack Near The Bubble. A Medium Stack Is In The Big Blind. What Is The Useful Pressure?',
    options: Object.freeze([
      'They Are Protecting Tournament Life, So A Wide Open Can Fold Out Hands.',
      'Stack Sizes Do Not Change The Hand.',
      'You Should Wait For A Monster Hand Only.',
    ]),
    answerIndex: 0,
    explanation: 'A Medium Stack Near The Bubble Is Protecting Tournament Life. A Wide Open Uses That Pressure. Waiting For A Monster Hand Gives The Pressure Away.',
  }),
]);

export const START_QUIZ_BY_ID = Object.freeze(
  Object.fromEntries(START_QUIZ.map((hand) => [hand.id, hand])),
);
