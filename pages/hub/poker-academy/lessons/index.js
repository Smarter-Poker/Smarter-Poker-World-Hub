/**
 * FREE BEGINNER POKER LESSONS: /hub/poker-academy/lessons
 * ============================================================================
 * The directory of the 20 public Course 1 lesson pages, grouped by course.
 * Static HTML (getStaticProps). Each entry links to its indexable lesson page.
 * ============================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import styles from '../../../../src/components/training/academy/AcademyPublicLesson.module.css';
import { lessonIdForTopic } from '../../../../src/content/academy/lessonRegistry.mjs';
import { loadGuestProgress } from '../../../../src/lib/academy/academyPrefs';
import { readGuestReceipt } from '../../../../src/lib/academy/guestReaderReceipts.mjs';
import { loadAcademyProgressCache } from '../../../../src/lib/academy/offlineCache';
import { storedAcademySessionUserId } from '../../../../src/lib/academy/storedSession.mjs';

const INDEX_URL = 'https://smarter.poker/hub/poker-academy/lessons';

export default function PublicLessonsIndex({ groups = [], seo, jsonLd, firstLessonHref }) {
  const [selectedCourse, setSelectedCourse] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [completedLessonIds, setCompletedLessonIds] = useState(() => new Set());

  useEffect(() => {
    const done = new Set();
    try {
      const guest = loadGuestProgress();
      for (const id of guest?.previewedLessons || []) {
        if (typeof id === 'string') done.add(id);
      }
      for (const group of groups) {
        for (const lesson of group?.lessons || []) {
          const slotId = lessonIdForTopic(lesson.topic);
          if (!slotId) continue;
          const receipt = readGuestReceipt(slotId);
          if (receipt?.completed) done.add(slotId);
        }
      }
      const userId = storedAcademySessionUserId();
      const cached = userId ? loadAcademyProgressCache(userId) : null;
      const cachedIds = Array.isArray(cached?.completedLessonIds)
        ? cached.completedLessonIds
        : Array.isArray(cached?.completedLessons)
          ? cached.completedLessons
          : [];
      for (const id of cachedIds) {
        if (typeof id === 'string') done.add(id);
      }
    } catch {
      // Ignore storage access errors in restricted browsers
    }
    if (done.size > 0) setCompletedLessonIds(done);
  }, [groups]);

  const filteredGroups = useMemo(() => {
    const needle = searchQuery.trim().toLowerCase();
    return groups
      .filter((group) => selectedCourse === 'all' || String(group.courseNumber) === selectedCourse)
      .map((group) => {
        if (!needle) return group;
        const matchingLessons = group.lessons.filter((lesson) => {
          const haystack = `${lesson.title} ${lesson.question} ${lesson.topic} ${group.courseTitle}`.toLowerCase();
          return haystack.includes(needle);
        });
        return { ...group, lessons: matchingLessons };
      })
      .filter((group) => group.lessons.length > 0);
  }, [groups, selectedCourse, searchQuery]);

  const totalVisibleLessons = useMemo(
    () => filteredGroups.reduce((sum, group) => sum + group.lessons.length, 0),
    [filteredGroups]
  );

  const isFiltered = selectedCourse !== 'all' || searchQuery.trim().length > 0;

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

          <section
            className={styles.case}
            aria-label="Filter Beginner Lessons"
            data-lessons-filter-bar="true"
            style={{ display: 'grid', gap: 10 }}
          >
            <div
              role="group"
              aria-label="Filter Lessons By Course"
              style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}
            >
              <button
                type="button"
                aria-pressed={selectedCourse === 'all'}
                onClick={() => setSelectedCourse('all')}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border:
                    selectedCourse === 'all'
                      ? '1px solid #38BDF8'
                      : '1px solid rgba(148, 163, 184, 0.3)',
                  background:
                    selectedCourse === 'all' ? 'rgba(56, 189, 248, 0.18)' : '#06101F',
                  color: selectedCourse === 'all' ? '#F8FAFC' : '#CBD5E1',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                All Courses
              </button>
              {groups.map((group, idx) => {
                const value = String(group.courseNumber);
                const active = selectedCourse === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Course ${idx + 1}: ${group.courseTitle}`}
                    onClick={() => setSelectedCourse(value)}
                    style={{
                      minHeight: 44,
                      padding: '0 12px',
                      borderRadius: 6,
                      border: active
                        ? '1px solid #38BDF8'
                        : '1px solid rgba(148, 163, 184, 0.3)',
                      background: active ? 'rgba(56, 189, 248, 0.18)' : '#06101F',
                      color: active ? '#F8FAFC' : '#CBD5E1',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Course {idx + 1}
                  </button>
                );
              })}
            </div>

            <input
              type="search"
              aria-label="Search Beginner Poker Lessons"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
              placeholder="Search Topics (Hand Rankings, Blinds, Chips, Raises, Position...)"
              style={{
                width: '100%',
                minWidth: 0,
                boxSizing: 'border-box',
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                background: '#06101F',
                border: '1px solid rgba(56, 189, 248, 0.36)',
                color: '#F8FAFC',
                fontSize: 16,
              }}
            />

            {isFiltered && (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span role="status" aria-live="polite" style={{ fontSize: 13, color: '#CBD5E1', fontWeight: 700 }}>
                  Showing {totalVisibleLessons} Matching {totalVisibleLessons === 1 ? 'Lesson' : 'Lessons'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCourse('all');
                    setSearchQuery('');
                  }}
                  style={{
                    minHeight: 44,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: '1px solid rgba(56, 189, 248, 0.42)',
                    background: '#06101F',
                    color: '#BAE6FD',
                    fontSize: 13,
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  Reset Filters
                </button>
              </div>
            )}
          </section>

          {filteredGroups.length === 0 ? (
            <section className={styles.case} style={{ display: 'grid', gap: 10 }}>
              <h2 className={styles.sectionTitle}>No Matching Lessons Found</h2>
              <p style={{ margin: 0, color: '#CBD5E1', fontSize: 14 }}>
                Try Clearing Your Search Or Switching Back To All Courses To Browse All 20 Free Beginner Lessons.
              </p>
              <div>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCourse('all');
                    setSearchQuery('');
                  }}
                  style={{
                    minHeight: 44,
                    padding: '0 16px',
                    borderRadius: 6,
                    border: 'none',
                    background: '#00D4FF',
                    color: '#06101F',
                    fontSize: 14,
                    fontWeight: 900,
                    cursor: 'pointer',
                  }}
                >
                  Show All Lessons
                </button>
              </div>
            </section>
          ) : (
            filteredGroups.map((group) => (
              <section className={styles.case} key={group.courseNumber} aria-labelledby={`course-${group.courseNumber}`}>
                <h2 id={`course-${group.courseNumber}`} className={styles.sectionTitle}>
                  Course {group.courseNumber}: {group.courseTitle}
                </h2>
                <ol className={styles.lessonList}>
                  {group.lessons.map((l) => {
                    const slotId = lessonIdForTopic(l.topic);
                    const isCompleted = Boolean(slotId && completedLessonIds.has(slotId));
                    return (
                      <li key={l.topic}>
                        <Link href={l.path} className={styles.lessonLink}>
                          <span className={styles.lessonNumber}>{group.courseNumber}.{l.lessonNumber}</span>
                          <span className={styles.lessonText} style={{ minWidth: 0, flex: '1 1 auto' }}>
                            <strong>{l.title}</strong>
                            <small>{l.question}</small>
                            <span
                              style={{
                                display: 'flex',
                                flexWrap: 'wrap',
                                gap: 6,
                                marginTop: 6,
                              }}
                            >
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  padding: '2px 8px',
                                  borderRadius: 6,
                                  background: '#06101F',
                                  border: '1px solid rgba(56, 189, 248, 0.32)',
                                  color: '#BAE6FD',
                                  fontSize: 12,
                                  fontWeight: 700,
                                }}
                              >
                                Quick Check Included
                              </span>
                              {isCompleted && (
                                <span
                                  data-lesson-completed="true"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    padding: '2px 8px',
                                    borderRadius: 6,
                                    background: '#38BDF8',
                                    color: '#06101F',
                                    fontSize: 12,
                                    fontWeight: 800,
                                  }}
                                >
                                  Completed
                                </span>
                              )}
                            </span>
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))
          )}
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
