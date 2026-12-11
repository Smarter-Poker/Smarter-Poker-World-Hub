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
    context: 'You are in Seat 4 holding Pocket Aces and want to raise to 45 Chips using a single 100-Chip disc.',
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
      'Dealer Ruling: Under the universal One-Chip Rule (TDA Rule 45), a single silent oversized chip facing a bet is always a binding Call of 10 Chips, with 15 Chips change returned.',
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
        label: 'Ask the dealer to kill the player hand for staying silent',
      },
    ],
  },
  {
    id: 'clock-3-string-motion',
    number: 3,
    ruleTag: 'String Bet & Forward Motion',
    callout: 'Seat 2 announces Raise and reaches back to their stack twice.',
    context: 'Seat 2 said "Raise" without stating a dollar total, pushed out a min-raise stack, then reached back a second time for more chips.',
    correctId: 'one-motion-ruling',
    ruling:
      'Dealer Ruling: Announcing "Raise" without a number still requires all raise chips to enter in ONE continuous forward motion. Reaching back twice is a string bet, so only the first motion stands (or minimum legal raise).',
    options: [
      {
        id: 'one-motion-ruling',
        label: 'Stop the second trip: without a stated dollar total, chips must enter in one single motion',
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
    ruleTag: 'River Etiquette & Nuts Rule',
    callout: 'You hold the nuts on the river and it checks to you.',
    context: 'You are last to act on the river with the unbeatable Royal Flush after your opponent checks.',
    correctId: 'value-bet-promptly',
    ruling:
      'Dealer Ruling: Bet promptly for value without stalling. Checking back the absolute nuts last to act on the river triggers a soft-play penalty in tournaments (TDA Rule 55) and leaves free value behind.',
    options: [
      {
        id: 'value-bet-promptly',
        label: 'Announce a clear value bet promptly (never slowroll or check back the nuts last to act)',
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
    context: 'You and one opponent are all-in with no side action remaining before the river card is dealt.',
    correctId: 'table-both-cards',
    ruling:
      'Dealer Ruling: Once all betting is complete in an all-in showdown, immediately table BOTH hole cards face-up flat on the felt so the dealer can verify hands and deal the river cleanly.',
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
