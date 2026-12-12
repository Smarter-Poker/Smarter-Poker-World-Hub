/**
 * POKER ACADEMY COURSE 2 - UNIT READER
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy/course-2/[unitId]?lesson=lesson-c2-a-1
 *
 * The same lesson reader as Course 1 (LessonCanvas: one teaching point per
 * screen, the practice example and the quick check), fed one unit's lessons
 * by /api/training/academy/course2 for graduates only. Each page is saved by
 * that endpoint's reader checkpoint, in order, exactly as Course 1 saves its
 * pages, so a lesson counts only when every page was read and every check
 * answered.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { ArrowRight, Lock } from 'lucide-react';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../../src/components/ui/HubPageShell';
import AcademyReaderHeader from '../../../../../src/components/training/academy/AcademyReaderHeader';
import AcademyWidgetErrorBoundary from '../../../../../src/components/training/academy/AcademyWidgetErrorBoundary';
import LessonCanvas from '../../../../../src/components/training/academy/LessonCanvas';
import useCourse2State, { COURSE2_ENDPOINT } from '../../../../../src/components/training/academy/useCourse2State';
import { authedFetch, getAuthUser } from '../../../../../src/lib/authUtils';
import { useCourseLanguage } from '../../../../../src/lib/academy/useCourseLanguage';
import {
  OFFLINE_SAVED_STATUS,
  isOfflineOrTransientFailure,
  removeOfflineCompletion,
} from '../../../../../src/lib/academy/offlineCompletionQueue.mjs';
import {
  COURSE2,
  COURSE2_BASE_HREF,
  COURSE2_LESSONS,
  course2LessonHref,
  getCourse2Unit,
} from '../../../../../src/content/academy/course2/course2Curriculum.mjs';

// Save For Offline loads with the open unit, never in the page's first load.
const Course2OfflineSave = dynamic(() => import('../../../../../src/components/training/academy/Course2OfflineSave'), { ssr: false });

const STATIC_PAGE_STYLE = { width: '100%', minHeight: '100dvh' };

export default function Course2UnitPage({ unitId, offlineReaderDocument = false }) {
  const router = useRouter();
  // Course 2 text is English; the reader interface and the demonstration
  // captions follow the learner's course language.
  const [courseLang] = useCourseLanguage(router);
  const unit = getCourse2Unit(unitId);
  const {
    loading, data, error, code, nextHref, signedIn, authLoading, user, setData,
    offlineSyncStatus, queueOfflineCompletion,
  } = useCourse2State(unit ? `unit=${unit.id}` : '');
  const [readerToolsHost, setReaderToolsHost] = useState(null);
  const [readerPage, setReaderPage] = useState(1);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [playlistMode, setPlaylistMode] = useState(false);
  useEffect(() => {
    if (offlineSyncStatus) setStatusMsg(offlineSyncStatus);
  }, [offlineSyncStatus]);
  // A unit reopened from its offline copy is studied like a saved Course 1
  // chapter: pages are read and the reading place is kept on this device;
  // completion waits for a connection.
  const [disconnected, setDisconnected] = useState(Boolean(offlineReaderDocument));
  useEffect(() => {
    const offline = () => setDisconnected(true);
    const online = () => setDisconnected(false);
    if (navigator.onLine === false) offline();
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    return () => { window.removeEventListener('offline', offline); window.removeEventListener('online', online); };
  }, []);

  const requested = typeof router.query.lesson === 'string' ? router.query.lesson : '';
  const unitLessons = unit ? unit.lessons : [];
  const completed = new Set(data?.completedLessonIds || []);
  const fallbackId = data?.next?.kind === 'lesson' && data.next.unitId === unitId ? data.next.id : unitLessons[0]?.id;
  const activeMeta = unitLessons.find((lesson) => lesson.id === requested) || unitLessons.find((lesson) => lesson.id === fallbackId) || unitLessons[0] || null;
  const lessonContent = activeMeta ? data?.unit?.lessons?.[activeMeta.id] || null : null;
  const index = activeMeta ? unitLessons.findIndex((lesson) => lesson.id === activeMeta.id) : -1;
  const nextMeta = index >= 0 ? unitLessons[index + 1] || null : null;
  const prevMeta = index > 0 ? unitLessons[index - 1] : null;
  const canRead = Boolean(activeMeta && data && !data.locked &&
    (completed.has(activeMeta.id) || (data.next?.kind === 'lesson' && data.next.id === activeMeta.id)));
  const overallNumber = activeMeta ? COURSE2_LESSONS.findIndex((lesson) => lesson.id === activeMeta.id) + 1 : 0;

  const selectLesson = useCallback((id, step = 1) => {
    setReaderPage(step);
    setStatusMsg('');
    router.push(course2LessonHref(id), undefined, { shallow: true, scroll: true });
  }, [router]);

  const rememberEarnedPage = useCallback((value) => {
    if (!activeMeta?.id || !user?.id || getAuthUser()?.id !== user.id) return;
    setData((prev) => {
      if (!prev || (prev.readerPages?.[activeMeta.id] || 1) >= value) return prev;
      return { ...prev, readerPages: { ...(prev.readerPages || {}), [activeMeta.id]: value } };
    });
  }, [activeMeta?.id, user?.id, setData]);

  async function completeLesson({ page, answerIndex } = {}) {
    if (!activeMeta || saving) return;
    if (completed.has(activeMeta.id)) {
      if (nextMeta) selectLesson(nextMeta.id);
      else await router.push(unit.quizHref);
      return;
    }
    const queueFallback = () => {
      if (user?.id && queueOfflineCompletion({ lessonId: activeMeta.id, page, answerIndex })) {
        setStatusMsg(OFFLINE_SAVED_STATUS);
      } else {
        setStatusMsg('Check Your Connection, Then Select Next To Save This Lesson.');
      }
    };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      queueFallback();
      return;
    }
    setSaving(true);
    setStatusMsg('');
    try {
      const response = await authedFetch(COURSE2_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'complete', expectedUserId: user?.id, lessonId: activeMeta.id, page, answerIndex }),
      });
      if (isOfflineOrTransientFailure(response)) {
        if (getAuthUser()?.id === user?.id) queueFallback();
        return;
      }
      const result = await response.json().catch(() => null);
      if (getAuthUser()?.id !== user?.id) return;
      if (!response.ok || !result?.success || !result.completedLessonIds?.includes(activeMeta.id)) {
        setStatusMsg(result?.error || 'Your Completion Could Not Be Saved. Select Next To Try Again.');
        return;
      }
      if (user?.id) removeOfflineCompletion(user.id, activeMeta.id);
      setData((prev) => ({ ...result, unit: prev?.unit || data?.unit }));
      if (nextMeta) selectLesson(nextMeta.id);
      else await router.push(unit.quizHref);
    } catch {
      if (getAuthUser()?.id === user?.id) queueFallback();
    } finally {
      setSaving(false);
    }
  }

  const courseReference = (
    <nav aria-label="Course 2 Unit Lessons" style={{ display: 'grid', gap: 6 }}>
      <Link href={COURSE2_BASE_HREF} style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>Course 2 Overview</Link>
      {unitLessons.map((lesson, n) => (
        <Link key={lesson.id} href={course2LessonHref(lesson.id)} aria-current={lesson.id === activeMeta?.id ? 'page' : undefined}
          style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>
          {`${unit.letter}.${n + 1} ${lesson.title}`}{completed.has(lesson.id) ? ' (Done)' : ''}
        </Link>
      ))}
      {unit && <Link href={unit.quizHref} style={{ minHeight: 44, display: 'flex', alignItems: 'center' }}>{unit.quizTitle}</Link>}
    </nav>
  );

  if (!unit) return null;

  return (
    <div style={STATIC_PAGE_STYLE}>
      <SEOHead
        title={`Unit ${unit.letter}: ${unit.title} | ${COURSE2.shortTitle} | Poker Academy`}
        description={`Course 2, Unit ${unit.letter}: ${unit.title}. Lessons For Poker Academy Graduates, Days ${unit.days[0]} To ${unit.days[1]}.`}
        canonical={unit.href}
      />
      <HubPageShell className="training" maxWidth={760} header={signedIn && canRead ? null : <UniversalHeader />}>
        <main id="main" className="smarterdesign" data-academy-course2-unit={unit.id}
          style={{ display: 'grid', gap: 12, padding: '8px 12px max(80px, env(safe-area-inset-bottom))' }}>
          {signedIn && canRead && (
            <AcademyReaderHeader courseReference={courseReference}>
              <div ref={setReaderToolsHost} />
            </AcademyReaderHeader>
          )}

          {!authLoading && !signedIn && (
            <section style={{ display: 'grid', gap: 10 }}>
              <h1 style={{ margin: 0, fontSize: 20 }}>{`Unit ${unit.letter}: ${unit.title}`}</h1>
              <p style={{ margin: 0 }}>Course 2 Is For Poker Academy Graduates. Sign In To Continue.</p>
              <Link href={`/auth/login?redirect=${encodeURIComponent(unit.href)}`} className="sd-button sd-primary" style={{ minHeight: 44, justifySelf: 'start' }}>
                Sign In To Continue
              </Link>
            </section>
          )}

          {signedIn && (data?.locked || code === 'ACADEMY_COURSE2_LOCKED') && (
            <section style={{ display: 'grid', gap: 10 }}>
              <h1 style={{ margin: 0, fontSize: 20, display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <Lock size={18} aria-hidden="true" /> Course 2 Is Locked
              </h1>
              <p style={{ margin: 0 }}>Course 2 Opens When You Graduate From Course 1 By Passing The Day 30 Capstone.</p>
              <Link href="/hub/training/academy/exam/capstone" className="sd-button sd-primary" style={{ minHeight: 44, justifySelf: 'start' }}>
                Go To The Day 30 Capstone
              </Link>
            </section>
          )}

          {signedIn && loading && !data && <p role="status">Loading Your Lesson</p>}
          {error && code !== 'ACADEMY_COURSE2_LOCKED' && <p role="alert" style={{ color: '#FCA5A5' }}>{error}</p>}

          {signedIn && data && !data.locked && activeMeta && !canRead && (
            <section style={{ display: 'grid', gap: 10 }}>
              <h1 style={{ margin: 0, fontSize: 20 }}>{activeMeta.title}</h1>
              <p style={{ margin: 0 }}>Finish The Earlier Course 2 Steps First. Lessons Open In Order.</p>
              <Link href={data.next?.href || nextHref || COURSE2_BASE_HREF} className="sd-button sd-primary"
                style={{ minHeight: 44, justifySelf: 'start', display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span>Go To Your Next Step</span>
                <ArrowRight size={15} aria-hidden="true" />
              </Link>
            </section>
          )}

          {signedIn && canRead && lessonContent && (
            <AcademyWidgetErrorBoundary label="Course 2 Lesson">
              <LessonCanvas
                key={activeMeta.id}
                lesson={lessonContent}
                course={{ id: unit.id, title: `Unit ${unit.letter}: ${unit.title}` }}
                lang={courseLang}
                progressEndpoint={COURSE2_ENDPOINT}
                readerPage={readerPage}
                offlineStudy={disconnected}
                onReaderPageChange={setReaderPage}
                onReaderPageEarned={rememberEarnedPage}
                readerToolsHost={readerToolsHost}
                lessonNumber={overallNumber}
                totalLessons={COURSE2_LESSONS.length}
                readerUserId={user?.id || null}
                readerCompleted={completed.has(activeMeta.id)}
                readerMaxPage={data?.readerPages?.[activeMeta.id] || 1}
                playlistMode={playlistMode}
                onTogglePlaylistMode={() => setPlaylistMode((p) => !p)}
                courseAction={{
                  onSave: completeLesson,
                  label: nextMeta ? 'Complete & Next Lesson' : 'Complete & Take Unit Quiz',
                  saving,
                  status: statusMsg,
                }}
                onRequestNextLesson={() => {
                  if (nextMeta) selectLesson(nextMeta.id);
                  else setPlaylistMode(false);
                }}
                onRequestPrevLesson={(step = 1) => { if (prevMeta) selectLesson(prevMeta.id, step); }}
                hasNextLesson={Boolean(nextMeta && completed.has(activeMeta.id))}
                hasPrevLesson={Boolean(prevMeta)}
              />
            </AcademyWidgetErrorBoundary>
          )}

          {signedIn && canRead && lessonContent && !disconnected && user?.id && <Course2OfflineSave unit={unit} userId={user.id} />}

          {signedIn && canRead && lessonContent?.actionLinks?.length > 0 && (
            <nav aria-label="Practice Tools For This Lesson" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {lessonContent.actionLinks.map((link) => (
                <Link key={link.href} href={link.href} className="sd-button" style={{ minHeight: 44, display: 'inline-flex', alignItems: 'center' }}>
                  {link.label}
                </Link>
              ))}
            </nav>
          )}
        </main>
      </HubPageShell>
    </div>
  );
}

export async function getServerSideProps({ params }) {
  const unitId = typeof params?.unitId === 'string' ? params.unitId : '';
  if (!getCourse2Unit(unitId)) return { notFound: true };
  return { props: { unitId } };
}
