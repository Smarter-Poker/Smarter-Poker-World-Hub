/**
 * AcademyTrainingResumeBanner.jsx
 * Compact client-side resume pill / starter nudge for /hub/training.
 * Reads cached Academy progress strictly from offlineCache (zero extra network calls),
 * SSR-safe, and respects user dismissal in localStorage.
 */

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { GraduationCap, ArrowRight, Play, X } from 'lucide-react';
import { loadAcademyProgressCache } from '../../../lib/academy/offlineCache';
import { getAuthUser } from '../../../lib/authUtils';
import { countLabel } from '../../../lib/format/countLabel.mjs';

export const RESUME_BANNER_DISMISS_KEY = 'sp_academy_resume_banner_dismissed_v1';

function readDismissed() {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return false;
  try {
    return window.localStorage.getItem(RESUME_BANNER_DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function writeDismissed() {
  if (typeof window === 'undefined' || typeof window.localStorage === 'undefined') return;
  try {
    window.localStorage.setItem(RESUME_BANNER_DISMISS_KEY, '1');
  } catch {
    // Ignore storage quota / private mode errors cleanly
  }
}

export default function AcademyTrainingResumeBanner({ authUser = null }) {
  const [hydrated, setHydrated] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [cachedProgress, setCachedProgress] = useState(null);

  useEffect(() => {
    setDismissed(readDismissed());
    try {
      const resolvedUser = authUser?.id ? authUser : (typeof getAuthUser === 'function' ? getAuthUser() : null);
      const userId = resolvedUser?.id || null;
      const snapshot = userId ? loadAcademyProgressCache(userId) : null;
      setCachedProgress(snapshot);
    } catch {
      setCachedProgress(null);
    }
    setHydrated(true);
  }, [authUser?.id]);

  if (!hydrated || dismissed) return null;

  const completedLessonsCount = Number(cachedProgress?.summary?.completedLessonsCount || 0);
  const totalLessonsCount = Number(cachedProgress?.summary?.totalLessonsCount || 100);
  const currentDay = Number(cachedProgress?.enrollment?.currentDay || 1);
  const nextLesson = cachedProgress?.nextLesson || null;
  const isGraduated = Boolean(
    cachedProgress?.enrollment?.graduatedAt ||
      cachedProgress?.summary?.capstonePassed ||
      completedLessonsCount >= 100 ||
      (totalLessonsCount > 0 && completedLessonsCount >= totalLessonsCount)
  );

  if (isGraduated) return null;

  const isInProgress = completedLessonsCount > 0 && completedLessonsCount < 100;
  const resumeHref =
    isInProgress && nextLesson?.phaseId && nextLesson?.courseId
      ? `/hub/training/academy/${nextLesson.phaseId}/${nextLesson.courseId}?lesson=${encodeURIComponent(nextLesson.id)}`
      : '/hub/training/academy';
  const nextLessonLabel = nextLesson?.title ? nextLesson.title : 'Next Lesson';

  const handleDismiss = () => {
    writeDismissed();
    setDismissed(true);
  };

  return (
    <div
      role="region"
      aria-label="Zero-To-Hero Poker Academy Quick Resume"
      data-academy-resume-banner={isInProgress ? 'in-progress' : 'starter'}
      style={{
        margin: '0 0 14px',
        padding: '10px 14px',
        borderRadius: 8,
        background: isInProgress
          ? 'linear-gradient(90deg, rgba(0, 212, 255, 0.14) 0%, rgba(11, 18, 32, 0.94) 65%, rgba(74, 222, 128, 0.1) 100%)'
          : 'rgba(11, 18, 32, 0.88)',
        border: isInProgress
          ? '1px solid rgba(0, 212, 255, 0.4)'
          : '1px solid rgba(56, 189, 248, 0.28)',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 10,
      }}
    >
      <Link
        href={resumeHref}
        style={{
          flex: '1 1 260px',
          minWidth: 0,
          minHeight: 38,
          display: 'inline-flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          textDecoration: 'none',
          color: '#F8FAFC',
          fontSize: 13.5,
          fontWeight: 800,
        }}
      >
        <span
          style={{
            width: 28,
            height: 28,
            borderRadius: 6,
            background: isInProgress ? 'rgba(0, 212, 255, 0.2)' : 'rgba(56, 189, 248, 0.14)',
            border: '1px solid rgba(0, 212, 255, 0.38)',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            flexShrink: 0,
          }}
        >
          {isInProgress ? (
            <Play size={14} color="#00D4FF" aria-hidden="true" />
          ) : (
            <GraduationCap size={15} color="#38BDF8" aria-hidden="true" />
          )}
        </span>

        {isInProgress ? (
          <>
            <span>
              Resume Zero-To-Hero Academy: Day {currentDay} {'\u00B7'} {nextLessonLabel}
            </span>
            <span
              style={{
                padding: '2px 8px',
                borderRadius: 999,
                background: 'rgba(74, 222, 128, 0.14)',
                border: '1px solid rgba(74, 222, 128, 0.36)',
                color: '#86EFAC',
                fontSize: 11.5,
                fontWeight: 700,
              }}
            >
              {countLabel(completedLessonsCount, 'Lesson')} Done
            </span>
            <ArrowRight size={15} color="#00D4FF" aria-hidden="true" />
          </>
        ) : (
          <>
            <span>New To Poker? Start Zero-To-Hero Academy Free</span>
            <ArrowRight size={15} color="#38BDF8" aria-hidden="true" />
          </>
        )}
      </Link>

      <button
        type="button"
        onClick={handleDismiss}
        aria-label="Dismiss Academy Resume Banner"
        style={{
          width: 32,
          height: 32,
          borderRadius: 6,
          border: '1px solid rgba(148, 163, 184, 0.26)',
          background: 'rgba(255, 255, 255, 0.04)',
          color: '#94A3B8',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          flexShrink: 0,
        }}
      >
        <X size={14} aria-hidden="true" />
      </button>
    </div>
  );
}
