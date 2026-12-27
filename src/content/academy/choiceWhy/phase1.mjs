// Why each answer choice is right or wrong, for the reader's two question
// pages in every Phase 1 lesson: the lesson check (`check`, the quickCheck)
// and the practice example (`practice`, the transferExample). Keyed by lesson
// topic (lessonRegistry.mjs). One entry per option, in the option order the
// lesson defines; `null` marks the correct option, which keeps the lesson's
// own feedback. Plain words, only terms the lesson has already taught.
// __tests__/academy-choice-explanations.law.test.mjs keeps every choice covered.

export const PHASE_1_CHOICE_WHY = {
  'meet-the-cards': {
    check: [
      null,
      'A poker hand is always exactly five cards. Two of the seven are left out.',
      'You may use your private cards, but you are not limited to them. The shared cards count too.',
    ],
    practice: [
      null,
      'A pair is two cards of the same rank. The two clubs share a suit, but a queen and a two are different ranks.',
    ],
  },
  'how-a-hand-is-won': {
    check: [
      'No more cards are dealt once everyone else has folded. The hand is already over.',
      null,
      'You can win without showing your cards when everyone else folds. The last player with cards wins with any hand.',
    ],
    practice: [
      'One opponent still holds cards and has not acted on your bet. The pot is not yours yet.',
      null,
    ],
  },
  'find-button-and-blinds': {
    check: [
      'Two chips would bring your total to 4, still short of the 6 you must match.',
      'Six is the total price. Your 2-chip blind is already in, so you only add the difference.',
      null,
      'Eight more would put 10 in front of you. That is more than calling the 6.',
    ],
    practice: [
      null,
      'Your posted small blind already counts toward the 8. Adding 8 more would put in 9.',
    ],
  },
  'follow-the-deal': {
    check: [
      null,
      'The turn is a single card. Two more would skip ahead to a five-card board at once.',
      'Three cards arrive together only on the flop. The turn adds one.',
      'Private cards are dealt once, at the start of the hand. The flop, turn and river are shared.',
    ],
    practice: [
      'The board never holds more than five shared cards. Four are out, so only one is left.',
      null,
    ],
  },
  'the-five-actions': {
    check: [
      null,
      'Calling means matching a bet. Nobody has bet this round, so there is nothing to call.',
      'A raise puts chips in, and you wanted to stay in for free.',
      'Folding gives up your hand. You wanted to keep it.',
    ],
    practice: [
      null,
      'You can check when you owe nothing to stay in. Facing a bet of 6, you must call, raise or fold.',
    ],
  },
  'spot-a-pair': {
    check: [
      null,
      'The ace only makes ace-high, the high card category. Any pair ranks above high card.',
      'Chips never decide a showdown. Only the five-card hands are compared.',
      'A split happens only when both best five-card hands are equal. A pair beats ace-high.',
    ],
    practice: [
      'King-high is only a high card hand. Your pair of threes is one step higher on the ladder.',
      null,
    ],
  },
  'stronger-hands': {
    check: [
      'A straight ranks below a flush. Five cards of one suit are harder to make than five in a row.',
      'Suits never rank above one another, and a single heart does not decide anything.',
      null,
      'Which private cards a player used does not matter. Only the final five-card hand counts.',
    ],
    practice: [
      null,
      'A flush ranks below a full house on the hand ladder, so the flush loses here.',
    ],
  },
  'best-five-cards': {
    check: [
      'You are never forced to use a private card. Here neither one improves the hand.',
      null,
      'You may use zero, one or two private cards. Using both is never required.',
      'Your hand is always five cards. Dropping a shared card would break the straight.',
    ],
    practice: [
      'Your eight and two do not improve the ace-high straight on the board, so neither one plays.',
      null,
    ],
  },
  'break-a-tie': {
    check: [
      'A king is lower than an ace. With the pairs equal, the higher side card wins.',
      null,
      'Suits never break a tie. The next highest card decides it.',
      'A split happens only when all five cards match in rank. Here the side cards differ.',
    ],
    practice: [
      null,
      'Both hands share tens and an ace, but the next card differs: your eight beats the seven, so there is no split.',
    ],
  },
  'where-an-ace-fits': {
    check: [
      null,
      'An ace-high straight is ten, jack, queen, king, ace. Here the ace sits at the low end.',
      'The highest card in this straight is the five, because the ace plays low.',
      'An ace may play low to finish a five-card run starting at ace, so this is a straight.',
    ],
    practice: [
      'Your ace plays low, which makes a five-high straight. The opponent has a seven-high straight.',
      null,
    ],
  },
  'count-your-chips': {
    check: [
      'Three is the size of the big blind, not how many big blinds you hold.',
      null,
      'That subtracts the big blind from your stack. You divide by it instead.',
      'That multiplies by the big blind. Divide 60 by 3 to count big blinds.',
    ],
    practice: [
      null,
      'Forty-eight is the chip count. In big blinds it is 48 divided by 4.',
    ],
  },
  'read-a-stack': {
    check: [
      'That counts the chips, not their value. Each chip is worth 5 or 25.',
      'That is only the twenty 5-value chips. The two 25-value chips add 50 more.',
      null,
      'That adds too much. Twenty times 5 is 100, and two times 25 is 50.',
    ],
    practice: [
      null,
      'That leaves out the four 5-value chips. They add 20 to the 75.',
    ],
  },
  'size-a-legal-raise': {
    check: [
      null,
      'Eight adds only 2 to the price of 6. A full re-raise must add at least the last raise of 4.',
      'Twelve is legal, but it is not the smallest. Ten already adds the full 4.',
      'Six only matches the current price. That is a call, not a re-raise.',
    ],
    practice: [
      null,
      'Twenty-four is a legal raise, but not the minimum. The last raise added 8, so 20 is the smallest.',
    ],
  },
  'what-all-in-means': {
    check: [
      'You can only win from each opponent what you put in yourself: 8 from each.',
      null,
      'You can win more than your own chips. Each opponent matches your 8 in the main pot.',
      'The side pot is the extra chips only the two opponents put in. You cannot win it.',
    ],
    practice: [
      'The 5-chip player cannot win the extra chips the others put in beyond 5 each.',
      null,
    ],
  },
  'choose-a-game-format': {
    check: [
      null,
      'You cannot cash out your stack in this tournament. You leave with what your finishing place pays.',
      'The dealer cannot change how the format works. Only cash-game chips can be taken with you.',
      'A cash game allows it: you may leave between hands with the chips in front of you.',
    ],
    practice: [
      'Tournament chips only measure your stack inside the event. They are not cashed out.',
      null,
    ],
  },
  'find-your-seat': {
    check: [
      null,
      'The small blind sits after the button, not before it.',
      'The big blind sits two seats after the button, not before it.',
      'The question asks for the seat before the button, not the button itself.',
    ],
    practice: [
      'The big blind comes later. After the cutoff comes the button, then the small blind.',
      null,
    ],
  },
  'whose-turn-is-it': {
    check: [
      'The button acts last after the flop, not first.',
      'After the flop, action starts with the first player left of the button, no matter who raised before the flop.',
      null,
      'Stack size never changes the order of action. Seats decide who goes first.',
    ],
    practice: [
      null,
      'The button acts last after the flop. The first player still in, left of the button, acts first.',
    ],
  },
  'why-acting-last-helps': {
    check: [
      'There is nothing to call. A check puts no chips in.',
      null,
      'Folding gives up the hand. You wanted to see the turn.',
      'Blinds are posted only before the cards are dealt, never on the flop.',
    ],
    practice: [
      'You cannot check while facing a bet. You must call, raise or fold.',
      null,
    ],
  },
  'play-from-the-button': {
    check: [
      null,
      'With only the big blind and button left, the big blind acts first after the flop.',
      'Chip count never changes who acts last.',
      'Order after the flop follows the seats, not who called before the flop.',
    ],
    practice: [
      null,
      'The button acts last after the flop, so the cutoff acts first.',
    ],
  },
  'hands-by-position': {
    check: [
      'Card ranks never change with your seat. Your cards are worth the same anywhere.',
      'Nobody sees the flop before choosing. You decide before the flop like everyone else.',
      null,
      'The blinds are never forced to call a raise. They may fold.',
    ],
    practice: [
      'Everyone before you folded. Only the small blind and big blind are left to act.',
      null,
    ],
  },
};
