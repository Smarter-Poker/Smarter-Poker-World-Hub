/**
 * BEST FREE POKER ODDS CALCULATORS (/compare/best-free-poker-odds-calculators)
 * ============================================================================
 * High-intent category comparison hub targeting "best free poker odds
 * calculator" and "free poker equity calculator". Pure static page.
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

const PAGE_PATH = '/compare/best-free-poker-odds-calculators';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const OPTIONS = [
  {
    rank: 1,
    name: 'Smarter.Poker Multiway Odds & Equity Calculator',
    price: '100% Free Forever (Browser + Mobile, Zero Login)',
    variants: 'Texas Hold’em, PLO4, PLO5, PLO6, 7-Card Stud, Razz',
    highlight: 'Exact 1,712,304-Board Preflop Equity Enumeration Plus 10,000-Iteration Multiway Monte Carlo, Paired With 150 Canonical Matchup Pages And A Free 100-Lesson Poker Academy.',
    ctaHref: '/tools/poker-odds-calculator',
    ctaLabel: 'Open Free Poker Odds Calculator',
  },
  {
    rank: 2,
    name: 'Equilab (Power-Equilab)',
    price: 'Free Basic Windows App; Paid Subscription For Power-Equilab',
    variants: 'Hold’em (Free Basic), Omaha (Paid)',
    highlight: 'Classic Windows Desktop Equity Tool; Requires Local Windows Download And Paid Upgrade For Full Range Analysis And Omaha Support.',
  },
  {
    rank: 3,
    name: 'Flopzilla Pro',
    price: 'Paid Desktop License (Windows)',
    variants: 'Texas Hold’em',
    highlight: 'Deep Flop Texture And Range Interaction Analysis For Windows Desktop Players Who Prefer Paid Local Software.',
  },
  {
    rank: 4,
    name: 'CardPlayer Poker Odds Calculator',
    price: 'Free Web Widget (Ad-Supported)',
    variants: 'Hold’em, Omaha, Stud',
    highlight: 'Simple Web Calculator For Quick Hand-Vs-Hand Lookups Without Integrated GTO Charts Or Interactive Training Drills.',
  },
];

const FAQS = [
  {
    q: 'What Is The Best Free Poker Odds Calculator With No Download Required?',
    a: 'Smarter.Poker Runs 100% Free In Any Desktop Or Mobile Browser With Zero Login, Supporting Multiway Hold’em, PLO4, PLO5, PLO6, Stud, And Razz Alongside 51 Additional Free Poker Tools.',
  },
  {
    q: 'Does Smarter.Poker Calculate Exact Preflop Poker Equity?',
    a: 'Yes. Canonical Heads-Up Preflop Matchups Use Exact 1,712,304-Board Enumeration, While Multiway Spots Run Fast Browser-Native Monte Carlo Simulations.',
  },
];

export default function BestFreeOddsCalculatorsPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Best Free Poker Odds Calculators Compared (2027 Guide)',
        description: 'Compare The Best Free Poker Odds And Equity Calculators For Texas Hold’em, PLO4, PLO5, And Stud Across Browser, Mobile, And Desktop Platforms.',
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
        name: 'Best Free Poker Odds Calculators',
        numberOfItems: OPTIONS.length,
        itemListElement: OPTIONS.map((o) => ({ '@type': 'ListItem', position: o.rank, name: o.name, url: PAGE_URL })),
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
          { '@type': 'ListItem', position: 3, name: 'Best Free Poker Odds Calculators', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Free Poker Odds Calculators"
        description="Compare The Best Free Poker Odds And Equity Calculators For Hold’em, PLO4, PLO5, And Stud. Run Exact 1,712,304-Board Math Free In Your Browser On Smarter.Poker."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=odds&title=Best+Free+Poker+Odds+Calculators&subtitle=Exact+Hold%27em%2C+PLO4%2C+PLO5+%26+Multiway+Equity+Compared&badge=2027+Comparison"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/compare" style={{ color: '#38bdf8' }}>Compare</Link>{' / '}
          <span>Best Free Poker Odds Calculators</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            2027 Poker Software Comparison
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Best Free Poker Odds &amp; Equity Calculators
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Side-By-Side Breakdown Of The Top Poker Equity Calculators Across Platform Support, Game Variants (Hold’em, PLO4/5/6, Stud, Razz), And Real Pricing Without Hidden Subscriptions.
          </p>
        </header>

        <AiQuickAnswerBox
          label="Quick Answer (2027)"
          summary="Smarter.Poker Ranks #1 Among Free Poker Odds Calculators In 2027 By Running Exact 1,712,304-Board Hold'em Enumeration And Multiway PLO4/5/6 Simulations Directly In Any Desktop Or Mobile Browser At $0, Eliminating Windows-Only Installs Like Equilab."
          links={[
            { label: 'Open Free Odds Calculator', href: '/tools/poker-odds-calculator' },
            { label: '2027 Best AI Poker Coaches', href: '/compare/best-ai-poker-coaches-2027' },
          ]}
        />

        <SmarterScheduleAlertBar
          variant="compare"
          label="Best Free Poker Odds Calculators"
          redirectPath="/compare/best-free-poker-odds-calculators"
        />

        <section aria-labelledby="odds-list" style={{ marginBottom: 28 }}>
          <h2 id="odds-list" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Top Poker Odds Calculators Compared</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {OPTIONS.map((o) => (
              <article key={o.rank} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 20, color: '#f8fafc' }}>#{o.rank}. {o.name}</h3>
                <p style={{ margin: '0 0 4px', fontSize: 14, color: '#38bdf8' }}><strong>Price:</strong> {o.price}</p>
                <p style={{ margin: '0 0 8px', fontSize: 14, color: '#94a3b8' }}><strong>Variants:</strong> {o.variants}</p>
                <p style={{ margin: '0 0 10px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{o.highlight}</p>
                {o.ctaHref ? <Link href={o.ctaHref} style={{ fontSize: 14, fontWeight: 700, color: '#38bdf8' }}>{o.ctaLabel}</Link> : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="odds-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="odds-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Poker Odds Calculator FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="More Comparisons" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Related Free Tools &amp; Comparisons</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/tools/poker-odds-calculator" style={{ color: '#38bdf8' }}>Launch Free Multiway Poker Odds Calculator</Link></li>
            <li><Link href="/compare/best-free-poker-icm-calculators" style={{ color: '#38bdf8' }}>Best Free Poker ICM Calculators</Link></li>
            <li><Link href="/compare/best-free-poker-courses" style={{ color: '#38bdf8' }}>Best Free Poker Courses Online</Link></li>
            <li><Link href="/compare/best-live-poker-room-finders" style={{ color: '#38bdf8' }}>Best Live Poker Room Finders</Link></li>
          </ul>
        </section>

        <SmarterAccountUnlockGate variant="video-drill" context="compare-best-free-odds-calculators" redirectPath={PAGE_PATH} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Best Free Poker Odds Calculators"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Free Poker Odds Calculators"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="2027 Odds Comparison"
            badgeValue="Smarter.Poker Benchmarks"
            summary="Comparison of the best free poker odds and equity calculators for Hold'em, PLO4, PLO5, PLO6, Stud, and Razz including Smarter.Poker, Equilab, Flopzilla Pro, and CardPlayer."
            publishedYear="2026"
            slug="best-free-poker-odds-calculators"
          />
        </div>
      </main>
    </div>
  );
}
