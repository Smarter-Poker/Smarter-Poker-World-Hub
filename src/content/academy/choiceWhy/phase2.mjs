// Why each answer choice is right or wrong, Phase 2 (see choiceWhy/phase1.mjs).

export const PHASE_2_CHOICE_WHY = {
  'read-a-hand-name': {
    check: [
      'The s means suited, not spades. Suited cards can share any of the four suits.',
      'KQs names your two private cards. Shared cards are never part of a hand name like this.',
      null,
      'A pair has two cards of the same rank. A king and a queen are different ranks.',
    ],
    practice: [
      null,
      'The o means offsuit: different suits. A suited jack and ten would be written JTs.',
    ],
  },
  'name-the-first-bets': {
    check: [
      'A check puts no chips in. Here the player paid 2 to match the big blind.',
      null,
      'A three-bet is a re-raise after a raise. Nobody has raised yet.',
      'Calling 2 is not all-in unless those were the last chips, and nothing says they were.',
    ],
    practice: [
      'Putting in exactly the big blind only matches it. A raise must increase the price above 3.',
      null,
    ],
  },
  'name-bets-after-the-flop': {
    check: [
      'Blinds are forced bets posted before the cards are dealt, not bets on the flop.',
      null,
      'A limp is calling the big blind before the flop with no raise. This bet comes after the flop.',
      'A check-back is checking when you act last. You bet instead.',
    ],
    practice: [
      null,
      'Only the player who raised before the flop makes a continuation bet. You called, so your bet is not one.',
    ],
  },
  'describe-the-board': {
    check: [
      'Rainbow says nothing about ranks. King, seven and two are not close to a straight anyway.',
      'Three cards of one suit is the opposite of rainbow. Rainbow means every suit is different.',
      null,
      'Rainbow describes suits, not ranks. Seven and two are not face cards.',
    ],
    practice: [
      'Two of the cards are diamonds. A rainbow flop needs three different suits.',
      null,
    ],
  },
  'table-talk': {
    check: [
      null,
      'The pot holds chips, not folded cards.',
      'A folded hand is out of play. It does not go back to the player.',
      'Shared cards come from the deck. Folded cards never become part of the board.',
    ],
    practice: [
      null,
      'Folded cards are out of play for the rest of the hand. Only the board is shared.',
    ],
  },
  'call-with-one-chip': {
    check: [
      'Facing this bet, announce a raise before putting out one oversized chip. Without that announcement, the chip counts as a call.',
      'Nothing was said, so the chip cannot be a raise of any size.',
      null,
      'Putting chips forward is not a fold. A fold means releasing your cards.',
    ],
    practice: [
      'Eight was the bet you faced. You clearly said raise to 20, and that declaration counts.',
      null,
    ],
  },
  'bet-in-one-motion': {
    check: [
      'Saying call commits you to a call. Adding chips afterward does not turn it into a raise.',
      'Adding chips in a second motion without saying so is a string bet, and it is not allowed.',
      null,
      'Your opponent acts after you. You must state your bet on your own turn.',
    ],
    practice: [
      null,
      'Call only matches the bet. Your first clear word can bind you, so call would stop your raise.',
    ],
  },
  'say-what-you-mean': {
    check: [
      'A verbal call in turn can bind you before you know the price. Ask first.',
      null,
      'Touching another player’s cards is never allowed and does not tell you the price.',
      'Announcing a raise can bind you to raising. Ask for the amount instead.',
    ],
    practice: [
      'The dealer will not make your decision. Ask for the amount and decide yourself.',
      null,
    ],
  },
  'protect-your-cards': {
    check: [
      null,
      'Cards pushed toward the discard pile can be treated as a fold.',
      'Showing your cards gives information to players still in the hand.',
      'It is not your turn yet. Acting early can mislead players who still have to decide.',
    ],
    practice: [
      null,
      'Folding before your turn tells players still deciding that you are out.',
    ],
  },
  'show-for-the-pot': {
    check: [
      'What you say does not change your cards. The cards you show decide your hand.',
      null,
      'The cards you show determine your hand. Speak up if anyone reads them incorrectly.',
      'Naming it wrong does not cancel your hand. The cards still speak.',
    ],
    practice: [
      'Calling a straight does not create one. The cards show only one pair, so one pair counts.',
      null,
    ],
  },
  'let-each-player-decide': {
    check: [
      null,
      'Telling a player about your folded card helps one side of a live hand. That is not allowed.',
      'Announcing folded cards changes what the players still in the hand know.',
      'Showing folded cards during the hand gives away information the live players should not have.',
    ],
    practice: [
      null,
      'Your folded hearts are private. Sharing them could change a live player’s decision.',
    ],
  },
  'move-chips-clearly': {
    check: [
      'Chips thrown into the pot cannot be counted on their own, so the dealer cannot check the amount.',
      null,
      'Your chips must stay separate from every other player’s stack.',
      'Chips on top of your cards protect them but hide the amount of your call.',
    ],
    practice: [
      'Mixed into the pot, your call cannot be counted on its own.',
      null,
    ],
  },
  'ask-for-a-ruling': {
    check: [
      'Moving chips into the pot erases the evidence the dealer needs to rule.',
      null,
      'Acting out of turn adds a second problem and can affect the other players.',
      'Only the dealer moves chips during a dispute. Taking chips yourself is never allowed.',
    ],
    practice: [
      null,
      'Moving chips yourself changes the table before the dealer can check what happened.',
    ],
  },
  'keep-the-game-moving': {
    check: [
      'Advising a player in a live hand is not allowed. Each player decides alone.',
      'Showing your cards gives away information and does not speed anything up.',
      null,
      'Only the dealer handles the pot. Players never reach into it.',
    ],
    practice: [
      'Strategy advice from anyone outside the hand is not allowed during play.',
      null,
    ],
  },
  'take-your-seat-online': {
    check: [
      null,
      'A raise would say Raise. Call matches the bet and adds nothing above it.',
      'Passing without adding chips is a check. This button puts 4 chips in.',
      'Folding gives up the hand. Call keeps you in by paying 4.',
    ],
    practice: [
      null,
      'Raise to means the new total. The amount added would be 18 minus what is already in.',
    ],
  },
  'before-your-first-visit': {
    check: [
      null,
      'Nobody can know your cards in advance. They are dealt at the table.',
      'Nobody can know who will win a hand before it is played.',
      'Chip colors at other rooms do not help you get a seat at this one.',
    ],
    practice: [
      'A table number tells you where to sit, not what it costs to play.',
      null,
    ],
  },
  'join-a-live-table': {
    check: [
      'The button moves one seat each hand. Joining does not give it to you.',
      null,
      'You cannot join a hand already in progress. You enter on a later deal.',
      'Chips left by the last player are not yours. Only chips you bought play.',
    ],
    practice: [
      null,
      'A player in another game does not know this table’s rules. Ask the dealer.',
    ],
  },
  'stack-and-count-chips': {
    check: [
      'That counts only the twenty 5-value chips. The 25 chip adds more.',
      'That adds 5 for the last chip, but it is worth 25.',
      null,
      'That multiplies the 25 chip by 21. Add it once to the 100.',
    ],
    practice: [
      'That counts the chips, not their value. Five 10s are 50 and three 1s are 3.',
      null,
    ],
  },
  'optional-rules': {
    check: [
      null,
      'Running it twice does not double your bet. It deals the remaining cards twice for the same pot.',
      'Both boards count when a pot is run twice. Neither one is thrown away.',
      'Agree only after you know how it works and who must agree. Ask the dealer first.',
    ],
    practice: [
      null,
      'Running it twice splits the same pot across two boards. Nobody adds chips.',
    ],
  },
  'rehearse-first-session': {
    check: [
      null,
      'Stack color tells you nothing about the current decision.',
      'The biggest stack matters less than your cards, whose turn it is and the price.',
      'The last hand is over. The current hand needs your attention.',
    ],
    practice: [
      'The deck count does not change what this action costs you.',
      null,
    ],
  },
};
