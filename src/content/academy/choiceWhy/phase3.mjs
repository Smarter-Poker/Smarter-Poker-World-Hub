// Why each answer choice is right or wrong, Phase 3 (see choiceWhy/phase1.mjs).

export const PHASE_3_CHOICE_WHY = {
  'read-a-starting-hand-chart': {
    check: [
      'A pair needs two cards of the same rank. An ace and a king are different ranks.',
      'Different suits are written with an o, as in AKo. The s means suited.',
      null,
    ],
    practice: [
      null,
      'AQs is for an ace and queen of the same suit. Hearts and clubs are different suits.',
    ],
  },
  'compare-starting-hands': {
    check: [
      null,
      'A seven and a two are different ranks, so they are not a pair.',
      'The ace and king share a suit, but a pair needs the same rank.',
    ],
    practice: [
      'The ace and king share a suit, but they are different ranks, so they are not a pair.',
      null,
    ],
  },
  'connected-cards': {
    check: [
      'Two, three, four, seven, eight leaves a gap at five and six. That is not a straight.',
      null,
      'Seven, eight, nine, jack, king has gaps at ten and queen. That is not a straight.',
    ],
    practice: [
      null,
      'Nine, six, five, three, two has gaps. You would need a four for a straight.',
    ],
  },
  'second-best-pair': {
    check: [
      'Both players have a pair of aces. Ace-five’s five does not even play on this board, while the king does.',
      null,
      'The pairs match, but the king is higher than any side card ace-five can use, so there is no split.',
    ],
    practice: [
      'The eight is lower than the queen. With the aces tied, the higher side card plays.',
      null,
    ],
  },
  'fold-and-wait': {
    check: [
      null,
      'Folding never puts more chips in. Only chips you already bet stay in the pot.',
      'Folding costs no extra chips. Your earlier bets remain in the pot.',
    ],
    practice: [
      null,
      'A posted blind is already in the pot. Folding does not return it.',
    ],
  },
  'be-first-to-raise': {
    check: [
      null,
      'The big blind folded, so it cannot win. Posting more does not matter once you fold.',
      'No flop is dealt once only one player has cards. The hand is over.',
    ],
    practice: [
      'Calling 2 only matches the big blind, so the big blind can check and see the flop for free.',
      null,
    ],
  },
  'open-early-position': {
    check: [
      'Each player receives two private cards. Your seat changes when you act, never how many cards you get.',
      'Any player may fold on their turn, not only the button.',
      null,
    ],
    practice: [
      null,
      'Only the blinds are left when you are on the button. From the first seat, every other player still acts.',
    ],
  },
  'open-middle-position': {
    check: [
      'Your seat does not change which cards come on the flop.',
      null,
      'Two nines never beat two tens, wherever you sit. Your cards keep the same rank in every seat.',
    ],
    practice: [
      'Suits and ranks do not change with your seat. The same flush is possible from anywhere.',
      null,
    ],
  },
  'open-late-position': {
    check: [
      'The small blind acts first after the flop. The button acts after both blinds.',
      'The big blind acts after the small blind but before the button.',
      null,
    ],
    practice: [
      null,
      'The big blind is the first live seat after the button, so it acts first after the flop.',
    ],
  },
  'opening-size': {
    check: [
      null,
      'Two big blinds would be a raise to 4. Six chips divided by a 2-chip big blind is three.',
      'Six is the chip count. In big blinds it is 6 divided by 2.',
    ],
    practice: [
      'That divides by the small blind. Use the big blind of 4: 12 divided by 4 is 3.',
      null,
    ],
  },
  'face-an-opening-raise': {
    check: [
      'Queen-jack has no pair on a king-seven-two flop. Your pair of kings is ahead of it.',
      'Ace-nine has no pair here. Your pair of kings is ahead.',
      null,
    ],
    practice: [
      null,
      'A raise gives you a clue about the hands the raiser might hold. The seats still determine who acts first after the flop.',
    ],
  },
  'understand-a-re-raise': {
    check: [
      'The raise to 6 is the opening raise, the second bet. The next raise is the three-bet.',
      null,
      'The big blind is the first bet, not the three-bet.',
    ],
    practice: [
      'The first bet is the big blind. The raise to 15 comes third.',
      null,
    ],
  },
  'defend-the-big-blind': {
    check: [
      null,
      'Five is the total price. Your 2 posted chips already count toward it.',
      'Seven would put 9 in total, more than the 5 you must match.',
    ],
    practice: [
      null,
      'Fourteen is the total. Your 4-chip blind is already in, so you add 10.',
    ],
  },
  'raise-after-raise-and-call': {
    check: [
      'The caller is still in the hand and must respond to your new price too.',
      null,
      'The original raiser must respond as well. Everyone still in faces the new price.',
    ],
    practice: [
      'Your raise sets a new price for everyone still in. The caller must match 20, raise or fold.',
      null,
    ],
  },
  'think-before-calling': {
    check: [
      'Checking is not possible while facing a raise. The big blind must call, raise or fold.',
      'Folding is one choice, but the big blind may also call or raise.',
      null,
    ],
    practice: [
      null,
      'Action closes only when every player has acted on the current price. The big blind has not.',
    ],
  },
  'count-helpful-cards': {
    check: [
      'That subtracts only the two hearts in your hand. The two on the flop are visible too.',
      null,
      'Thirteen is every heart in the deck. Four of them are already visible.',
    ],
    practice: [
      'That leaves out the two clubs on the flop. Subtract all four visible clubs from 13.',
      null,
    ],
  },
  'estimate-a-draw': {
    check: [
      null,
      'Nine is the number of outs. The rule of two doubles it for one card to come.',
      'Multiplying by four is for two cards to come. With one card left, multiply by two.',
    ],
    practice: [
      null,
      'Twenty-four multiplies by four, which is for two cards to come. One card uses two.',
    ],
  },
  'price-of-a-call': {
    check: [
      'One in three compares your call with the pot before you call. Include your call: 10 of 40.',
      'One in two would mean your call is half the final pot. Your 10 is only a quarter of 40.',
      null,
    ],
    practice: [
      '33% compares 8 with 24. Include your call in the final pot: 8 out of 32.',
      null,
    ],
  },
  'beyond-one-result': {
    check: [
      null,
      'One card is a single outcome. It does not show whether the price was right.',
      'Another player’s opinion does not change the math behind the call.',
    ],
    practice: [
      null,
      'A good call can still lose. Judge it by the price and the chance you had when you called.',
    ],
  },
  'stacks-and-the-pot': {
    check: [
      'Five uses your 100-chip stack. Only 60 more can go in, because your opponent has only 60.',
      null,
      'Eight adds both stacks together. Use the smaller stack alone: 60 divided by 20.',
    ],
    practice: [
      'Six uses the larger stack. Only 45 more can go in, so divide 45 by 15.',
      null,
    ],
  },
};
