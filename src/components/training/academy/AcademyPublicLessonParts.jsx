/**
 * Small server-rendered pieces shared by the public lesson pages
 * (/hub/poker-academy/lessons). No client state: every word is in the HTML.
 */
import React from 'react';
import styles from './AcademyPublicLesson.module.css';
import { cardAccessibleName } from './cardAccessibleName.mjs';

const SUIT_GLYPH = { s: '\u2660\uFE0E', h: '\u2665\uFE0E', d: '\u2666\uFE0E', c: '\u2663\uFE0E' };

export function PlainCard({ card }) {
  const code = String(card || '');
  const rank = code.slice(0, -1) === 'T' ? '10' : code.slice(0, -1);
  const suit = code.slice(-1).toLowerCase();
  const red = suit === 'h' || suit === 'd';
  return (
    <span role="img" aria-label={cardAccessibleName(code)} className={`${styles.card} ${red ? styles.red : ''}`}>
      {rank}
      {SUIT_GLYPH[suit] || ''}
    </span>
  );
}

export function CardRows({ cards }) {
  if (!cards || !Array.isArray(cards.rows)) return null;
  return (
    <div>
      {cards.rows.map((row, i) => (
        <div className={styles.cardRow} key={`${row.label}-${i}`}>
          {row.label ? <span className={styles.cardRowLabel}>{row.label}</span> : null}
          {row.cards.map((c, j) => <PlainCard card={c} key={`${c}-${j}`} />)}
        </div>
      ))}
      {cards.caption ? <p className={styles.caption}>{cards.caption}</p> : null}
    </div>
  );
}

export function SeatStrip({ seats }) {
  if (!seats || !Array.isArray(seats.order) || seats.order.length === 0) return null;
  return (
    <div>
      <div className={styles.seats} role="list" aria-label="Seats In Order">
        {seats.order.map((seat) => (
          <span role="listitem" key={seat} className={seats.active.includes(seat) ? styles.seatActive : styles.seat}>
            {seat}
          </span>
        ))}
      </div>
      {seats.note ? <p className={styles.caption}>{seats.note}</p> : null}
    </div>
  );
}

export function ChipList({ chips }) {
  if (!Array.isArray(chips) || chips.length === 0) return null;
  const total = chips.reduce((sum, c) => sum + c.count * c.value, 0);
  return (
    <p className={styles.caption}>
      {chips.map((c) => `${c.count} x ${c.label}`).join(' + ')} = {total.toLocaleString('en-US')} Chips
    </p>
  );
}
