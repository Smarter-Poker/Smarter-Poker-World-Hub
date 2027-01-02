/**
 * AcademyLabArcadeCard.jsx
 * ===========================================================================
 * Interactive Lab Arcade (All 10 Labs) quick-launch grid for the Zero-To-Hero
 * Poker Academy Command Center. Reads personal bests from `progress.labSummary`
 * and launches any of the 10 canonical Academy labs in 1 tap.
 * ===========================================================================
 */

import React from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CheckCircle2,
  Flame,
  Gamepad2,
  Lock,
  Play,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const BONUS_VARIANT_LAB = Object.freeze({
  id: 'plo-variant-trap',
  badge: 'Bonus Graduate Variant Lab',
  phaseNumber: 5,
  phaseLabel: 'Phase 5 · Course 5.4 Graduate Bonus',
  title: 'PLO 2-Card Trap & Bomb Pot Lab',
  description:
    'Use Exactly Two Hole Cards And Three Board Cards In Omaha. Check Each Board Separately In A Double-Board Bomb Pot.',
  href: '/hub/training/academy/phase-5/course-5-4?tab=lab&lab=plo-variant-trap',
});

const BONUS_STORY_LAB = Object.freeze({
  id: 'villain-story',
  badge: 'Bonus 3-Street Hand-Reading Lab',
  phaseNumber: 4,
  phaseLabel: 'Phase 4 · Course 4.3 Hand-Reading Bonus',
  title: 'Does The Betting Tell A Consistent Story? (3-Street Lab)',
  description:
    'Step Through Preflop, Flop, Turn, And River With A Live Range Funnel To Catch Busted Draws, Respect Value Stories, And Punish Capped Ranges.',
  href: '/hub/training/academy/phase-4/course-4-3?tab=lab&lab=villain-story',
});

const ARCADE_LABS = Object.freeze([
  {
    id: 'showdown-judge',
    number: 1,
    phaseNumber: 1,
    phaseLabel: 'Phase 1 · Course 1.2',
    title: 'Showdown Judge & Endless Live Deck',
    description: 'Read 5-Card Showdowns, Kickers, Counterfeited Two-Pair & Split Pots.',
    href: '/hub/training/academy/phase-1/course-1-2?tab=lab',
  },
  {
    id: 'table-flow',
    number: 2,
    phaseNumber: 1,
    phaseLabel: 'Phase 1 · Course 1.3',
    title: 'Table Flow & Action Order',
    description: 'Step Through Blinds, 4 Streets, Effective Stacks & Legal Raise Order.',
    href: '/hub/training/academy/phase-1/course-1-3?tab=lab',
  },
  {
    id: 'position-radar',
    number: 3,
    phaseNumber: 1,
    phaseLabel: 'Phase 1 · Course 1.4',
    title: 'Position Radar 6-Max/9-Max',
    description: 'Pinpoint Every Table Seat And Master Preflop Vs Postflop Action Shifts.',
    href: '/hub/training/academy/phase-1/course-1-4?tab=lab',
  },
  {
    id: 'chip-stack-speed',
    number: 4,
    phaseNumber: 1,
    phaseLabel: 'Phase 1 · Course 1.1',
    title: 'Casino Chip Stack Speed Drill',
    description: 'Count Mixed Chip Stacks And Convert Into Big Blinds Under Time Pressure.',
    href: '/hub/training/academy/phase-1/course-1-1?tab=lab',
  },
  {
    id: 'lingo-decoder',
    number: 5,
    phaseNumber: 2,
    phaseLabel: 'Phase 2 · Course 2.1',
    title: 'Poker Lingo Decoder',
    description: 'Decode Hand Shorthand, Street Actions & Live Table Vocabulary Fast.',
    href: '/hub/training/academy/phase-2/course-2-1?tab=lab',
  },
  {
    id: 'floor-ruling',
    number: 6,
    phaseNumber: 2,
    phaseLabel: 'Phase 2 · Course 2.2',
    title: 'TDA Floor Rulings & Verbal Rehearsal',
    description: 'Drill One-Chip Rules, String Bets, Verbal Declarations & Card Protection.',
    href: '/hub/training/academy/phase-2/course-2-2?tab=lab',
  },
  {
    id: 'hand-matrix',
    number: 7,
    phaseNumber: 3,
    phaseLabel: 'Phase 3 · Course 3.1',
    title: '169-Hand Preflop Matrix',
    description: 'Build Disciplined Starting Hand Ranges Across Every 6-Max Seat.',
    href: '/hub/training/academy/phase-3/course-3-1?tab=lab',
  },
  {
    id: 'pot-odds-outs',
    number: 8,
    phaseNumber: 3,
    phaseLabel: 'Phase 3 · Course 3.4',
    title: 'Pot Odds & Outs Math Lab',
    description: 'Calculate Break-Even Equity, Draw Outs & Rule Of 4 And 2 In Live Spots.',
    href: '/hub/training/academy/phase-3/course-3-4?tab=lab',
  },
  {
    id: 'board-texture',
    number: 9,
    phaseNumber: 4,
    phaseLabel: 'Phase 4 · Course 4.1',
    title: 'Board Texture & Multiway Survival',
    description: 'Separate Dry C-Bet Boards From Wet Multiway Traps And Turn Barrels.',
    href: '/hub/training/academy/phase-4/course-4-1?tab=lab',
  },
  {
    id: 'felt-lab',
    number: 10,
    phaseNumber: 1,
    phaseLabel: 'All Phases · Tiers 1-5',
    title: 'The Felt Lab (Tiers 1-5 Practice Table)',
    description: 'Play Guided 6-Max Hands From Level 1 Training Wheels To Graduation Tier 5.',
    href: '/hub/training/academy/felt-lab',
  },
]);

export default function AcademyLabArcadeCard({ labSummary = null, highestUnlockedPhase = 1 }) {
  const safeUnlockedPhase = Math.max(1, Number(highestUnlockedPhase) || 1);
  const bestByLab = labSummary?.bestByLab || {};
  const totalRuns = Number(labSummary?.totalLabRuns || 0);
  const loggedLabsCount = ARCADE_LABS.filter(
    (lab) => Number(bestByLab[lab.id]?.runsCount || 0) > 0
  ).length;

  return (
    <section
      aria-labelledby="academy-lab-arcade-h"
      style={{
        padding: 20,
        borderRadius: 8,
        background: 'rgba(11, 18, 32, 0.88)',
        border: '1px solid rgba(0, 212, 255, 0.28)',
        display: 'grid',
        gap: 16,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
        }}
      >
        <div style={{ display: 'grid', gap: 4 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontSize: 12,
              fontWeight: 800,
              color: '#00D4FF',
              textTransform: 'uppercase',
              letterSpacing: '0.07em',
            }}
          >
            <Gamepad2 size={15} aria-hidden="true" />
            <span>1-Tap Practice Arcade</span>
          </div>
          <h2
            id="academy-lab-arcade-h"
            style={{ margin: 0, fontSize: 18, fontWeight: 800, color: '#F8FAFC' }}
          >
            Interactive Lab Arcade (All 10 Labs)
          </h2>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <span
            style={{
              padding: '5px 10px',
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              color: '#BAE6FD',
              fontSize: 12,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <Trophy size={13} color="#38BDF8" aria-hidden="true" />
            <span>{loggedLabsCount} / 10 Labs Played</span>
          </span>
          {totalRuns > 0 && (
            <span
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                background: 'rgba(244, 248, 255, 0.14)',
                border: '1px solid rgba(244, 248, 255, 0.36)',
                color: '#BAE6FD',
                fontSize: 12,
                fontWeight: 800,
              }}
            >
              {countLabel(totalRuns, 'Run')} Logged
            </span>
          )}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
          gap: 12,
        }}
      >
        {ARCADE_LABS.map((lab) => {
          const record = bestByLab[lab.id] || null;
          const runsCount = Number(record?.runsCount || 0);
          const hasPlayed = runsCount > 0;
          const bestAcc = Number(record?.bestAccuracyPct || 0);
          const bestStreak = Number(record?.bestStreak || 0);
          const highestTier = Number(record?.highestTier || 0);
          const isLocked = lab.id !== 'felt-lab' && lab.phaseNumber > safeUnlockedPhase;

          return (
            <div
              key={lab.id}
              style={{
                padding: 14,
                borderRadius: 8,
                background: '#06101F',
                border: hasPlayed
                  ? '1px solid rgba(244, 248, 255, 0.34)'
                  : isLocked
                    ? '1px solid rgba(148, 163, 184, 0.16)'
                    : '1px solid rgba(148, 163, 184, 0.2)',
                opacity: isLocked ? 0.8 : 1,
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'grid', gap: 6 }}>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 800,
                      color: isLocked ? '#94A3B8' : '#38BDF8',
                    }}
                  >
                    #{lab.number} · {lab.phaseLabel}
                  </span>
                  {hasPlayed ? (
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'rgba(244, 248, 255, 0.16)',
                        color: '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <CheckCircle2 size={12} aria-hidden="true" />
                      <span>{bestAcc}% Best</span>
                    </span>
                  ) : isLocked ? (
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'rgba(148, 163, 184, 0.14)',
                        color: '#CBD5E1',
                        fontSize: 12,
                        fontWeight: 700,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <Lock size={12} aria-hidden="true" />
                      <span>Phase {lab.phaseNumber} Preview</span>
                    </span>
                  ) : (
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'rgba(0, 212, 255, 0.12)',
                        color: '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                    >
                      Ready To Play
                    </span>
                  )}
                </div>

                <h3
                  style={{
                    margin: 0,
                    fontSize: 14.5,
                    fontWeight: 800,
                    color: '#F8FAFC',
                    lineHeight: 1.3,
                  }}
                >
                  {lab.title}
                </h3>

                <p
                  style={{
                    margin: 0,
                    fontSize: 12.5,
                    color: '#94A3B8',
                    lineHeight: 1.45,
                  }}
                >
                  {lab.description}
                </p>
              </div>

              <div style={{ display: 'grid', gap: 10 }}>
                {hasPlayed ? (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: 8,
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: '#040D18',
                      border: '1px solid rgba(148, 163, 184, 0.14)',
                      fontSize: 12,
                      color: '#CBD5E1',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                      <Target size={12} color="#F4F8FF" aria-hidden="true" />
                      <span>{bestAcc}% Acc</span>
                    </span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontWeight: 700 }}>
                      <Flame size={12} color="#60A5FA" aria-hidden="true" />
                      <span>Streak {bestStreak}</span>
                    </span>
                    <span style={{ color: '#94A3B8', fontWeight: 700 }}>
                      {countLabel(runsCount, 'Run')}
                    </span>
                    {lab.id === 'felt-lab' && highestTier > 0 && (
                      <span style={{ color: '#00D4FF', fontWeight: 800 }}>
                        Tier {highestTier}
                      </span>
                    )}
                  </div>
                ) : (
                  <div
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: '#040D18',
                      border: '1px solid rgba(148, 163, 184, 0.14)',
                      fontSize: 12,
                      color: '#94A3B8',
                    }}
                  >
                    Log Your First Run To Track Personal Best Accuracy &amp; Streak.
                  </div>
                )}

                <Link
                  href={lab.href}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    background: isLocked
                      ? 'rgba(148, 163, 184, 0.12)'
                      : hasPlayed
                        ? 'rgba(0, 212, 255, 0.14)'
                        : 'rgba(56, 189, 248, 0.14)',
                    border: isLocked
                      ? '1px solid rgba(148, 163, 184, 0.28)'
                      : hasPlayed
                        ? '1px solid rgba(0, 212, 255, 0.4)'
                        : '1px solid rgba(56, 189, 248, 0.35)',
                    color: isLocked ? '#CBD5E1' : '#E2E8F0',
                    fontSize: 13,
                    fontWeight: 800,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                  }}
                >
                  {isLocked ? (
                    <Lock size={13} color="#94A3B8" aria-hidden="true" />
                  ) : (
                    <Play size={13} color="#00D4FF" aria-hidden="true" />
                  )}
                  <span>
                    {isLocked
                      ? `Preview Phase ${lab.phaseNumber} Lab`
                      : hasPlayed
                        ? 'Play Again'
                        : 'Launch Lab'}
                  </span>
                  <ArrowRight size={13} color={isLocked ? '#94A3B8' : '#00D4FF'} aria-hidden="true" />
                </Link>
              </div>
            </div>
          );
        })}
      </div>
      {/* Featured Bonus Labs (3-Street Hand-Reading & Graduate Variant) */}
      <div style={{ display: 'grid', gap: 12 }}>
        {[
          {
            lab: BONUS_STORY_LAB,
            replayLabel: 'Replay 3-Street Story Lab',
            previewLabel: 'Preview 3-Street Story Lab',
            launchLabel: 'Launch 3-Street Story Lab',
          },
          {
            lab: BONUS_VARIANT_LAB,
            replayLabel: 'Replay PLO Trap Lab',
            previewLabel: 'Preview PLO Trap Lab',
            launchLabel: 'Launch PLO Trap Lab',
          },
        ].map(({ lab: bonusLab, replayLabel, previewLabel, launchLabel }) => {
          const bonusRec = bestByLab[bonusLab.id] || null;
          const bonusRuns = Number(bonusRec?.runsCount || 0);
          const bonusAcc = Number(bonusRec?.bestAccuracyPct || 0);
          const bonusStreak = Number(bonusRec?.bestStreak || 0);
          const bonusPlayed = bonusRuns > 0;
          const bonusLocked = bonusLab.phaseNumber > safeUnlockedPhase;
          return (
            <div
              key={bonusLab.id}
              style={{
                padding: 16,
                borderRadius: 8,
                background:
                  'linear-gradient(135deg, rgba(0, 212, 255, 0.12) 0%, rgba(6, 16, 31, 0.96) 55%, rgba(244, 248, 255, 0.1) 100%)',
                border: bonusPlayed
                  ? '1px solid rgba(244, 248, 255, 0.45)'
                  : '1px solid rgba(0, 212, 255, 0.42)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
              }}
            >
              <div style={{ flex: '1 1 320px', display: 'grid', gap: 6 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 4,
                      background: 'rgba(0, 212, 255, 0.18)',
                      border: '1px solid rgba(0, 212, 255, 0.45)',
                      color: '#00D4FF',
                      fontSize: 12,
                      fontWeight: 800,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                    }}
                  >
                    <Sparkles size={12} aria-hidden="true" />
                    <span>{bonusLab.badge}</span>
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: '#BAE6FD' }}>
                    {bonusLab.phaseLabel}
                  </span>
                  {bonusPlayed && (
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: 'rgba(244, 248, 255, 0.16)',
                        color: '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 800,
                      }}
                    >
                      {bonusAcc}% Best · Streak {bonusStreak} · {countLabel(bonusRuns, 'Run')}
                    </span>
                  )}
                </div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 900, color: '#F8FAFC' }}>
                  {bonusLab.title}
                </h3>
                <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
                  {bonusLab.description}
                </p>
              </div>

              <Link
                href={bonusLab.href}
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 13,
                  fontWeight: 900,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  whiteSpace: 'nowrap',
                }}
              >
                <Play size={14} aria-hidden="true" />
                <span>
                  {bonusPlayed
                    ? replayLabel
                    : bonusLocked
                      ? previewLabel
                      : launchLabel}
                </span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </div>
          );
        })}
      </div>
    </section>
  );
}
