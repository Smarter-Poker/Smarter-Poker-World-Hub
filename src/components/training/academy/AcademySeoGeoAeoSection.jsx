import { academyCounts } from '../../../content/academy/publicCounts.mjs';
/**
 * AcademySeoGeoAeoSection.jsx
 * ============================================================================
 * Ultra-lean server-rendered SEO, GEO & AEO discovery block for /hub/poker-academy.
 * Receives comparison rows, sample Practice Problems, regional live-cardroom GEO
 * bridges, and AEO FAQs from getServerSideProps so zero static copy bloats the
 * client JS bundle while 100% of the syllabus, comparison table, sample quiz
 * problems, Bilingual Lingo bridge, GEO links, and FAQs render in SSR HTML.
 *
 * House style: Title Case, zero em/en dashes, zero $<digit> or ~<digit>.
 * ============================================================================
 */

import AcademyCopy from './AcademyCopy';
import React from 'react';
import Link from 'next/link';
import { ACADEMY_PHASES } from '../../../content/academy/curriculum';

export default function AcademySeoGeoAeoSection({ data = null }) {
  const comparisonRows = data?.comparisonRows || [];
  const regionalLinks = data?.regionalLinks || [];
  const faqs = data?.faqEntries || [];
  const sampleProblems = data?.sampleProblems || [];

  return (
    <section
      data-academy-seo-geo-aeo="true"
      aria-labelledby="academy-syllabus-directory-heading"
      style={{
        padding: '18px 16px',
        borderRadius: 8,
        background: 'rgba(6, 16, 31, 0.86)',
        border: '1px solid rgba(56, 189, 248, 0.24)',
        display: 'grid',
        gridTemplateColumns: 'minmax(0, 1fr)',
        gap: 16,
      }}
    >
      <div id="academy-aeo-summary" style={{ display: 'grid', gap: 6 }}>
        <div
          style={{
            fontSize: 12,
            fontWeight: 800,
            color: '#38BDF8',
            textTransform: 'uppercase',
            letterSpacing: '0.07em',
          }}
        >
          Free Interactive Lessons · Play Credits Only
        </div>
        <h2
          id="academy-syllabus-directory-heading"
          style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#F8FAFC', lineHeight: 1.3 }}
        >
          Complete 30-Day Poker Academy Syllabus, Live Cardroom Guide &amp; Course Directory
        </h2>
        <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.6 }}>
          Learn Texas Hold’em In The Free 30-Day Poker Academy. The Five Phases Include 20 Courses,
          100 Lessons And 10 Practice Labs. You Can Also Explore{' '}
          <Link href="/hub/training/academy/felt-lab" style={{ color: '#38BDF8', fontWeight: 700 }}>
            The Felt Lab Playable 6-Max Coaching Table
          </Link>
          , The{' '}
          <Link href="/hub/poker-academy/lingo" style={{ color: '#38BDF8', fontWeight: 700 }}>
            {academyCounts.glossary}-Term Bilingual English And Spanish Poker Lingo Dictionary
          </Link>
          , And The{' '}
          <Link href="/hub/poker-academy/lessons" style={{ color: '#38BDF8', fontWeight: 700 }}>
            20 Free Beginner Lessons On How To Play Poker
          </Link>
          . The Academy Includes {academyCounts.official} Official Questions And {academyCounts.diagnostic} Optional Diagnostic Questions. Graduates Can Share A Verifiable Diploma.
        </p>
      </div>

      <nav aria-label="Poker Academy 20-Course Syllabus" style={{ display: 'grid', gap: 10 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))',
            gap: 10,
          }}
        >
          {ACADEMY_PHASES.map((phase) => (
            <div
              key={phase.id}
              style={{
                padding: 12,
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.78)',
                border: '1px solid rgba(148, 163, 184, 0.18)',
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>
                Phase {phase.number} · {phase.daysLabel}
              </div>
              <strong style={{ fontSize: 14.5, color: '#F8FAFC', lineHeight: 1.3 }}>
                {phase.title}
              </strong>
              <ul style={{ margin: 0, paddingLeft: 16, display: 'grid', gap: 6, listStyle: 'disc' }}>
                {phase.courses.map((course) => (
                  <li key={course.id} style={{ fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.4 }}>
                    <Link
                      href={`/hub/training/academy/${phase.id}/${course.id}`}
                      style={{
                        color: '#BAE6FD',
                        fontWeight: 700,
                        textDecoration: 'none',
                        minHeight: 44,
                        display: 'inline-flex',
                        alignItems: 'center',
                      }}
                    >
                      Course {course.number}: {course.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </nav>

      <details
        style={{
          padding: '10px 12px',
          borderRadius: 8,
          background: 'rgba(15, 23, 42, 0.65)',
          border: '1px solid rgba(148, 163, 184, 0.18)',
        }}
      >
        <summary
          style={{
            minHeight: 44,
            display: 'flex',
            alignItems: 'center',
            cursor: 'pointer',
            fontSize: 13.5,
            fontWeight: 800,
            color: '#86DAFF',
          }}
        >
          Academy Features, Sample Practice Problems, Regional Guides &amp; FAQ
        </summary>

        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16, paddingTop: 12 }}>
          {comparisonRows.length > 0 && (
            <div style={{ overflowX: 'auto' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: 12.5,
                  color: '#E2E8F0',
                }}
              >
                <thead>
                  <tr style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.28)', textAlign: 'left' }}>
                    <th style={{ padding: '8px 10px', color: '#38BDF8' }}>Feature</th>
                    <th style={{ padding: '8px 10px', color: '#BAE6FD' }}>Smarter.Poker Academy</th>
                    <th style={{ padding: '8px 10px', color: '#94A3B8' }}>Paid Video Sites</th>
                    <th style={{ padding: '8px 10px', color: '#94A3B8' }}>Static Poker Blogs</th>
                  </tr>
                </thead>
                <tbody>
                  {comparisonRows.map((row) => (
                    <tr
                      key={row.capability}
                      style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.14)' }}
                    >
                      <td style={{ padding: '8px 10px', fontWeight: 700, color: '#F8FAFC' }}>
                        {row.capability}
                      </td>
                      <td style={{ padding: '8px 10px', color: '#E0F2FE', fontWeight: 600 }}>
                        {row.academy}
                      </td>
                      <td style={{ padding: '8px 10px', color: '#94A3B8' }}>{row.paidVideoSites}</td>
                      <td style={{ padding: '8px 10px', color: '#94A3B8' }}>{row.staticBlogs}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {sampleProblems.length > 0 && (
            <div id="academy-practice-problems" style={{ display: 'grid', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#F8FAFC' }}>
                Sample Questions With Answers (1 Per Phase)
              </h3>
              {sampleProblems.map((prob) => (
                <div
                  key={prob.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 6,
                    background: '#06101F',
                    border: '1px solid rgba(125, 211, 252, 0.22)',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#7DD3FC' }}>
                    {prob.phaseLabel}
                  </span>
                  <strong style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.4 }}>
                    {prob.question}
                  </strong>
                  <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.55 }}>
                    {prob.acceptedAnswer}
                  </p>
                </div>
              ))}
            </div>
          )}

          {regionalLinks.length > 0 && (
            <div style={{ display: 'grid', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#F8FAFC' }}>
                Live Cardroom, Bilingual Lingo &amp; Regional Poker Readiness Guides
              </h3>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))',
                  gap: 8,
                }}
              >
                {regionalLinks.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    style={{
                      minHeight: 44,
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: '#06101F',
                      border: '1px solid rgba(56, 189, 248, 0.22)',
                      textDecoration: 'none',
                      display: 'grid',
                      gap: 3,
                    }}
                  >
                    <span style={{ fontSize: 12.5, fontWeight: 800, color: '#BAE6FD' }}>
                      {item.region}
                    </span>
                    <span style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.35 }}>
                      {item.focus}
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}

          {faqs.length > 0 && (
            <div id="academy-faq-section" style={{ display: 'grid', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: 14.5, fontWeight: 800, color: '#F8FAFC' }}>
                Frequently Asked Questions About Smarter.Poker Academy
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
                  <strong style={{ fontSize: 13, color: '#F8FAFC', lineHeight: 1.4 }}>
                    {item.question}
                  </strong>
                  <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.55 }}>
                    <AcademyCopy text={item.answer} />
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </details>
    </section>
  );
}
