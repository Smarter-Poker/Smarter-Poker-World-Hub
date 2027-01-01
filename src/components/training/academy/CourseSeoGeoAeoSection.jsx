/**
 * CourseSeoGeoAeoSection.jsx
 * ============================================================================
 * Server-rendered SEO, GEO, AEO & Ecosystem Handoff disclosure mounted on all 20
 * individual /hub/training/academy/[phaseId]/[courseId] course pages.
 *
 * Uses a native <details> disclosure so 100% of the Speakable direct answer
 * (#course-aeo-summary), 5-lesson takeaways, ecosystem links, and 4 FAQs
 * (#course-faq-section) ship in the initial SSR HTML for Googlebot and AI
 * crawlers while keeping the active lesson reader compact and distraction-free
 * on mobile phones.
 *
 * House style: Title Case, borderRadius <= 8, fontSize >= 12, zero em/en dashes,
 * zero $<digit> or ~<digit>.
 * ============================================================================
 */

import AcademyCopy from './AcademyCopy';
import React from 'react';
import Link from 'next/link';

export default function CourseSeoGeoAeoSection({ data = null }) {
  if (!data) return null;
  const lessonSummaries = data.lessonSummaries || [];
  const faqs = data.faqEntries || [];
  const bridge = data.bridge || null;

  return (
    <details
      data-course-seo-geo-aeo="true"
      style={{
        marginTop: 12,
        borderRadius: 8,
        background: 'rgba(6, 16, 31, 0.88)',
        border: '1px solid rgba(56, 189, 248, 0.24)',
      }}
    >
      <summary
        style={{
          minHeight: 44,
          padding: '10px 14px',
          cursor: 'pointer',
          fontSize: 13,
          fontWeight: 800,
          color: '#BAE6FD',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
        }}
      >
        <span>
          Course {data.courseNumber}: {data.courseTitle} Syllabus, Free Tools &amp; FAQ
        </span>
      </summary>

      <div
        style={{
          padding: '4px 16px 16px',
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr)',
          gap: 14,
        }}
      >
        <div id="course-aeo-summary" style={{ display: 'grid', gap: 6 }}>
          <div
            style={{
              fontSize: 12,
              fontWeight: 800,
              color: '#38BDF8',
              letterSpacing: '0.04em',
            }}
          >
            Phase {data.phaseNumber} ({data.daysLabel}) · Always Free Course {data.courseNumber}
          </div>
          <h2
            id="course-aeo-syllabus-heading"
            style={{ margin: 0, fontSize: 17, fontWeight: 900, color: '#F8FAFC', lineHeight: 1.3 }}
          >
            Course {data.courseNumber}: {data.courseTitle} Syllabus, Free Tools &amp; FAQ
          </h2>
          <p style={{ margin: 0, fontSize: 13, color: '#CBD5E1', lineHeight: 1.6 }}>
            Course {data.courseNumber} ({data.courseTitle}) Is Part Of Phase {data.phaseNumber} (
            {data.phaseTitle}) Inside The 100% Free{' '}
            <Link prefetch={false} href="/hub/poker-academy" style={{ color: '#38BDF8', fontWeight: 700 }}>
              Smarter.Poker Zero-To-Hero Poker Academy
            </Link>
            . It Combines {lessonSummaries.length} Bite-Sized Micro-Lessons ({data.estMinutes} Minutes
            Total) With The Interactive {data.labTitle} Lab,{' '}
            <Link
              prefetch={false}
              href="/hub/training/academy/felt-lab"
              style={{ color: '#38BDF8', fontWeight: 700 }}
            >
              The Felt Lab Playable 6-Max Table
            </Link>
            , And The{' '}
            <Link
              prefetch={false}
              href="/hub/poker-academy/lingo"
              style={{ color: '#38BDF8', fontWeight: 700 }}
            >
              Bilingual English &amp; Spanish Poker Lingo Dictionary
            </Link>
            .
          </p>
        </div>

        {lessonSummaries.length > 0 && (
          <div style={{ display: 'grid', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>
              Lesson-By-Lesson Takeaways In Course {data.courseNumber}
            </h3>
            <ol style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
              {lessonSummaries.map((lesson) => (
                <li key={lesson.id} style={{ fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.5 }}>
                  <strong style={{ color: '#F8FAFC' }}>
                    Lesson {lesson.number} (Day {lesson.day}): {lesson.title}:
                  </strong>{' '}
                  {lesson.takeaway}
                  {lesson.publicPath ? (
                    <>
                      {' '}
                      <Link href={lesson.publicPath} style={{ color: '#38BDF8', fontWeight: 700 }}>
                        Read The Free Lesson
                      </Link>
                    </>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        )}

        <nav
          aria-label="Course Ecosystem Handoff And Related Free Tools"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: 8,
          }}
        >
          {data.prevCourse && (
            <Link
              prefetch={false}
              href={data.prevCourse.href}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                background: '#06101F',
                border: '1px solid rgba(148, 163, 184, 0.28)',
                color: '#E2E8F0',
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Previous: Course {data.prevCourse.number} ({data.prevCourse.title})
            </Link>
          )}
          {data.nextCourse && (
            <Link
              prefetch={false}
              href={data.nextCourse.href}
              style={{
                minHeight: 44,
                padding: '0 14px',
                borderRadius: 6,
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                color: '#BAE6FD',
                fontSize: 12.5,
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Next: Course {data.nextCourse.number} ({data.nextCourse.title})
            </Link>
          )}
          {bridge && (
            <>
              <Link
                prefetch={false}
                href={bridge.toolHref}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(125, 211, 252, 0.38)',
                  color: '#BAE6FD',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {bridge.toolLabel}
              </Link>
              <Link
                prefetch={false}
                href={bridge.ecosystemHref}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: '#06101F',
                  border: '1px solid rgba(56, 189, 248, 0.28)',
                  color: '#BAE6FD',
                  fontSize: 12.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                {bridge.ecosystemLabel}
              </Link>
            </>
          )}
        </nav>

        {faqs.length > 0 && (
          <div id="course-faq-section" style={{ display: 'grid', gap: 8 }}>
            <h3 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: '#F8FAFC' }}>
              Frequently Asked Questions About Course {data.courseNumber}
            </h3>
            {faqs.map((item) => (
              <div
                key={item.question}
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  background: '#06101F',
                  border: '1px solid rgba(148, 163, 184, 0.16)',
                  display: 'grid',
                  gap: 4,
                }}
              >
                <strong style={{ fontSize: 12.5, color: '#F8FAFC', lineHeight: 1.4 }}>
                  {item.question}
                </strong>
                <p style={{ margin: 0, fontSize: 12, color: '#CBD5E1', lineHeight: 1.55 }}>
                  <AcademyCopy text={item.answer} />
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
