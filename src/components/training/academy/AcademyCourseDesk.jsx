import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowRight, BookOpen, ChevronRight } from 'lucide-react';
import { ACADEMY_PHASES, ALL_COURSES, ALL_LESSONS } from '../../../content/academy/curriculum';
import { CHAPTER_NAMES, SUPPORTED_LAB_OVERRIDES } from '../../../lib/academy/courseContinuation.mjs';
import styles from './AcademyCourseDesk.module.css';

function lessonPath(lesson) {
  return `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}`;
}

function savedPlace(visit, signedIn, highestUnlockedPhase, hasProgress) {
  if (!visit) return null;
  const course = ALL_COURSES.find(item => item.id === visit.courseId && item.phaseId === visit.phaseId);
  if (!course) return null;
  if (visit.tab === 'lab' && course.labId) {
    const override = Object.hasOwn(SUPPORTED_LAB_OVERRIDES, visit.labId) ? visit.labId : '';
    const href = `/hub/training/academy/${course.phaseId}/${course.id}?tab=lab`;
    return { title: SUPPORTED_LAB_OVERRIDES[override] || course.labTitle, href: override ? `${href}&lab=${encodeURIComponent(override)}` : href };
  }
  const lesson = ALL_LESSONS.find(item => item.id === visit.lessonId && item.courseId === course.id);
  if (!lesson) return null;
  if ((!signedIn && !lesson.previewFree) || (signedIn && hasProgress && lesson.phaseNumber > highestUnlockedPhase)) return null;
  return { title: lesson.title, href: lessonPath(lesson) };
}

const chapters = ACADEMY_PHASES.map(phase => {
  const start = ALL_LESSONS.findIndex(lesson => lesson.phaseId === phase.id) + 1;
  const count = phase.courses.reduce((sum, course) => sum + course.lessons.length, 0);
  return { id: phase.id, start, end: start + count - 1 };
});

export default function AcademyCourseDesk({ continuation, lastVisited, signedIn, hasProgress, loading, readingPlacePending, onRetry, highestUnlockedPhase, onChooseChapter }) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const pageNumber = /^\d+$/.test(input.trim()) ? Number(input.trim()) : 0;
  const target = ALL_LESSONS[pageNumber - 1];
  const showError = !target && (submitted || input !== '');
  const last = savedPlace(lastVisited, signedIn, highestUnlockedPhase, hasProgress);
  const { lesson, isFirstLesson } = continuation;
  const unknownProgress = signedIn && isFirstLesson && (!hasProgress || loading || readingPlacePending);
  const page = lesson ? ALL_LESSONS.findIndex(item => item.id === lesson.id) + 1 : 0;
  const currentPhase = lesson?.phaseId || `phase-${highestUnlockedPhase}`;

  function openPage(event) {
    event.preventDefault();
    setSubmitted(true);
    if (target) router.push(lessonPath(target));
  }

  return (
    <>
      <section className={`sd-panel ${styles.resume}`} aria-labelledby="academy-start">
        {unknownProgress ? <>
          <div className={styles.kicker}>Your Place In The Course</div>
          <h2 id="academy-start" role="status">{loading || readingPlacePending ? 'Loading Your Progress…' : 'Progress Unavailable'}</h2>
          {!loading && !readingPlacePending && <button type="button" className={`sd-button ${styles.start}`} onClick={onRetry}>Retry Progress</button>}
        </> : <>
        <div className={styles.kicker}>{isFirstLesson ? 'Your First Lesson' : 'Your Place In The Course'}</div>
        {lesson && <div className={styles.chapterLabel}>Chapter {lesson.phaseNumber} · {CHAPTER_NAMES[lesson.phaseNumber - 1]}</div>}
        <h2 id="academy-start">{lesson?.title || continuation.title}</h2>
        {page > 0
          ? <p className={styles.location}>Page {page} Of {ALL_LESSONS.length}{isFirstLesson && ` · ${lesson.durationMin || 4} Min`}</p>
          : <p className={styles.location}>{continuation.copy}</p>}
        <Link href={continuation.href} prefetch={false} className={`sd-button sd-primary ${styles.start}`}>
          {continuation.label} <ArrowRight size={20} aria-hidden="true" />
        </Link>
        </>}
        {last && last.href !== continuation.href && (
          <Link className={styles.savedLink} href={last.href} prefetch={false}>Reopen Saved Place · {last.title}<ChevronRight size={16} aria-hidden="true" /></Link>
        )}
      </section>

      <section className={`sd-panel ${styles.overview}`} aria-labelledby="academy-overview">
        <h2 id="academy-overview"><BookOpen size={22} aria-hidden="true" />Course Overview</h2>
        <section id="academy-jump" className={styles.jump} aria-label="Jump To Page">
          <form onSubmit={openPage} noValidate>
            <label htmlFor="academy-page-input">Jump To Page</label>
            <input id="academy-page-input" aria-label="Page Number" value={input}
              onChange={event => { setInput(event.target.value); setSubmitted(false); }}
              type="text" inputMode="numeric" autoComplete="off" placeholder={`1-${ALL_LESSONS.length}`}
              aria-describedby="academy-page-hint" aria-invalid={showError} />
            <button type="submit" className="sd-button">Go</button>
          </form>
          <div id="academy-page-hint" className={styles.hint} aria-live="polite" data-invalid={showError || undefined}>
            {target ? <><strong>Page {pageNumber} · {target.title}</strong><span>Chapter {target.phaseNumber} · {target.courseTitle}</span>
              {!signedIn && !target.previewFree ? <span>Sign In Required</span> : signedIn && target.phaseNumber > highestUnlockedPhase && <span>Chapter Locked</span>}</>
              : showError ? `Enter A Whole Page Number From 1 To ${ALL_LESSONS.length}.` : null}
          </div>
        </section>
        <ol className={styles.chapters}>
          {chapters.map((phase, index) => (
            <li key={phase.id}>
              <button type="button" onClick={() => onChooseChapter(phase.id)}
                aria-current={phase.id === currentPhase ? 'step' : undefined}>
                <strong>{CHAPTER_NAMES[index]}</strong>
                <span>Pages {phase.start}-{phase.end}</span>
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
