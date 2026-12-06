import { TableCard } from '../../sandbox/TableCard';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../lib/academy/academyPrefs';

const ranks = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten' };
const suits = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };

export default function AcademyLessonCard({
  rank,
  suit,
  fourColorDeck,
  colorBlindDeck,
  deckStyle,
  size,
  highlighted,
  dimmed,
}) {
  const [prefs] = useAcademyPrefs();
  const resolvedDeckStyle =
    deckStyle ||
    resolveAcademyDeckStyle({
      fourColorDeck: fourColorDeck !== undefined ? fourColorDeck : prefs.fourColorDeck,
      colorBlindDeck: colorBlindDeck !== undefined ? colorBlindDeck : prefs.colorBlindDeck,
    });
  const value = rank === '10' ? 'T' : rank;
  const width = size === 'medium' ? 65 : 45;
  return (
    <span role="img" aria-label={`${ranks[value] || value} of ${suits[suit]}${highlighted ? ', selected' : ''}`}
      style={{ display: 'inline-flex', opacity: dimmed ? 0.5 : 1 }}>
      <TableCard card={value + suit} deckStyle={resolvedDeckStyle}
        style={{ width, height: width * 1.4, outline: highlighted ? '2px solid var(--sd-ice)' : undefined }} />
    </span>
  );
}
