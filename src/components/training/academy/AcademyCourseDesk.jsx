import { academyNavigationTitle, academyAssessmentTitle } from '../../../content/academy/es/navigation.mjs';
import dynamic from 'next/dynamic';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import { ACADEMY_PHASES, ALL_LESSONS } from '../../../content/academy/curriculum';
import { CHAPTER_NAMES } from '../../../lib/academy/courseContinuation.mjs';
import { ACADEMY_SIGNUP_SKIP } from '../../../lib/signupExperience.mjs';
import { recordAcademyFunnelEvent } from '../../../lib/academy/academyTelemetry';
import {
  ENTRY_EXPOSURE_EVENT, ENTRY_START_EVENT, assignEntryVariant, entryAudience, entryFacts, recordEntryStep,
} from '../../../lib/academy/entryExperiment.mjs';
import styles from './AcademyCourseDesk.module.css';

const AcademyCourseDeskExtras = dynamic(() => import('./AcademyCourseDeskExtras'), { ssr: false });

function lessonPath(lesson) {
  return `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}`;
}

const goals = {
  en: ['Read The Cards And Follow A Hand', 'Take A Seat And Act In Turn', 'Choose Starting Hands And Price A Call', 'Read The Board And Plan A Bet', 'Adapt, Set Limits And Review Hands'],
  es: ['Lee Las Cartas Y Sigue Una Mano', 'Toma Asiento Y Respeta El Turno', 'Elige Manos Y Calcula El Precio', 'Lee La Mesa Y Planea Tu Apuesta', 'Adáptate, Fija Límites Y Repasa'],
};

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
  const spanish = lang === 'es';
  const jumpLabel = spanish ? 'Ir a la lección' : 'Jump To Lesson';
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const lessonNumber = /^\d+$/.test(input.trim()) ? Number(input.trim()) : 0;
  const target = ALL_LESSONS[lessonNumber - 1];
  const mayJump = target && courseOrder.canReadLesson(target.id) && (signedIn || target.previewFree);
  const showError = !target && (submitted || input !== '');
  const { lesson, isFirstLesson } = continuation;
  const unknownProgress = signedIn && (courseTransferPending || (isFirstLesson && (!hasProgress || loading || readingPlacePending)));
  const currentLessonNumber = lesson ? ALL_LESSONS.findIndex(item => item.id === lesson.id) + 1 : 0;
  const lessonLocation = spanish ? `Lección ${currentLessonNumber} de ${ALL_LESSONS.length}` : `Lesson ${currentLessonNumber} Of ${ALL_LESSONS.length}`;
  const currentPhase = lesson?.phaseId || `phase-${highestUnlockedPhase}`;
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

  function openLesson(event) {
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
            <div className={styles.chapterLabel}>{spanish ? 'Capítulo' : 'Chapter'} {lesson.phaseNumber} · {academyNavigationTitle(lang, lesson.phaseId, CHAPTER_NAMES[lesson.phaseNumber - 1])}</div>
            <h2 id={entry?.variant === 'b' ? undefined : 'academy-start'}>{academyNavigationTitle(lang, lesson.id, lesson.title)}</h2>
            <p className={styles.location}>{lessonLocation} · {facts.firstLessonMinutes} Min</p>
          </div>
          <div className={styles.entryVariant} data-entry-variant="b" data-entry-active={entry?.variant === 'b' ? 'true' : 'false'} aria-hidden={entry?.variant === 'b' ? undefined : 'true'}>
            <div className={styles.kicker}>Free Poker Academy</div>
            <h2 id={entry?.variant === 'b' ? 'academy-start' : undefined}>Learn Poker From Your First Hand</h2>
            <p className={styles.location}>{facts.lessonCount} Short Lessons In {facts.chapterCount} Chapters. Lesson 1 Takes About {facts.firstLessonMinutes} Minutes.</p>
          </div>
        </div> : <>
        <div className={styles.kicker}>{isFirstLesson ? 'Your First Lesson' : 'Your Place In The Course'}</div>
        {lesson && <div className={styles.chapterLabel}>{spanish ? 'Capítulo' : 'Chapter'} {lesson.phaseNumber} · {academyNavigationTitle(lang, lesson.phaseId, CHAPTER_NAMES[lesson.phaseNumber - 1])}</div>}
        <h2 id="academy-start">{lesson ? academyNavigationTitle(lang, lesson.id, lesson.title) : academyAssessmentTitle(lang, courseOrder.next.kind, courseOrder.next.id, continuation.title)}</h2>
        {currentLessonNumber > 0
          ? <p className={styles.location}>{lessonLocation}{isFirstLesson && ` · ${lesson.durationMin || 4} Min`}</p>
          : <p className={styles.location}>{continuation.copy}</p>}
        </>}
        <Link href={continuation.href} prefetch={false} onClick={startPressed} className={`sd-button sd-primary ${styles.start}`}>
          {continuation.label} <ArrowRight size={20} aria-hidden="true" />
        </Link>
        </>}
        {signupWelcome && <Link href={ACADEMY_SIGNUP_SKIP} prefetch={false} className={`sd-button ${styles.skip}`} data-academy-signup-skip="">
          Skip To The World Hub
        </Link>}
      </section>

      <AcademyCourseDeskExtras
        section="growth"
        signedIn={signedIn}
        loading={loading}
        unknownProgress={unknownProgress}
        courseTransferPending={courseTransferPending}
        userId={userId}
        accessToken={accessToken}
        completedLessonIds={completedLessonIds}
        quizScores={quizScores}
        graduated={graduated}
        placementCompleted={placementCompleted}
        onGuestCarryoverClaimed={onGuestCarryoverClaimed}
      />

      <section className={`sd-panel ${styles.overview}`} aria-labelledby="academy-overview">
        <h2 id="academy-overview"><BookOpen size={22} aria-hidden="true" />{spanish ? 'Resumen del curso' : 'Course Overview'}</h2>
        <section id="academy-jump" className={styles.jump} aria-label={jumpLabel}>
          <form onSubmit={openLesson} noValidate>
            <label htmlFor="academy-page-input">{jumpLabel}</label>
            <input id="academy-page-input" aria-label={spanish ? 'Número de lección' : 'Lesson Number'} value={input}
              onChange={event => { setInput(event.target.value); setSubmitted(false); }}
              type="text" inputMode="numeric" autoComplete="off" placeholder={`1-${ALL_LESSONS.length}`}
              aria-describedby="academy-page-hint" aria-invalid={showError} />
            <button type="submit" className="sd-button" disabled={Boolean(target && !mayJump)}>{spanish ? 'Ir' : 'Go'}</button>
          </form>
          <div id="academy-page-hint" className={styles.hint} aria-live="polite" data-invalid={showError || undefined}>
            {target ? <><strong>{spanish ? 'Lección' : 'Lesson'} {lessonNumber} · {academyNavigationTitle(lang, target.id, target.title)}</strong><span>{spanish ? 'Capítulo' : 'Chapter'} {target.phaseNumber} · {academyNavigationTitle(lang, target.courseId, target.courseTitle)}</span>
              {!mayJump && <span>{courseOrder.canReadLesson(target.id)
                ? (spanish ? 'Inicia sesión para continuar.' : 'Sign In To Continue.')
                : (spanish ? 'Completa la actividad anterior para continuar.' : `Complete ${courseOrder.next.title} First.`)}</span>}</>
              : showError ? (spanish ? `Escribe un número entero del 1 al ${ALL_LESSONS.length}.` : `Enter A Whole Lesson Number From 1 To ${ALL_LESSONS.length}.`) : null}
          </div>
        </section>
        <ol className={styles.chapters}>
          {chapters.map((phase, index) => (
            <li key={phase.id}>
              <button type="button" onClick={() => onChooseChapter(phase.id)}
                aria-current={phase.id === currentPhase ? 'step' : undefined}>
                <strong>{academyNavigationTitle(lang, phase.id, CHAPTER_NAMES[index])}</strong>
                <span>{spanish ? 'Lecciones' : 'Lessons'} {phase.start}-{phase.end}</span>
                <small className={styles.goal}>{goals[lang === 'es' ? 'es' : 'en'][index]}</small>
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
        <AcademyCourseDeskExtras section="bridge" currentPhase={currentPhase} />
      </section>
    </>
  );
}
