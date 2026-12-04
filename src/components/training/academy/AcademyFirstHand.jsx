import { useState } from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { resolveArenaCardUrl } from '../../../lib/clubArenaTheme';
import styles from './AcademyCourse.module.css';

const board = [
  ['clubs', 'a', 'Ace of clubs'], ['diamonds', '7', 'Seven of diamonds'],
  ['spades', '2', 'Two of spades'], ['hearts', '9', 'Nine of hearts'],
  ['clubs', '4', 'Four of clubs'],
];
const pocket = [['spades', 'a', 'Ace of spades'], ['hearts', 'k', 'King of hearts']];
const streets = [
  { name: 'Before The Flop', count: 0, next: 'Deal The Flop',
    caption: 'Only you can see these two cards. The five spaces are for cards everyone can use.' },
  { name: 'The Flop', count: 3, next: 'Deal The Turn',
    caption: 'Three shared cards arrive together. The ace on the table pairs with the ace in your hand.' },
  { name: 'The Turn', count: 4, next: 'Deal The River',
    caption: 'One more shared card joins the table. Everyone still in the hand can bet again.' },
  { name: 'The River', count: 5, next: 'Deal Again',
    caption: 'Your best five are ace, ace, king, nine and seven. If two or more players stay to the end, the best five-card hand wins. Identical hands split the pot.' },
];

function CardFace({ card, arriving = false }) {
  const [suit, rank, label] = card;
  return <img src={resolveArenaCardUrl(suit, rank, '4color')} width="50" height="70"
    className={arriving ? styles.arrivingCard : undefined} alt={label} draggable="false" />;
}

export default function AcademyFirstHand() {
  const [index, setIndex] = useState(0);
  const step = streets[index];
  return (
    <section className={styles.deal} aria-label="An Illustrated Hold’em Hand">
      <div className={styles.dealTitle}><h3>{step.name}</h3><span>{index + 1} / 4</span></div>
      <div className={styles.cardsGroup}><span>Your Cards</span>
        <div className={styles.cards}>{pocket.map(card => <CardFace key={card[2]} card={card} />)}</div>
      </div>
      <div className={styles.cardsGroup}><span>Shared Cards</span>
        <div className={styles.cards} aria-label={`${step.count} shared cards`}>
          {board.map((card, position) => position < step.count
            ? <CardFace key={card[2]} card={card} arriving />
            : <i key={card[2]} className={styles.cardSlot} aria-hidden="true" />)}
        </div>
      </div>
      <p data-preserve-case="true" aria-live="polite" aria-atomic="true">{step.caption}</p>
      <button type="button" className="sd-button" onClick={() => setIndex((index + 1) % streets.length)}>
        {step.next} {index === streets.length - 1 ? <RotateCcw size={16} aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
      </button>
    </section>
  );
}
