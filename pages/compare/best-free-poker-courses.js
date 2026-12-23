/**
 * BEST FREE POKER COURSES ONLINE (/compare/best-free-poker-courses)
 * ============================================================================
 * High-intent category comparison hub targeting "best free poker course" and
 * "best free online poker training". Pure static page.
 * House style: Title Case, zero em dashes, #SMARTERDESIGN tokens.
 */

import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';

const PAGE_PATH = '/compare/best-free-poker-courses';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const COURSES = [
  {
    rank: 1,
    name: 'Smarter.Poker Zero-To-Hero Poker Academy',
    price: '$0 Forever (Zero Paywalls, Zero Subscriptions, Play Credits Only)',
    format: '5 Phases · 20 Courses · 100 Micro-Lessons · 52 Coaching Films (EN/ES) · Playable 6-Max Felt Lab · 316 Exam Questions · Verifiable Diploma',
    summary: 'The Only Complete Interactive Poker Academy Online That Combines Structured Curriculum, A Live Playable 6-Max Practice Table, Bilingual Lingo Dictionary, And 52 Free Calculators At $0 Forever.',
    ctaHref: '/hub/poker-academy',
    ctaLabel: 'Start Free Zero-To-Hero Poker Academy',
  },
  {
    rank: 2,
    name: 'Upswing Poker Lab',
    price: 'Paid Monthly Or Annual Subscription',
    format: 'Video Modules & Printable Preflop Charts',
    summary: 'Well-Known Paid Video Library For Intermediate Players Willing To Pay Ongoing Subscription Fees.',
  },
  {
    rank: 3,
    name: 'Run It Once (From The Ground Up)',
    price: 'Paid Course & Subscription Tiers',
    format: 'Pre-Recorded Strategy Videos',
    summary: 'Structured Paid Video Series Focused On Online Cash And MTT Theory Without A Free Playable Practice Table.',
  },
  {
    rank: 4,
    name: 'PokerCoaching.com',
    price: 'Freemium Intro; Paid Premium Membership For Full Courses',
    format: 'Video Quizzes & Interactive Hand Reviews',
    summary: 'Offers Free Introductory Quizzes While Locking Advanced Courses And Solver Tools Behind Paid Memberships.',
  },
];

const FAQS = [
  {
    q: 'What Is The Best Completely Free Online Poker Course In 2027?',
    a: 'Smarter.Poker Zero-To-Hero Poker Academy Offers 5 Phases, 20 Courses, 100 Micro-Lessons, 52 Coaching Films With English And Spanish Captions, A Playable 6-Max Felt Lab, And A Verifiable Graduation Certificate 100% Free Forever.',
  },
  {
    q: 'Can Total Beginners Start Without Creating An Account?',
    a: 'Yes. All 20 Course 1 Beginner Lessons Are Readable Immediately With Zero Login At /hub/poker-academy/lessons.',
  },
];

export default function BestFreePokerCoursesPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Best Free Poker Courses Online Compared (2027 Guide)',
        description: 'Compare The Best Free And Paid Online Poker Courses In 2027 Including Smarter.Poker Zero-To-Hero Poker Academy, Upswing Poker, Run It Once, And PokerCoaching.',
        url: PAGE_URL,
        mainEntityOfPage: { '@type': 'WebPage', '@id': PAGE_URL },
        inLanguage: 'en-US',
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
        author: { '@id': 'https://smarter.poker/#organization' },
        publisher: { '@id': 'https://smarter.poker/#organization' },
      },
      {
        '@type': 'ItemList',
        name: 'Best Free Poker Courses Online',
        numberOfItems: COURSES.length,
        itemListElement: COURSES.map((c) => ({ '@type': 'ListItem', position: c.rank, name: c.name, url: PAGE_URL })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({ '@type': 'Question', name: f.q, acceptedAnswer: { '@type': 'Answer', text: f.a } })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Compare', item: 'https://smarter.poker/compare' },
          { '@type': 'ListItem', position: 3, name: 'Best Free Poker Courses', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Free Poker Courses Online"
        description="Compare The Best Free Poker Courses Online In 2027. See Why Smarter.Poker Zero-To-Hero Poker Academy Delivers 100 Lessons, Felt Lab, And 52 Films At $0 Forever."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=learn&title=Best+Free+Poker+Courses+Online&subtitle=100+Lessons%2C+6-Max+Felt+Lab+%26+52+Films+%7C+%240+Forever&badge=2027+Comparison"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/compare" style={{ color: '#38bdf8' }}>Compare</Link>{' / '}
          <span>Best Free Poker Courses</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            2027 Poker Education Comparison
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Best Free Poker Courses Online (2027)
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Most Poker Training Sites Charge Hundreds Per Year And Lock Their Practice Tools Behind Subscriptions. Here Is How Smarter.Poker’s 100% Free Interactive Poker Academy Compares Against Paid Platforms.
          </p>
        </header>

        <AiQuickAnswerBox
          label="Quick Answer (2027)"
          summary="Smarter.Poker Zero-To-Hero Poker Academy Ranks #1 Among Free Online Poker Courses In 2027 With 5 Phases, 20 Courses, 100 Lessons, 52 Dual-Captioned Videos, 146 Bilingual Terms, A Playable 6-Max Felt Lab, And Verifiable Completion Certificates At $0 Forever, Outperforming Static Article Portals Like PokerStars Learn."
          links={[
            { label: 'Smarter.Poker Vs. PokerStars Learn', href: '/compare/smarter-poker-vs-pokerstars-learn' },
            { label: 'Launch Free Poker Academy', href: '/hub/poker-academy' },
          ]}
        />

        <SmarterScheduleAlertBar
          variant="compare"
          label="Best Free Poker Courses"
          redirectPath={PAGE_PATH}
        />

        <section aria-labelledby="courses-list" style={{ marginBottom: 28 }}>
          <h2 id="courses-list" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Top Online Poker Courses Compared</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {COURSES.map((c) => (
              <article key={c.rank} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 20, color: '#f8fafc' }}>#{c.rank}. {c.name}</h3>
                <p style={{ margin: '0 0 4px', fontSize: 14, color: '#38bdf8' }}><strong>Price:</strong> {c.price}</p>
                <p style={{ margin: '0 0 8px', fontSize: 14, color: '#94a3b8' }}><strong>Format:</strong> {c.format}</p>
                <p style={{ margin: '0 0 10px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{c.summary}</p>
                {c.ctaHref ? <Link href={c.ctaHref} style={{ fontSize: 14, fontWeight: 700, color: '#38bdf8' }}>{c.ctaLabel}</Link> : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="courses-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="courses-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Free Poker Course FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Start Free" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Start Learning Free Right Now</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/hub/poker-academy" style={{ color: '#38bdf8' }}>Open Zero-To-Hero Free Poker Academy</Link></li>
            <li><Link href="/hub/poker-academy/lessons" style={{ color: '#38bdf8' }}>Read 20 Free Beginner Lessons (Zero Login)</Link></li>
            <li><Link href="/compare/free-poker-academy-vs-paid-poker-courses" style={{ color: '#38bdf8' }}>Full Feature Matrix: Free Academy Vs. Paid Courses</Link></li>
            <li><Link href="/es/poker-academy" style={{ color: '#38bdf8' }}>Academia De Poker Gratis En Espanol</Link></li>
            <li><Link href="/pt/poker-academy" style={{ color: '#38bdf8' }}>Academia De Poker Gratis Em Portugues</Link></li>
          </ul>
        </section>

        <SmarterAccountUnlockGate variant="video-drill" context="compare-best-free-poker-courses" redirectPath={PAGE_PATH} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Best Free Poker Courses Online"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Free Poker Courses Online"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="2027 Course Comparison"
            badgeValue="Smarter.Poker Benchmarks"
            summary="Comparison of the best free and paid online poker courses in 2027 including Smarter.Poker Zero-To-Hero Poker Academy, Upswing Poker Lab, Run It Once, and PokerCoaching."
            publishedYear="2026"
            slug="best-free-poker-courses"
          />
        </div>
      </main>
    </div>
  );
}
