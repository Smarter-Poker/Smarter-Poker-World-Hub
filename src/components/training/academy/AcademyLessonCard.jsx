import { useEffect, useRef, useState } from 'react';
import { TableCard } from '../../sandbox/TableCard';
import { resolveAcademyDeckStyle, useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import styles from './AcademyLessonCard.module.css';

const ranks = { A: 'ace', K: 'king', Q: 'queen', J: 'jack', T: 'ten' };
const suits = { s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' };
const symbols = { s: '♠', h: '♥', d: '♦', c: '♣' };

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
  const face = value + suit + ':' + resolvedDeckStyle;
  const root = useRef(null);
  const [loadedFace, setLoadedFace] = useState('');
  useEffect(() => {
    const art = root.current?.querySelector('img');
    if (art?.complete && art.naturalWidth) setLoadedFace(face);
  }, [face]);

  return (
    <span ref={root} role="img" className={styles.card}
      aria-label={`${ranks[value] || value} of ${suits[suit]}${highlighted ? ', selected' : ''}`}
      data-suit={suit} data-palette={resolvedDeckStyle}
      onLoadCapture={event => { if (event.target.tagName === 'IMG') setLoadedFace(face); }}
      onErrorCapture={() => setLoadedFace('')}
      style={{ opacity: dimmed ? 0.5 : 1 }}>
      <span aria-hidden="true" style={{ display: 'contents' }}>
        <TableCard card={value + suit} deckStyle={resolvedDeckStyle}
          style={{ width, height: width * 1.4, outline: highlighted ? '2px solid var(--sd-ice)' : undefined }} />
      </span>
      {resolvedDeckStyle !== 'colorblind' && loadedFace !== face &&
        <span className={styles.face} aria-hidden="true">
          <span>{value === 'T' ? '10' : value}</span><b>{symbols[suit]}</b>
        </span>}
    </span>
  );
}
