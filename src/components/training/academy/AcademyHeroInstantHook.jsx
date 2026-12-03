/**
 * AcademyHeroInstantHook.jsx
 * ===========================================================================
 * Zero-login 3-second interactive beginner hook ("Test Your Poker Instinct")
 * rendered right below the Academy hero for first-time visitors.
 *
 * Features 2 switchable classic beginner "aha!" spots:
 *   1. The One-Chip Casino Trap (TDA One-Chip Rule)
 *   2. The Kicker Tie-Breaker (Best 5-Card Rule, rendered with Card.tsx)
 *
 * Pure client-side interactive component (zero auth fetches, zero XP).
 * ===========================================================================
 */

import React, { useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Coins,
  HelpCircle,
  Play,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import Card from '../Card';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import {
  getSuitPalette,
  recordGuestHeroHook,
  useAcademyPrefs,
} from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';

const INSTANT_SPOTS = Object.freeze([
  {
    id: 'one-chip-trap',
    badge: 'Spot 1 Of 2 · Live Casino Rules',
    title: 'The One-Chip Casino Trap',
    prompt:
      'Facing A 15-Chip Bet At Live 1/3, You Silently Toss One 100-Chip Across The Line. What Is Your Binding Action?',
    correctOptionId: 'call',
    ruleLabel: 'TDA One-Chip Rule',
    explanation:
      'Under The TDA One-Chip Rule, Dropping A Single Oversized Chip Without Speaking Is Always A Binding Call Of 15 Chips - Never A Raise. Always Announce "Raise" Verbally Before Pushing A Single Large Chip.',
    options: [
      { id: 'call', label: 'Call Of 15 Chips (Dealer Gives You 85 Chips In Change)' },
      { id: 'raise', label: 'Automatic Raise To 100 Chips' },
      { id: 'minraise', label: 'Minimum Legal Raise To 30 Chips' },
      { id: 'void', label: 'Void Action Until You State Your Intent' },
    ],
  },
  {
    id: 'kicker-tiebreaker',
    badge: 'Spot 2 Of 2 · Hand Rankings',
    title: 'The Kicker Tie-Breaker',
    prompt:
      'Hero Holds Ah Kd And Opponent Holds As Js On A Board Of Ac 8d 8s 4c 2h. Who Wins This Showdown Pot?',
    correctOptionId: 'hero',
    ruleLabel: 'Best 5-Card Rule',
    explanation:
      'Under The Best 5-Card Rule, Each Player Builds The Strongest 5-Card Hand From 7 Cards. Both Hold Two Pair (Aces And Eights), So The 5th Card Decides The Pot: Hero Plays Ah Ac 8d 8s Kd, Beating Opponent\'s Jack Kicker.',
    cards: {
      hero: [
        { rank: 'A', suit: 'h' },
        { rank: 'K', suit: 'd' },
      ],
      villain: [
        { rank: 'A', suit: 's' },
        { rank: 'J', suit: 's' },
      ],
      board: [
        { rank: 'A', suit: 'c' },
        { rank: '8', suit: 'd' },
        { rank: '8', suit: 's' },
        { rank: '4', suit: 'c' },
        { rank: '2', suit: 'h' },
      ],
    },
    options: [
      { id: 'hero', label: 'Hero Wins (Two Pair, Aces & Eights, King Kicker)' },
      { id: 'split', label: 'Split Pot (Both Players Make Aces And Eights)' },
      { id: 'villain', label: 'Opponent Wins (Spades Outrank Diamonds And Hearts)' },
      { id: 'board-split', label: 'Split Pot (The Board Pair Cancels All Kickers)' },
    ],
  },
]);

export default function AcademyHeroInstantHook() {
  const [prefs] = useAcademyPrefs();
  const arenaTheme = useClubArenaTableTheme();
  const [spotIdx, setSpotIdx] = useState(0);
  const [answersBySpot, setAnswersBySpot] = useState({});

  const activeSpot = INSTANT_SPOTS[spotIdx] || INSTANT_SPOTS[0];
  const selectedId = answersBySpot[activeSpot.id] || null;
  const isAnswered = Boolean(selectedId);
  const isCorrect = selectedId === activeSpot.correctOptionId;
  const nextSpotIdx = spotIdx === 0 ? 1 : 0;

  const solvedCount = INSTANT_SPOTS.filter(
    (s) => answersBySpot[s.id] === s.correctOptionId
  ).length;
  const triedCount = Object.keys(answersBySpot).length;

  function handleSelectOption(optionId) {
    if (selectedId !== null) return;
    setAnswersBySpot((prev) => ({
      ...prev,
      [activeSpot.id]: optionId,
    }));
    recordGuestHeroHook({ correct: optionId === activeSpot.correctOptionId });
  }

  function handleResetSpot() {
    setAnswersBySpot((prev) => {
      const next = { ...prev };
      delete next[activeSpot.id];
      return next;
    });
  }

  return (
    <section
      aria-labelledby="instant-hook-h"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(6, 16, 31, 0.96) 0%, rgba(11, 18, 32, 0.96) 60%, rgba(0, 212, 255, 0.08) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.34)',
        display: 'grid',
        gap: 16,
      }}
    >
      {/* Header Row */}
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <div style={{ display: 'grid', gap: 4 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#00D4FF',
            }}
          >
            <Sparkles size={14} aria-hidden="true" />
            <span>3-Second Playable Preview · Zero Login Required</span>
          </div>
          <h2
            id="instant-hook-h"
            style={{ margin: 0, fontSize: 18, fontWeight: 900, color: '#F8FAFC' }}
          >
            Test Your Poker Instinct (Instant Hand Hook)
          </h2>
        </div>

        {/* Spot Switcher + Score Pill */}
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {triedCount > 0 && (
            <span
              style={{
                padding: '6px 10px',
                borderRadius: 6,
                background:
                  solvedCount === INSTANT_SPOTS.length
                    ? 'rgba(74, 222, 128, 0.14)'
                    : 'rgba(56, 189, 248, 0.12)',
                border:
                  solvedCount === INSTANT_SPOTS.length
                    ? '1px solid rgba(74, 222, 128, 0.42)'
                    : '1px solid rgba(56, 189, 248, 0.34)',
                color: solvedCount === INSTANT_SPOTS.length ? '#86EFAC' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              {countLabel(solvedCount, 'Spot')} Solved / {INSTANT_SPOTS.length}
            </span>
          )}

          <div
            role="tablist"
            aria-label="Choose Instant Hook Spot"
            style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
          >
            {INSTANT_SPOTS.map((spot, idx) => {
              const active = idx === spotIdx;
              const spotDone = answersBySpot[spot.id] === spot.correctOptionId;
              return (
                <button
                  key={spot.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSpotIdx(idx)}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: active
                      ? '1px solid #00D4FF'
                      : '1px solid rgba(148, 163, 184, 0.28)',
                    background: active ? 'rgba(0, 212, 255, 0.16)' : '#06101F',
                    color: active ? '#E2E8F0' : '#94A3B8',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {spotDone && <CheckCircle2 size={13} color="#4ADE80" aria-hidden="true" />}
                  <span>Spot {idx + 1}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Active Spot Stage */}
      <div
        style={{
          padding: 16,
          borderRadius: 6,
          background: '#06101F',
          border: '1px solid rgba(56, 189, 248, 0.24)',
          display: 'grid',
          gap: 14,
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <span
            style={{
              fontSize: 12,
              fontWeight: 800,
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
              color: '#38BDF8',
            }}
          >
            {activeSpot.badge}
          </span>
          <strong style={{ fontSize: 14, color: '#F8FAFC' }}>{activeSpot.title}</strong>
        </div>

        {/* Visual Stage: Chip Callout for Spot 1 OR Live Playing Cards for Spot 2 */}
        {activeSpot.id === 'one-chip-trap' ? (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: 6,
              background: arenaTheme?.feltLayers
                ? `linear-gradient(rgba(4, 13, 24, 0.72), rgba(4, 13, 24, 0.82)), ${arenaTheme.feltLayers}`
                : '#0B1220',
              border: '1px solid rgba(56, 189, 248, 0.22)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 40,
                  height: 40,
                  borderRadius: 6,
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid rgba(0, 212, 255, 0.4)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <Coins size={20} color="#00D4FF" aria-hidden="true" />
              </div>
              <div style={{ display: 'grid', gap: 2 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8' }}>
                  LIVE 1/3 TABLE SITUATION
                </span>
                <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>
                  Bet Facing You: 15 Chips · You Drop One 100-Chip Silently
                </strong>
              </div>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <Card
                faceDown
                size="tiny"
                animate="none"
                cardBackUrl={arenaTheme?.cardBackUrl}
              />
              <span
                style={{
                  padding: '5px 10px',
                  borderRadius: 4,
                  background: 'rgba(56, 189, 248, 0.12)',
                  border: '1px solid rgba(56, 189, 248, 0.34)',
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 800,
                }}
              >
                No Verbal Announcement
              </span>
            </div>
          </div>
        ) : (
          <div
            style={{
              padding: '14px 14px',
              borderRadius: 6,
              background: arenaTheme?.feltLayers
                ? `linear-gradient(rgba(4, 13, 24, 0.72), rgba(4, 13, 24, 0.82)), ${arenaTheme.feltLayers}`
                : '#0B1220',
              border: '1px solid rgba(56, 189, 248, 0.22)',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
            }}
          >
            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>
                HERO (Ah Kd)
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {activeSpot.cards.hero.map((c) => (
                  <Card
                    key={`hero-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="small"
                    animate="none"
                    cardBackUrl={arenaTheme?.cardBackUrl}
                    fourColorDeck={prefs.fourColorDeck}
                    style={
                      prefs.fourColorDeck
                        ? { boxShadow: `0 0 0 2px ${getSuitPalette(c.suit, true, false).fg}`, borderRadius: 6 }
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#CBD5E1' }}>
                COMMUNITY BOARD (Ac 8d 8s 4c 2h)
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {activeSpot.cards.board.map((c) => (
                  <Card
                    key={`board-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="small"
                    animate="none"
                    cardBackUrl={arenaTheme?.cardBackUrl}
                    fourColorDeck={prefs.fourColorDeck}
                    style={
                      prefs.fourColorDeck
                        ? { boxShadow: `0 0 0 2px ${getSuitPalette(c.suit, true, false).fg}`, borderRadius: 6 }
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 800, color: '#FCA5A5' }}>
                OPPONENT (As Js)
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                {activeSpot.cards.villain.map((c) => (
                  <Card
                    key={`villain-${c.rank}${c.suit}`}
                    rank={c.rank}
                    suit={c.suit}
                    size="small"
                    animate="none"
                    cardBackUrl={arenaTheme?.cardBackUrl}
                    fourColorDeck={prefs.fourColorDeck}
                    style={
                      prefs.fourColorDeck
                        ? { boxShadow: `0 0 0 2px ${getSuitPalette(c.suit, true, false).fg}`, borderRadius: 6 }
                        : undefined
                    }
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        <p
          style={{
            margin: 0,
            fontSize: 14.5,
            fontWeight: 700,
            color: '#F8FAFC',
            lineHeight: 1.5,
          }}
        >
          {activeSpot.prompt}
        </p>

        {/* 4 Choice Buttons */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
            gap: 10,
          }}
        >
          {activeSpot.options.map((opt, idx) => {
            const picked = selectedId === opt.id;
            const optIsCorrect = opt.id === activeSpot.correctOptionId;

            let bg = '#0B1220';
            let border = '1px solid rgba(148, 163, 184, 0.26)';
            let color = '#E2E8F0';

            if (isAnswered) {
              if (optIsCorrect) {
                bg = 'rgba(74, 222, 128, 0.15)';
                border = '1px solid rgba(74, 222, 128, 0.55)';
                color = '#86EFAC';
              } else if (picked) {
                bg = 'rgba(248, 113, 113, 0.15)';
                border = '1px solid rgba(248, 113, 113, 0.55)';
                color = '#FCA5A5';
              } else {
                bg = '#040D18';
                border = '1px solid rgba(148, 163, 184, 0.16)';
                color = '#94A3B8';
              }
            }

            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={picked}
                disabled={isAnswered}
                onClick={() => handleSelectOption(opt.id)}
                style={{
                  minHeight: 48,
                  padding: '10px 12px',
                  borderRadius: 6,
                  border,
                  background: bg,
                  color,
                  fontSize: 13,
                  fontWeight: 700,
                  textAlign: 'left',
                  cursor: isAnswered ? 'default' : 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 4,
                      background: 'rgba(148, 163, 184, 0.14)',
                      color: '#CBD5E1',
                      fontSize: 12,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0,
                    }}
                  >
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <span>{opt.label}</span>
                </span>

                {isAnswered && optIsCorrect ? (
                  <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0 }} aria-hidden="true" />
                ) : isAnswered && picked && !optIsCorrect ? (
                  <XCircle size={16} color="#F87171" style={{ flexShrink: 0 }} aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </div>

        {/* Immediate Feedback + Next Spot Toggle + Free Day 1 CTA */}
        {isAnswered ? (
          <div
            role="status"
            style={{
              padding: 14,
              borderRadius: 6,
              background: isCorrect
                ? 'rgba(74, 222, 128, 0.1)'
                : 'rgba(248, 113, 113, 0.1)',
              border: isCorrect
                ? '1px solid rgba(74, 222, 128, 0.42)'
                : '1px solid rgba(248, 113, 113, 0.42)',
              display: 'grid',
              gap: 12,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
              {isCorrect ? (
                <CheckCircle2 size={18} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              ) : (
                <XCircle size={18} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              )}
              <div style={{ display: 'grid', gap: 4 }}>
                <strong
                  style={{
                    fontSize: 14,
                    color: isCorrect ? '#86EFAC' : '#FCA5A5',
                  }}
                >
                  {isCorrect
                    ? `Sharp Read - ${activeSpot.ruleLabel}`
                    : `Classic Beginner Trap - ${activeSpot.ruleLabel}`}
                </strong>
                <p style={{ margin: 0, fontSize: 13, color: '#E2E8F0', lineHeight: 1.55 }}>
                  {activeSpot.explanation}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={() => setSpotIdx(nextSpotIdx)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: '1px solid rgba(56, 189, 248, 0.44)',
                  background: 'rgba(56, 189, 248, 0.14)',
                  color: '#BAE6FD',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>{spotIdx === 0 ? 'Try Spot 2' : 'Try Spot 1'}</span>
                <ArrowRight size={14} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={handleResetSpot}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  background: '#0B1220',
                  color: '#CBD5E1',
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <RotateCcw size={14} aria-hidden="true" />
                <span>Retry Spot</span>
              </button>

              <Link
                href="/hub/training/academy/phase-1/course-1-1"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 13,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Play size={14} aria-hidden="true" />
                <span>Start Free Day 1 Lesson</span>
              </Link>
            </div>
          </div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              fontSize: 12.5,
              color: '#94A3B8',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <HelpCircle size={14} color="#38BDF8" aria-hidden="true" />
              <span>Tap Any Choice Above For An Instant Breakdown Of The Real Table Rule.</span>
            </span>
            <Link
              href="/hub/training/academy/phase-1/course-1-1"
              style={{
                color: '#00D4FF',
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <span>Start Free Day 1 Lesson</span>
              <ArrowRight size={13} aria-hidden="true" />
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}
