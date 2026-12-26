/**
 * Pieces shared by the public lesson pages (/hub/poker-academy/lessons):
 * static card/seat/chip renderers plus the interactive <SeoQuickCheckCard>
 * beginner check. Hydrates cleanly from static HTML with zero private
 * assessment bank imports.
 */
import React, { useState } from 'react';
import Link from 'next/link';
import styles from './AcademyPublicLesson.module.css';
import { resolveArenaCardUrl } from '../../../lib/clubArenaCardUrl.js';
import { cardAccessibleName } from './cardAccessibleName.mjs';
import {
  OPTION_LETTERS,
  evaluateSeoQuickCheckAnswer,
  normalizeSeoQuickCheck,
} from '../../../lib/academy/seoQuickCheck.mjs';

const SUIT_GLYPH = { s: '\u2660\uFE0E', h: '\u2665\uFE0E', d: '\u2666\uFE0E', c: '\u2663\uFE0E' };

export function PlainCard({ card }) {
  const code = String(card || '');
  const rank = code.slice(0, -1) === 'T' ? '10' : code.slice(0, -1);
  const suit = code.slice(-1).toLowerCase();
  const [failed, setFailed] = useState(null);
  const face = resolveArenaCardUrl(({ s: 'spades', h: 'hearts', d: 'diamonds', c: 'clubs' })[suit], rank.toLowerCase());
  return (
    <span role="img" aria-label={cardAccessibleName(code)} className={styles.card} data-suit={suit}>
      {failed === face ? rank + (SUIT_GLYPH[suit] || '') :
        <img src={face} loading="lazy" alt="" onError={() => setFailed(face)} />}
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

export function SeoQuickCheckCard({ quickCheck, interactiveHref = '/hub/poker-academy', lessonTitle = '' }) {
  const normalized = normalizeSeoQuickCheck(quickCheck);
  const [selectedIndex, setSelectedIndex] = useState(null);

  if (!normalized) return null;

  const evaluation =
    selectedIndex === null ? null : evaluateSeoQuickCheckAnswer(normalized, selectedIndex);
  const isAnswered = Boolean(evaluation && evaluation.valid);

  return (
    <section
      className={styles.quickCheckCard}
      aria-labelledby="quick-check-heading"
      data-seo-quick-check={normalized.topic || 'lesson'}
    >
      <p className={styles.quickCheckEyebrow}>
        Quick Check · Test What You Just Read
      </p>
      <h2 id="quick-check-heading" className={styles.sectionTitle}>
        Check Yourself
      </h2>
      <p className={styles.quickCheckPrompt}>{normalized.prompt}</p>
      <CardRows cards={normalized.cards} />

      <div
        className={styles.quickCheckOptions}
        role="group"
        aria-label={lessonTitle ? `Quick Check Choices For ${lessonTitle}` : 'Quick Check Choices'}
      >
        {normalized.options.map((option, index) => {
          const isSelected = selectedIndex === index;
          const isCorrectOption = index === normalized.answerIndex;
          let outcome;
          if (isSelected && isAnswered) {
            outcome = evaluation.isCorrect ? 'correct' : 'incorrect';
          } else if (isAnswered && isCorrectOption) {
            outcome = 'answer';
          }
          const letter = OPTION_LETTERS[index] || String(index + 1);
          return (
            <button
              key={`${letter}-${index}`}
              type="button"
              className={styles.quickCheckOption}
              aria-pressed={isSelected}
              data-option-index={index}
              data-outcome={outcome}
              onClick={() => setSelectedIndex(index)}
            >
              <span
                aria-hidden="true"
                data-choice-mark={isSelected ? 'selected' : 'open'}
                className={styles.quickCheckMark}
              />
              <span className={styles.quickCheckLetter} aria-hidden="true">
                {letter}
              </span>
              <span className={styles.quickCheckOptionText}>{option}</span>
              {isSelected && isAnswered ? (
                <span className={styles.quickCheckBadge} data-badge-state={outcome}>
                  {evaluation.isCorrect ? 'Correct' : 'Not Quite'}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {isAnswered ? (
        <div
          className={styles.quickCheckFeedback}
          role="status"
          aria-live="polite"
          data-feedback-state={evaluation.isCorrect ? 'correct' : 'incorrect'}
        >
          <p className={styles.quickCheckVerdict}>{evaluation.verdictLabel}</p>
          {!evaluation.isCorrect ? (
            <p className={styles.quickCheckCorrectLine}>
              <strong>Correct Answer:</strong> {evaluation.correctAnswer}
            </p>
          ) : null}
          {evaluation.explanation ? (
            <p className={styles.quickCheckExplanation}>{evaluation.explanation}</p>
          ) : null}
        </div>
      ) : null}

      <div className={styles.quickCheckFooter}>
        <Link href={interactiveHref || '/hub/poker-academy'} className={styles.primary}>
          Continue To The Full Interactive Lesson
        </Link>
        {isAnswered ? (
          <button
            type="button"
            className={styles.quickCheckReset}
            onClick={() => setSelectedIndex(null)}
          >
            Reset Question
          </button>
        ) : null}
      </div>
    </section>
  );
}
