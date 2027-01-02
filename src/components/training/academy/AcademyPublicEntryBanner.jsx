import { academyCounts } from '../../../content/academy/publicCounts.mjs';
/**
 * AcademyPublicEntryBanner.jsx
 * Pure static #SMARTERDESIGN entry banner for public SEO beginner pages.
 * Zero network calls, zero auth calls, SSR-safe, pure React state only.
 */

import React, { useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  ArrowRight,
  Play,
  CheckCircle2,
  XCircle,
  Sparkles,
  RotateCcw,
} from 'lucide-react';

const PROOF_STRIP =
  `100 Interactive Lessons \u00B7 10 Hands-On Labs \u00B7 ${academyCounts.glossary} Lingo Terms \u00B7 Play Credits Only`;

const TOPIC_MICRO_SPOTS = Object.freeze({
  learn: {
    eyebrow: 'Position Basics',
    prompt: 'In six-handed Texas Hold’em, which seat acts last on the first pass around the table after the flop if all six players still have chips and cards?',
    options: [
      { id: 'utg', label: 'Under The Gun (UTG)' },
      { id: 'btn', label: 'The Button (BTN)' },
      { id: 'sb', label: 'Small Blind (SB)' },
      { id: 'bb', label: 'Big Blind (BB)' },
    ],
    correctId: 'btn',
    verdict:
      'If still in the hand, the button sees the other players act before making the first decision on each postflop street.',
    ctaHref: '/hub/training/academy/phase-1/course-1-4?tab=lab',
    ctaLabel: 'Play Position Radar Lab Free',
  },
  'hand-rankings': {
    eyebrow: 'Showdown & Kickers',
    prompt:
      'Board is K\u2660 K\u2665 9\u2666 6\u2663 2\u2660. Player A holds A\u2660 4\u2663 and Player B holds Q\u2666 J\u2666. Who wins the pot?',
    options: [
      { id: 'player-a', label: 'Player A wins with Pair of Kings and an Ace kicker' },
      { id: 'player-b-two-pair', label: 'Player B wins with Two Pair (Kings and Queens)' },
      { id: 'split', label: 'Split pot because both players share the pair of Kings' },
      { id: 'player-b-suit', label: 'Player B wins because diamonds outrank clubs' },
    ],
    correctId: 'player-a',
    verdict:
      'At a Hold’em showdown, compare the best five-card hands. Suits never break a tie. Both players have a pair of Kings, so Player A wins with K-K-A-9-6 over K-K-Q-J-9.',
    ctaHref: '/hub/training/academy/phase-1/course-1-2?tab=lab',
    ctaLabel: 'Launch Showdown Judge Lab',
  },
  'poker-math': {
    eyebrow: 'Rule Of 4 And 2 + Pot Odds',
    prompt:
      'On the flop your opponent goes all-in for half the pot. You win only if one of nine clean outs hits by the river. With no fees, what does the rule of four suggest?',
    options: [
      { id: '18-fold', label: 'About 18% equity - fold to the half-pot bet' },
      { id: '36-call', label: 'About 36% equity - profitable call against 25% needed' },
      { id: '50-jam', label: 'About 50% equity - always move all-in immediately' },
      { id: '9-wait', label: 'About 9% equity - fold unless holding pocket aces' },
    ],
    correctId: '36-call',
    verdict:
      'Nine times four estimates 36%. The exact chance is about 35%. Both exceed the 25% needed because calling buys both remaining cards.',
    ctaHref: '/hub/training/academy/phase-3/course-3-4?tab=lab',
    ctaLabel: 'Practice Pot Odds Lab Free',
  },
  rules: {
    eyebrow: 'Live TDA One-Chip Rule',
    prompt:
      'In a no-limit tournament, your opponent opens the flop betting for 25. Without speaking, you toss a single 100-Chip disc across the betting line. What is the official TDA ruling?',
    options: [
      { id: 'raise-100', label: 'Binding Raise To 100 Chips' },
      { id: 'call-25', label: 'Call Of 25 Chips And The Dealer Gives You 75 Chips In Change' },
      { id: 'dead-hand', label: 'Your Hand Is Declared Dead For A String Bet' },
      { id: 'take-back', label: 'You May Pull The Chip Back And Fold' },
    ],
    correctId: 'call-25',
    verdict:
      'Under TDA Rule 46, one silent oversized chip facing this bet calls 25. To raise with that chip, declare the raise before it hits the table.',
    ctaHref: '/hub/training/academy/phase-2/course-2-2?tab=lab',
    ctaLabel: 'Rehearse TDA Floor Rulings',
  },
  glossary: {
    eyebrow: 'Table Lingo Check',
    prompt: 'At a poker table, what does it mean when a player makes a "C-Bet" (Continuation Bet)?',
    options: [
      { id: 'river-call', label: 'Calling a river all-in with ace-high' },
      { id: 'flop-bet', label: 'Making the first bet on the flop after making the last preflop raise' },
      { id: 'check-dark', label: 'Checking blind before the dealer turns the flop' },
      { id: 'rebuy', label: 'Buying back into the table after busting' },
    ],
    correctId: 'flop-bet',
    verdict:
      'A flop continuation bet is the first bet on the flop by the player who made the final preflop raise.',
    ctaHref: '/hub/training/academy/phase-2/course-2-1?tab=lab',
    ctaLabel: `Decode ${academyCounts.glossary} Lingo Terms Free`,
  },
});

export default function AcademyPublicEntryBanner({
  topic = '',
  badgeText = 'Free 30-Day Beginner Course',
  title = 'Never Played Poker Before? Go Zero To Hero In 30 Days.',
  subtitle = 'Follow A Structured 5-Phase Beginner Path With Guided Lessons, Interactive Labs, And A Play-Credit Felt Table.',
  ctaHref = '/hub/poker-academy',
  ctaLabel = 'Start Day 1 - Free',
  secondaryHref = '/hub/training/academy/felt-lab',
  secondaryLabel = 'Try Felt Lab',
}) {
  const microSpot = topic ? TOPIC_MICRO_SPOTS[String(topic).toLowerCase()] || null : null;
  const [selectedOptionId, setSelectedOptionId] = useState(null);

  const isAnswered = Boolean(microSpot && selectedOptionId);
  const isCorrect = Boolean(isAnswered && selectedOptionId === microSpot.correctId);

  return (
    <section
      aria-label={title}
      data-training-authority="authored-curriculum-server-graded"
      style={{
        width: '100%',
        boxSizing: 'border-box',
        margin: '18px 0 22px',
        padding: '18px 20px',
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.12) 0%, rgba(11, 18, 32, 0.96) 55%, rgba(59, 130, 246, 0.12) 100%)',
        border: '1px solid rgba(56, 189, 248, 0.34)',
        boxShadow: '0 8px 24px rgba(4, 13, 24, 0.45)',
        display: 'grid',
        gap: 16,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
        }}
      >
        <div style={{ flex: '1 1 280px', minWidth: 0 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '3px 8px',
              marginBottom: 8,
              borderRadius: 4,
              background: 'rgba(0, 212, 255, 0.1)',
              border: '1px solid rgba(0, 212, 255, 0.3)',
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.06em',
              textTransform: 'uppercase',
              color: '#00D4FF',
            }}
          >
            <GraduationCap size={14} aria-hidden="true" />
            <span>{badgeText}</span>
          </div>

          <h2
            style={{
              margin: '0 0 6px',
              fontSize: 'clamp(18px, 2.3vw, 22px)',
              fontWeight: 800,
              lineHeight: 1.25,
              color: '#F8FAFC',
            }}
          >
            {title}
          </h2>

          {subtitle ? (
            <div
              style={{
                margin: '0 0 10px',
                fontSize: 14,
                lineHeight: 1.5,
                color: '#CBD5E1',
                maxWidth: 640,
              }}
            >
              {subtitle}
            </div>
          ) : null}

          <div
            style={{
              fontSize: 12,
              fontWeight: 600,
              lineHeight: 1.5,
              color: '#BAE6FD',
              letterSpacing: '0.01em',
            }}
          >
            {PROOF_STRIP}
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <Link
            href={ctaHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 7,
              minHeight: 44,
              padding: '0 18px',
              borderRadius: 6,
              background: '#00D4FF',
              color: '#06101F',
              fontSize: 14,
              fontWeight: 800,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <Play size={15} aria-hidden="true" />
            <span>{ctaLabel}</span>
          </Link>

          <Link
            href={secondaryHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              minHeight: 44,
              padding: '0 14px',
              borderRadius: 6,
              background: 'rgba(11, 18, 32, 0.85)',
              border: '1px solid rgba(148, 163, 184, 0.35)',
              color: '#E2E8F0',
              fontSize: 13,
              fontWeight: 700,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <span>{secondaryLabel}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>

      {microSpot && (
        <div
          aria-label="Test Yourself Right Now (1-Spot Preview)"
          data-academy-micro-topic={topic}
          style={{
            padding: '14px 16px',
            borderRadius: 6,
            background: 'rgba(6, 16, 31, 0.88)',
            border: '1px solid rgba(0, 212, 255, 0.28)',
            display: 'grid',
            gap: 10,
          }}
        >
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 12,
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#38BDF8',
              }}
            >
              <Sparkles size={13} color="#00D4FF" aria-hidden="true" />
              <span>Test Yourself Right Now (1-Spot Preview) · {microSpot.eyebrow}</span>
            </div>

            {isAnswered && (
              <button
                type="button"
                onClick={() => setSelectedOptionId(null)}
                style={{
                  minHeight: 32,
                  padding: '2px 10px',
                  borderRadius: 4,
                  border: '1px solid rgba(148, 163, 184, 0.32)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#CBD5E1',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <RotateCcw size={12} aria-hidden="true" />
                <span>Try Again</span>
              </button>
            )}
          </div>

          <div
            style={{
              fontSize: 14,
              fontWeight: 700,
              lineHeight: 1.45,
              color: '#F8FAFC',
            }}
          >
            {microSpot.prompt}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: 8,
            }}
          >
            {microSpot.options.map((opt, idx) => {
              const chosen = selectedOptionId === opt.id;
              const isRightOpt = opt.id === microSpot.correctId;
              let borderColor = 'rgba(148, 163, 184, 0.28)';
              let background = 'rgba(15, 23, 42, 0.85)';
              let textColor = '#E2E8F0';
              if (isAnswered) {
                if (isRightOpt) {
                  borderColor = '#7DD3FC';
                  background = 'rgba(125, 211, 252, 0.16)';
                  textColor = '#E0F2FE';
                } else if (chosen && !isRightOpt) {
                  borderColor = '#F87171';
                  background = 'rgba(248, 113, 113, 0.16)';
                  textColor = '#FECACA';
                }
              }
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={chosen}
                  onClick={() => setSelectedOptionId(opt.id)}
                  style={{
                    minHeight: 44,
                    padding: '8px 12px',
                    borderRadius: 6,
                    border: `1px solid ${borderColor}`,
                    background,
                    color: textColor,
                    fontSize: 13,
                    fontWeight: chosen || (isAnswered && isRightOpt) ? 800 : 600,
                    lineHeight: 1.35,
                    textAlign: 'left',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span style={{ color: '#38BDF8', fontWeight: 800, flexShrink: 0 }}>
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>

          {isAnswered && (
            <div
              role="status"
              style={{
                padding: '10px 12px',
                borderRadius: 6,
                background: isCorrect
                  ? 'rgba(125, 211, 252, 0.12)'
                  : 'rgba(56, 189, 248, 0.12)',
                border: isCorrect
                  ? '1px solid rgba(125, 211, 252, 0.42)'
                  : '1px solid rgba(56, 189, 248, 0.4)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ flex: '1 1 260px', display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                {isCorrect ? (
                  <CheckCircle2 size={17} color="#7DD3FC" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                ) : (
                  <XCircle size={17} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                )}
                <div style={{ fontSize: 13, lineHeight: 1.5, color: '#E2E8F0' }}>
                  <strong style={{ color: isCorrect ? '#F4F8FF' : '#BAE6FD', marginRight: 6 }}>
                    {isCorrect ? 'Spot On!' : 'Great Check - Here Is Why:'}
                  </strong>
                  <span>{microSpot.verdict}</span>
                </div>
              </div>

              <Link
                href={microSpot.ctaHref}
                style={{
                  minHeight: 38,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                <span>{microSpot.ctaLabel}</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
