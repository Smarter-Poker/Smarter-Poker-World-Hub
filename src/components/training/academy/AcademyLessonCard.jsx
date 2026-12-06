import { TableCard } from '../../sandbox/SandboxPokerTable';

const ranks = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten' };
const suits = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

export default function AcademyLessonCard({ rank, suit, fourColorDeck = true, size, highlighted, dimmed }) {
  const value = rank === '10' ? 'T' : rank;
  const width = size === 'medium' ? 65 : 45;
  return (
    <span role="img" aria-label={`${ranks[value] || value} of ${suits[suit]}${highlighted ? ', selected' : ''}`}
      style={{ display: 'inline-flex', opacity: dimmed ? 0.5 : 1 }}>
      <TableCard card={value + suit} deckStyle={fourColorDeck ? '4color' : '2color'}
        style={{ width, height: width * 1.4, outline: highlighted ? '2px solid var(--sd-ice)' : undefined }} />
    </span>
  );
}
