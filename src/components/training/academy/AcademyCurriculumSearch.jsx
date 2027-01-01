/**
 * AcademyCurriculumSearch.jsx
 * ===========================================================================
 * Zero-latency instant search bar spanning ALL 100 Academy Lessons, ALL 20
 * Courses, and all Academy Lingo Terms with quick-filter suggestion chips and
 * 1-tap inline results.
 * ===========================================================================
 */

import AcademyCopy from './AcademyCopy';
import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  Compass,
  GraduationCap,
  Search,
  X,
} from 'lucide-react';
import {
  ALL_COURSES,
  ALL_LESSONS,
} from '../../../content/academy/curriculum';
import { ACADEMY_LINGO, rankLingoResults } from '../../../content/academy/lingo';
import { countLabel } from '../../../lib/format/countLabel.mjs';

const QUICK_CHIPS = Object.freeze([
  'Pot Odds',
  'Position',
  'String Bet',
  'Kickers',
  'PLO',
]);

const GROUP_CAP = 6;

function SearchResultLink({ href, style, children }) {
  return href ? <Link href={href} style={style}>{children}<ArrowRight size={14} color="#00D4FF" aria-hidden="true" /></Link>
    : <div style={style} aria-disabled="true">{children}<span style={{ fontSize: 12, color: '#acc2cf' }}>Locked</span></div>;
}

export default function AcademyCurriculumSearch({ onOpenLingoTerm = null, courseOrder }) {
  const [query, setQuery] = useState('');
  const trimmed = query.trim();
  const normalized = trimmed.toLowerCase();
  const isSearching = normalized.length >= 2;

  const results = useMemo(() => {
    if (!isSearching) {
      return {
        lessons: [],
        totalLessons: 0,
        courses: [],
        totalCourses: 0,
        lingo: [],
        totalLingo: 0,
      };
    }

    const matchedLessons = ALL_LESSONS.filter((l) => {
      const hay = `${l.title} ${l.searchTerms || ''} ${l.courseTitle} ${l.courseNumber} day ${l.day} ${l.id}`.toLowerCase();
      return hay.includes(normalized);
    });

    const matchedCourses = ALL_COURSES.filter((c) => {
      const hay = `${c.title} ${c.labTitle || ''} course ${c.number} ${c.id}`.toLowerCase();
      return hay.includes(normalized);
    });

    const matchedLingo = rankLingoResults(ACADEMY_LINGO, normalized);

    return {
      lessons: matchedLessons.slice(0, GROUP_CAP),
      totalLessons: matchedLessons.length,
      courses: matchedCourses.slice(0, GROUP_CAP),
      totalCourses: matchedCourses.length,
      lingo: matchedLingo.slice(0, GROUP_CAP),
      totalLingo: matchedLingo.length,
    };
  }, [isSearching, normalized]);

  const totalMatches = results.totalLessons + results.totalCourses + results.totalLingo;

  return (
    <section
      aria-label="Search Academy Curriculum And Lingo"
      style={{
        padding: 18,
        borderRadius: 8,
        background: 'rgba(11, 18, 32, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.28)',
        display: 'grid',
        gap: 12,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 7,
            fontSize: 13.5,
            fontWeight: 800,
            color: '#F8FAFC',
          }}
        >
          <Search size={15} color="#00D4FF" aria-hidden="true" />
          <span>Instant Curriculum &amp; Lingo Search</span>
        </div>

        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
          {ALL_LESSONS.length} Lessons · {ALL_COURSES.length} Courses · {ACADEMY_LINGO.length} Lingo Terms
        </span>
      </div>

      {/* Compact Search Input */}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <div style={{ position: 'relative', flex: 1 }}>
          <Search
            size={15}
            color="#94A3B8"
            aria-hidden="true"
            style={{
              position: 'absolute',
              left: 12,
              top: '50%',
              transform: 'translateY(-50%)',
              pointerEvents: 'none',
            }}
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Escape' && (query)) { e.preventDefault(); e.stopPropagation(); setQuery(''); } }}
            aria-label={`Search ${ALL_LESSONS.length} Lessons, ${ALL_COURSES.length} Courses And ${ACADEMY_LINGO.length} Lingo Terms`}
            placeholder={`Search ${ALL_LESSONS.length} Lessons, ${ALL_COURSES.length} Courses & ${ACADEMY_LINGO.length} Lingo Terms (Pot Odds, Button, Flush)...`}
            style={{
              width: '100%',
              minHeight: 44,
              padding: '0 12px 0 36px',
              borderRadius: 6,
              background: '#040D18',
              border: '1px solid rgba(0, 212, 255, 0.35)',
              color: '#F8FAFC',
              fontSize: 16,
              fontWeight: 600,
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>

        {query.length > 0 && (
          <button
            type="button"
            onClick={() => setQuery('')}
            aria-label="Clear Search Query"
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.3)',
              background: '#06101F',
              color: '#E2E8F0',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              flexShrink: 0,
            }}
          >
            <X size={14} aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Quick-Filter Suggestion Chips */}
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
        <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>Try:</span>
        {QUICK_CHIPS.map((chip) => {
          const active = normalized === chip.toLowerCase();
          return (
            <button
              key={chip}
              type="button"
              onClick={() => setQuery(active ? '' : chip)}
              aria-pressed={active}
              style={{
                minHeight: 44,
                padding: '4px 12px',
                borderRadius: 6,
                border: active
                  ? '1px solid #00D4FF'
                  : '1px solid rgba(56, 189, 248, 0.28)',
                background: active ? 'rgba(0, 212, 255, 0.16)' : '#06101F',
                color: active ? '#00D4FF' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {chip}
            </button>
          );
        })}
      </div>

      {/* Inline Instant Results */}
      {isSearching && (
        <div
          role="region"
          aria-live="polite"
          aria-label="Curriculum Search Results"
          style={{
            paddingTop: 10,
            borderTop: '1px solid rgba(148, 163, 184, 0.16)',
            display: 'grid',
            gap: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 12.5, fontWeight: 700, color: '#BAE6FD' }}>
              {countLabel(totalMatches, 'Match', 'Matches')} For &ldquo;{trimmed}&rdquo;
            </span>
            <span style={{ fontSize: 12, color: '#94A3B8' }}>
              Showing Up To {GROUP_CAP} Per Group
            </span>
          </div>

          {totalMatches === 0 ? (
            <div
              style={{
                padding: 14,
                borderRadius: 6,
                background: '#06101F',
                border: '1px solid rgba(148, 163, 184, 0.2)',
                fontSize: 13,
                color: '#CBD5E1',
              }}
            >
              No Lessons, Courses, Or Lingo Terms Matched &ldquo;{trimmed}&rdquo;. Try Pot Odds, Position, String Bet, Kickers, Or PLO.
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 14 }}>
              {/* Matching Lessons */}
              {results.lessons.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#00D4FF',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    <GraduationCap size={14} aria-hidden="true" />
                    <span>
                      Lessons ({results.lessons.length} Of {results.totalLessons})
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {results.lessons.map((lesson) => (
                      <SearchResultLink
                        key={lesson.id}
                        href={courseOrder?.canReadLesson(lesson.id) ? `/hub/training/academy/${lesson.phaseId}/${lesson.courseId}?lesson=${lesson.id}` : null}
                        style={{
                          minHeight: 44,
                          padding: '10px 12px',
                          borderRadius: 6,
                          background: '#06101F',
                          border: '1px solid rgba(0, 212, 255, 0.24)',
                          textDecoration: 'none',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        <div style={{ display: 'grid', gap: 3 }}>
                          <span style={{ fontSize: 12, color: '#38BDF8', fontWeight: 700 }}>
                            Day {lesson.day} · Course {lesson.courseNumber}
                          </span>
                          <strong style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.35 }}>
                            {lesson.title}
                          </strong>
                        </div>
                      </SearchResultLink>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Courses */}
              {results.courses.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#7DD3FC',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    <Compass size={14} aria-hidden="true" />
                    <span>
                      Courses ({results.courses.length} Of {results.totalCourses})
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {results.courses.map((course) => (
                      <SearchResultLink
                        key={course.id}
                        href={courseOrder?.canReadLesson(course.lessons[0].id) ? `/hub/training/academy/${course.phaseId}/${course.id}` : null}
                        style={{
                          minHeight: 44,
                          padding: '10px 12px',
                          borderRadius: 6,
                          background: '#06101F',
                          border: '1px solid rgba(125, 211, 252, 0.28)',
                          textDecoration: 'none',
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                        }}
                      >
                        <div style={{ display: 'grid', gap: 3 }}>
                          <span style={{ fontSize: 12, color: '#BAE6FD', fontWeight: 700 }}>
                            Course {course.number} · {course.days.length === 1 ? 'Day' : 'Days'} {course.days.join('-')}
                          </span>
                          <strong style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.35 }}>
                            {course.title}
                          </strong>
                          <span style={{ fontSize: 12, color: '#94A3B8' }}>
                            Lab: {course.labTitle}
                          </span>
                        </div>
                      </SearchResultLink>
                    ))}
                  </div>
                </div>
              )}

              {/* Matching Lingo Definitions */}
              {results.lingo.length > 0 && (
                <div style={{ display: 'grid', gap: 8 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 12,
                      fontWeight: 800,
                      color: '#60A5FA',
                      textTransform: 'uppercase',
                      letterSpacing: '0.06em',
                    }}
                  >
                    <BookOpen size={14} aria-hidden="true" />
                    <span>
                      Lingo Terms ({results.lingo.length} Of {results.totalLingo})
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                      gap: 8,
                    }}
                  >
                    {results.lingo.map((item) => (
                      <button
                        key={item.slug}
                        type="button"
                        onClick={() => onOpenLingoTerm?.(item)}
                        style={{
                          minHeight: 44,
                          padding: '10px 12px',
                          borderRadius: 6,
                          background: '#06101F',
                          border: '1px solid rgba(96, 165, 250, 0.34)',
                          display: 'grid',
                          gap: 4,
                          textAlign: 'left',
                          cursor: typeof onOpenLingoTerm === 'function' ? 'pointer' : 'default',
                          color: '#F8FAFC',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                          <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{item.term}</strong>
                          <span
                            style={{
                              padding: '2px 6px',
                              borderRadius: 4,
                              background: 'rgba(96, 165, 250, 0.14)',
                              color: '#BAE6FD',
                              fontSize: 12,
                              fontWeight: 700,
                            }}
                          >
                            {item.category}
                          </span>
                        </div>
                        <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.45 }}>
                          <AcademyCopy text={item.shortDef} />
                        </p>
                        {typeof onOpenLingoTerm === 'function' && (
                          <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span>Open In Poker Glossary</span>
                            <ArrowRight size={12} aria-hidden="true" />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
