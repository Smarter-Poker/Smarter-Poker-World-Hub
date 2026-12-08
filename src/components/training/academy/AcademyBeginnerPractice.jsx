import React, { useState } from 'react';
import AcademyLessonCard from './AcademyLessonCard';
import Chip from '../Chip';
import { orderedPracticeOptions } from '../../../content/academy/transferExamples';

const PRACTICE = Object.freeze({
  'lesson-1-1-1': {
    title: 'Read One Card At A Time',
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
        prompt: 'Which king has the higher rank?',
        cards: [{ rank: 'K', suit: 'h' }, { rank: 'K', suit: 'c' }],
        options: ['They have the same rank', 'The king of hearts', 'The king of clubs'],
        answer: 0,
        hint: 'Read the letter on each card. A different suit keeps the same letter.',
        feedback: 'Both cards are kings. Their suits do not change the rank or break a tie.',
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
  'lesson-1-1-4': {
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
  'lesson-1-1-5': {
    title: 'Count A Stack By Its Groups',
    rounds: [
      {
        prompt: 'One 20-chip stack is worth 5 chips each. What is the stack worth?',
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
