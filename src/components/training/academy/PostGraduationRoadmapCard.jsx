/**
 * PostGraduationRoadmapCard.jsx
 * ===========================================================================
 * Personalized 4-week (Weeks 5-8) Days 31-60 Post-Graduation Roadmap card
 * grid bridging Zero-To-Hero graduates into Smarter.Poker Training Arena
 * drills and calculators tailored to their chosen goal track.
 * ===========================================================================
 */

import { buildDays31To60Roadmap } from '../../../lib/academy/academyRoadmap.mjs';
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
      : buildDays31To60Roadmap(goalTrack);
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
          ? '1px solid rgba(125, 211, 252, 0.42)'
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
                ? 'rgba(125, 211, 252, 0.14)'
                : 'rgba(56, 189, 248, 0.12)',
              border: isGraduated
                ? '1px solid rgba(125, 211, 252, 0.4)'
                : '1px solid rgba(56, 189, 248, 0.34)',
              color: isGraduated ? '#F4F8FF' : '#BAE6FD',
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
                border: '1px solid rgba(125, 211, 252, 0.45)',
                background: 'rgba(125, 211, 252, 0.14)',
                color: '#F4F8FF',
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
                <span>{w.gameLabel || DRILL_CTA_LABEL}</span>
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
