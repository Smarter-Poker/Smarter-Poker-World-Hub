/**
 * PUBLIC POKER LESSON PAGE: /hub/poker-academy/lessons/<topic>
 * ============================================================================
 * One free Course 1 lesson as a plain, fast, server-rendered page that a
 * search engine can index on its own: the same lesson text the Academy reader
 * teaches, a practice question with its answer, and the questions the lesson
 * answers (FAQPage). "Start The Interactive Lesson" opens the same lesson in
 * the reader. Built at deploy time (getStaticProps), so the HTML is static.
 *
 * Page model: src/lib/seo/academyLessonPages.mjs. Search copy:
 * src/content/academy/lessonSeo.mjs.
 * ============================================================================
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import styles from '../../../../src/components/training/academy/AcademyPublicLesson.module.css';
import { CardRows, ChipList, SeatStrip } from '../../../../src/components/training/academy/AcademyPublicLessonParts';

export default function PublicLessonPage({ lesson }) {
  if (!lesson) return null;
  return (
    <div style={{ width: '100%', minHeight: '100dvh' }}>
      <SEOHead
        title={lesson.seoTitle}
        description={lesson.seoDescription}
        canonical={lesson.path}
        ogImage={`/api/og/tool-card?title=${encodeURIComponent(lesson.title)}&subtitle=${encodeURIComponent('Free Beginner Poker Lesson')}&badge=${encodeURIComponent('100% Free')}`}
        jsonLd={lesson.jsonLd}
      >
        <link rel="alternate" hrefLang="en" href={lesson.url} />
        <link rel="alternate" hrefLang="x-default" href={lesson.url} />
        <link rel="alternate" type="text/markdown" href={`${lesson.url}.md`} />
      </SEOHead>
      <HubPageShell className="training" maxWidth={880} header={<UniversalHeader />}>
        <article id="main" className={styles.page} data-public-lesson={lesson.topic}>
          <nav className={styles.crumbs} aria-label="Breadcrumb">
            <Link href="/hub/poker-academy">Poker Academy</Link>
            <span aria-hidden="true">/</span>
            <Link href="/hub/poker-academy/lessons">Free Beginner Lessons</Link>
            <span aria-hidden="true">/</span>
            <span>{lesson.title}</span>
          </nav>

          <header className={styles.mast}>
            <p className={styles.eyebrow}>
              Course {lesson.courseNumber} · Lesson {lesson.lessonNumber} · {lesson.courseTitle}
            </p>
            <h1 className={styles.title}>{lesson.title}</h1>
            <p className={styles.lead}>{lesson.summary}</p>
            <div className={styles.meta}>
              <span className={styles.tag}>{lesson.minutes} Minute Read</span>
              <span className={styles.tag}>Beginner</span>
              <span className={styles.tag}>Free</span>
            </div>
            <div className={styles.actions}>
              <Link href={lesson.interactiveHref} className={styles.primary}>Start The Interactive Lesson</Link>
              <Link href={lesson.courseHref} className={styles.secondary}>See Course {lesson.courseNumber}</Link>
            </div>
          </header>

          {lesson.workedExample ? (
            <section className={styles.case} aria-labelledby="worked-example">
              <h2 id="worked-example" className={styles.sectionTitle}>Example</h2>
              <p>{lesson.workedExample}</p>
            </section>
          ) : null}

          {lesson.sections.map((section, i) => (
            <section className={styles.case} key={`${section.heading}-${i}`} aria-labelledby={`part-${i}`}>
              <h2 id={`part-${i}`} className={styles.sectionTitle}>{section.heading}</h2>
              {section.paragraphs.map((p, j) => <p key={j}>{p}</p>)}
              <CardRows cards={section.cards} />
              <SeatStrip seats={section.seats} />
              <ChipList chips={section.chips} />
              {section.bullets.length ? (
                <ul>{section.bullets.map((b, j) => <li key={j}>{b}</li>)}</ul>
              ) : null}
            </section>
          ))}

          <section className={styles.case} aria-labelledby="takeaways">
            <h2 id="takeaways" className={styles.sectionTitle}>Key Takeaways</h2>
            <ul>{lesson.keyTakeaways.map((t, i) => <li key={i}>{t}</li>)}</ul>
            {lesson.myth ? (
              <div className={styles.callout}>
                <span className={styles.calloutLabel}>Myth</span>
                <p>{lesson.myth.myth}</p>
                <span className={styles.calloutLabel}>Truth</span>
                <p>{lesson.myth.truth}</p>
              </div>
            ) : null}
            {lesson.beginnerTrap ? (
              <div className={styles.callout}>
                <span className={styles.calloutLabel}>Beginner Trap</span>
                <p>{lesson.beginnerTrap}</p>
              </div>
            ) : null}
            {lesson.proTip ? (
              <div className={styles.callout}>
                <span className={styles.calloutLabel}>Table Tip</span>
                <p>{lesson.proTip}</p>
              </div>
            ) : null}
          </section>

          {lesson.quickCheck ? (
            <section className={styles.case} aria-labelledby="check-yourself">
              <h2 id="check-yourself" className={styles.sectionTitle}>Check Yourself</h2>
              <p>{lesson.quickCheck.prompt}</p>
              <CardRows cards={lesson.quickCheck.cards} />
              <ol type="A">{lesson.quickCheck.options.map((o, i) => <li key={i}>{o}</li>)}</ol>
              <details className={styles.check}>
                <summary>Show The Answer</summary>
                <p><strong>{lesson.quickCheck.answer}</strong></p>
                <p>{lesson.quickCheck.feedback}</p>
              </details>
            </section>
          ) : null}

          <section className={styles.case} aria-labelledby="questions">
            <h2 id="questions" className={styles.sectionTitle}>Questions This Lesson Answers</h2>
            <dl className={styles.faq}>
              {lesson.faqs.map((f) => (
                <React.Fragment key={f.q}>
                  <dt>{f.q}</dt>
                  <dd>{f.a}</dd>
                </React.Fragment>
              ))}
            </dl>
          </section>

          <section className={styles.case} aria-labelledby="practice">
            <h2 id="practice" className={styles.sectionTitle}>Practice It</h2>
            <p>
              The Interactive Version Has A Narrated Video, A Hands-On Activity On Every Page And A Graded Check. It
              Is Free With A Smarter.Poker Account, And Every Table Uses Play Credits, Never Real Money.
            </p>
            <div className={styles.actions}>
              <Link href={lesson.interactiveHref} className={styles.primary}>Start The Interactive Lesson</Link>
              <Link href="/hub/poker-academy/lessons" className={styles.secondary}>All 20 Beginner Lessons</Link>
            </div>
          </section>

          <nav className={styles.pager} aria-label="More Lessons">
            {lesson.prev ? (
              <Link href={lesson.prev.path} className={styles.pagerLink} rel="prev">
                <small>Previous Lesson</small>
                <strong>{lesson.prev.title}</strong>
              </Link>
            ) : <span />}
            {lesson.next ? (
              <Link href={lesson.next.path} className={styles.pagerLink} rel="next">
                <small>Next Lesson</small>
                <strong>{lesson.next.title}</strong>
              </Link>
            ) : null}
          </nav>
        </article>
      </HubPageShell>
    </div>
  );
}

export async function getStaticPaths() {
  const { PUBLIC_LESSON_TOPICS } = await import('../../../../src/content/academy/lessonSeo.mjs');
  return { paths: PUBLIC_LESSON_TOPICS.map((topic) => ({ params: { topic } })), fallback: false };
}

export async function getStaticProps({ params }) {
  const { buildPublicLessonPage } = await import('../../../../src/lib/seo/academyLessonPages.mjs');
  const lesson = await buildPublicLessonPage(String(params?.topic || ''));
  if (!lesson) return { notFound: true };
  return { props: { lesson } };
}
