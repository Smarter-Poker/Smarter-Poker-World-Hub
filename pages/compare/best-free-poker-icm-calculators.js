/**
 * BEST FREE POKER ICM CALCULATORS (/compare/best-free-poker-icm-calculators)
 * ============================================================================
 * High-intent category comparison hub targeting "best free poker ICM
 * calculator" and "free tournament push fold calculator". Pure static page.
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

const PAGE_PATH = '/compare/best-free-poker-icm-calculators';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const OPTIONS = [
  {
    rank: 1,
    name: 'Smarter.Poker Malmuth-Harville ICM & Final Table Suite',
    price: '100% Free Forever (Zero Calculation Limits, Zero Login)',
    highlight: 'Exact Malmuth-Harville ICM Prize Equity, Bubble Factor, Push/Fold Charts, Final Table Chop Deals, And Interactive Final Table Simulator Free In Any Browser.',
    ctaHref: '/tools/icm-calculator',
    ctaLabel: 'Open Free ICM Calculator',
  },
  {
    rank: 2,
    name: 'ICMIZER 3',
    price: 'Limited Daily Free Hands; Paid Subscription Required For Full Access',
    highlight: 'Popular Paid Pre-Flop Nash Equilibrium And ICM Trainer With Daily Cap On Free Calculations.',
  },
  {
    rank: 3,
    name: 'HoldemResources Calculator (HRC)',
    price: 'Paid Desktop Subscription',
    highlight: 'Advanced Multi-Way Bounty And Post-Flop ICM Solver Built For Dedicated High-Volume MTT Professionals.',
  },
];

const FAQS = [
  {
    q: 'What Is The Best Free Poker ICM Calculator With Unlimited Runs?',
    a: 'Smarter.Poker Offers Unlimited Free Malmuth-Harville ICM Equity, Bubble Factor, And Final Table Chop Calculations Directly In Your Browser With Zero Paywall.',
  },
  {
    q: 'When Should Tournament Players Use An ICM Calculator?',
    a: 'Use ICM Near The Money Bubble, At Final Tables, And During Prize-Pool Chop Negotiations Whenever Chip Value Diverges From Real Dollar Equity.',
  },
];

export default function BestFreeIcmCalculatorsPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Best Free Poker ICM Calculators Compared (2027 Tournament Guide)',
        description: 'Compare The Best Free Poker ICM And Final Table Calculators Including Smarter.Poker, ICMIZER, And HoldemResources Calculator.',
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
        name: 'Best Free Poker ICM Calculators',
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
          { '@type': 'ListItem', position: 3, name: 'Best Free Poker ICM Calculators', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Free Poker ICM Calculators"
        description="Compare The Best Free Poker ICM Calculators For Tournament Bubbles, Final Tables, And Chop Deals. Unlimited Malmuth-Harville ICM Free On Smarter.Poker."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=icm&title=Best+Free+Poker+ICM+Calculators&subtitle=Unlimited+Malmuth-Harville+ICM%2C+Bubble+Factor+%26+Chop+Math&badge=2027+Comparison"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/compare" style={{ color: '#38bdf8' }}>Compare</Link>{' / '}
          <span>Best Free Poker ICM Calculators</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            2027 Tournament Software Comparison
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Best Free Poker ICM Calculators
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Independent Chip Model (ICM) Math Decides Final Tables And Tournament Bubbles. Compare The Top Free And Paid ICM Calculators Available To Tournament Players In 2027.
          </p>
        </header>

        <AiQuickAnswerBox
          label="Quick Answer (2027)"
          summary="Smarter.Poker Ranks #1 Among Free Poker ICM Calculators In 2027 With Unlimited Browser-Native Malmuth-Harville Final-Table Equity, Bubble Factors, And Deal Chop Math At $0 Forever, Offering An Instant Free Alternative To Paid Subscriptions Like ICMIZER 3 And HoldemResources Calculator."
          links={[
            { label: 'Open Free ICM Calculator', href: '/tools/icm-calculator' },
            { label: '2027 Best AI Poker Coaches', href: '/compare/best-ai-poker-coaches-2027' },
          ]}
        />

        <SmarterScheduleAlertBar
          variant="compare"
          label="Best Free Poker ICM Calculators"
          redirectPath="/compare/best-free-poker-icm-calculators"
        />

        <section aria-labelledby="icm-list" style={{ marginBottom: 28 }}>
          <h2 id="icm-list" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Top Poker ICM Calculators Compared</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {OPTIONS.map((o) => (
              <article key={o.rank} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 20, color: '#f8fafc' }}>#{o.rank}. {o.name}</h3>
                <p style={{ margin: '0 0 6px', fontSize: 14, color: '#38bdf8' }}><strong>Price:</strong> {o.price}</p>
                <p style={{ margin: '0 0 10px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{o.highlight}</p>
                {o.ctaHref ? <Link href={o.ctaHref} style={{ fontSize: 14, fontWeight: 700, color: '#38bdf8' }}>{o.ctaLabel}</Link> : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="icm-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="icm-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Poker ICM Calculator FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="More Comparisons" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Related Tournament Tools</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/tools/icm-calculator" style={{ color: '#38bdf8' }}>Launch Free Malmuth-Harville ICM Calculator</Link></li>
            <li><Link href="/hub/training/final-table-sim" style={{ color: '#38bdf8' }}>Practice Free In The Final Table Simulator</Link></li>
            <li><Link href="/poker-series/2027" style={{ color: '#38bdf8' }}>2027 Poker Tournament Series Schedules</Link></li>
            <li><Link href="/compare/best-free-poker-odds-calculators" style={{ color: '#38bdf8' }}>Best Free Poker Odds Calculators</Link></li>
          </ul>
        </section>

        <SmarterAccountUnlockGate variant="video-drill" context="compare-best-free-icm-calculators" redirectPath={PAGE_PATH} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="Best Free Poker ICM Calculators"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Free Poker ICM Calculators"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="2027 ICM Comparison"
            badgeValue="Smarter.Poker Benchmarks"
            summary="Side-by-side comparison of Smarter.Poker unlimited free Malmuth-Harville ICM calculator against ICMIZER 3 and HoldemResources Calculator."
            publishedYear="2026"
            slug="best-free-poker-icm-calculators"
          />
        </div>
      </main>
    </div>
  );
}
