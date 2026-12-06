import { useState } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { FIRST_HAND } from '../../../content/academy/firstHand';
import { resolveArenaCardUrl } from '../../../lib/clubArenaCardUrl.js';
import AcademyLessonCard from './AcademyLessonCard';
import styles from './AcademyCourse.module.css';

const suits = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const faces = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten' };
const steps = [
  { name: 'Your Hole Cards', count: 0, next: 'Deal The Flop',
    caption: 'You hold the ace of hearts and the queen of diamonds. Only you can use these two cards.' },
  { name: 'The Flop', count: 3, next: 'Deal The Turn',
    caption: 'Three shared cards arrive together. The queen of spades pairs with the queen in your hand.' },
  { name: 'The Turn', count: 4, next: 'Deal The River',
    caption: 'The fourth shared card is a two. You still have a pair of queens.' },
  { name: 'The River', count: 5, next: 'Show Both Hands',
    caption: 'The seven is the fifth and final shared card. Both players check to finish the betting.' },
  { name: 'Showdown', count: 5, next: 'Deal Again',
    caption: 'Your opponent shows king-high. Your pair of queens beats king-high, so you win the pot.' },
];

function CardFace({ code, fourColorDeck, colorBlindDeck = false, arriving = false }) {
  const [rank, suit] = code;
  if (colorBlindDeck) {
    return (
      <span className={arriving ? styles.arrivingCard : undefined} style={{ display: 'inline-flex' }}>
        <AcademyLessonCard
          rank={rank}
          suit={suit}
          fourColorDeck={fourColorDeck}
          colorBlindDeck={colorBlindDeck}
        />
      </span>
    );
  }
  const artworkRank = rank === 'T' ? '10' : rank.toLowerCase();
  return <img src={resolveArenaCardUrl(suits[suit], artworkRank, fourColorDeck ? '4color' : '2color')}
    width="50" height="70" className={arriving ? styles.arrivingCard : undefined}
    alt={`${faces[rank] || rank} of ${suits[suit]}`} draggable="false" />;
}

export default function AcademyFirstHand({ fourColorDeck = true, colorBlindDeck = false }) {
  const [index, setIndex] = useState(0);
  const step = steps[index];
  const showdown = index === steps.length - 1;
  return (
    <section className={styles.deal} aria-label="An Illustrated Hold’em Hand">
      <div className={styles.dealTitle}><h3>{step.name}</h3><span>{index + 1} / {steps.length}</span></div>
      <div className={styles.cardsGroup}><span>Your Cards</span>
        <div className={styles.cards}>{FIRST_HAND.hero.map(code => <CardFace key={code} code={code} fourColorDeck={fourColorDeck} colorBlindDeck={colorBlindDeck} />)}</div>
      </div>
      <div className={styles.cardsGroup}><span>Shared Cards</span>
        <div className={styles.cards} role="group" aria-label={`${step.count} shared cards`}>
          {FIRST_HAND.board.map((code, position) => position < step.count
            ? <CardFace key={code} code={code} fourColorDeck={fourColorDeck} colorBlindDeck={colorBlindDeck} arriving />
            : <i key={code} className={styles.cardSlot} aria-hidden="true" />)}
        </div>
      </div>
      {showdown && <div className={styles.cardsGroup}><span>Opponent’s Cards</span>
        <div className={styles.cards}>{FIRST_HAND.villain.map(code => <CardFace key={code} code={code} fourColorDeck={fourColorDeck} colorBlindDeck={colorBlindDeck} arriving />)}</div>
      </div>}
      <p data-preserve-case="true" aria-live="polite" aria-atomic="true">{step.caption}</p>
      <button type="button" className="sd-button" style={{ minHeight: 44 }} onClick={() => setIndex((index + 1) % steps.length)}>
        {step.next} {showdown ? <RotateCcw size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
      </button>
    </section>
  );
}
