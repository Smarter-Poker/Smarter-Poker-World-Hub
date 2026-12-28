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
import { academyCourseOrder } from '../../../lib/academy/courseOrder.mjs';
import { GraduationCap } from 'lucide-react';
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
  const [snapshot, setProgress] = useState(null);
  const progress = snapshot?.userId === authUser?.id ? snapshot : null;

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
  const graduated = Boolean(progress?.enrollment?.graduatedAt || progress?.summary?.capstonePassed);
  const next = progress && academyCourseOrder(progress.completedLessonIds, progress.bestScoresByTarget).next;
  // Home restores the specific topic. An earned assessment can be opened directly.
  const resumeHref = next && next.kind !== 'lesson' && next.kind !== 'complete' ? next.href : null;

  return (
    <section className="sd-panel academy-training-entry" aria-labelledby="academy-banner-h"
      data-training-authority="authored-curriculum-server-graded">
      <div>
        <h2 id="academy-banner-h">Poker Academy</h2>
        <p>New To Poker? Learn What The Cards Mean, See Who Acts Next, And Play A Guided Hand.</p>
        {completed > 0 && <p>{completed} Of {total} Lessons Finished · {pct}%</p>}
      </div>
      <div className="academy-entry-actions">
        <Link href="/hub/poker-academy" className="sd-button sd-primary">
          <GraduationCap size={22} aria-hidden="true" />
          {graduated ? 'Open Graduation Hub' : completed > 0 ? 'Continue Learning' : 'Open Poker Academy'}
        </Link>
        {resumeHref && <Link href={resumeHref} className="sd-button">{next.title}</Link>}
        <Link href="/hub/training/academy/felt-lab" className="sd-button">Practice Table</Link>
        <Link href="/hub/poker-academy/lessons" className="sd-button">Free Beginner Lessons</Link>
      </div>
      {(showWarmupNudge || showStreakNudge || feltLabTiersClearedCount > 0) && (
        <details>
          <summary>Your Practice Progress</summary>
          {showWarmupNudge && <Link href="/hub/poker-academy#mistake-vault">{countLabel(dueWarmupCount, 'Mistake Vault Review')} Due</Link>}
          {showStreakNudge && <Link href={resumeHref || '/hub/poker-academy'}>Protect Your {streakDays}-Day Streak</Link>}
          {feltLabTiersClearedCount > 0 && <p>Guided Practice Levels Finished: {feltLabTiersClearedCount} Of 5</p>}
        </details>
      )}
      <style jsx>{`
        section { margin: 0 0 18px; display: grid; gap: 14px; }
        h2 { margin: 0; font-size: clamp(22px, 3vw, 32px); }
        p { margin: 5px 0 0; color: var(--sd-silver); line-height: 1.55; }
        .academy-entry-actions { display: flex; flex-wrap: wrap; gap: 8px; }
        section :global(a), summary { min-height: 48px; display: inline-flex; align-items: center; gap: 8px; }
        details :global(a) { display: flex; }
        @media (max-width: 600px) { .academy-entry-actions { display: grid; } }
      `}</style>
    </section>
  );
}
