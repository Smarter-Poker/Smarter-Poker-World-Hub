/**
 * PostGraduationRoadmapCard.jsx
 * ===========================================================================
 * Personalized 4-week (Weeks 5-8) Days 31-60 Post-Graduation Roadmap card
 * grid bridging Zero-To-Hero graduates into Smarter.Poker Training Arena
 * drills and calculators tailored to their chosen goal track.
 * ===========================================================================
 */

import { reviewedGameId } from '../../../lib/training/trainingReviewCoverage.mjs';
import React from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Compass, ExternalLink, Lock, Play, Wrench } from 'lucide-react';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { useClubArenaTableTheme } from '../../../lib/academy/useClubArenaTableTheme';
import PlayLimitsFirstLink from './PlayLimitsFirstLink';
import {
  buildDiamondArenaFirstTwentyHref,
  buildPhasePracticeSessionHref,
  prepareClubArenaGraduationHandoff,
} from '../../../lib/academy/graduationHandoff.mjs';
import Course2EntryCard from './Course2EntryCard';
import { DRILL_CTA_LABEL, getTrainingBridgeForPhase } from '../../../lib/academy/trainingBridge.mjs';

const CHAPTER_BRIDGE_PHASES = [1, 2, 3, 4, 5];

const PRACTICE_SESSION_PHASES = [1, 2, 3, 4];

const DEFAULT_ROADMAPS = {
  live_cash: {
    trackTitle: 'Live 1/2 & 1/3 Cash Game Transition',
    summary: 'Move From Zero-To-Hero Fundamentals Into Confident 100bb Live Cash Execution.',
    weeks: [
      {
        week: 5,
        days: 'Days 31-37',
        title: 'Preflop Discipline & Isolation Raises',
        focus: 'Punish Multiway Limpers In Position And Defend Your Big Blind Profitably.',
        gameId: 'cash-001',
        toolHref: '/tools/iso-calculator',
        toolLabel: 'Iso-Raise Calculator',
        dailyGoal: '15 Hands/Day At 80% Accuracy',
      },
      {
        week: 6,
        days: 'Days 38-44',
        title: 'Flop C-Betting & Multiway Survival',
        focus: 'Separate High-Frequency Dry Flops From Check-Heavy Wet Multiway Boards.',
        gameId: 'cash-002',
        toolHref: '/tools/board-texture-analyzer',
        toolLabel: 'Board Texture Analyzer',
        dailyGoal: '15 Hands/Day + 1 Felt Lab Tier 4 Run',
      },
      {
        week: 7,
        days: 'Days 45-51',
        title: 'Big Blind Defense & 3-Bet Pots',
        focus: 'Stop Over-Folding To Button Raises And Navigate Smaller SPR 3-Bet Pots.',
        gameId: 'cash-003',
        toolHref: '/tools/3bet-calculator',
        toolLabel: '3-Bet Sizing Calculator',
        dailyGoal: '20 Hands/Day At 80% Accuracy',
      },
      {
        week: 8,
        days: 'Days 52-60',
        title: 'River Value Betting & Session Logging',
        focus: 'Extract Thin Value From Calling Stations And Log Every Live Session.',
        gameId: 'cash-012',
        toolHref: '/hub/training/session-notes',
        toolLabel: 'Session Notes Journal',
        dailyGoal: '20 Hands/Day + Clear Felt Lab Tier 5',
      },
    ],
  },
  home_game: {
    trackTitle: 'Home Game & Friendly Cash Mastery',
    summary: 'Beat Loose, Splashy Home Games With Tight-Aggressive Value And Clean Hosting.',
    weeks: [
      {
        week: 5,
        days: 'Days 31-37',
        title: 'Crushing Multiway Limped Pots',
        focus: 'Size Up Isolation Raises And Protect Top Pair Against Sticky Callers.',
        gameId: 'cash-006',
        toolHref: '/tools/home-game-kit',
        toolLabel: 'Home Game Kit & Chip Planner',
        dailyGoal: '15 Hands/Day At 80% Accuracy',
      },
      {
        week: 6,
        days: 'Days 38-44',
        title: 'Value Betting Thick & Avoiding Hero Bluffs',
        focus: 'Win Chips With Big Hands Instead Of Running Fancy Bluffs Into Calling Stations.',
        gameId: 'cash-002',
        toolHref: '/tools/pot-odds-calculator',
        toolLabel: 'Pot Odds Calculator',
        dailyGoal: '15 Hands/Day + 10 Chip Stack Speed Reps',
      },
      {
        week: 7,
        days: 'Days 45-51',
        title: 'Deep-Stack Turn & River Control',
        focus: 'Keep Medium Hands In Small Pots And Build Big Pots With Sets And Flushes.',
        gameId: 'cash-024',
        toolHref: '/tools/spr-calculator',
        toolLabel: 'SPR Strategy Calculator',
        dailyGoal: '15 Hands/Day At 80% Accuracy',
      },
      {
        week: 8,
        days: 'Days 52-60',
        title: 'Run & Win Your Own Home Game',
        focus: 'Manage Blinds, Payouts, And Side Pots Like A Seasoned Tournament Director.',
        gameId: 'cash-012',
        toolHref: '/tools/home-game-director',
        toolLabel: 'Home Game Director',
        dailyGoal: '20 Hands/Day + Clear Felt Lab Tier 5',
      },
    ],
  },
  online_cash: {
    trackTitle: 'Online Micro-Stakes 6-Max Grinder',
    summary: 'Sharpen Tight 6-Max Ranges, Fast Pot-Odds Math, And Structured Study Sessions.',
    weeks: [
      {
        week: 5,
        days: 'Days 31-37',
        title: '6-Max Opening & Position Discipline',
        focus: 'Lock In Clean UTG-Through-BTN Opening Charts Without Hesitation.',
        gameId: 'cash-001',
        toolHref: '/tools/preflop-ranges',
        toolLabel: 'Preflop Range Charts',
        dailyGoal: '20 Hands/Day At 82% Accuracy',
      },
      {
        week: 6,
        days: 'Days 38-44',
        title: '3-Betting & Facing 3-Bets',
        focus: 'Build Linear Value 3-Bets And Stop Cold-Calling Dominated Offsuit Broadways.',
        gameId: 'cash-007',
        toolHref: '/tools/3bet-calculator',
        toolLabel: '3-Bet Sizing Calculator',
        dailyGoal: '20 Hands/Day At 80% Accuracy',
      },
      {
        week: 7,
        days: 'Days 45-51',
        title: 'Flop & Turn Continuation Strategy',
        focus: 'Identify High-Equity Turn Barrels And Discipline Checks On Bad Runouts.',
        gameId: 'cash-024',
        toolHref: '/tools/variance-calculator',
        toolLabel: 'Variance Simulator',
        dailyGoal: '20 Hands/Day + Review Mistake Vault',
      },
      {
        week: 8,
        days: 'Days 52-60',
        title: 'River Bluff-Catching & Leak Review',
        focus: 'Use Blockers And Pot Odds To Make Calm River Calls And Disciplined Folds.',
        gameId: 'cash-012',
        toolHref: '/hub/training/study-plan',
        toolLabel: 'Weekly Study Plan Generator',
        dailyGoal: '25 Hands/Day + Clear Felt Lab Tier 5',
      },
    ],
  },
  mtt: {
    trackTitle: 'Multi-Table Tournament (MTT) Transition',
    summary: 'Master Short-Stack Push/Fold, Ante Theft, Bubble ICM, And Deep Run Patience.',
    weeks: [
      {
        week: 5,
        days: 'Days 31-37',
        title: '10bb-20bb Push/Fold Mastery',
        focus: 'Stop Blinding Out Short-Stacked With Verified Nash Push/Fold Thresholds.',
        gameId: 'mtt-001',
        toolHref: '/tools/push-fold-calculator',
        toolLabel: 'Push/Fold Calculator',
        dailyGoal: '20 Hands/Day At 85% Accuracy',
      },
      {
        week: 6,
        days: 'Days 38-44',
        title: 'Ante Theft & Late-Position Pressure',
        focus: 'Attack Tight Stacks When Antes Enter Play To Keep Your Stack Healthy.',
        gameId: 'mtt-011',
        toolHref: '/tools/m-ratio-calculator',
        toolLabel: 'M-Ratio Calculator',
        dailyGoal: '20 Hands/Day At 80% Accuracy',
      },
      {
        week: 7,
        days: 'Days 45-51',
        title: 'Bounty & Bubble ICM Awareness',
        focus: 'Adjust Calling Ranges Around Pay Jumps And Progressive Knockout Bounties.',
        gameId: 'mtt-005',
        toolHref: '/tools/icm-calculator',
        toolLabel: 'ICM Payout Calculator',
        dailyGoal: '20 Hands/Day At 80% Accuracy',
      },
      {
        week: 8,
        days: 'Days 52-60',
        title: 'Final Table Aggression & Endurance',
        focus: 'Apply Pressure In Key River Spots While Protecting Your Tournament Life.',
        gameId: 'mtt-024',
        toolHref: '/tools/mtt-grind-planner',
        toolLabel: 'MTT Session Planner',
        dailyGoal: '25 Hands/Day + Clear Felt Lab Tier 5',
      },
    ],
  },
};

export default function PostGraduationRoadmapCard({
  roadmap = null,
  goalTrack = 'live_cash',
  isGraduated = false,
  certificate = null,
  course2 = null,
  // True once the graduate has saved Play Within Your Limits (progress.playLimits).
  limitsSaved = false,
}) {
  const [prefs] = useAcademyPrefs();
  const arenaTheme = useClubArenaTableTheme('NLH');
  const activeRoadmap =
    roadmap && Array.isArray(roadmap.weeks) && roadmap.weeks.length > 0
      ? roadmap
      : DEFAULT_ROADMAPS[goalTrack] || DEFAULT_ROADMAPS.live_cash;
  const chapters = CHAPTER_BRIDGE_PHASES.filter(phase => reviewedGameId(getTrainingBridgeForPhase(phase).gameId));
  const firstTwentyHref = buildDiamondArenaFirstTwentyHref({
    goalTrack,
    certificateCode: certificate?.code || '',
  });

  return (
    <section
      aria-labelledby="post-grad-roadmap-h"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(11, 18, 32, 0.94) 0%, rgba(6, 16, 31, 0.92) 60%, rgba(56, 189, 248, 0.1) 100%)',
        border: isGraduated
          ? '1px solid rgba(74, 222, 128, 0.42)'
          : '1px solid rgba(56, 189, 248, 0.28)',
        display: 'grid',
        gap: 14,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: 10,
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
              color: '#00D4FF',
              textTransform: 'uppercase',
            }}
          >
            <Compass size={14} aria-hidden="true" />
            <span>{activeRoadmap.trackTitle}</span>
          </div>
          <h2
            id="post-grad-roadmap-h"
            style={{ margin: 0, fontSize: 19, fontWeight: 800, color: '#F8FAFC' }}
          >
            Days 31-60 Post-Graduation Roadmap
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.5 }}>
            {activeRoadmap.summary}
          </p>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
          <span
            style={{
              padding: '6px 12px',
              borderRadius: 6,
              background: isGraduated
                ? 'rgba(74, 222, 128, 0.14)'
                : 'rgba(56, 189, 248, 0.12)',
              border: isGraduated
                ? '1px solid rgba(74, 222, 128, 0.4)'
                : '1px solid rgba(56, 189, 248, 0.34)',
              color: isGraduated ? '#86EFAC' : '#BAE6FD',
              fontSize: 12,
              fontWeight: 800,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            {isGraduated ? (
              <CheckCircle2 size={14} aria-hidden="true" />
            ) : (
              <Lock size={14} aria-hidden="true" />
            )}
            <span>
              {isGraduated
                ? 'Graduated - Unlocked!'
                : 'Preview Your Next 30 Days After Day 30 Capstone'}
            </span>
          </span>

          {isGraduated && !limitsSaved ? (
            <PlayLimitsFirstLink />
          ) : isGraduated ? (
            <a
              href={firstTwentyHref}
              onClick={() =>
                prepareClubArenaGraduationHandoff({
                  certificate: certificate || { goalTrack },
                  prefs,
                  arenaTheme,
                })
              }
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(74, 222, 128, 0.45)',
                background: 'rgba(74, 222, 128, 0.14)',
                color: '#86EFAC',
                fontSize: 12.5,
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <span>Play Guided First 20 Hands In Club Arena</span>
              <ExternalLink size={14} aria-hidden="true" />
            </a>
          ) : (
            <Link
              href="/hub/poker-academy"
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                border: '1px solid rgba(148, 163, 184, 0.3)',
                background: 'rgba(15, 23, 42, 0.85)',
                color: '#CBD5E1',
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <Lock size={14} aria-hidden="true" />
              <span>Unlock First 20 Hands At Day 30 Graduation</span>
            </Link>
          )}
        </div>
        {isGraduated && (
          <nav aria-label="Phase Practice Sessions" data-phase-practice-replays="" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
            {PRACTICE_SESSION_PHASES.map((phase) => (
              <Link
                key={phase}
                href={buildPhasePracticeSessionHref(phase)}
                style={{ minHeight: 44, padding: '0 12px', borderRadius: 6, border: '1px solid rgba(56, 189, 248, 0.4)', color: '#BAE6FD', fontSize: 12.5, fontWeight: 700, textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
              >
                {`Replay Phase ${phase} Practice Hands`}
              </Link>
            ))}
          </nav>
        )}
      </div>

      {/* Days 31-60 are taught as real lessons in Course 2; the weekly drills below support it. */}
      <Course2EntryCard graduated={Boolean(course2?.graduated ?? isGraduated)} summary={course2} compact />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
          gap: 12,
        }}
      >
        {activeRoadmap.weeks.map((w) => (
          <div
            key={w.week}
            style={{
              padding: 15,
              borderRadius: 6,
              background: '#06101F',
              border: '1px solid rgba(148, 163, 184, 0.2)',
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
                  fontSize: 12,
                  fontWeight: 800,
                  color: '#38BDF8',
                  textTransform: 'uppercase',
                }}
              >
                <span>Week {w.week}</span>
                <span style={{ color: '#94A3B8' }}>{w.days}</span>
              </div>

              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 800, color: '#F8FAFC', lineHeight: 1.3 }}>
                {w.title}
              </h3>

              <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
                {w.focus}
              </p>

              <div
                style={{
                  padding: '6px 8px',
                  borderRadius: 4,
                  background: 'rgba(0, 212, 255, 0.08)',
                  border: '1px solid rgba(0, 212, 255, 0.22)',
                  fontSize: 12,
                  color: '#BAE6FD',
                  fontWeight: 700,
                }}
              >
                Daily Goal: {w.dailyGoal}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {reviewedGameId(w.gameId) && <Link
                href={'/hub/training/arena/' + w.gameId}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  background: isGraduated ? '#00D4FF' : 'rgba(0, 212, 255, 0.14)',
                  border: isGraduated ? 'none' : '1px solid rgba(0, 212, 255, 0.36)',
                  color: isGraduated ? '#06101F' : '#BAE6FD',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 6,
                }}
              >
                <Play size={13} aria-hidden="true" />
                <span>{DRILL_CTA_LABEL}</span>
              </Link>}

              <Link
                href={w.toolHref}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  background: 'rgba(148, 163, 184, 0.08)',
                  border: '1px solid rgba(148, 163, 184, 0.24)',
                  color: '#E2E8F0',
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 6,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Wrench size={13} color="#38BDF8" aria-hidden="true" />
                  {w.toolLabel}
                </span>
                <ArrowRight size={13} color="#94A3B8" aria-hidden="true" />
              </Link>
            </div>
          </div>
        ))}
      </div>

      {chapters.length > 0 && <nav
        aria-label="Chapter Training Drills"
        data-academy-roadmap-chapter-bridge=""
        style={{
          display: 'grid',
          gap: 8,
          padding: 12,
          borderRadius: 8,
          background: '#06101F',
          border: '1px solid rgba(56, 189, 248, 0.28)',
        }}
      >
        <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase' }}>
          Chapter-Matched GTO Training Drills
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {chapters.map((phaseNum) => {
            const bridge = getTrainingBridgeForPhase(phaseNum);
            return (
              <Link
                key={phaseNum}
                href={bridge.drillHref}
                prefetch={false}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  background: 'rgba(12, 85, 192, 0.2)',
                  border: '1px solid rgba(92, 188, 255, 0.42)',
                  color: '#E6F2FF',
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>Chapter {phaseNum}: {bridge.gameName}</span>
                <ArrowRight size={13} aria-hidden="true" />
              </Link>
            );
          })}
        </div>
      </nav>}
    </section>
  );
}
