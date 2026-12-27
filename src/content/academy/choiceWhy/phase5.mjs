// Why each answer choice is right or wrong, Phase 5 (see choiceWhy/phase1.mjs).

export const PHASE_5_CHOICE_WHY = {
  'playing-patterns': {
    check: [
      'You cannot see their cards, so “always weak” is a guess, not something you saw.',
      'You have not seen every river, so “never” goes beyond what you observed.',
      null,
    ],
    practice: [
      null,
      '“Never folds” claims every hand. You have only seen some of them.',
    ],
  },
  'frequent-callers': {
    check: [
      'No rule forces anyone to call. They may still fold.',
      null,
      'Betting never changes your cards. Top pair stays top pair.',
    ],
    practice: [
      'If every worse hand folds, your strong pair wins nothing extra. You want worse hands to call.',
      null,
    ],
  },
  'selective-opponents': {
    check: [
      null,
      'A re-raise suggests strength, but many strong hands besides two aces can do it.',
      'Folding a lot earlier points toward strength now, not a bluff.',
    ],
    practice: [
      null,
      'One action cannot identify exact cards. Other strong hands re-raise too.',
    ],
  },
  'frequent-raisers': {
    check: [
      'Players who raise often still get strong hands. Their bets are not all bluffs.',
      null,
      'Frequent bets can include weaker hands and bluffs. You still need to judge this particular bet.',
    ],
    practice: [
      'An aggressive player still gets dealt strong hands and bets them.',
      null,
    ],
  },
  'comfortable-table': {
    check: [
      'Pace never changes the cards. Everyone gets the same deck at both tables.',
      'Pace does matter while learning: too fast and you miss the bet and the price.',
      null,
    ],
    practice: [
      null,
      'A rushed table leaves no time to see who acts and what it costs.',
    ],
  },
  'cash-games-and-tournaments': {
    check: [
      'Twenty uses the old big blind of 100. Divide by the new big blind of 200.',
      null,
      'Forty divides by the small blind. Use the big blind of 200.',
    ],
    practice: [
      'Twenty uses the old big blind of 60. The new big blind is 120.',
      null,
    ],
  },
  'tournament-stack': {
    check: [
      null,
      'Three would mean a big blind of 1,000. Divide 3,000 by 100.',
      'Three hundred divides by 10, not by the big blind of 100.',
    ],
    practice: [
      null,
      'Twenty-four divides by 100. The big blind here is 200.',
    ],
  },
  'short-stack': {
    check: [
      'Three big blinds is what you put in, not what is left.',
      'You started with eight big blinds and put three in the pot. Five remain.',
      null,
    ],
    practice: [
      'Nobody can know the flop before raising. Plan for what opponents can do instead.',
      null,
    ],
  },
  'money-bubble': {
    check: [
      null,
      'With five places paid and six players left, the next player out finishes sixth and is not paid.',
      'Busting means you have no chips left. A tournament has no way back in by waiting.',
    ],
    practice: [
      null,
      'Tournament chips are not worth a fixed amount of cash each. Prizes go by finishing place.',
    ],
  },
  'final-table': {
    check: [
      'Nine hands would be a full nine-player table. With four players it comes around every four.',
      null,
      'Every other hand would be a table of two players.',
    ],
    practice: [
      'Six hands would be a six-player table. With three players, every role comes around every three hands.',
      null,
    ],
  },
  'play-budget': {
    check: [
      'Doubling the limit to chase a loss is the habit a budget exists to stop.',
      'Playing on until you win a pot ignores the limit you set.',
      null,
    ],
    practice: [
      null,
      'Adding more automatically turns your limit into no limit at all.',
    ],
  },
  'ups-and-downs': {
    check: [
      null,
      'Aces start ahead of any smaller pair. The shared cards changed the result.',
      'Aces are the strongest starting hand. One loss does not change that.',
    ],
    practice: [
      'Being ahead is not a guarantee. The remaining cards can still change who wins.',
      null,
    ],
  },
  'review-the-decision': {
    check: [
      'The river was unknown when you called, so it cannot judge the call.',
      null,
      'Winning or losing one hand mixes luck into the result.',
    ],
    practice: [
      null,
      'Winning once includes luck. Paying too much for a draw loses over many hands.',
    ],
  },
  'know-when-to-pause': {
    check: [
      'Raising without looking at your cards is exactly the chase a pause should stop.',
      null,
      'Raising your limit after a loss is chasing it. Keep the limit you set.',
    ],
    practice: [
      'A bigger bet right away feeds the urge to win back the last pot.',
      null,
    ],
  },
  'prepare-and-reflect': {
    check: [
      null,
      'A final chip count does not show how you used the skill you practiced.',
      'Someone else’s pot does not tell you how you made your own decisions.',
    ],
    practice: [
      null,
      'A result in chips does not say what to do differently next time.',
    ],
  },
  'hand-checklist': {
    check: [
      null,
      'The last pot is over. The new card changes the current hand.',
      'Your seat did not change. The board did.',
    ],
    practice: [
      'The river is the fifth and final card on this board.',
      null,
    ],
  },
  'record-a-hand': {
    check: [
      'A large pot gives no positions, bets or stacks to replay the decision.',
      'Calling it good says nothing about what happened or why.',
      null,
    ],
    practice: [
      null,
      'The pot size alone leaves out the board, the bet and the positions you need to review the call.',
    ],
  },
  'five-common-decisions': {
    check: [
      'No action changes which card comes next.',
      null,
      'Calling never changes your cards. You still have three eights.',
    ],
    practice: [
      'A raise can do both: weaker made hands may call, and draws pay more to see the next card.',
      null,
    ],
  },
  'five-new-situations': {
    check: [
      'Any player may bet with any cards. No pair is needed.',
      'Checking does not give up the pot. You keep your cards and see the next card.',
      null,
    ],
    practice: [
      null,
      'One opponent still has cards. The pot is not yours until they fold or you win at showdown.',
    ],
  },
  'first-real-session': {
    check: [
      null,
      'Staying until you are even lets the losses decide for you, which the stop-loss is meant to prevent.',
      'A bigger game to win back losses risks more money while you are already behind.',
    ],
    practice: [
      null,
      'Bringing extra to chase losses can turn one bad night into a bigger one.',
    ],
  },
};
