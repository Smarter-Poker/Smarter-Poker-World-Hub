import React, { useState } from 'react';
import AcademyLessonCard from './AcademyLessonCard';
import Chip from '../Chip';
import { orderedPracticeOptions } from './practiceOrder.mjs';

const PRACTICE = Object.freeze({
  'lesson-1-1-1': {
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
  'lesson-1-1-2': {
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
        feedback: 'At showdown, each player makes their best five-card hand. The stronger hand wins.',
      },
    ],
  },
  'lesson-1-1-3': {
    title: 'Find The Button And Blinds',
    rounds: [
      {
        prompt: 'The dealer button sits one seat to your right. Which forced bet do you post this hand?',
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
        prompt: 'The hand is over. Which way does the dealer button move?',
        options: ['One seat clockwise, to the left', 'To the player who won the pot', 'It stays in the same seat'],
        answer: 0,
        hint: 'The button moves the same way every hand so everyone takes turns paying the blinds.',
        feedback: 'The button moves one seat clockwise after every hand, so the blinds move too.',
      },
    ],
  },
  'lesson-1-1-4': {
    title: 'Follow The Deal',
    rounds: [
      {
        prompt: 'These three shared cards were just turned up together. Which street is this?',
        cards: [{ rank: 'Q', suit: 'd' }, { rank: '6', suit: 's' }, { rank: '2', suit: 'h' }],
        options: ['The turn', 'The flop', 'The river'],
        answer: 1,
        hint: 'One street brings three shared cards at once. The other two bring one card each.',
        feedback: 'Three shared cards at once make the flop. A betting round follows.',
      },
      {
        prompt: 'The turn has added a fourth shared card. How many shared cards are still to come?',
        cards: [{ rank: 'Q', suit: 'd' }, { rank: '6', suit: 's' }, { rank: '2', suit: 'h' }, { rank: 'T', suit: 'c' }],
        options: ['Two more', 'None', 'One more, the river'],
        answer: 2,
        hint: 'The board stops at five shared cards.',
        feedback: 'The river is the fifth and last shared card. After its betting round, the hand is over.',
      },
      {
        prompt: 'What does the dealer do just before turning up the flop, the turn and the river?',
        options: ['Burns one card face down', 'Shows each player one card', 'Shuffles the deck again'],
        answer: 0,
        hint: 'The top card is moved aside so nobody can use a glimpse of it.',
        feedback: 'The dealer burns one card face down before each of those streets, three in a full hand.',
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
  'lesson-1-1-5': {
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
        feedback: 'Nobody raised, so you owe nothing more. Check and see the flop for free.',
      },
    ],
  },
  'lesson-1-3-1': {
    title: 'Count One Chip Stack',
    rounds: [
      {
        prompt: 'What is the total: five 1-chip, four 5-chip, and two 25-chip chips?',
        chips: [
          { denomination: 1, count: 5 },
          { denomination: 5, count: 4 },
          { denomination: 25, count: 2 },
        ],
        options: ['45 chips', '75 chips', '100 chips'],
        answer: 1,
        hint: 'Multiply each chip value by its count, then add the three amounts.',
        feedback: 'Five plus twenty plus fifty equals 75 chips.',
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
  'lesson-1-3-5': {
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
        feedback: 'In a cash game, you can leave between hands. Tournament play continues until you finish or are eliminated.',
      },
    ],
  },
  'lesson-1-3-2': {
    title: 'Count A Stack By Its Groups',
    rounds: [
      {
        prompt: 'A stack holds twenty chips, each worth 5. What is the stack worth?',
        chips: [{ denomination: 5, count: 20 }],
        options: ['25 chips', '100 chips', '200 chips'],
        answer: 1,
        hint: 'There are twenty pieces. Count five chips of value for every piece.',
        feedback: 'Twenty chips times five chips each equals 100 chips.',
      },
      {
        prompt: 'Add two more 5-chip chips to that stack. What is the new total?',
        chips: [
          { denomination: 5, count: 20 },
          { denomination: 5, count: 2 },
        ],
        options: ['110 chips', '120 chips', '210 chips'],
        answer: 0,
        hint: 'Start with the original hundred, then add five twice.',
        feedback: 'The stack is worth 100. The two extra chips add 10, for 110 total.',
      },
    ],
  },
});

export default function AcademyBeginnerPractice({ lessonId }) {
  const lesson = PRACTICE[lessonId];
  const [roundIndex, setRoundIndex] = useState(0);
  const [selected, setSelected] = useState(null);
  if (!lesson) return null;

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
      aria-label={`Practice: ${lesson.title}`}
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
          Example {roundIndex + 1} Of {lesson.rounds.length}
        </span>
      </div>
      <p style={{ margin: 0, color: '#dbe7f0', fontSize: 16, lineHeight: 1.45 }}>{round.prompt}</p>
      {(round.cards || round.chips) && (
        <div aria-label="Example" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', minHeight: 72 }}>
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
      <div role="group" aria-label="Choose one answer" style={{ display: 'grid', gap: 8 }}>
        {orderedPracticeOptions(lessonId + ':' + roundIndex, round).map(({ label: option, id: index }) => {
          const isSelected = selected === index;
          return (
            <button
              key={option}
              className="sd-button"
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelected(index)}
              style={{ minHeight: 48, justifyContent: 'flex-start', padding: '10px 14px', textAlign: 'left', borderColor: isSelected ? '#58b9ee' : undefined, background: isSelected ? 'rgba(24,116,235,.22)' : undefined, color: '#f2f7ff', fontSize: 15 }}
            >
              {option}
            </button>
          );
        })}
      </div>
      {selected !== null && (
        <div role="status" aria-live="polite" style={{ display: 'grid', gap: 10, padding: 12, borderLeft: `3px solid ${correct ? '#86daff' : '#bdd0e2'}`, background: '#071523', color: '#f2f7ff', lineHeight: 1.45 }}>
          <span>{correct ? round.feedback : round.hint}</span>
          {correct && !finished && <button type="button" className="sd-button sd-primary" onClick={advance} style={{ minHeight: 48 }}>Next Example</button>}
          {finished && <strong>Practice Complete. You Can Move On To The Check.</strong>}
        </div>
      )}
    </section>
  );
}
