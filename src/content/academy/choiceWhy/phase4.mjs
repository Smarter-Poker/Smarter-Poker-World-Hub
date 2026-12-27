// Why each answer choice is right or wrong, Phase 4 (see choiceWhy/phase1.mjs).

export const PHASE_4_CHOICE_WHY = {
  'what-the-flop-gave-you': {
    check: [
      'A queen pairs your queen. Ten, jack, queen, queen, ace is one pair, not a straight.',
      null,
      'A nine gives nine, ten, jack, queen, but your ace does not connect to them. You would still need a king or an eight.',
    ],
    practice: [
      null,
      'An ace leaves a gap at the king: ace, queen, jack, ten, nine is not five in a row.',
    ],
  },
  'read-the-flop': {
    check: [
      null,
      'King, seven, two are far apart and all different suits, so few hands have a draw.',
      'Ace, eight, three are far apart and all different suits, so few hands have a draw.',
    ],
    practice: [
      'King, seven and two are spread out, with no two cards of one suit. Few hands connect with it.',
      null,
    ],
  },
  'paired-and-single-suit-boards': {
    check: [
      'One club plus the three on the board makes only four. A flush needs five.',
      'A pocket pair has two cards of the same rank in different suits. At most one can be a club, so you have at most four clubs on this flop.',
      null,
    ],
    practice: [
      null,
      'Three on the board plus your one makes four diamonds. A flush needs five.',
    ],
  },
  'strongest-possible-hand': {
    check: [
      null,
      'Ace-king makes no pair and no straight on seven-six-four.',
      'Two sevens make three of a kind with the board’s seven, which is strong but not a straight.',
    ],
    practice: [
      'Pocket aces and pocket kings are pairs. On four-seven-eight they stay one pair, never a straight.',
      null,
    ],
  },
  'groups-of-hands': {
    check: [
      'One bet cannot prove one exact hand. Many hands could raise and then bet this flop.',
      null,
      'Betting again does not rule out a bluff. A bluff can bet on any street.',
    ],
    practice: [
      null,
      'A bet is one clue. Players also bet with kings, other pairs and bluffs.',
    ],
  },
  'bet-with-a-purpose': {
    check: [
      'A bluff hopes a better hand folds. You want a worse hand to call.',
      null,
      'A blind is a forced bet before the cards are dealt, not a chosen bet.',
    ],
    practice: [
      null,
      'A bluff wants better hands to fold. You hope a smaller pair calls, so you are betting for value.',
    ],
  },
  'small-flop-bet': {
    check: [
      null,
      'Fifteen is half of 30, not a third.',
      'Thirty is the whole pot, a pot-sized bet.',
    ],
    practice: [
      null,
      'Sixteen is a third of 48. A quarter is 48 divided by 4.',
    ],
  },
  'larger-bet': {
    check: [
      'No bet removes cards from the deck. The hearts are still there.',
      null,
      'Nothing guarantees the next card. A bigger bet only changes the price to continue.',
    ],
    practice: [
      'A larger bet raises the price of a call, so it does make continuing with a draw more expensive.',
      null,
    ],
  },
  'check-behind': {
    check: [
      'Checking keeps your hand. Only folding gives it up.',
      'Your check is the last action, so the round ends. Nobody can raise a check.',
      null,
    ],
    practice: [
      null,
      'Betting half the pot adds chips, so the turn would come with a bigger pot.',
    ],
  },
  'several-opponents': {
    check: [
      null,
      'If even one player calls, the hand goes on. Everyone must fold.',
      'One remaining caller keeps the hand going. All three must fold.',
    ],
    practice: [
      'One player called, so the hand continues. A bluff wins at once only if everyone folds.',
      null,
    ],
  },
  'bet-again': {
    check: [
      'A check puts no chips in, so there is nothing to call.',
      'Your preflop raise is already in the pot. No rule makes you raise again.',
      null,
    ],
    practice: [
      'No rule forces the raiser to bet again. You can check here because you face no bet.',
      null,
    ],
  },
  'build-a-pot': {
    check: [
      'Checking does not give anyone the pot. The hand just moves to the next card.',
      'Betting never guarantees anything. A later card can still change who is ahead.',
      null,
    ],
    practice: [
      'No bet guarantees a call. The opponent may still fold.',
      null,
    ],
  },
  'small-river-value-bet': {
    check: [
      'That is the worst case for a value bet: worse hands fold and better hands call.',
      null,
      'On the river all five shared cards are out. There is no turn card left to come.',
    ],
    practice: [
      null,
      'This player folds weak pairs to large bets. If you go all-in, you risk getting called only by better hands.',
    ],
  },
  'medium-hand-control': {
    check: [
      'Any bet, even a small one, adds chips to the pot.',
      'Folding gives up the pot, and nobody bet, so there is no reason to fold.',
      null,
    ],
    practice: [
      'Betting two-thirds of the pot makes the pot bigger, which you wanted to avoid.',
      null,
    ],
  },
  'big-raise-reconsider': {
    check: [
      null,
      'Your private cards never change during a hand.',
      'A raise does not add board cards. The board is the same.',
    ],
    practice: [
      null,
      'A raise suggests strength, but it does not prove the best possible hand.',
    ],
  },
  'read-the-turn-card': {
    check: [
      'With three clubs on the board, two clubs in hand already make five: a finished flush, not a draw.',
      null,
      'A full house needs three of one rank and two of another. Clubs are a suit, not a rank.',
    ],
    practice: [
      null,
      'Four leaves out one of your cards. Two private plus three shared diamonds make five.',
    ],
  },
  'bluff-with-a-draw': {
    check: [
      'Four hearts are never a flush. You need a fifth heart.',
      'Betting never earns extra cards. Everyone sees the same river.',
      null,
    ],
    practice: [
      'A call does not end your chances. The next card can still complete your straight.',
      null,
    ],
  },
  'bluff-candidate': {
    check: [
      'Opponents with two other spades can still have a lower flush.',
      null,
      'Your ace of spades does not rule out the other aces. An opponent can still hold a pair of aces.',
    ],
    practice: [
      null,
      'There is only one ace of hearts in the deck, and you hold it.',
    ],
  },
  'who-to-bluff': {
    check: [
      null,
      'No rule doubles your bet against a player who calls often.',
      'Calling never changes which river card was dealt.',
    ],
    practice: [
      'Bo has called with weak pairs at this size. A bluff needs a fold, so Bo is the harder target.',
      null,
    ],
  },
  'decide-on-the-river': {
    check: [
      'One in three compares the call with the pot before you call. Include your call: 20 of 80.',
      'One in two would mean your call is half the final pot. Your 20 is a quarter of 80.',
      null,
    ],
    practice: [
      'One third compares 15 with 45. Include your call in the final pot: 15 out of 60.',
      null,
    ],
  },
};
