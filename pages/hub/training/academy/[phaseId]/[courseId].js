/**
 * ZERO-TO-HERO POKER ACADEMY - INTERACTIVE COURSE & LESSON PLAYER
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/[phaseId]/[courseId]
 *
 * Features:
 *   - Phase 1 Lessons 1-2 freely previewable even signed-out
 *   - Full 5-lesson syllabus switcher + Interactive Mini-Lab tab
 *   - Rich visual LessonCanvas (Card.tsx, Chip.tsx, Lingo popovers, pokerMath.js)
 *   - Embedded Phase-Locked "Explain Like I'm Brand New" Jarvis Tutor
 *   - Server-persisted Lesson Completion (+ Streak / Day progression)
 *   - Direct Course Quiz launcher + GTO Training Library Bridge cards
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookMarked,
  BookOpen,
  CheckCircle2,
  Gamepad2,
  Lock,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../../src/components/transitions/PageTransition';
import { getAuthUser, authedFetch } from '../../../../../src/lib/authUtils';
import {
  recordGuestLessonPreview,
  saveLastVisited,
} from '../../../../../src/lib/academy/academyPrefs';
import {
  flushOfflineCompletionQueue,
  loadAcademyProgressCache,
  queueOfflineLessonCompletion,
  saveAcademyProgressCache,
} from '../../../../../src/lib/academy/offlineCache';
import {
  ACADEMY_PROVENANCE,
  ALL_COURSES,
  getCourseById,
  getPhaseById,
} from '../../../../../src/content/academy/curriculum';
import {
  loadCourseLessonMap,
  loadPhaseLessons,
} from '../../../../../src/content/academy/phases/loadPhaseLessons';
import { getGameById } from '../../../../../src/data/TRAINING_LIBRARY';
import AcademyWidgetErrorBoundary from '../../../../../src/components/training/academy/AcademyWidgetErrorBoundary';
import LessonCanvas from '../../../../../src/components/training/academy/LessonCanvas';
import JarvisBeginnerTutor from '../../../../../src/components/training/academy/JarvisBeginnerTutor';
import LabDispatcher from '../../../../../src/components/training/academy/labs/LabDispatcher';
import { trainingSounds } from '../../../../../src/utils/trainingSounds';
import { useHaptics } from '../../../../../src/hooks/useHaptics';

const CheatSheetDrawer = dynamic(
  () => import('../../../../../src/components/training/academy/CheatSheetDrawer'),
  { ssr: false }
);
const LingoEncyclopediaModal = dynamic(
  () => import('../../../../../src/components/training/academy/LingoEncyclopediaModal'),
  { ssr: false }
);
const FirstSessionChecklist = dynamic(
  () => import('../../../../../src/components/training/academy/FirstSessionChecklist'),
  { ssr: false }
);

const COURSE_PLAYER_STYLES = `
  .sp-academy-course-main button:focus-visible,
  .sp-academy-course-main a:focus-visible,
  .sp-academy-mobile-action-bar button:focus-visible {
    outline: 2px solid #00D4FF;
    outline-offset: 2px;
  }
  .sp-academy-mobile-action-bar {
    display: none;
  }
  @media (max-width: 768px) {
    .sp-academy-course-main {
      padding-bottom: 148px !important;
    }
    .sp-academy-mobile-action-bar {
      display: flex;
      position: fixed;
      left: 10px;
      right: 10px;
      bottom: 72px;
      z-index: 40;
      padding: 8px;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      border-radius: 8px;
      background: #0B1220;
      border: 1px solid rgba(0, 212, 255, 0.36);
      box-shadow: 0 8px 24px rgba(4, 13, 24, 0.85);
    }
  }
`;

export default function AcademyCoursePlayerPage({
  initialPhaseId = '',
  initialCourseId = '',
  ssrLessons = {},
}) {
  const router = useRouter();
  const phaseId =
    (typeof router.query.phaseId === 'string' && router.query.phaseId) || initialPhaseId;
  const courseId =
    (typeof router.query.courseId === 'string' && router.query.courseId) || initialCourseId;
  const queryLesson = typeof router.query.lesson === 'string' ? router.query.lesson : '';
  const queryTab = typeof router.query.tab === 'string' ? router.query.tab : '';

  const phase = getPhaseById(phaseId);
  const course = getCourseById(courseId);

  const { success } = useHaptics();
  const [authUser, setAuthUser] = useState(null);
  const [progress, setProgress] = useState(null);
  const [activeTab, setActiveTab] = useState('lesson'); // 'lesson' | 'lab'
  const [activeLessonId, setActiveLessonId] = useState(
    () => course?.lessons?.[0]?.id || ''
  );
  const [clientLessonMap, setClientLessonMap] = useState(() => ssrLessons || {});
  const [scrollFraction, setScrollFraction] = useState(0);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [shieldActivated, setShieldActivated] = useState(false);
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [lingoOpen, setLingoOpen] = useState(false);

  const activeLessonMeta = course
    ? course.lessons.find((l) => l.id === activeLessonId) || course.lessons[0]
    : null;

  useEffect(() => {
    if (ssrLessons && typeof ssrLessons === 'object') {
      setClientLessonMap((prev) => ({ ...prev, ...ssrLessons }));
    }
  }, [ssrLessons]);

  useEffect(() => {
    const user = getAuthUser();
    setAuthUser(user);
    const cached = loadAcademyProgressCache();
    if (cached) setProgress(cached);
    if (!user?.id) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    authedFetch('/api/training/academy/progress')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.success) {
          setProgress(data);
          saveAcademyProgressCache(data);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOnline = async () => {
      const user = getAuthUser();
      if (!user?.id) return;
      try {
        const flushed = await flushOfflineCompletionQueue(authedFetch);
        if (flushed.flushedCount > 0 && flushed.lastProgress) {
          setProgress(flushed.lastProgress);
          saveAcademyProgressCache(flushed.lastProgress);
          setStatusMsg('Offline Progress Synced To Server!');
        }
      } catch {
        // Keep queue intact for next retry
      }
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  useEffect(() => {
    if (!course) return;
    if (queryLesson && course.lessons.some((l) => l.id === queryLesson)) {
      setActiveLessonId(queryLesson);
    } else if (!activeLessonId || !course.lessons.some((l) => l.id === activeLessonId)) {
      setActiveLessonId(course.lessons[0]?.id || '');
    }
  }, [course, queryLesson, activeLessonId]);

  // Reset tab & transient status cleanly whenever switching courses (or honoring ?tab=lab deep link)
  useEffect(() => {
    setActiveTab(queryTab === 'lab' ? 'lab' : 'lesson');
    setStatusMsg('');
  }, [courseId, queryTab]);

  // Lazy per-phase fallback ONLY if client navigation ever requests a lesson not in ssrLessons
  useEffect(() => {
    const targetId = activeLessonMeta?.id;
    if (!phase?.id || !targetId) return undefined;
    if (ssrLessons?.[targetId] || clientLessonMap?.[targetId]) return undefined;
    let cancelled = false;
    loadPhaseLessons(phase.id)
      .then((phaseMap) => {
        if (cancelled || !phaseMap || typeof phaseMap !== 'object') return;
        setClientLessonMap((prev) => ({ ...prev, ...phaseMap }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [phase?.id, activeLessonMeta?.id, ssrLessons, clientLessonMap]);

  // Exact "Resume Where You Left Off" persistence
  useEffect(() => {
    if (!phase?.id || !course?.id) return;
    saveLastVisited({
      phaseId: phase.id,
      courseId: course.id,
      lessonId: activeLessonMeta?.id,
      lessonTitle: activeLessonMeta?.title,
      courseTitle: course.title,
      tab: activeTab,
    });
  }, [
    phase?.id,
    course?.id,
    course?.title,
    activeLessonMeta?.id,
    activeLessonMeta?.title,
    activeTab,
  ]);

  // Guest preview continuity (credits signed-out Phase 1 previews automatically upon sign-in)
  useEffect(() => {
    if (authUser?.id || getAuthUser()?.id) return;
    if (activeTab !== 'lesson') return;
    if (!activeLessonMeta?.id || !activeLessonMeta?.previewFree) return;
    recordGuestLessonPreview(activeLessonMeta.id);
  }, [authUser?.id, activeTab, activeLessonMeta?.id, activeLessonMeta?.previewFree]);

  // Track in-lesson scroll reading progress for the in-flow hairline progress bar
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return undefined;
    const updateScroll = () => {
      try {
        const docEl = document.documentElement;
        const scrollable = Math.max(1, docEl.scrollHeight - window.innerHeight);
        const raw = window.scrollY / scrollable;
        setScrollFraction(Math.min(1, Math.max(0, raw)));
      } catch {
        setScrollFraction(0);
      }
    };
    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, [activeLessonMeta?.id, activeTab]);

  // Keyboard shortcuts for Lesson Player (ArrowLeft/ArrowRight lesson nav, L lab toggle, C cheat sheet, V lingo vault)
  useEffect(() => {
    if (!course || cheatSheetOpen || lingoOpen) return undefined;
    function onKey(e) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      const key = e.key.toLowerCase();
      if (key === 'c') {
        setCheatSheetOpen(true);
      } else if (key === 'v') {
        setLingoOpen(true);
      } else if (key === 'l') {
        setActiveTab((prev) => (prev === 'lab' ? 'lesson' : 'lab'));
      } else if (activeTab === 'lesson' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const idx = course.lessons.findIndex((l) => l.id === activeLessonId);
        if (idx < 0) return;
        const target = e.key === 'ArrowRight' ? course.lessons[idx + 1] : course.lessons[idx - 1];
        if (target) {
          setActiveLessonId(target.id);
          setStatusMsg('');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [course, activeTab, activeLessonId, cheatSheetOpen, lingoOpen]);

  const completedSet = useMemo(
    () => new Set(progress?.completedLessonIds || []),
    [progress?.completedLessonIds]
  );

  if (!router.isReady && (!phase || !course)) {
    return (
      <HubPageShell className="training" maxWidth={1120} header={<UniversalHeader />}>
        <main style={{ padding: 32, color: '#94A3B8' }}>Loading Course...</main>
      </HubPageShell>
    );
  }

  if (!phase || !course || course.phaseId !== phase.id) {
    return (
      <HubPageShell className="training" maxWidth={1120} header={<UniversalHeader />}>
        <main style={{ padding: 32, color: '#F1F5F9' }}>
          <h1>Course Not Found</h1>
          <Link href="/hub/training/academy" style={{ color: '#00D4FF' }}>
            Return To Zero-To-Hero Academy
          </Link>
        </main>
      </HubPageShell>
    );
  }

  const highestUnlockedPhase = progress?.enrollment?.highestUnlockedPhase || 1;
  const phaseLocked = phase.number > highestUnlockedPhase;
  const lessonContent =
    ssrLessons?.[activeLessonMeta.id] || clientLessonMap?.[activeLessonMeta.id] || null;
  const lessonIdx = course.lessons.findIndex((l) => l.id === activeLessonMeta.id);
  const prevLessonMeta = lessonIdx > 0 ? course.lessons[lessonIdx - 1] : null;
  const nextLessonMeta = course.lessons[lessonIdx + 1] || null;
  const doneInCourse = course.lessons.filter((l) => completedSet.has(l.id)).length;
  const coursePct = Math.round((doneInCourse / Math.max(1, course.lessons.length)) * 100);
  const totalTrackUnits = Math.max(1, course.lessons.length + 1); // 5 lessons + interactive lab
  const activeStepUnits =
    activeTab === 'lab'
      ? course.lessons.length + Math.max(0.25, scrollFraction)
      : Math.max(0, lessonIdx) + scrollFraction;
  const readingHairlinePct = Math.min(
    100,
    Math.max(
      coursePct,
      Math.max(4, Math.round((activeStepUnits / totalTrackUnits) * 100))
    )
  );
  const courseGlobalIdx = ALL_COURSES.findIndex((c) => c.id === course.id);
  const nextCourseMeta = courseGlobalIdx >= 0 ? ALL_COURSES[courseGlobalIdx + 1] || null : null;
  const isFreePreview = Boolean(activeLessonMeta.previewFree);
  const requiresLogin = !authUser?.id && !isFreePreview;
  const isCompleted = completedSet.has(activeLessonMeta.id);

  const courseUrl = `https://smarter.poker/hub/training/academy/${phase.id}/${course.id}`;
  const courseDescription =
    course.subtitle ||
    `Interactive Beginner Poker Course: ${course.title}. Part of ${phase.title} (${phase.subtitle || 'Zero-To-Hero Poker Academy'}) inside Smarter.Poker Training Games.`;
  const learningResourceJsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'LearningResource',
        name: `Course ${course.number}: ${course.title}`,
        description: courseDescription,
        url: courseUrl,
        educationalLevel: 'Beginner',
        learningResourceType: 'Interactive Poker Course',
        isAccessibleForFree: true,
        timeRequired: `PT${course.estMinutes || 20}M`,
        isPartOf: {
          '@type': 'Course',
          name: 'Smarter.Poker Zero-To-Hero Poker Academy',
          url: 'https://smarter.poker/hub/training/academy',
        },
        provider: {
          '@type': 'Organization',
          name: 'Smarter.Poker',
          url: 'https://smarter.poker',
        },
        teaches: (course.lessons || []).map((l) => l.title),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: 'https://smarter.poker',
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Training',
            item: 'https://smarter.poker/hub/training',
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: 'Zero-to-Hero Poker Academy',
            item: 'https://smarter.poker/hub/training/academy',
          },
          {
            '@type': 'ListItem',
            position: 4,
            name: course.title,
            item: courseUrl,
          },
        ],
      },
    ],
  };

  const gtoBridges = (course.gtoBridgeGames || [])
    .map((gid) => getGameById(gid))
    .filter(Boolean);

  async function markLessonComplete(labCompleted = false, advanceToNext = false) {
    if (!authUser?.id) {
      router.push(`/auth/login?redirect=${encodeURIComponent(router.asPath)}`);
      return;
    }
    if (saving) return;

    const queueOfflineFallback = () => {
      queueOfflineLessonCompletion({ lessonId: activeLessonMeta.id, labCompleted });
      setProgress((prev) => {
        const prevIds = Array.isArray(prev?.completedLessonIds) ? prev.completedLessonIds : [];
        const mergedIds = prevIds.includes(activeLessonMeta.id)
          ? prevIds
          : [...prevIds, activeLessonMeta.id];
        const nextSnapshot = {
          ...(prev || {}),
          completedLessonIds: mergedIds,
          summary: {
            ...(prev?.summary || {}),
            completedLessonsCount: mergedIds.length,
          },
        };
        saveAcademyProgressCache(nextSnapshot);
        return nextSnapshot;
      });
      trainingSounds.play('correct');
      success();
      setStatusMsg('Saved Offline - Will Sync Automatically When Back Online');
      if (advanceToNext && nextLessonMeta) {
        setActiveLessonId(nextLessonMeta.id);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueOfflineFallback();
      return;
    }

    setSaving(true);
    setStatusMsg('');
    try {
      const res = await authedFetch('/api/training/academy/lesson-complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lessonId: activeLessonMeta.id, labCompleted }),
      });
      const data = await res.json();
      if (data?.success) {
        setProgress(data);
        saveAcademyProgressCache(data);
        trainingSounds.play('correct');
        success();
        if (data.shieldConsumed === true) {
          setShieldActivated(true);
        }
        setStatusMsg(labCompleted ? 'Interactive lab & lesson recorded!' : 'Lesson marked complete!');
        if (advanceToNext && nextLessonMeta) {
          setActiveLessonId(nextLessonMeta.id);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else {
        setStatusMsg(data?.error || 'Could not save progress.');
      }
    } catch {
      queueOfflineFallback();
    } finally {
      setSaving(false);
    }
  }

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title={`Course ${course.number}: ${course.title} - Zero-To-Hero Poker Academy`}
        description={courseDescription}
        canonical={`/hub/training/academy/${phase.id}/${course.id}`}
        ogImage={`/api/og/academy-certificate?course=${encodeURIComponent(course.id)}`}
      />
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(learningResourceJsonLd) }}
        />
      </Head>

      <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
        <style dangerouslySetInnerHTML={{ __html: COURSE_PLAYER_STYLES }} />
        <main
          id="main"
          className="sp-academy-course-main"
          data-training-authority={ACADEMY_PROVENANCE.authority}
          style={{ padding: '20px 16px 64px', color: '#F1F5F9', display: 'grid', gap: 18 }}
        >
          {/* Top Bar */}
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <Link
              href="/hub/training/academy"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#94A3B8', fontWeight: 700, fontSize: 13, textDecoration: 'none', minHeight: 44 }}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Academy Roadmap</span>
            </Link>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                onClick={() => setLingoOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#BAE6FD',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <BookOpen size={15} color="#38BDF8" aria-hidden="true" />
                <span>Lingo Vault (120)</span>
              </button>

              <button
                type="button"
                onClick={() => setCheatSheetOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(0, 212, 255, 0.35)',
                  background: 'rgba(0, 212, 255, 0.1)',
                  color: '#E0F2FE',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <BookMarked size={15} color="#00D4FF" aria-hidden="true" />
                <span>Pocket Cheat Sheet</span>
              </button>

              {!phaseLocked && doneInCourse < course.lessons.length && (
                <Link
                  href={`/hub/training/academy/exam/testout-${course.id}`}
                  style={{
                    minHeight: 44,
                    padding: '0 14px',
                    borderRadius: 8,
                    border: '1px solid rgba(74, 222, 128, 0.42)',
                    background: 'rgba(74, 222, 128, 0.14)',
                    color: '#86EFAC',
                    fontWeight: 800,
                    fontSize: 13,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Zap size={15} aria-hidden="true" />
                  <span>5-Q Rapid Test-Out</span>
                </Link>
              )}

              {!phaseLocked && (
                <Link
                  href={`/hub/training/academy/exam/${course.id}`}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 8,
                    background: '#38BDF8',
                    color: '#06101F',
                    fontWeight: 800,
                    fontSize: 13,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Award size={15} aria-hidden="true" />
                  <span>Take Course {course.number} Quiz</span>
                </Link>
              )}
            </div>
          </div>

          {/* Course Title Header + In-Flow 3px Reading Progress Hairline Bar */}
          <header
            style={{
              padding: '18px 20px 0',
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.85)',
              border: `1px solid ${phase.color}55`,
              overflow: 'hidden',
            }}
          >
            <div style={{ paddingBottom: 18 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: phase.color, textTransform: 'uppercase', letterSpacing: '0.07em' }}>
                {phase.title} · Course {course.number} · Day {course.days.join('-')}
              </div>
              <h1 style={{ margin: '6px 0 10px', fontSize: 'clamp(21px, 3vw, 28px)', fontWeight: 900 }}>
                {course.title}
              </h1>

              {/* Course Progress Bar */}
              <div style={{ marginBottom: 12, maxWidth: 460 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8', marginBottom: 4 }}>
                  <span>Course Progress: {doneInCourse}/{course.lessons.length} Lessons</span>
                  <strong style={{ color: coursePct === 100 ? '#4ADE80' : '#00D4FF' }}>{coursePct}%</strong>
                </div>
                <div style={{ height: 7, borderRadius: 6, background: 'rgba(255,255,255,0.08)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${coursePct}%`, background: coursePct === 100 ? '#4ADE80' : '#00D4FF', transition: 'width 0.25s ease' }} />
                </div>
              </div>

              {/* Mode Switch: Lesson vs Interactive Lab */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => setActiveTab('lesson')}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 8,
                    border: activeTab === 'lesson' ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.22)',
                    background: activeTab === 'lesson' ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                    color: activeTab === 'lesson' ? '#E0F2FE' : '#CBD5E1',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                  }}
                >
                  Lessons ({course.lessons.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('lab')}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 8,
                    border: activeTab === 'lab' ? '1px solid #4ADE80' : '1px solid rgba(148,163,184,0.22)',
                    background: activeTab === 'lab' ? 'rgba(74, 222, 128, 0.16)' : 'rgba(255,255,255,0.03)',
                    color: activeTab === 'lab' ? '#86EFAC' : '#CBD5E1',
                    fontWeight: 800,
                    fontSize: 13,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <Gamepad2 size={15} aria-hidden="true" />
                  <span>Interactive Lab: {course.labTitle}</span>
                </button>
              </div>
            </div>

            {/* In-Lesson Reading Progress Hairline Bar (In-Flow, 3px Cyan) */}
            <div
              role="progressbar"
              aria-label="Lesson And Lab Reading Progress"
              aria-valuenow={readingHairlinePct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                margin: '0 -20px',
                height: 3,
                background: 'rgba(0, 212, 255, 0.14)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${readingHairlinePct}%`,
                  background: 'linear-gradient(90deg, #00D4FF 0%, #38BDF8 65%, #4ADE80 100%)',
                  transition: 'width 0.18s ease-out',
                }}
              />
            </div>
          </header>

          {/* Streak Shield Activated Callout */}
          {shieldActivated && (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: '14px 16px',
                borderRadius: 8,
                background: 'rgba(0, 212, 255, 0.12)',
                border: '1px solid #00D4FF',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: '1 1 260px' }}>
                <ShieldCheck size={20} color="#00D4FF" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <div style={{ display: 'grid', gap: 3 }}>
                  <div style={{ fontSize: 14, fontWeight: 900, color: '#00D4FF' }}>
                    Streak Shield Activated!
                  </div>
                  <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.45 }}>
                    Your Automatic Streak Shield Covered A 1-Day Gap And Kept Your Academy Study Streak Alive.
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShieldActivated(false)}
                style={{
                  minHeight: 36,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.45)',
                  background: '#0B1220',
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Course Completion Celebration Banner */}
          {!phaseLocked && coursePct === 100 && (
            <div
              role="status"
              aria-live="polite"
              style={{
                padding: '16px 18px',
                borderRadius: 8,
                background: 'linear-gradient(135deg, rgba(74, 222, 128, 0.14) 0%, rgba(0, 212, 255, 0.12) 100%)',
                border: '1px solid #4ADE80',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flex: '1 1 280px' }}>
                <Award size={22} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                <div style={{ display: 'grid', gap: 4 }}>
                  <div style={{ fontSize: 15, fontWeight: 900, color: '#86EFAC' }}>
                    Course {course.number} Complete - All {course.lessons.length} Lessons Mastered!
                  </div>
                  <div style={{ fontSize: 13, color: '#E2E8F0', lineHeight: 1.5 }}>
                    You Completed Every Lesson In {course.title}. Lock In Your Mastery With The 10-Question Course Quiz.
                  </div>
                </div>
              </div>
              <Link
                href={`/hub/training/academy/exam/${course.id}`}
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: '#4ADE80',
                  color: '#06101F',
                  fontWeight: 900,
                  fontSize: 13,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Award size={15} aria-hidden="true" />
                <span>Take Course {course.number} Quiz</span>
              </Link>
            </div>
          )}

          {/* Phase Lock Gate */}
          {phaseLocked && (
            <div style={{ padding: 24, borderRadius: 8, background: 'rgba(59, 130, 246, 0.1)', border: '1px solid rgba(59, 130, 246, 0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#93C5FD', fontWeight: 800, fontSize: 15 }}>
                <Lock size={18} aria-hidden="true" />
                <span>Phase {phase.number} Is Currently Locked</span>
              </div>
              <p style={{ margin: '8px 0 14px', fontSize: 14, color: '#E2E8F0' }}>
                Pass Phase {phase.number - 1} Boss Exam (≥85%) - Or Take The 60-Second Placement Check - To Unlock This Course.
              </p>
              <Link
                href={`/hub/training/academy/exam/phase-${phase.number - 1}`}
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 8,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontWeight: 800,
                  fontSize: 13.5,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>Go To Phase {phase.number - 1} Boss Exam</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </div>
          )}

          {/* Main Content Layout */}
          {!phaseLocked && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: 18, alignItems: 'start' }}>
              {/* Syllabus Selector */}
              <aside
                aria-label="Course lessons"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid rgba(148, 163, 184, 0.16)',
                  display: 'grid',
                  gap: 8,
                  maxWidth: 360,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase', letterSpacing: '0.07em', padding: '0 4px' }}>
                  Course {course.number} Syllabus
                </div>
                {course.lessons.map((l, idx) => {
                  const selected = activeTab === 'lesson' && l.id === activeLessonMeta.id;
                  const done = completedSet.has(l.id);
                  return (
                    <button
                      key={l.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('lesson');
                        setActiveLessonId(l.id);
                        setStatusMsg('');
                      }}
                      style={{
                        minHeight: 48,
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: selected ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.14)',
                        background: selected ? 'rgba(0, 212, 255, 0.14)' : 'rgba(255,255,255,0.02)',
                        color: '#F1F5F9',
                        textAlign: 'left',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'flex-start',
                        gap: 8,
                      }}
                    >
                      {done ? (
                        <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                      ) : (
                        <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', minWidth: 18 }}>{idx + 1}.</span>
                      )}
                      <span style={{ fontSize: 13, lineHeight: 1.35, fontWeight: selected ? 700 : 500 }}>
                        {l.title}
                      </span>
                    </button>
                  );
                })}

                {/* GTO Training Bridge */}
                {gtoBridges.length > 0 && (
                  <div style={{ marginTop: 8, paddingTop: 10, borderTop: '1px solid rgba(148,163,184,0.16)', display: 'grid', gap: 6 }}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#60A5FA', display: 'flex', alignItems: 'center', gap: 5 }}>
                      <Sparkles size={13} aria-hidden="true" /> PRACTICE IN GTO TRAINING GAMES
                    </div>
                    {gtoBridges.map((g) => (
                      <Link
                        key={g.id}
                        href={`/hub/training?autoLaunch=${g.id}`}
                        style={{
                          padding: '8px 10px',
                          borderRadius: 8,
                          background: 'rgba(96, 165, 250, 0.1)',
                          border: '1px solid rgba(96, 165, 250, 0.28)',
                          color: '#DBEAFE',
                          fontSize: 12.5,
                          fontWeight: 700,
                          textDecoration: 'none',
                        }}
                      >
                        {g.name} - {g.focus} →
                      </Link>
                    ))}
                  </div>
                )}
              </aside>

              {/* Main Lesson OR Interactive Lab Workspace */}
              <div style={{ gridColumn: 'span 2', minWidth: 0 }}>
                {activeTab === 'lab' ? (
                  <div style={{ display: 'grid', gap: 14 }}>
                    <AcademyWidgetErrorBoundary label={course.labTitle || 'Interactive Course Lab'}>
                      <LabDispatcher
                        labId={course.labId}
                        labMode={course.labMode}
                        phaseNumber={phase.number}
                        onComplete={() => markLessonComplete(true)}
                      />
                    </AcademyWidgetErrorBoundary>
                  </div>
                ) : requiresLogin ? (
                  <div style={{ padding: 24, borderRadius: 8, background: 'rgba(15, 23, 42, 0.85)', border: '1px solid rgba(0, 212, 255, 0.3)' }}>
                    <h2 style={{ margin: '0 0 8px' }}>Sign In Free To Continue</h2>
                    <p style={{ margin: '0 0 14px', fontSize: 14, color: '#CBD5E1' }}>
                      You&apos;Ve Previewed The Opening Lessons! Sign In Free To Unlock All 100 Lessons, 8 Interactive Labs,
                      Server-Graded Boss Exams, And Up To 300 Diamonds In Lifetime Academy Milestones.
                    </p>
                    <Link
                      href={`/auth/login?redirect=${encodeURIComponent(router.asPath)}`}
                      style={{
                        minHeight: 46,
                        padding: '0 20px',
                        borderRadius: 8,
                        background: '#00D4FF',
                        color: '#06101F',
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      Sign In Free To Unlock Full Academy
                    </Link>
                  </div>
                ) : (
                  <>
                    <LessonCanvas
                      key={activeLessonMeta.id}
                      lesson={lessonContent}
                      course={course}
                    />

                    {course.id === 'course-2-4' && <FirstSessionChecklist />}

                    {/* Completion & Next Action Bar */}
                    <div
                      style={{
                        marginTop: 18,
                        padding: 16,
                        borderRadius: 8,
                        background: 'rgba(15, 23, 42, 0.88)',
                        border: '1px solid rgba(148, 163, 184, 0.2)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                      }}
                    >
                      <div style={{ fontSize: 13, color: isCompleted ? '#86EFAC' : '#CBD5E1' }}>
                        {statusMsg || (isCompleted ? 'Completed & saved to your Academy progress.' : 'Finish this lesson to advance your 30-day progress.')}
                      </div>

                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                        {prevLessonMeta && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveLessonId(prevLessonMeta.id);
                              setStatusMsg('');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            style={{
                              minHeight: 46,
                              padding: '0 14px',
                              borderRadius: 8,
                              border: '1px solid rgba(148,163,184,0.3)',
                              background: 'rgba(255,255,255,0.04)',
                              color: '#E2E8F0',
                              fontWeight: 700,
                              fontSize: 13,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                            }}
                          >
                            <ArrowLeft size={14} aria-hidden="true" />
                            <span>Prev</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => markLessonComplete(false, Boolean(nextLessonMeta))}
                          style={{
                            minHeight: 46,
                            padding: '0 18px',
                            borderRadius: 8,
                            border: 'none',
                            background: isCompleted ? '#4ADE80' : '#00D4FF',
                            color: '#06101F',
                            fontWeight: 800,
                            fontSize: 13.5,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 6,
                          }}
                        >
                          <CheckCircle2 size={16} aria-hidden="true" />
                          <span>
                            {saving
                              ? 'Saving...'
                              : isCompleted
                                ? 'Completed'
                                : nextLessonMeta
                                  ? 'Complete & Next Lesson'
                                  : 'Mark Lesson Complete'}
                          </span>
                        </button>

                        {nextLessonMeta ? (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveLessonId(nextLessonMeta.id);
                              setStatusMsg('');
                              window.scrollTo({ top: 0, behavior: 'smooth' });
                            }}
                            style={{
                              minHeight: 46,
                              padding: '0 16px',
                              borderRadius: 8,
                              border: '1px solid rgba(148,163,184,0.3)',
                              background: 'rgba(255,255,255,0.05)',
                              color: '#F1F5F9',
                              fontWeight: 700,
                              fontSize: 13.5,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span>Next Lesson</span>
                            <ArrowRight size={15} aria-hidden="true" />
                          </button>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setActiveTab('lab')}
                              style={{
                                minHeight: 46,
                                padding: '0 16px',
                                borderRadius: 8,
                                border: '1px solid rgba(74, 222, 128, 0.45)',
                                background: 'rgba(74, 222, 128, 0.14)',
                                color: '#86EFAC',
                                fontWeight: 800,
                                fontSize: 13.5,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                            >
                              <Gamepad2 size={15} aria-hidden="true" />
                              <span>Open Course Lab</span>
                            </button>
                            {nextCourseMeta && nextCourseMeta.phaseId === phase.id && (
                              <Link
                                href={`/hub/training/academy/${nextCourseMeta.phaseId}/${nextCourseMeta.id}`}
                                style={{
                                  minHeight: 46,
                                  padding: '0 16px',
                                  borderRadius: 8,
                                  border: '1px solid rgba(56, 189, 248, 0.4)',
                                  background: 'rgba(56, 189, 248, 0.12)',
                                  color: '#BAE6FD',
                                  fontWeight: 700,
                                  fontSize: 13,
                                  textDecoration: 'none',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 6,
                                }}
                              >
                                <span>Next: Course {nextCourseMeta.number}</span>
                                <ArrowRight size={14} aria-hidden="true" />
                              </Link>
                            )}
                          </>
                        )}
                      </div>
                    </div>

                    <AcademyWidgetErrorBoundary label="Jarvis Beginner Tutor">
                      <JarvisBeginnerTutor
                        lessonId={activeLessonMeta.id}
                        phaseNumber={phase.number}
                        lessonTitle={activeLessonMeta.title}
                      />
                    </AcademyWidgetErrorBoundary>
                  </>
                )}
              </div>
            </div>
          )}
        </main>
      </HubPageShell>

      {/* Mobile Sticky Bottom Lesson Action Bar */}
      {!phaseLocked && activeTab === 'lesson' && !requiresLogin && (
        <nav
          className="sp-academy-mobile-action-bar"
          aria-label="Mobile Lesson Navigation"
        >
          <button
            type="button"
            disabled={!prevLessonMeta}
            onClick={() => {
              if (!prevLessonMeta) return;
              setActiveLessonId(prevLessonMeta.id);
              setStatusMsg('');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.32)',
              background: '#06101F',
              color: prevLessonMeta ? '#E2E8F0' : '#94A3B8',
              opacity: prevLessonMeta ? 1 : 0.45,
              fontSize: 12.5,
              fontWeight: 800,
              cursor: prevLessonMeta ? 'pointer' : 'not-allowed',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <ArrowLeft size={14} aria-hidden="true" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => markLessonComplete(false, Boolean(nextLessonMeta))}
            style={{
              flex: 1,
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: 'none',
              background: isCompleted ? '#4ADE80' : '#00D4FF',
              color: '#06101F',
              fontSize: 12.5,
              fontWeight: 900,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>{saving ? 'Saving...' : isCompleted ? 'Completed' : 'Mark Complete'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (nextLessonMeta) {
                setActiveLessonId(nextLessonMeta.id);
                setStatusMsg('');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              } else {
                setActiveTab('lab');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }
            }}
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(56, 189, 248, 0.4)',
              background: '#06101F',
              color: '#BAE6FD',
              fontSize: 12.5,
              fontWeight: 800,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <span>{nextLessonMeta ? 'Next' : 'Lab'}</span>
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        </nav>
      )}

      {cheatSheetOpen && (
        <CheatSheetDrawer isOpen={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} />
      )}
      {lingoOpen && (
        <LingoEncyclopediaModal isOpen={lingoOpen} onClose={() => setLingoOpen(false)} />
      )}
    </PageTransition>
  );
}

export async function getServerSideProps({ params }) {
  const phaseId = typeof params?.phaseId === 'string' ? params.phaseId : '';
  const courseId = typeof params?.courseId === 'string' ? params.courseId : '';
  const phase = getPhaseById(phaseId);
  const course = getCourseById(courseId);

  if (!phase || !course || course.phaseId !== phase.id) {
    return { notFound: true };
  }

  const lessonIds = (course.lessons || []).map((l) => l.id);
  const ssrLessons = await loadCourseLessonMap(phase.id, lessonIds);

  return {
    props: {
      initialPhaseId: phase.id,
      initialCourseId: course.id,
      ssrLessons,
    },
  };
}
