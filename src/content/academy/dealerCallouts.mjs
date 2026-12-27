/**
 * The five spoken dealer shot-clock callouts in the First Night walkthrough.
 * Kept apart from the component so the voice pipeline can record each
 * callout (scripts/academy-voice, phrase key dealer:<id>).
 */

export const DEALER_SHOT_CLOCK_CALLOUTS = Object.freeze([
  {
    id: 'clock-1-action-seat4',
    number: 1,
    ruleTag: 'Verbal Protection & Raising',
    callout: 'Action is on Seat 4. Fifteen Chips to call.',
    context: 'In this no-limit tournament, Seat 4 faces an opening bet of 15. You hold pocket aces and want to raise to 45 with one chip worth 100.',
    correctId: 'announce-raise-45',
    ruling:
      'Dealer Ruling: Saying "Raise to 45" clearly before touching chips locks your exact raise size and protects you from the One-Chip Rule.',
    options: [
      {
        id: 'announce-raise-45',
        label: 'Say "Raise to 45" clearly in turn, then set your 100-Chip disc across the line',
      },
      {
        id: 'silent-100',
        label: 'Stay silent and toss your single 100-Chip disc forward expecting a raise',
      },
      {
        id: 'call-then-raise',
        label: 'Say "I call 15 and raise 30 more" while counting two stacks',
      },
      {
        id: 'wait-for-change',
        label: 'Slide your cards forward first to show you have a strong hand',
      },
    ],
  },
  {
    id: 'clock-2-single-25-chip',
    number: 2,
    ruleTag: 'TDA One-Chip Rule',
    callout: 'Player tosses a single 25-Chip disc across the line silently facing a 10-Chip bet.',
    context: 'Action is on you next and the opponent did not speak before dropping the single 25-Chip disc.',
    correctId: 'binding-call-10',
    ruling:
      'Dealer Ruling: TDA Rule 46 makes this a call of 10. The dealer returns 15 in change because the player put in one oversized chip without declaring a raise.',
    options: [
      {
        id: 'binding-call-10',
        label: 'Treat it as a binding 10-Chip Call (dealer returns 15 Chips change) and act on a 10-Chip bet',
      },
      {
        id: 'auto-raise-25',
        label: 'Treat it as an automatic raise to 25 Chips because the chip value is 25',
      },
      {
        id: 'min-raise-20',
        label: 'Force a legal minimum raise to 20 Chips automatically',
      },
      {
        id: 'dead-hand',
        label: 'Ask the dealer to kill the hand because the player stayed silent',
      },
    ],
  },
  {
    id: 'clock-3-string-motion',
    number: 3,
    ruleTag: 'String Bet & Forward Motion',
    callout: 'Seat 2 announces Raise and reaches back to their stack twice.',
    context: 'In a no-limit tournament, Seat 2 says “raise” without an amount, puts out a full minimum raise, then reaches back to add chips.',
    correctId: 'one-motion-ruling',
    ruling:
      'Dealer Ruling: The minimum raise stands. Under TDA Rule 44, the player had to put out the whole raise in one motion or announce the total in advance.',
    options: [
      {
        id: 'one-motion-ruling',
        label: 'Stop the second motion and leave the first full raise in place',
      },
      {
        id: 'unlimited-trips',
        label: 'Allow unlimited trips back to the stack once the word "Raise" is spoken',
      },
      {
        id: 'downgrade-fold',
        label: 'Force Seat 2 to fold their hand immediately for a string motion',
      },
      {
        id: 'force-all-in',
        label: 'Require Seat 2 to put their entire remaining stack all-in',
      },
    ],
  },
  {
    id: 'clock-4-river-nuts',
    number: 4,
    ruleTag: 'River Value And Fair Play',
    callout: 'You hold the nuts on the river and it checks to you.',
    context: 'You hold A♠ K♠ on Q♠ J♠ 10♠ 4♦ 2♣. Your opponent checks and may call with a smaller flush. Which action can earn more chips?',
    correctId: 'value-bet-promptly',
    ruling:
      'Dealer Ruling: A value bet can earn a call from a smaller flush. Under TDA Rule 71, checking behind here carries no automatic penalty. The tournament director considers the circumstances when assessing possible soft play.',
    options: [
      {
        id: 'value-bet-promptly',
        label: 'Make a clear value bet without stalling',
      },
      {
        id: 'check-back-friendly',
        label: 'Check back smoothly to avoid embarrassing your opponent',
      },
      {
        id: 'tank-30-seconds',
        label: 'Pretend to agonize for 30 seconds before flipping your cards over early',
      },
      {
        id: 'show-one-card',
        label: 'Flash one Ace to your neighbor and ask if you should bet',
      },
    ],
  },
  {
    id: 'clock-5-all-in-turn',
    number: 5,
    ruleTag: 'All-In Card Reveal',
    callout: 'Two players are all-in on the turn and the dealer asks to see cards.',
    context: 'In a Hold’em tournament you and one opponent are all-in. No one can bet again, and the river has not been dealt.',
    correctId: 'table-both-cards',
    ruling:
      'Dealer Ruling: Under TDA Rule 17, once a player is all-in and all betting is finished, every remaining hand must be shown. Turn both cards face-up before the dealer deals the river.',
    options: [
      {
        id: 'table-both-cards',
        label: 'Immediately table both hole cards face-up flat on the felt before the river lands',
      },
      {
        id: 'hide-until-river',
        label: 'Keep your cards face-down until after the river card hits the board',
      },
      {
        id: 'verbally-announce-only',
        label: 'Verbally announce your hand without turning your cards face-up',
      },
      {
        id: 'toss-toward-muck',
        label: 'Slide your cards face-down toward the dealer so only the dealer sees them',
      },
    ],
  },
]);
