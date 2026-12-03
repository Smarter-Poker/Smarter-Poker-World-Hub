/**
 * AcademyHubBanner.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Flagship launchpad embedded directly inside /hub/training so complete
 * beginners immediately discover the 30-Day Zero-to-Hero Poker Academy without
 * altering the 107-game GTO catalog contract.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  GraduationCap,
  ArrowRight,
  Sparkles,
  BookOpen,
  ShieldCheck,
  Flame,
  Play,
  Brain,
  Trophy,
} from 'lucide-react';
import { authedFetch, getAccessToken } from '../../../lib/authUtils';
import { countLabel } from '../../../lib/format/countLabel.mjs';

function getChicagoTodayYmd() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Chicago',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

export default function AcademyHubBanner({ authUser }) {
  const [progress, setProgress] = useState(null);

  useEffect(() => {
    let active = true;
    if (!authUser?.id || typeof getAccessToken !== 'function' || !getAccessToken()) return undefined;
    authedFetch('/api/training/academy/progress')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.success) setProgress(data);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authUser?.id]);

  const completed = progress?.summary?.completedLessonsCount || 0;
  const total = progress?.summary?.totalLessonsCount || 100;
  const pct = progress?.summary?.overallCompletionPct || 0;
  const currentDay = progress?.enrollment?.currentDay || 1;
  const streakDays = progress?.enrollment?.streakDays || 0;
  const dueWarmupCount = progress?.summary?.dueWarmupCount || 0;
  const feltLabTiersClearedCount = progress?.summary?.feltLabTiersClearedCount || 0;
  const todayCompleted =
    typeof progress?.summary?.todayCompleted === 'boolean'
      ? progress.summary.todayCompleted
      : Boolean(
          progress?.enrollment?.lastActivityDate &&
            progress.enrollment.lastActivityDate === getChicagoTodayYmd()
        );
  const showWarmupNudge = Boolean(authUser?.id && progress && dueWarmupCount > 0);
  const showStreakNudge = Boolean(authUser?.id && progress && streakDays > 0 && !todayCompleted);
  const capstonePassed = Boolean(progress?.summary?.capstonePassed);
  const graduated = Boolean(
    progress?.enrollment?.graduatedAt ||
      capstonePassed ||
      (total > 0 && completed >= total)
  );
  const nextLesson = progress?.nextLesson || null;

  const ctaHref = graduated
    ? '/hub/training/academy'
    : nextLesson && completed > 0
      ? `/hub/training/academy/${nextLesson.phaseId}/${nextLesson.courseId}?lesson=${nextLesson.id}`
      : '/hub/training/academy';

  const ctaLabel = graduated
    ? 'Open Graduation Hub & Felt Lab'
    : completed > 0
      ? `Continue Day ${currentDay}`
      : 'Start Day 1 - Free';

  return (
    <section
      aria-labelledby="academy-banner-h"
      data-training-authority="authored-curriculum-server-graded"
      style={{
        margin: '0 0 24px',
        padding: '20px 22px',
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(0, 212, 255, 0.14) 0%, rgba(17, 26, 46, 0.96) 52%, rgba(96, 165, 250, 0.12) 100%)',
        border: '1px solid rgba(0, 212, 255, 0.32)',
        boxShadow: '0 10px 30px rgba(0, 0, 0, 0.28)',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 18,
        }}
      >
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 700,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              color: '#00D4FF',
              marginBottom: 8,
            }}
          >
            <GraduationCap size={14} aria-hidden="true" />
            <span>First-Ever Beginner Academy · 5 Phases · 30-Day Path</span>
          </div>

          <h2
            id="academy-banner-h"
            style={{
              margin: '0 0 6px',
              fontSize: 'clamp(19px, 2.6vw, 24px)',
              fontWeight: 800,
              color: '#F8FAFC',
              lineHeight: 1.2,
            }}
          >
            {graduated
              ? 'Zero-To-Hero Poker Academy Graduate'
              : 'Never Played Poker Before? Go Zero To Hero In 30 Days.'}
          </h2>

          <p
            style={{
              margin: '0 0 12px',
              fontSize: 14,
              lineHeight: 1.5,
              color: 'rgba(226, 232, 240, 0.85)',
              maxWidth: 640,
            }}
          >
            Learn Every Rule, Hand Ranking, 120+ Table Lingo Terms, Live Casino Etiquette, Core Math,
            And Winning Preflop &amp; Postflop Strategy Across 20 Interactive Courses, 10 Interactive Labs,
            And Our Guided Felt Lab Practice Table.
          </p>

          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 12,
              color: 'rgba(203, 213, 225, 0.9)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <BookOpen size={13} color="#00D4FF" aria-hidden="true" /> 100 Micro-Lessons
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Sparkles size={13} color="#38BDF8" aria-hidden="true" /> 10 Interactive Labs + Felt Table
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <ShieldCheck size={13} color="#4ADE80" aria-hidden="true" /> Up To 300 Diamonds In Milestones
            </span>
            {streakDays > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#60A5FA', fontWeight: 700 }}>
                <Flame size={13} aria-hidden="true" /> {streakDays}-Day Streak
              </span>
            )}
            {dueWarmupCount > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#38BDF8', fontWeight: 700 }}>
                <Brain size={13} aria-hidden="true" /> {countLabel(dueWarmupCount, 'Vault Card')} Due
              </span>
            )}
            {feltLabTiersClearedCount > 0 && (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: '#4ADE80', fontWeight: 700 }}>
                <Trophy size={13} aria-hidden="true" /> Felt Lab {feltLabTiersClearedCount}/5 Tiers
              </span>
            )}
          </div>

          {(showWarmupNudge || showStreakNudge) && (
            <div
              aria-label="Academy Retention Nudges"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: 8,
                marginTop: 12,
              }}
            >
              {showWarmupNudge && (
                <Link
                  href="/hub/training/academy#mistake-vault"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    minHeight: 34,
                    padding: '4px 12px',
                    borderRadius: 6,
                    background: 'rgba(0, 212, 255, 0.14)',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    color: '#E0F2FE',
                    fontSize: 12.5,
                    fontWeight: 800,
                    textDecoration: 'none',
                  }}
                >
                  <Brain size={14} color="#00D4FF" aria-hidden="true" />
                  <span>
                    {dueWarmupCount === 1
                      ? '1 Mistake Vault Review Due'
                      : `${dueWarmupCount} Mistake Vault Reviews Due`}
                  </span>
                  <ArrowRight size={13} color="#38BDF8" aria-hidden="true" />
                </Link>
              )}

              {showStreakNudge && (
                <Link
                  href="/hub/training/academy"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    minHeight: 34,
                    padding: '4px 12px',
                    borderRadius: 6,
                    background: 'rgba(74, 222, 128, 0.14)',
                    border: '1px solid rgba(74, 222, 128, 0.45)',
                    color: '#DCFCE7',
                    fontSize: 12.5,
                    fontWeight: 800,
                    textDecoration: 'none',
                  }}
                >
                  <Flame size={14} color="#4ADE80" aria-hidden="true" />
                  <span>Protect Your {streakDays}-Day Streak</span>
                  <ArrowRight size={13} color="#4ADE80" aria-hidden="true" />
                </Link>
              )}
            </div>
          )}

          {completed > 0 && (
            <div style={{ marginTop: 12, maxWidth: 420 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: 12,
                  color: '#CBD5E1',
                  marginBottom: 4,
                }}
              >
                <span>Academy Progress: {completed}/{total} Lessons</span>
                <strong style={{ color: '#00D4FF' }}>{pct}%</strong>
              </div>
              <div
                role="progressbar"
                aria-label="Zero-to-Hero Academy Completion"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{
                  height: 7,
                  borderRadius: 6,
                  background: 'rgba(148, 163, 184, 0.2)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${pct}%`,
                    height: '100%',
                    background: 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)',
                    borderRadius: 6,
                  }}
                />
              </div>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
          <Link
            href={ctaHref}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              minHeight: 46,
              padding: '0 20px',
              borderRadius: 8,
              background: '#00D4FF',
              color: '#06101F',
              fontWeight: 800,
              fontSize: 14,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <Play size={16} aria-hidden="true" />
            <span>{ctaLabel}</span>
          </Link>

          <Link
            href="/hub/training/academy/felt-lab"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              minHeight: 46,
              padding: '0 16px',
              borderRadius: 8,
              background: 'rgba(255, 255, 255, 0.06)',
              border: '1px solid rgba(148, 163, 184, 0.3)',
              color: '#E2E8F0',
              fontWeight: 700,
              fontSize: 13,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            <span>Open Felt Lab</span>
            <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
