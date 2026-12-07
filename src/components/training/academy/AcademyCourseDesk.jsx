import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { ArrowRight, BookOpen, Bookmark, ChevronRight, CornerDownLeft } from 'lucide-react';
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
    return { title: SUPPORTED_LAB_OVERRIDES[override] || course.labTitle, location: course.title, href: override ? `${href}&lab=${encodeURIComponent(override)}` : href };
  }
  const index = ALL_LESSONS.findIndex(item => item.id === visit.lessonId && item.courseId === course.id);
  if (index < 0) return null;
  const lesson = ALL_LESSONS[index];
  if ((!signedIn && !lesson.previewFree) || (signedIn && hasProgress && lesson.phaseNumber > highestUnlockedPhase)) return null;
  return { title: lesson.title, location: `Page ${index + 1} Of ${ALL_LESSONS.length} · Chapter ${lesson.phaseNumber}`, href: lessonPath(lesson) };
}

const previewCount = ALL_LESSONS.filter(lesson => lesson.previewFree).length;

const chapters = ACADEMY_PHASES.map(phase => {
  const start = ALL_LESSONS.findIndex(lesson => lesson.phaseId === phase.id) + 1;
  const count = phase.courses.reduce((sum, course) => sum + course.lessons.length, 0);
  return { ...phase, start, end: start + count - 1 };
});

export default function AcademyCourseDesk({ continuation, lastVisited, completed, signedIn, loading, hasProgress, highestUnlockedPhase, onChooseChapter }) {
  const router = useRouter();
  const [input, setInput] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const pageNumber = /^\d+$/.test(input.trim()) ? Number(input.trim()) : 0;
  const target = ALL_LESSONS[pageNumber - 1];
  const showError = !target && (submitted || input !== '');
  const last = savedPlace(lastVisited, signedIn, highestUnlockedPhase, hasProgress);
  const sameDestination = last?.href === continuation.href;
  const counted = ALL_LESSONS.filter(lesson => completed.has(lesson.id)).length;
  const total = signedIn ? ALL_LESSONS.length : previewCount;
  const progressKnown = !signedIn || hasProgress;
  const progressText = progressKnown ? `${counted} / ${total}` : loading ? 'Loading…' : 'Progress Unavailable';
  const jumpId = 'academy-page-hint';

  function openPage(event) {
    event.preventDefault();
    setSubmitted(true);
    if (target) router.push(lessonPath(target));
  }

  return (
    <>
      <div className={styles.desk}>
        <section className={`sd-panel ${styles.resume}`} aria-labelledby="academy-start">
          <div className={styles.kicker}><Bookmark size={16} aria-hidden="true" /> Your Place In The Course</div>
          <h2 id="academy-start">{continuation.title}</h2>
          {last && <div className={styles.bookmark}>
            <span>Last Opened</span>
            <strong>{last.title}</strong>
            <small>{last.location}</small>
            {!sameDestination && <Link href={last.href} prefetch={false}>Reopen Saved Place <ChevronRight size={15} aria-hidden="true" /></Link>}
          </div>}
          <p data-preserve-case="true">{continuation.copy}</p>
          <Link href={continuation.href} prefetch={false} className={`sd-button sd-primary ${styles.start}`}>
            {continuation.label} <ArrowRight size={18} aria-hidden="true" />
          </Link>
          <div className={styles.progressLine}>
            <label htmlFor="academy-course-progress">{signedIn ? 'Lessons Completed' : 'Preview Lessons Completed'}</label>
            <strong>{progressText}</strong>
          </div>
          {(progressKnown || loading) && <progress id="academy-course-progress" max={total} value={progressKnown ? counted : undefined} />}
        </section>

        <section id="academy-jump" className={`sd-panel ${styles.jump}`} aria-labelledby="academy-jump-heading">
          <h2 id="academy-jump-heading">Jump To Page</h2>
          <p data-preserve-case="true">Open A Lesson By Its Page Number.</p>
          <form onSubmit={openPage} noValidate>
            <label htmlFor="academy-page-input">Page Number</label>
            <div className={styles.entry}>
              <input id="academy-page-input" value={input} onChange={event => { setInput(event.target.value); setSubmitted(false); }}
                type="text" inputMode="numeric" autoComplete="off" placeholder={`1-${ALL_LESSONS.length}`}
                aria-describedby={jumpId} aria-invalid={showError} />
              <button type="submit" className="sd-button">Open Page <CornerDownLeft size={15} aria-hidden="true" /></button>
            </div>
            <div id={jumpId} className={styles.hint} aria-live="polite" data-invalid={showError || undefined}>
              {target ? <><strong>Page {pageNumber} · {target.title}</strong><span>Chapter {target.phaseNumber} · {target.courseTitle}</span>
                {!signedIn && !target.previewFree ? <span>Sign In Required</span> : signedIn && target.phaseNumber > highestUnlockedPhase && <span>Chapter Locked</span>}</>
                : showError ? `Enter A Whole Page Number From 1 To ${ALL_LESSONS.length}.` : `Pages 1-${ALL_LESSONS.length} · One Lesson Per Page`}
            </div>
          </form>
        </section>
      </div>
      <section className={`sd-panel ${styles.overview}`} aria-labelledby="academy-overview">
        <div className={styles.overviewHead}>
          <div><div className={styles.kicker}><BookOpen size={16} aria-hidden="true" /> Texas Hold’em</div><h2 id="academy-overview">Course Overview</h2></div>
        </div>
        <p data-preserve-case="true">Follow A Hand From The Deal To Showdown, Learn Which Hands To Play, Then Practice Your Decisions. Choose A Chapter To See Its Courses And Activities.</p>
        <ol className={styles.chapters}>
          {chapters.map((phase, index) => (
            <li key={phase.id}><button type="button" onClick={() => onChooseChapter(phase.id)} aria-controls="academy-course-map">
              <small>Pages {phase.start}-{phase.end}</small>
              <strong>{CHAPTER_NAMES[index]}</strong>
              <ChevronRight size={17} aria-hidden="true" />
            </button></li>
          ))}
        </ol>
      </section>
    </>
  );
}
