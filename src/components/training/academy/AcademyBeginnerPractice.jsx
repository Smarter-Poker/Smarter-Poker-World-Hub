import React, { useEffect, useState } from 'react';
import AcademyLessonCard from './AcademyLessonCard';
import Chip from '../Chip';
import { orderedPracticeOptions } from './practiceOrder.mjs';
import { topicForLessonId } from '../../../content/academy/lessonRegistry.mjs';
import AcademyChoiceMark from './AcademyChoiceMark';
import { overlayPractice } from '../../../content/academy/es/overlay.mjs';
import { academyUi } from '../../../content/academy/es/readerUi.mjs';
import { loadSpanishPractice } from '../../../content/academy/es/loadSpanish.mjs';

// Practice sequences keyed by lesson topic (lessonRegistry.mjs). The list in
// beginnerPracticeLessons.mjs names the same topics.
const PRACTICE = Object.freeze({
  'meet-the-cards': {
    title: 'Read A Card And Find A Pair',
    rounds: [
      {
        prompt: 'What does the A tell you on this card?',
        cards: [{ rank: 'A', suit: 's' }],
        options: ['Its rank', 'Its suit', 'Its chip value'],
        answer: 0,
        hint: 'Look at the letter and the shape separately. Which one changes when a king becomes an ace?',
        feedback: 'A is the rank. The spade shape is the suit.',
      },
      {
        prompt: 'Which suit is on this card?',
        cards: [{ rank: '7', suit: 'h' }],
        options: ['Spades', 'Hearts', 'Diamonds', 'Clubs'],
        answer: 1,
        hint: 'Look at the small shape next to the seven. The shape names the suit.',
        feedback: 'The heart shape tells you this card is hearts.',
      },
      {
        prompt: 'Which two cards make one pair?',
        cards: [{ rank: '4', suit: 's' }, { rank: 'K', suit: 's' }, { rank: '4', suit: 'd' }],
        options: ['The two fours', 'The two spades', 'The king and the diamond'],
        answer: 0,
        hint: 'Look for the same number or letter on two cards.',
        feedback: 'The four of spades and four of diamonds have the same rank. Together they make one pair.',
      },
    ],
  },
  'how-a-hand-is-won': {
    title: 'Follow One Hand To Its End',
    rounds: [
      {
        prompt: 'Everyone else folds. What happens to the pot?',
        options: ['You collect it now', 'The dealer must show all five shared cards'],
        answer: 0,
        hint: 'Count how many players still have cards after everyone else folds.',
        feedback: 'When you are the last player with cards, you win the pot without a showdown.',
      },
      {
        prompt: 'Two players remain after betting ends. What happens next?',
        options: ['They compare their best five cards', 'The player with the most chips wins'],
        answer: 0,
        hint: 'At showdown, compare the cards each player can use.',
        feedback: 'At showdown, each player makes their best five-card hand. The stronger hand wins. If their hands tie, they split the pot.',
      },
    ],
  },
  'find-button-and-blinds': {
    title: 'Find The Button And Blinds',
    rounds: [
      {
        prompt: 'At a six-player table, the dealer button sits one seat to your right. Which forced bet do you post this hand?',
        options: ['No blind this hand', 'The small blind', 'The big blind'],
        answer: 1,
        hint: 'Count clockwise from the button. The first seat to its left posts the small blind.',
        feedback: 'You sit one seat clockwise from the button, so you post the small blind.',
      },
      {
        prompt: 'The game is 1/2. How many chips does the big blind post before the cards are dealt?',
        options: ['1 chip', '2 chips', '3 chips'],
        answer: 1,
        hint: 'Stakes are written as small blind, then big blind.',
        feedback: 'In a 1/2 game the small blind posts 1 chip and the big blind posts 2.',
      },
      {
        prompt: 'You posted a 2-chip big blind. Another player makes the price 6. How many more chips do you add to call?',
        chips: [{ denomination: 1, count: 2 }],
        options: ['2 chips', '4 chips', '6 chips'],
        answer: 1,
        hint: 'The 2 chips you posted already count toward the 6.',
        feedback: 'Your blind counts as part of your bet. Add 4 more to make 6.',
      },
      {
        prompt: 'The hand ends and the same players stay in their seats. Which way does the dealer button move?',
        options: ['One seat clockwise, to the left', 'To the player who won the pot', 'It stays in the same seat'],
        answer: 0,
        hint: 'With the same players at the table, everyone takes turns posting the blinds.',
        feedback: 'Here the button moves one seat clockwise, and the blinds move with it.',
      },
    ],
  },
  'follow-the-deal': {
    title: 'Follow The Deal',
    rounds: [
      {
        prompt: 'These three shared cards were just turned up together. Which street is this?',
        cards: [{ rank: 'Q', suit: 'd' }, { rank: '6', suit: 's' }, { rank: '2', suit: 'h' }],
        options: ['The turn', 'The flop', 'The river'],
        answer: 1,
        hint: 'The first three community cards appear together. The turn and river each add one card.',
        feedback: 'Three shared cards at once make the flop. A betting round follows.',
      },
      {
        prompt: 'The turn has added a fourth shared card. How many shared cards are still to come?',
        cards: [{ rank: 'Q', suit: 'd' }, { rank: '6', suit: 's' }, { rank: '2', suit: 'h' }, { rank: 'T', suit: 'c' }],
        options: ['Two more', 'None', 'One more, the river'],
        answer: 2,
        hint: 'The board stops at five shared cards.',
        feedback: 'The river is the fifth and last shared card. If two or more players remain after the final bets, they go to showdown.',
      },
      {
        prompt: 'What does the dealer do just before turning up the flop, the turn and the river?',
        options: ['Burns one card face down', 'Shows each player one card', 'Shuffles the deck again'],
        answer: 0,
        hint: 'The top card is moved aside so nobody can use a glimpse of it.',
        feedback: 'In a standard live deal, the dealer burns one card face down before each of those streets. That makes three if the hand reaches the river.',
      },
      {
        prompt: 'A hand reaches the river. How many betting rounds can it have had?',
        options: ['Four: preflop, flop, turn and river', 'Three: flop, turn and river', 'One, after all five cards are out'],
        answer: 0,
        hint: 'The first betting round happens before any shared cards appear.',
        feedback: 'There is a betting round preflop and one after each new set of shared cards: four in all.',
      },
    ],
  },
  'the-five-actions': {
    title: 'Choose A Legal Action',
    rounds: [
      {
        prompt: 'Nobody has bet on this flop and it is your turn. Which two actions are you choosing between?',
        options: ['Call or raise', 'Check or bet', 'Call or fold'],
        answer: 1,
        hint: 'With no bet to match, there is nothing to call.',
        feedback: 'With no bet in front of you, you can check for free or make the first bet.',
      },
      {
        prompt: 'An opponent bets 6 and you have put in nothing this round. Which action is no longer allowed?',
        options: ['Call', 'Raise', 'Check', 'Fold'],
        answer: 2,
        hint: 'Checking means putting in nothing. Is that enough to stay in now?',
        feedback: 'Facing a bet, you must call, raise or fold. Checking is only allowed when there is nothing to match.',
      },
      {
        prompt: 'An opponent bets 6 and you have put in nothing this round. How many chips is a call?',
        options: ['6 chips', '0 chips', '12 chips'],
        answer: 0,
        hint: 'A call matches the current bet, no more and no less.',
        feedback: 'Calling puts in exactly 6 to match the bet.',
      },
      {
        prompt: 'You are the big blind. Everyone else only called your blind. Which action sees the flop without adding chips?',
        options: ['Fold', 'Call', 'Check'],
        answer: 2,
        hint: 'You already put in the full price when you posted your big blind.',
        feedback: 'Nobody raised, so you owe nothing more. Check to see the flop without paying more.',
      },
    ],
  },
  'count-your-chips': {
    title: 'Count One Chip Stack',
    rounds: [
      {
        prompt: 'Five chips are worth 1 each, four are worth 5 each and two are worth 25 each. What is their total value?',
        chips: [
          { denomination: 1, count: 5 },
          { denomination: 5, count: 4 },
          { denomination: 25, count: 2 },
        ],
        options: ['45', '75', '100'],
        answer: 1,
        hint: 'Multiply each chip value by its count, then add the three amounts.',
        feedback: 'The eleven chips are worth 5 + 20 + 50, or 75 in total.',
      },
      {
        prompt: 'You have 60 chips. The big blind is 3. How many big blinds is your stack?',
        options: ['20 big blinds', '57 big blinds', '180 big blinds'],
        answer: 0,
        hint: 'Count how many groups of three fit into sixty.',
        feedback: 'Divide your stack by the big blind: 60 divided by 3 is 20.',
      },
    ],
  },
  'choose-a-game-format': {
    title: 'Choose The Game Type',
    rounds: [
      {
        prompt: 'Which game usually raises its blinds over time?',
        options: ['A tournament', 'A cash game'],
        answer: 0,
        hint: 'Think about which game needs the field to shrink as the event goes on.',
        feedback: 'Tournament blinds rise on a schedule. Cash-game blinds usually stay the same.',
      },
      {
        prompt: 'Which game lets you leave between hands with your chips?',
        options: ['A cash game', 'A tournament still in progress'],
        answer: 0,
        hint: 'Think about which game lets you exchange your remaining stack when you leave.',
        feedback: 'In a cash game, you can cash out between hands. You cannot cash out tournament chips when you leave.',
      },
    ],
  },
  'read-a-stack': {
    title: 'Count A Stack By Its Groups',
    rounds: [
      {
        prompt: 'A stack holds twenty chips, each worth 5. What is the stack worth?',
        chips: [{ denomination: 5, count: 20 }],
        options: ['25', '100', '200'],
        answer: 1,
        hint: 'Multiply the number of chips by the value of each one.',
        feedback: 'The stack holds 20 chips worth 5 each. Its total value is 100.',
      },
      {
        prompt: 'Add two more chips worth 5 each to that stack. What is the new total?',
        chips: [
          { denomination: 5, count: 20 },
          { denomination: 5, count: 2 },
        ],
        options: ['110', '120', '210'],
        answer: 0,
        hint: 'Start with the original hundred, then add five twice.',
        feedback: 'The stack is worth 100. The two extra chips add 10, for 110 total.',
      },
    ],
  },
  'read-a-starting-hand-chart': {
    title: 'Read The Starting-Hand Chart',
    rounds: [
      {
        prompt: 'On a 13 by 13 starting-hand chart, where do the pocket pairs sit?',
        options: ['Above the diagonal', 'On the diagonal from AA down to 22', 'Below the diagonal'],
        answer: 1,
        hint: 'A pair has two cards of the same rank, so its row and column show the same number or letter.',
        feedback: 'All 13 pocket pairs run down the diagonal, from AA at the top left to 22 at the bottom right.',
      },
      {
        prompt: 'Row A meets column K above the diagonal. Which hand is in that square?',
        cards: [{ rank: 'A', suit: 's' }, { rank: 'K', suit: 's' }],
        options: ['AKo', 'AA', 'AKs'],
        answer: 2,
        hint: 'Above the diagonal is the suited side of the chart.',
        feedback: 'Above the diagonal is suited, so row A, column K is AKs. The same ranks below the diagonal are AKo.',
      },
      {
        prompt: 'How many ways can you be dealt one suited hand, such as AKs?',
        options: ['4', '6', '12', '16'],
        answer: 0,
        hint: 'Both cards must share a suit, and there are four suits.',
        feedback: 'One combination per suit: spades, hearts, diamonds and clubs. That is 4.',
      },
      {
        prompt: 'How many ways can you be dealt one offsuit hand, such as AKo?',
        options: ['4', '6', '12', '16'],
        answer: 2,
        hint: 'There are 4 aces and 4 kings, which pair up 16 ways. Take away the suited ones.',
        feedback: '16 ace-king pairings minus the 4 suited ones leaves 12 offsuit combinations.',
      },
      {
        prompt: 'How many ways can you be dealt one pocket pair, such as AA?',
        options: ['4', '6', '12'],
        answer: 1,
        hint: 'Count the different pairs of suits you can pick from four aces.',
        feedback: 'Four aces can be paired 6 ways, so every pocket pair has 6 combinations.',
      },
      {
        prompt: 'You hold the ace of spades. How many combinations of AA can an opponent still hold?',
        cards: [{ rank: 'A', suit: 's' }],
        options: ['6', '1', '3'],
        answer: 2,
        hint: 'Only three aces are left for anyone else. Count the ways to pick two of them.',
        feedback: 'With one ace in your hand, three aces remain, and they pair up only 3 ways.',
      },
    ],
  },
  'compare-starting-hands': {
    title: 'Sort Hands Into Tiers',
    rounds: [
      {
        prompt: 'Which of these starting hands is already a made pair?',
        cards: [{ rank: '7', suit: 'h' }, { rank: '7', suit: 'c' }],
        options: ['Ace-king of hearts', 'Seven of hearts and seven of clubs', 'Queen-jack of different suits'],
        answer: 1,
        hint: 'A pair needs two cards of the same rank. A shared suit is not a pair.',
        feedback: 'The two sevens are already a pair before any shared card appears.',
      },
      {
        prompt: 'Which tier does AKo belong to?',
        options: ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 5'],
        answer: 0,
        hint: 'Tier 1 is AA, KK, QQ, JJ and both versions of ace-king.',
        feedback: 'AKo sits in Tier 1 with AA, KK, QQ, JJ and AKs. In this chart, open with it when everyone folds to you.',
      },
      {
        prompt: 'Which tier does KJo belong to?',
        options: ['Tier 1', 'Tier 2', 'Tier 3', 'Tier 5'],
        answer: 2,
        hint: 'KQo is Tier 2. One step weaker offsuit kings come next.',
        feedback: 'KJo is a Tier 3 hand: a good open from middle and late seats, not from the first seat.',
      },
      {
        prompt: 'Which of these hands is Tier 5, a fold from almost every seat?',
        options: ['T9s', '55', 'K5o'],
        answer: 2,
        hint: 'Tier 5 holds the disconnected offsuit hands that rarely make a strong pair.',
        feedback: 'K5o is disconnected and offsuit, a Tier 5 fold. T9s is Tier 3 and 55 is Tier 4.',
      },
      {
        prompt: 'How much more often are you dealt AKo than AKs?',
        options: ['Twice as often', 'Three times as often', 'Just as often'],
        answer: 1,
        hint: 'Compare 12 offsuit combinations with 4 suited ones.',
        feedback: '12 combinations against 4: you get AKo three times as often as AKs.',
      },
    ],
  },
  'open-early-position': {
    title: 'Open From The First Seat',
    rounds: [
      {
        prompt: 'At a six-player table you are under the gun. How many players still act after you before the flop?',
        options: ['Two', 'Three', 'Five'],
        answer: 2,
        hint: 'Under the gun is the first seat to act. Count everyone else at the table.',
        feedback: 'Five players still act behind you, so someone may have a strong hand.',
      },
      {
        prompt: 'Six-player table, you are under the gun with king-jack of different suits. Raise or fold?',
        cards: [{ rank: 'K', suit: 'd' }, { rank: 'J', suit: 'c' }],
        options: ['Raise', 'Fold'],
        answer: 1,
        hint: 'The only offsuit hands in the under the gun list are AKo, AQo, AJo and KQo.',
        feedback: 'KJo is missing from the under the gun list. Fold it and wait for a later seat.',
      },
      {
        prompt: 'Six-player table, you are under the gun with two sixes. Raise or fold?',
        cards: [{ rank: '6', suit: 's' }, { rank: '6', suit: 'h' }],
        options: ['Raise', 'Fold'],
        answer: 0,
        hint: 'The under the gun list includes every pair from 55 up.',
        feedback: 'Pairs 55 and higher are in the list, so two sixes is a raise.',
      },
      {
        prompt: 'Which of these hands is in the six-player under the gun opening list?',
        options: ['ATo', 'A5s', 'KTo'],
        answer: 1,
        hint: 'Suited aces are in. Look for the hand whose cards share a suit.',
        feedback: 'Suited aces from A9s down to A2s are in the list. ATo and KTo are not.',
      },
      {
        prompt: 'At a nine-player table the early list gets tighter. Which hand drops out?',
        options: ['66', 'AKo', 'QQ'],
        answer: 0,
        hint: 'With eight players behind you, the smallest pairs come out first.',
        feedback: 'At nine-player tables 66 and 55 drop out. AKo and QQ stay in from every seat.',
      },
    ],
  },
  'open-late-position': {
    title: 'Open From The Cutoff And Button',
    rounds: [
      {
        prompt: 'Everyone folds to you on the button. You hold ace-four of different suits. Raise or fold?',
        cards: [{ rank: 'A', suit: 'c' }, { rank: '4', suit: 'd' }],
        options: ['Raise', 'Fold'],
        answer: 0,
        hint: 'The button list includes every offsuit ace.',
        feedback: 'On the button every offsuit ace is a raise when everyone folds to you.',
      },
      {
        prompt: 'Now everyone folds to you in the cutoff with the same ace-four offsuit. Raise or fold?',
        cards: [{ rank: 'A', suit: 'c' }, { rank: '4', suit: 'd' }],
        options: ['Raise', 'Fold'],
        answer: 1,
        hint: 'In the cutoff, offsuit aces run only from AKo down to A9o.',
        feedback: 'A4o is below A9o, so it is a fold in the cutoff even though it is a raise on the button.',
      },
      {
        prompt: 'Which hand is a raise on the button but a fold in the cutoff when everyone folds to you?',
        options: ['77', 'K3s', 'AQo'],
        answer: 1,
        hint: 'The cutoff plays suited kings down to K5s. The button plays every suited king.',
        feedback: 'K3s is below K5s, so the cutoff folds it and the button raises it. 77 and AQo are raises from both seats.',
      },
      {
        prompt: 'You raise to 2.5 big blinds on the button to win a pot of 1.5 big blinds. Assume you lose your whole raise whenever anyone continues. How often must both blinds fold for you to break even?',
        options: ['37.5%', '50%', '62.5%'],
        answer: 2,
        hint: 'Divide what you risk by what you risk plus what you can win.',
        feedback: '2.5 divided by (2.5 + 1.5) is 62.5%. When a blind calls, you still act last after the flop.',
      },
      {
        prompt: 'About what share of hands does the button raise when everyone folds to it?',
        options: ['About 15%', 'About 28%', 'About 44%'],
        answer: 2,
        hint: 'Only the two blinds are left to act, so the button plays the widest list.',
        feedback: 'In this chart, the button opens about 44% of hands. The cutoff raises about 28% and under the gun about 15%.',
      },
    ],
  },
  'opening-size': {
    title: 'Pick The Opening Size',
    rounds: [
      {
        prompt: 'Online at blinds of 1 and 2 chips, you use the standard 2.5 big blind open. How many chips do you raise to?',
        options: ['4 chips', '5 chips', '6 chips'],
        answer: 1,
        hint: 'Multiply 2.5 by the big blind of 2.',
        feedback: 'At 2 chips per big blind, opening to 2.5 big blinds means raising to 5 chips.',
      },
      {
        prompt: 'In a live 1/3 game everyone folds to you and you open 3 big blinds. What do you raise to?',
        options: ['9 chips', '6 chips', '12 chips'],
        answer: 0,
        hint: 'The big blind is 3 chips. Multiply by 3.',
        feedback: 'Three big blinds of 3 chips each make 9. Say “raise to nine.”',
      },
      {
        prompt: 'Live 1/3 game, two players limped in and you will act after them. You start from a 3 big blind open. What do you raise to?',
        options: ['9 chips', '12 chips', '15 chips'],
        answer: 2,
        hint: 'Add 1 big blind for each limper to your base size.',
        feedback: '3 big blinds plus 2 for the limpers is 5 big blinds, which is 15 chips at 1/3.',
      },
      {
        prompt: 'At blinds of 1 and 2 chips, a player raises to 10. How many big blinds is that?',
        options: ['Two and a half', 'Five', 'Ten'],
        answer: 1,
        hint: 'Divide the total raise by the big blind.',
        feedback: '10 chips divided by a 2-chip big blind is 5 big blinds.',
      },
      {
        prompt: 'Everyone folds to you and you hold two aces. How big should your raise be?',
        cards: [{ rank: 'A', suit: 'h' }, { rank: 'A', suit: 'd' }],
        options: ['Bigger than usual, to protect the aces', 'The same size you use with every hand', 'Just call the big blind'],
        answer: 1,
        hint: 'A size that changes with your cards tells the table what you hold.',
        feedback: 'From the same seat, use the same opening size so the amount does not reveal your hand strength.',
      },
      {
        prompt: 'Everyone folds to you in the small blind and you decide to play. Which size does the lesson use?',
        options: ['Complete for half a big blind', '2 big blinds', '3 big blinds'],
        answer: 2,
        hint: 'The big blind will act after you on every later street, so make the call more expensive.',
        feedback: 'Raise to 3 big blinds or fold. If you complete, the big blind can check for free or raise. You act first after the flop.',
      },
    ],
  },
  'face-an-opening-raise': {
    title: 'Face A Raise Before The Flop',
    rounds: [
      {
        prompt: 'Under the gun raises to 2.5 big blinds. The pot now holds 4 big blinds and you are in the cutoff. What share of the final pot is your call?',
        options: ['27.3%', '38.5%', '62.5%'],
        answer: 1,
        hint: 'Divide your call of 2.5 by the pot after your call: 4 plus 2.5.',
        feedback: '2.5 divided by 6.5 is 38.5%. That is the break-even equity if everyone behind folds and there are no more bets or fees.',
      },
      {
        prompt: 'Under the gun raises and you hold ace-ten of different suits in the cutoff. What does the lesson do?',
        cards: [{ rank: 'A', suit: 'd' }, { rank: 'T', suit: 'c' }],
        options: ['Call', 'Fold', 'Re-raise'],
        answer: 1,
        hint: 'An early raiser often holds AK, AQ or AJ, which have your ace beaten.',
        feedback: 'Fold. You would raise ATo first in from the cutoff, but calling an early raise needs a stronger hand.',
      },
      {
        prompt: 'Why do you need a stronger hand to call a raise than to raise first?',
        options: ['Calling costs more chips than raising', 'The dealer gives raisers better cards', 'A call cannot win the pot before the flop, and the raiser already showed strength'],
        answer: 2,
        hint: 'Think about what a raise can win right away, and what the raise told you.',
        feedback: 'A caller cannot make everyone fold, and the raiser holds a stronger range than random cards.',
      },
      {
        prompt: 'You hold king-jack and face a raise. Which raiser hand has your king beaten with a better kicker?',
        cards: [{ rank: 'K', suit: 's' }, { rank: 'J', suit: 'd' }],
        options: ['Queen-ten', 'Ace-king', 'Nine-eight'],
        answer: 1,
        hint: 'Look for the hand that shares your king and has a higher second card.',
        feedback: 'Ace-king shares your king and its ace outkicks your jack.',
      },
      {
        prompt: 'Which raise should make you tighten up the most?',
        options: ['A raise from under the gun', 'A raise from the button'],
        answer: 0,
        hint: 'Ask who raised before looking at your cards.',
        feedback: 'In this example, the player under the gun opens about 15% of hands. The button opens a much wider range.',
      },
    ],
  },
  'defend-the-big-blind': {
    title: 'Defend Your Big Blind',
    rounds: [
      {
        prompt: 'You posted 2 chips in the big blind and face a raise to 6. How many more chips do you add to call?',
        options: ['4 chips', '6 chips', '8 chips'],
        answer: 0,
        hint: 'Your posted blind already counts toward the 6.',
        feedback: 'You already have 2 in, so 4 more matches the raise to 6.',
      },
      {
        prompt: 'In the big blind you face a raise to 2.5 big blinds and the pot holds 4 big blinds. You call 1.5 more. How often must you win to break even?',
        options: ['38.5%', '27.3%', '33.3%'],
        answer: 1,
        hint: 'Divide 1.5 by the pot after your call: 4 plus 1.5.',
        feedback: '1.5 divided by 5.5 is 27.3%. This assumes no later bets or fees. Your posted blind lowers the price.',
      },
      {
        prompt: 'Now the raise is to 3 big blinds, so the pot holds 4.5 and you call 2 more. What is your price?',
        options: ['25%', '44.4%', '30.8%'],
        answer: 2,
        hint: 'Remember to add your own call: 2 divided by (4.5 + 2).',
        feedback: '2 divided by 6.5 is 30.8%. Dividing by 4.5 alone forgets your own call.',
      },
      {
        prompt: 'The button raises to 2.5 big blinds and the small blind folds. You hold eight-seven of spades in the big blind. Fold or call?',
        cards: [{ rank: '8', suit: 's' }, { rank: '7', suit: 's' }],
        options: ['Fold', 'Call'],
        answer: 1,
        hint: 'Against a wide button raise, suited connected hands are worth defending.',
        feedback: 'Call. 87s can make straights and flushes, and the price is low against a wide button range.',
      },
      {
        prompt: 'Same button raise, but you hold jack-four of different suits. Fold or call?',
        cards: [{ rank: 'J', suit: 'd' }, { rank: '4', suit: 'c' }],
        options: ['Fold', 'Call'],
        answer: 0,
        hint: 'A discount is not a reason to play disconnected offsuit cards from the worst position.',
        feedback: 'Fold. J4o rarely makes a strong hand, and you would play every later street acting first.',
      },
    ],
  },
  'count-helpful-cards': {
    title: 'Count Your Outs',
    rounds: [
      {
        prompt: 'You hold nine-eight of hearts and the flop is K♥ 5♥ 2♣. How many cards make your flush?',
        cards: [{ rank: '9', suit: 'h' }, { rank: '8', suit: 'h' }, { rank: 'K', suit: 'h' }, { rank: '5', suit: 'h' }, { rank: '2', suit: 'c' }],
        options: ['9', '13', '11'],
        answer: 0,
        hint: 'There are 13 hearts. Subtract the hearts you can see.',
        feedback: '13 hearts minus the 4 you see leaves 9 outs.',
      },
      {
        prompt: 'You hold eight-seven and the flop is 9 6 2 of three different suits. How many cards complete your straight on the turn?',
        cards: [{ rank: '8', suit: 'c' }, { rank: '7', suit: 'd' }, { rank: '9', suit: 's' }, { rank: '6', suit: 'h' }, { rank: '2', suit: 'd' }],
        options: ['4', '8', '6'],
        answer: 1,
        hint: 'A five at the bottom or a ten at the top both finish the straight.',
        feedback: 'Four fives and four tens: 8 outs for an open-ended straight draw.',
      },
      {
        prompt: 'You hold jack-ten and the flop is K 9 4. How many cards complete your straight?',
        cards: [{ rank: 'J', suit: 'c' }, { rank: 'T', suit: 'd' }, { rank: 'K', suit: 's' }, { rank: '9', suit: 'h' }, { rank: '4', suit: 'd' }],
        options: ['8', '2', '4'],
        answer: 2,
        hint: 'Only one rank fills the gap between your cards and the board.',
        feedback: 'Only a queen makes K Q J T 9. Four queens means 4 outs for this gutshot.',
      },
      {
        prompt: 'You hold two sevens and the flop is K J 4. How many cards give you three of a kind?',
        cards: [{ rank: '7', suit: 's' }, { rank: '7', suit: 'h' }, { rank: 'K', suit: 'c' }, { rank: 'J', suit: 'd' }, { rank: '4', suit: 's' }],
        options: ['2', '4', '3'],
        answer: 0,
        hint: 'Two sevens are in your hand. How many are left in the deck?',
        feedback: 'Only 2 sevens remain unseen, so you have 2 outs to make a set.',
      },
      {
        prompt: 'You hold eight-seven of spades and the flop is 9♠ 6♠ 2♦. How many different cards give you a straight or a flush?',
        cards: [{ rank: '8', suit: 's' }, { rank: '7', suit: 's' }, { rank: '9', suit: 's' }, { rank: '6', suit: 's' }, { rank: '2', suit: 'd' }],
        options: ['17', '15', '9'],
        answer: 1,
        hint: 'The five of spades and ten of spades finish both draws. Count them once.',
        feedback: '9 spades plus the 6 non-spade fives and tens make 15 outs, not 17.',
      },
    ],
  },
  'estimate-a-draw': {
    title: 'Use The Rule Of 2 And 4',
    rounds: [
      {
        prompt: 'On the flop you have a flush draw with 9 outs and you are all in, so you see both cards. What does the rule of 4 estimate?',
        options: ['18%', '36%', '27%'],
        answer: 1,
        hint: 'With two cards to come, multiply your outs by 4.',
        feedback: '9 times 4 gives an estimate of 36%. The chance of making your flush on the turn or river is about 35%.',
      },
      {
        prompt: 'On the turn you have an open-ended straight draw with 8 outs. What does the rule of 2 estimate for the river?',
        options: ['16%', '32%', '8%'],
        answer: 0,
        hint: 'With one card to come, multiply your outs by 2.',
        feedback: '8 times 2 gives an estimate of 16%. The chance is 8 out of 46, about 17.4%.',
      },
      {
        prompt: 'On the turn you have a gutshot with 4 outs. What does the rule of 2 estimate?',
        options: ['4%', '16%', '8%'],
        answer: 2,
        hint: 'One card to come: outs times 2.',
        feedback: '4 times 2 gives an estimate of 8%. The chance is 4 out of 46, about 8.7%.',
      },
      {
        prompt: 'The rule of 2 says about 18% for 9 outs on the turn. What is 9 out of 46 as a percentage, rounded to one decimal place?',
        options: ['17.0%', '19.6%', '35.0%'],
        answer: 1,
        hint: 'Divide 9 by 46.',
        feedback: '9 divided by 46 is about 19.6%. The rule of 2 runs slightly low on the turn.',
      },
      {
        prompt: 'You face a flop bet and expect another big bet on the turn if you miss. Which estimate fits your call?',
        options: ['The rule of 2, for just the next card', 'The rule of 4, for both cards'],
        answer: 0,
        hint: 'You are only paying to see one card before the next bet.',
        feedback: 'Use outs times 2. The rule of 4 is for when you are sure to see both cards.',
      },
      {
        prompt: 'You are all in on the flop with a 15-out combo draw. The rule of 4 estimates 60%. What is the chance of hitting on the turn or river, rounded to one decimal place?',
        options: ['60.0%', '54.1%', '45.0%'],
        answer: 1,
        hint: 'The rule of 4 can overestimate your chance. Find the probability of missing both cards and subtract it from one.',
        feedback: 'The rounded probability is 54.1%. Above 9 outs, the rule of 4 increasingly overestimates your chance of hitting.',
      },
    ],
  },
  'price-of-a-call': {
    title: 'Price A Call',
    rounds: [
      {
        prompt: 'The pot is 100 chips and your opponent bets 50, half the pot. How often must your call win to break even?',
        options: ['33.3%', '25%', '50%'],
        answer: 1,
        hint: 'Your call of 50 goes into a final pot of 100 + 50 + 50.',
        feedback: '50 divided by 200 is 25%. Dividing by 150 forgets your own call.',
      },
      {
        prompt: 'The pot is 60 chips and your opponent bets 20, one third of the pot. What is your price?',
        options: ['20%', '25%', '33.3%'],
        answer: 0,
        hint: 'Your call of 20 goes into a final pot of 60 + 20 + 20.',
        feedback: '20 divided by 100 is 20%.',
      },
      {
        prompt: 'The pot is 90 chips and your opponent bets 60, two thirds of the pot. What is your price?',
        options: ['40%', '33.3%', '28.6%'],
        answer: 2,
        hint: 'Your call of 60 goes into a final pot of 90 + 60 + 60.',
        feedback: '60 divided by 210 is 28.6%.',
      },
      {
        prompt: 'The pot is 40 chips and your opponent bets 40, a full pot bet. What is your price?',
        options: ['50%', '33.3%', '25%'],
        answer: 1,
        hint: 'Your call of 40 goes into a final pot of 40 + 40 + 40.',
        feedback: '40 divided by 120 is 33.3%, one time in three.',
      },
      {
        prompt: 'After a river bet the pot holds 45 chips and calling costs 15. How often must you win?',
        options: ['33.3%', '20%', '25%'],
        answer: 2,
        hint: 'The 45 already includes the bet. Add only your call.',
        feedback: '15 divided by 60 is 25%, one time in four.',
      },
      {
        prompt: 'On the turn the pot is 100 and your opponent bets 100. Your flush draw hits the river 19.6% of the time. Assume you win only when you make the flush and there is no more betting after your call. Call or fold?',
        options: ['Call', 'Fold'],
        answer: 1,
        hint: 'Compare the price of a full pot bet with your chance to hit.',
        feedback: 'Fold. A full pot bet needs 33.3%, more than your 19.6% chance.',
      },
    ],
  },
});

// Spanish sequences (es/practice.phaseN.es.mjs) load only when the course
// language is Spanish. Answers, cards, chips and order always come from the
// English sequence above; a missing Spanish string reads in English.
export default function AcademyBeginnerPractice({ lessonId, lang = 'en' }) {
  const topic = topicForLessonId(lessonId);
  const english = topic && Object.hasOwn(PRACTICE, topic) ? PRACTICE[topic] : null;
  const [roundIndex, setRoundIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  const [spanish, setSpanish] = useState(null);
  useEffect(() => {
    if (lang !== 'es' || !english) return undefined;
    let active = true;
    loadSpanishPractice(topic)
      .then(sequence => { if (active) setSpanish(sequence ? { topic, sequence } : null); })
      .catch(() => {});
    return () => { active = false; };
  }, [lang, topic, english]);
  if (!english) return null;
  const ui = academyUi(lang);
  const lesson = lang === 'es' && spanish?.topic === topic ? overlayPractice(english, spanish.sequence) : english;

  const round = lesson.rounds[roundIndex];
  const correct = selected === round.answer;
  const finished = roundIndex === lesson.rounds.length - 1 && correct;

  function advance() {
    if (!correct || finished) return;
    setRoundIndex((index) => index + 1);
    setSelected(null);
  }

  return (
    <section
      data-beginner-practice={lessonId}
      aria-label={ui.practiceLabel(lesson.title)}
      lang={lesson === english ? 'en' : 'es'}
      style={{
        display: 'grid',
        gap: 14,
        minWidth: 0,
        padding: 16,
        border: '1px solid #58758e',
        borderRadius: 8,
        background: 'linear-gradient(155deg, #10263a, #071523 72%)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <h3 style={{ margin: 0, color: '#f2f7ff', fontSize: 18 }}>{lesson.title}</h3>
        <span style={{ color: '#bdd0e2', fontSize: 13, whiteSpace: 'nowrap' }}>
          {ui.exampleCounter(roundIndex + 1, lesson.rounds.length)}
        </span>
      </div>
      <p style={{ margin: 0, color: '#dbe7f0', fontSize: 16, lineHeight: 1.45 }}>{round.prompt}</p>
      {(round.cards || round.chips) && (
        <div role="group" aria-label={ui.example} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 72 }}>
          {round.cards?.map((card, index) => (
            <AcademyLessonCard key={`${card.rank}${card.suit}-${index}`} rank={card.rank} suit={card.suit} size="medium" />
          ))}
          {round.chips?.map((chip, index) => (
            <div key={`${chip.denomination}-${index}`} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 8, background: '#071523', color: '#f2f7ff' }}>
              <Chip denomination={chip.denomination} size="small" animate={false} />
              <span style={{ fontWeight: 800 }}>× {chip.count}</span>
            </div>
          ))}
        </div>
      )}
      <div role="group" aria-label={ui.chooseOne} style={{ display: 'grid', gap: 8 }}>
        {orderedPracticeOptions(lessonId + ':' + roundIndex, round).map(({ label: option, id: index }) => {
          const isSelected = selected === index;
          return (
            <button
              key={index}
              className="sd-button"
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelected(index)}
              style={{ minHeight: 48, justifyContent: 'flex-start', gap: 10, padding: '10px 14px', textAlign: 'left', borderColor: isSelected ? '#58b9ee' : undefined, background: isSelected ? 'rgba(24,116,235,.22)' : undefined, color: '#f2f7ff', fontSize: 15 }}
            >
              <AcademyChoiceMark selected={isSelected} />
              <span style={{ minWidth: 0 }}>{option}</span>
              {isSelected && <span data-outcome-label="" style={{ marginLeft: 'auto', flex: 'none', padding: '2px 8px', border: `1px ${correct ? 'solid' : 'dashed'} currentColor`, borderRadius: 4, fontSize: 13, fontWeight: 800 }}>
                {correct ? ui.correct : ui.notThisOne}
              </span>}
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <div role="status" aria-live="polite" style={{ display: 'grid', gap: 10, padding: 12, borderLeft: `3px solid ${correct ? '#86daff' : '#bdd0e2'}`, background: '#071523', color: '#f2f7ff', lineHeight: 1.45 }}>
          <span><strong>{correct ? ui.correctLead : ui.notQuite}</strong>{correct ? round.feedback : round.hint}</span>
          {correct && !finished && <button type="button" className="sd-button sd-primary" onClick={advance} style={{ minHeight: 48 }}>{ui.nextExample}</button>}
          {finished && <strong>{ui.practiceComplete}</strong>}
        </div>
      )}
    </section>
  );
}
