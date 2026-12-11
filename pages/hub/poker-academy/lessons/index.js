/**
 * FREE BEGINNER POKER LESSONS: /hub/poker-academy/lessons
 * ============================================================================
 * The directory of the 20 public Course 1 lesson pages, grouped by course.
 * Static HTML (getStaticProps). Each entry links to its indexable lesson page.
 * ============================================================================
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import styles from '../../../../src/components/training/academy/AcademyPublicLesson.module.css';

const INDEX_URL = 'https://smarter.poker/hub/poker-academy/lessons';

export default function PublicLessonsIndex({ groups = [], seo, jsonLd, firstLessonHref }) {
  return (
    <div style={{ width: '100%', minHeight: '100dvh' }}>
      <SEOHead
        title={seo.title}
        description={seo.description}
        canonical="/hub/poker-academy/lessons"
        ogImage="/api/og/tool-card?title=How+To+Play+Poker&subtitle=20+Free+Beginner+Lessons&badge=100%25+Free"
        jsonLd={jsonLd}
      >
        <link rel="alternate" hrefLang="en" href={INDEX_URL} />
        <link rel="alternate" hrefLang="x-default" href={INDEX_URL} />
        <link rel="alternate" type="text/markdown" href={`${INDEX_URL}.md`} />
      </SEOHead>
      <HubPageShell className="training" maxWidth={880} header={<UniversalHeader />}>
        <article id="main" className={styles.page} data-public-lessons-index="true">
          <nav className={styles.crumbs} aria-label="Breadcrumb">
            <Link href="/hub/poker-academy">Poker Academy</Link>
            <span aria-hidden="true">/</span>
            <span>Free Beginner Lessons</span>
          </nav>
          <header className={styles.mast}>
            <p className={styles.eyebrow}>Course 1 · 20 Lessons · Free</p>
            <h1 className={styles.title}>How To Play Poker</h1>
            <p className={styles.lead}>
              Twenty Short Lessons Take You From Your First Look At The Cards To Reading Every Seat At The Table: Texas
              Hold’em Rules, Hand Rankings, Chips, Raises, All-Ins And Position. Read Any Lesson Here, Then Practice It
              In The Interactive Academy.
            </p>
            <div className={styles.actions}>
              <Link href={firstLessonHref} className={styles.primary}>Start With Lesson 1</Link>
              <Link href="/hub/poker-academy" className={styles.secondary}>Open The Poker Academy</Link>
            </div>
          </header>
          {groups.map((group) => (
            <section className={styles.case} key={group.courseNumber} aria-labelledby={`course-${group.courseNumber}`}>
              <h2 id={`course-${group.courseNumber}`} className={styles.sectionTitle}>
                Course {group.courseNumber}: {group.courseTitle}
              </h2>
              <ol className={styles.lessonList}>
                {group.lessons.map((l) => (
                  <li key={l.topic}>
                    <Link href={l.path} className={styles.lessonLink}>
                      <span className={styles.lessonNumber}>{group.courseNumber}.{l.lessonNumber}</span>
                      <span className={styles.lessonText}>
                        <strong>{l.title}</strong>
                        <small>{l.question}</small>
                      </span>
                    </Link>
                  </li>
                ))}
              </ol>
            </section>
          ))}
        </article>
      </HubPageShell>
    </div>
  );
}

export async function getStaticProps() {
  const { PUBLIC_LESSONS_INDEX_SEO, buildPublicLessonsIndexJsonLd, publicLessonDirectory } = await import(
    '../../../../src/lib/seo/academyLessonPages.mjs'
  );
  const groups = publicLessonDirectory();
  return {
    props: {
      groups,
      seo: { ...PUBLIC_LESSONS_INDEX_SEO },
      jsonLd: buildPublicLessonsIndexJsonLd(),
      firstLessonHref: groups[0]?.lessons[0]?.path || '/hub/poker-academy',
    },
  };
}
