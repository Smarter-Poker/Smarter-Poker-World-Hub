import { academyNavigationTitle, academyAssessmentTitle } from '../../../content/academy/es/navigation.mjs';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import { ACADEMY_PHASES, ALL_LESSONS } from '../../../content/academy/curriculum';
import { CHAPTER_NAMES } from '../../../lib/academy/courseContinuation.mjs';
import { ACADEMY_SIGNUP_SKIP } from '../../../lib/signupExperience.mjs';
import { recordAcademyFunnelEvent } from '../../../lib/academy/academyTelemetry';
import { getAccessToken } from '../../../lib/authUtils';
import {
  claimGuestCompletedLessons,
  collectGuestCompletedLessons,
  guestPendingRewardSummary,
} from '../../../lib/academy/guestCarryover.mjs';
import {
  FAST_TRACK_OFFER_COPY,
  dismissFastTrackOffer,
  isFastTrackDismissed,
  shouldOfferFastTrack,
} from '../../../lib/academy/fastTrackOffer.mjs';
import { getTrainingBridgeForPhase } from '../../../lib/academy/trainingBridge.mjs';
import {
  ENTRY_EXPOSURE_EVENT, ENTRY_START_EVENT, assignEntryVariant, entryAudience, entryFacts, recordEntryStep,
} from '../../../lib/academy/entryExperiment.mjs';
import styles from './AcademyCourseDesk.module.css';

function lessonPath(lesson) {
  return `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}`;
}

const chapters = ACADEMY_PHASES.map(phase => {
  const start = ALL_LESSONS.findIndex(lesson => lesson.phaseId === phase.id) + 1;
  const count = phase.courses.reduce((sum, course) => sum + course.lessons.length, 0);
  return { id: phase.id, start, end: start + count - 1 };
});

export default function AcademyCourseDesk({
  lang = 'en',
  signupWelcome = false,
  continuation,
  signedIn,
  hasProgress,
  loading,
  readingPlacePending,
  courseTransferPending,
  onRetry,
  highestUnlockedPhase,
  onChooseChapter,
  courseOrder,
  userId = null,
  accessToken = null,
  completedLessonIds = [],
  quizScores = {},
  graduated = false,
  placementCompleted = false,
  onGuestCarryoverClaimed = null,
}) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [guestPendingBanner, setGuestPendingBanner] = useState(null);
  const [guestClaimMessage, setGuestClaimMessage] = useState('');
  const [fastTrackDismissed, setFastTrackDismissed] = useState(true);
  const carryoverClaimedRef = useRef(onGuestCarryoverClaimed);
  carryoverClaimedRef.current = onGuestCarryoverClaimed;
  const pageNumber = /^\d+$/.test(input.trim()) ? Number(input.trim()) : 0;
  const target = ALL_LESSONS[pageNumber - 1];
  const mayJump = target && courseOrder.canReadLesson(target.id) && (signedIn || target.previewFree);
  const showError = !target && (submitted || input !== '');
  const { lesson, isFirstLesson } = continuation;
  const unknownProgress = signedIn && (courseTransferPending || (isFirstLesson && (!hasProgress || loading || readingPlacePending)));
  const page = lesson ? ALL_LESSONS.findIndex(item => item.id === lesson.id) + 1 : 0;
  const currentPhase = lesson?.phaseId || `phase-${highestUnlockedPhase}`;
  const currentPhaseBridge = getTrainingBridgeForPhase(currentPhase);
  const currentPhaseNumber = Number(/^phase-([1-5])$/.exec(currentPhase)?.[1] || 1);

  useEffect(() => {
    if (signedIn) {
      setGuestPendingBanner(null);
      return undefined;
    }
    const syncGuestReceipts = () => {
      const receipts = collectGuestCompletedLessons();
      setGuestPendingBanner(guestPendingRewardSummary(receipts));
    };
    syncGuestReceipts();
    window.addEventListener('storage', syncGuestReceipts);
    return () => window.removeEventListener('storage', syncGuestReceipts);
  }, [signedIn]);

  useEffect(() => {
    if (!signedIn || courseTransferPending) return undefined;
    const receipts = collectGuestCompletedLessons();
    if (receipts.length === 0) return undefined;
    const token =
      typeof accessToken === 'string' && accessToken.trim()
        ? accessToken.trim()
        : typeof getAccessToken === 'function'
          ? getAccessToken()
          : '';
    if (!token) return undefined;
    let live = true;
    void claimGuestCompletedLessons({
      accessToken: token,
      expectedUserId: userId,
      completedLessonIds,
    }).then((result) => {
      if (!live || result.claimedCount <= 0) return;
      setGuestClaimMessage(
        result.claimedCount === 1
          ? 'Saved Your Completed Preview Lesson To Your Account.'
          : `Saved ${result.claimedCount} Completed Preview Lessons To Your Account.`
      );
      carryoverClaimedRef.current?.(result);
    });
    return () => { live = false; };
  }, [signedIn, courseTransferPending, accessToken, userId, completedLessonIds]);

  useEffect(() => {
    if (!signedIn) {
      setFastTrackDismissed(true);
      return;
    }
    setFastTrackDismissed(isFastTrackDismissed(userId));
  }, [signedIn, userId]);

  const showFastTrack =
    signedIn &&
    !unknownProgress &&
    shouldOfferFastTrack({
      completedLessonIds,
      quizScores,
      graduated,
      placementCompleted,
      dismissed: fastTrackDismissed,
    });

  const handleDismissFastTrack = () => {
    dismissFastTrackOffer(userId);
    setFastTrackDismissed(true);
  };
  // First-screen A/B test for a visitor with no lesson progress yet
  // (src/lib/academy/entryExperiment.mjs). Sticky per visitor; both headline
  // blocks share one grid cell, so the card never changes height.
  const enrolled = Boolean(lesson) && isFirstLesson && !unknownProgress;
  const [entry, setEntry] = useState(null);
  const audienceRef = useRef(null);
  useEffect(() => {
    if (!enrolled) return undefined;
    let live = true;
    const assigned = assignEntryVariant();
    // The screen is shown at once; the audience (paid or organic) is read
    // after, and only labels the exposure and start events.
    setEntry({ variant: assigned.variant });
    const audienceReady = import('../../../lib/acquisition/firstTouch.mjs')
      .then((mod) => (typeof mod.firstTouchMetadata === 'function' ? mod.firstTouchMetadata() : null))
      .catch(() => null)
      .then((firstTouch) => entryAudience(firstTouch));
    audienceRef.current = audienceReady;
    audienceReady.then((audience) => {
      if (live && assigned.persisted) recordEntryStep(ENTRY_EXPOSURE_EVENT, { record: recordAcademyFunnelEvent, audience });
    });
    return () => { live = false; };
  }, [enrolled]);
  const facts = entryFacts({ lessons: ALL_LESSONS, chapters: ACADEMY_PHASES.length, firstLessonMinutes: lesson?.durationMin });
  const startPressed = () => {
    if (!enrolled || !entry || !audienceRef.current) return;
    // The telemetry queue survives the client-side navigation to Lesson 1.
    void audienceRef.current.then((audience) => recordEntryStep(ENTRY_START_EVENT, { record: recordAcademyFunnelEvent, audience }));
  };

  function openPage(event) {
    event.preventDefault();
    setSubmitted(true);
    if (mayJump) router.push(lessonPath(target));
  }

  return (
    <>
      <section className={`sd-panel ${styles.resume}`} aria-labelledby="academy-start">
        {signupWelcome && <p className={styles.welcome} data-academy-signup-welcome="">
          Welcome To Smarter.Poker. Your Free Poker Academy Starts Here, One Short Lesson At A Time.
        </p>}
        {unknownProgress ? <>
          <div className={styles.kicker}>Your Place In The Course</div>
          <h2 id="academy-start" role="status">{loading || readingPlacePending ? 'Loading Your Progress…' : 'Progress Unavailable'}</h2>
          {!loading && !readingPlacePending && <button type="button" className={`sd-button ${styles.start}`} onClick={onRetry}>Retry Progress</button>}
        </> : <>
        {enrolled ? <div className={styles.entryStack} data-academy-entry={entry?.variant || 'pending'}>
          <div className={styles.entryVariant} data-entry-variant="a" data-entry-active={entry?.variant === 'a' ? 'true' : 'false'} aria-hidden={entry?.variant === 'a' ? undefined : 'true'}>
            <div className={styles.kicker}>Your First Lesson</div>
            <div className={styles.chapterLabel}>Chapter {lesson.phaseNumber} · {academyNavigationTitle(lang, lesson.phaseId, CHAPTER_NAMES[lesson.phaseNumber - 1])}</div>
            <h2 id={entry?.variant === 'b' ? undefined : 'academy-start'}>{academyNavigationTitle(lang, lesson.id, lesson.title)}</h2>
            <p className={styles.location}>Page {page} Of {ALL_LESSONS.length} · {facts.firstLessonMinutes} Min</p>
          </div>
          <div className={styles.entryVariant} data-entry-variant="b" data-entry-active={entry?.variant === 'b' ? 'true' : 'false'} aria-hidden={entry?.variant === 'b' ? undefined : 'true'}>
            <div className={styles.kicker}>Free Poker Academy</div>
            <h2 id={entry?.variant === 'b' ? 'academy-start' : undefined}>Learn Poker From Your First Hand</h2>
            <p className={styles.location}>{facts.lessonCount} Short Lessons In {facts.chapterCount} Chapters. Lesson 1 Takes About {facts.firstLessonMinutes} Minutes.</p>
          </div>
        </div> : <>
        <div className={styles.kicker}>{isFirstLesson ? 'Your First Lesson' : 'Your Place In The Course'}</div>
        {lesson && <div className={styles.chapterLabel}>Chapter {lesson.phaseNumber} · {academyNavigationTitle(lang, lesson.phaseId, CHAPTER_NAMES[lesson.phaseNumber - 1])}</div>}
        <h2 id="academy-start">{lesson ? academyNavigationTitle(lang, lesson.id, lesson.title) : academyAssessmentTitle(lang, courseOrder.next.kind, courseOrder.next.id, continuation.title)}</h2>
        {page > 0
          ? <p className={styles.location}>Page {page} Of {ALL_LESSONS.length}{isFirstLesson && ` · ${lesson.durationMin || 4} Min`}</p>
          : <p className={styles.location}>{continuation.copy}</p>}
        </>}
        <Link href={continuation.href} prefetch={false} onClick={startPressed} className={`sd-button sd-primary ${styles.start}`}>
          {continuation.label} <ArrowRight size={20} aria-hidden="true" />
        </Link>
        </>}
        {signupWelcome && <Link href={ACADEMY_SIGNUP_SKIP} prefetch={false} className={`sd-button ${styles.skip}`} data-academy-signup-skip="">
          Skip To The World Hub
        </Link>}
        {!signedIn && guestPendingBanner && (
          <div className={styles.carryoverBanner} role="status" data-academy-guest-carryover-banner="">
            <div className={styles.carryoverCopy}>
              <p className={styles.carryoverTitle}>{guestPendingBanner.headline}</p>
              <p className={styles.carryoverDetail}>{guestPendingBanner.detail}</p>
            </div>
            <div className={styles.carryoverActions}>
              <Link href={guestPendingBanner.ctaHref} prefetch={false} className="sd-button sd-primary">
                {guestPendingBanner.ctaLabel} <ArrowRight size={16} aria-hidden="true" />
              </Link>
              <Link href={guestPendingBanner.loginHref} prefetch={false} className="sd-button">
                {guestPendingBanner.loginLabel}
              </Link>
            </div>
          </div>
        )}
        {signedIn && guestClaimMessage && (
          <p className={styles.carryoverSaved} role="status" data-academy-guest-carryover-claimed="">
            {guestClaimMessage}
          </p>
        )}
      </section>

      {showFastTrack && (
        <section className={`sd-panel ${styles.fastTrack}`} aria-labelledby="academy-fast-track-title" data-academy-fast-track-offer="">
          <div className={styles.kicker}>{FAST_TRACK_OFFER_COPY.kicker}</div>
          <h2 id="academy-fast-track-title" className={styles.fastTrackTitle}>{FAST_TRACK_OFFER_COPY.title}</h2>
          <p className={styles.location}>{FAST_TRACK_OFFER_COPY.detail}</p>
          <div className={styles.fastTrackActions}>
            <Link href={FAST_TRACK_OFFER_COPY.ctaHref} prefetch={false} className="sd-button sd-primary">
              {FAST_TRACK_OFFER_COPY.ctaLabel} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <button type="button" className="sd-button" onClick={handleDismissFastTrack}>
              {FAST_TRACK_OFFER_COPY.dismissLabel}
            </button>
          </div>
        </section>
      )}

      <section className={`sd-panel ${styles.overview}`} aria-labelledby="academy-overview">
        <h2 id="academy-overview"><BookOpen size={22} aria-hidden="true" />Course Overview</h2>
        <section id="academy-jump" className={styles.jump} aria-label="Jump To Page">
          <form onSubmit={openPage} noValidate>
            <label htmlFor="academy-page-input">Jump To Page</label>
            <input id="academy-page-input" aria-label="Page Number" value={input}
              onChange={event => { setInput(event.target.value); setSubmitted(false); }}
              type="text" inputMode="numeric" autoComplete="off" placeholder={`1-${ALL_LESSONS.length}`}
              aria-describedby="academy-page-hint" aria-invalid={showError} />
            <button type="submit" className="sd-button" disabled={Boolean(target && !mayJump)}>Go</button>
          </form>
          <div id="academy-page-hint" className={styles.hint} aria-live="polite" data-invalid={showError || undefined}>
            {target ? <><strong>Page {pageNumber} · {academyNavigationTitle(lang, target.id, target.title)}</strong><span>Chapter {target.phaseNumber} · {academyNavigationTitle(lang, target.courseId, target.courseTitle)}</span>
              {!mayJump && <span>{courseOrder.canReadLesson(target.id) ? 'Sign In To Continue.' : `Complete ${courseOrder.next.title} First.`}</span>}</>
              : showError ? `Enter A Whole Page Number From 1 To ${ALL_LESSONS.length}.` : null}
          </div>
        </section>
        <ol className={styles.chapters}>
          {chapters.map((phase, index) => (
            <li key={phase.id}>
              <button type="button" onClick={() => onChooseChapter(phase.id)}
                aria-current={phase.id === currentPhase ? 'step' : undefined}>
                <strong>{academyNavigationTitle(lang, phase.id, CHAPTER_NAMES[index])}</strong>
                <span>Pages {phase.start}-{phase.end}</span>
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
        <div className={styles.chapterBridge} data-academy-chapter-bridge={currentPhase}>
          <div className={styles.chapterBridgeText}>
            <span className={styles.chapterBridgeKicker}>Chapter {currentPhaseNumber} Training Match</span>
            <strong>{currentPhaseBridge.gameName}</strong>
          </div>
          <div className={styles.chapterBridgeActions}>
            <Link href={currentPhaseBridge.drillHref} prefetch={false} className="sd-button">
              {currentPhaseBridge.drillLabel} <ArrowRight size={16} aria-hidden="true" />
            </Link>
            <Link href={currentPhaseBridge.feltLabHref} prefetch={false} className="sd-button">
              Felt Lab: {currentPhaseBridge.packLabel}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
