import { academyCounts } from '../../src/content/academy/publicCounts.mjs';
/**
 * Category-Defining Comparison Guide:
 * /compare/free-poker-academy-vs-paid-poker-courses
 * ============================================================================
 * Compares Smarter.Poker Zero-To-Hero Poker Academy (100% Free Forever, 5 Phases,
 * 20 Courses, 100 Micro-Lessons, 10 Skill Labs, Playable 6-Max Felt Lab, 143-Term
 * Bilingual EN/ES Lingo, 316 Server-Graded Questions, Verifiable Certificate)
 * against generic Paywalled Video Subscription Libraries and Static Poker Blogs.
 *
 * House style: Title Case headings, <= 44 raw title chars, zero em/en dashes,
 * zero $<digit> or ~<digit>, zero unverified competitor claims.
 * ============================================================================
 */

import AcademyCopy from '../../src/components/training/academy/AcademyCopy';
import referenceStyles from '../../src/components/training/academy/AcademyReference.module.css';
import React from 'react';
import Link from 'next/link';
import SEOHead, { schemas } from '../../src/components/seo/SEOHead';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  POKER_ACADEMY_COMPARISON_ROWS,
  POKER_ACADEMY_FELT_LAB_PATH,
  POKER_ACADEMY_LINGO_PATH,
  POKER_ACADEMY_PATH,
  SITE_URL,
} from '../../src/lib/seo/pokerAcademySeo.mjs';
import { ACADEMY_PHASES } from '../../src/content/academy/curriculum.js';

const CANONICAL_PATH = '/compare/free-poker-academy-vs-paid-poker-courses';
const CANONICAL_URL = `${SITE_URL}${CANONICAL_PATH}`;
const PAGE_TITLE = 'Free Poker Academy Vs Paid Poker Courses';
const PAGE_DESC =
  'Compare Smarter.Poker Always-Free 100-Lesson Interactive Poker Academy & Playable 6-Max Felt Lab Against Paid Video Subscriptions And Static Poker Blogs.';

const COMPARE_ACADEMY_FAQS = [
  {
    question: 'What Makes Smarter.Poker Zero-To-Hero Academy Different From Paid Video Poker Courses?',
    answer:
      `Paid Video Coaching Libraries Primarily Stream Passive Lectures Behind Recurring Monthly Paywalls. Smarter.Poker Academy Is 100% Free Forever And Pairs 20 Structured Courses And 100 Micro-Lessons With 10 Interactive Skill Labs, The Felt Lab Playable 6-Max Coaching Table, A ${academyCounts.glossary}-Term Bilingual English And Spanish Lingo Dictionary, ${academyCounts.official} Official Questions And ${academyCounts.diagnostic} Optional Diagnostic Questions, And A Publicly Verifiable Graduate Certificate.`,
  },
  {
    question: 'Does Smarter.Poker Academy Require A Credit Card Or Free Trial Cancellation?',
    answer:
      'No. Every Phase, Course, Narrated Coaching Video, Skill Lab, And Felt Lab Practice Pack At https://smarter.poker/hub/poker-academy Is Free Forever With Zero Credit Card Prompt And Zero Subscription Upsells.',
  },
  {
    question: 'Can Beginners Practice Actual 6-Max Hands Inside The Free Course?',
    answer:
      'Yes. The Felt Lab (/hub/training/academy/felt-lab) Places Learners At A Playable 6-Max Table With Play Credits And Step-By-Step Training Wheels Overlays That Explain Seat Position, Pot Odds, And Street Decisions Live.',
  },
];

export async function getServerSideProps({ res }) {
  setPublicSeoHtmlCache(res);
  return { props: {} };
}

export default function FreePokerAcademyVsPaidCoursesPage() {
  const jsonLd = [
    schemas.organization,
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${CANONICAL_URL}#webpage`,
      url: CANONICAL_URL,
      name: PAGE_TITLE,
      description: PAGE_DESC,
      inLanguage: 'en-US',
      isPartOf: { '@id': `${SITE_URL}/#website` },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', '#compare-academy-summary', '#compare-academy-faq'],
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_URL },
        { '@type': 'ListItem', position: 2, name: 'Comparisons', item: `${SITE_URL}/compare` },
        { '@type': 'ListItem', position: 3, name: PAGE_TITLE, item: CANONICAL_URL },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: COMPARE_ACADEMY_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040B16', color: '#F8FAFC' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical={CANONICAL_PATH}
        ogImage="/api/og/tool-card?tool=compare&title=Free%20Poker%20Academy%20Vs%20Paid%20Courses&subtitle=100%25%20Always%20Free%20%C2%B7%2020%20Courses%20%C2%B7%20100%20Lessons%20%C2%B7%20Playable%206-Max%20Felt%20Lab"
        jsonLd={jsonLd}
      />
      <UniversalHeader />

      <main
        className={referenceStyles.reference}
        style={{
          maxWidth: 1080,
          margin: '0 auto',
          padding: '28px 16px 64px',
          display: 'grid',
          gap: 22,
        }}
      >
        <nav aria-label="Breadcrumb" style={{ fontSize: 'var(--academy-copy)', color: '#94A3B8' }}>
          <Link href="/" style={{ color: '#38BDF8', textDecoration: 'none' }}>Home</Link>
          {' / '}
          <Link href="/compare" style={{ color: '#38BDF8', textDecoration: 'none' }}>Comparisons</Link>
          {' / '}
          <span>Free Poker Academy Vs Paid Poker Courses</span>
        </nav>

        <header
          id="compare-academy-summary"
          style={{
            padding: '22px 20px',
            background: '#081426',
            border: '1px solid rgba(56, 189, 248, 0.3)',
            display: 'grid',
            gap: 12,
          }}
        >
          <div style={{ fontSize: 'var(--academy-detail)', fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.07em' }}>
            2026 Curriculum Architecture Comparison · Play-Credit Educational Platform
          </div>
          <h1 style={{ margin: 0, fontSize: 'var(--academy-heading)', fontWeight: 900, lineHeight: 1.2 }}>
            Free Zero-To-Hero Poker Academy Vs Paid Poker Courses &amp; Static Blogs
          </h1>
          <p style={{ margin: 0, fontSize: 'var(--academy-copy)', color: '#CBD5E1', lineHeight: 1.65 }}>
            Most Online Poker Learners Face A Choice Between Disconnected Free Blog Articles Or
            Expensive Video Coaching Subscriptions Built Around Passive Lecture Playback.{' '}
            <Link href={POKER_ACADEMY_PATH} style={{ color: '#38BDF8', fontWeight: 800 }}>
              Smarter.Poker Zero-To-Hero Poker Academy
            </Link>{' '}
            Eliminates That Trade-Off With An Always-Free 30-Day Interactive Curriculum Combining 5
            Phases, 20 Courses, 100 Micro-Lessons, 10 Hands-On Labs,{' '}
            <Link href={POKER_ACADEMY_FELT_LAB_PATH} style={{ color: '#38BDF8', fontWeight: 800 }}>
              The Felt Lab Playable 6-Max Table
            </Link>
            , And The{' '}
            <Link href={POKER_ACADEMY_LINGO_PATH} style={{ color: '#38BDF8', fontWeight: 800 }}>
              {academyCounts.glossary}-Term Bilingual English &amp; Spanish Lingo Dictionary
            </Link>
            .
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href={POKER_ACADEMY_PATH}
              style={{
                minHeight: 44,
                padding: '0 18px',
                background: '#00D4FF',
                color: '#06101F',
                fontSize: 'var(--academy-copy)',
                fontWeight: 900,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Start Free 20-Course Poker Academy
            </Link>
            <Link
              href={POKER_ACADEMY_FELT_LAB_PATH}
              style={{
                minHeight: 44,
                padding: '0 16px',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#BAE6FD',
                fontSize: 'var(--academy-copy)',
                fontWeight: 800,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
              }}
            >
              Launch Playable 6-Max Felt Lab
            </Link>
          </div>
        </header>

        <SmarterScheduleAlertBar
          variant="compare"
          label="Free Poker Academy Vs Paid Poker Courses"
          redirectPath="/compare/free-poker-academy-vs-paid-poker-courses"
        />

        <section
          aria-labelledby="side-by-side-matrix-heading"
          style={{
            padding: '20px',
            background: '#081426',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            display: 'grid',
            gap: 12,
          }}
        >
          <h2 id="side-by-side-matrix-heading" style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900 }}>
            Side-By-Side Poker Learning Architecture Matrix
          </h2>
          <div style={{ overflowX: 'auto' }}>
            <table className={referenceStyles.matrix} role="table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 'var(--academy-copy)' }}>
              <thead role="rowgroup">
                <tr role="row" style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.3)', textAlign: 'left' }}>
                  <th role="columnheader" style={{ padding: '10px', color: '#38BDF8' }}>Capability</th>
                  <th role="columnheader" style={{ padding: '10px', color: '#86EFAC' }}>Smarter.Poker Academy</th>
                  <th role="columnheader" style={{ padding: '10px', color: '#94A3B8' }}>Paywalled Video Libraries</th>
                  <th role="columnheader" style={{ padding: '10px', color: '#94A3B8' }}>Static Poker Blogs</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {POKER_ACADEMY_COMPARISON_ROWS.map((row) => (
                  <tr role="row" key={row.capability} style={{ borderBottom: '1px solid rgba(148, 163, 184, 0.14)' }}>
                    <td role="cell" data-label="Capability" style={{ padding: '10px', fontWeight: 800, color: '#F8FAFC' }}>{row.capability}</td>
                    <td role="cell" data-label="Smarter.Poker Academy" style={{ padding: '10px', fontWeight: 700, color: '#DCFCE7' }}>{row.academy}</td>
                    <td role="cell" data-label="Paywalled Video Libraries" style={{ padding: '10px', color: '#94A3B8' }}>{row.paidVideoSites}</td>
                    <td role="cell" data-label="Static Poker Blogs" style={{ padding: '10px', color: '#94A3B8' }}>{row.staticBlogs}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section
          aria-labelledby="included-phases-heading"
          style={{
            padding: '20px',
            background: '#081426',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            display: 'grid',
            gap: 12,
          }}
        >
          <h2 id="included-phases-heading" style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900 }}>
            All 5 Phases &amp; 20 Interactive Courses Included Free
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
            {ACADEMY_PHASES.map((phase) => (
              <div
                key={phase.id}
                style={{
                  padding: '14px',
                  background: '#040B16',
                  border: '1px solid rgba(56, 189, 248, 0.22)',
                  display: 'grid',
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 'var(--academy-detail)', fontWeight: 800, color: '#38BDF8' }}>
                  Phase {phase.number} · {phase.daysLabel}
                </div>
                <strong style={{ fontSize: 'var(--academy-copy)', color: '#F8FAFC' }}>{phase.title}</strong>
                <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 6 }}>
                  {phase.courses.map((c) => (
                    <li key={c.id} style={{ fontSize: 'var(--academy-copy)' }}>
                      <Link
                        href={`/hub/training/academy/${phase.id}/${c.id}`}
                        style={{ color: '#BAE6FD', textDecoration: 'none', fontWeight: 700 }}
                      >
                        Course {c.number}: {c.title}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section
          id="compare-academy-faq"
          style={{
            padding: '20px',
            background: '#081426',
            border: '1px solid rgba(148, 163, 184, 0.22)',
            display: 'grid',
            gap: 12,
          }}
        >
          <h2 style={{ margin: 0, fontSize: 'var(--academy-subheading)', fontWeight: 900 }}>
            Frequently Asked Questions: Free Poker Academy Vs Paid Courses
          </h2>
          {COMPARE_ACADEMY_FAQS.map((item) => (
            <div key={item.question} style={{ padding: '12px 14px', background: '#040B16', display: 'grid', gap: 4 }}>
              <strong style={{ fontSize: 'var(--academy-copy)', color: '#F8FAFC' }}>{item.question}</strong>
              <p style={{ margin: 0, fontSize: 'var(--academy-copy)', color: '#CBD5E1', lineHeight: 1.6 }}>
                <AcademyCopy text={item.answer} />
              </p>
            </div>
          ))}
        </section>

        <div>
          <SmarterAccountUnlockGate
            variant="dataset-export"
            context="compare-academy"
            redirectPath={CANONICAL_PATH}
          />
        </div>
      </main>
    </div>
  );
}
