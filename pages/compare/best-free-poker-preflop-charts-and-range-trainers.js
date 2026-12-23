/**
 * BEST FREE POKER PREFLOP CHARTS & RANGE TRAINERS
 * (/compare/best-free-poker-preflop-charts-and-range-trainers)
 * ============================================================================
 * High-intent commercial category comparison hub targeting "best free poker
 * preflop charts", "free poker range builder", and "free preflop trainer".
 * Pure static page. House style: Title Case, zero em dashes, #SMARTERDESIGN.
 */

import preflop from '../../src/content/product/facts/preflop-charts-matrix.mjs';
import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import CompareMiniTryout from '../../src/components/seo/CompareMiniTryout';

const PAGE_PATH = '/compare/best-free-poker-preflop-charts-and-range-trainers';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-12';

const OPTIONS = [
  {
    rank: 1,
    name: 'Smarter.Poker Preflop Range Browser & Builder',
    price: preflop.price,
    focus: 'Multi-Stack 6-Max/MTT/Cash Charts, Interactive Range Comparison Diff Mode, 13x13 Paint-The-Range Builder, Cloud Range Library, 169 Starting Hand Guides',
    highlight: 'Browse Multi-Stack 6-Max Cash And MTT Preflop Charts, Compare Positions Side-By-Side In Interactive Range Comparison Diff Mode, Paint Custom Matrices In The 13x13 Builder, Sync Ranges In Cloud Range Library, And Study All 169 Starting Hand Guides.',
    ctaHref: '/hub/training/preflop-charts?src=compare-preflop-charts',
    ctaLabel: 'Open Free Preflop Charts & Range Browser',
  },
  {
    rank: 2,
    name: 'FreeBetRange',
    price: 'Free Basic Range Editor; Paid Subscription For Full Library & Trainer',
    focus: 'Custom Preflop Range Editor & Memorization Drills',
    highlight: 'Well-Known Web Preflop Editor Where Pre-Built Solver Libraries, Expanded Range Folders, And Unlimited Memorization Drills Require Paid Monthly Upgrades.',
  },
  {
    rank: 3,
    name: 'Preflop Wizard',
    price: 'Freemium Mobile App With Paid Pro Tiers',
    focus: 'Mobile Preflop Chart Viewer & Quick Quizzes',
    highlight: 'Mobile-Focused Chart App Designed For Quick Position Checks While Locking Deeper Stack Depths And Full Custom Range Construction Behind Paid Plans.',
  },
  {
    rank: 4,
    name: 'GTO Wizard (Free Tier)',
    price: 'Free Preflop Viewer; Paid Subscriptions For Full Practice & Postflop',
    focus: 'Cloud Preflop Trees & Commercial GTO Trainer',
    highlight: 'Strong Preflop Solution Reference Whose Daily Practice Caps And Postflop Study Workflows Require Ongoing Monthly Subscriptions.',
  },
  {
    rank: 5,
    name: 'Lucid Poker',
    price: 'Paid Subscription With Limited Trial',
    focus: 'Visual Preflop & Postflop Strategy Drills',
    highlight: 'Commercial Visual Poker Trainer Focused On Pattern Drilling Under Paid Subscriptions Without A Free 169-Hand Reference Library Or Open Range Builder.',
  },
];

const FAQS = [
  {
    q: 'Where Can I Get Free Multi-Stack Preflop Poker Charts For Cash And MTTs?',
    a: 'Smarter.Poker Has Free Opening Charts At /hub/training/preflop-charts And /tools/preflop-ranges. Vs 3-Bet, Big Blind Defense And Compare Need VIP Or A Day Pass.',
  },
  {
    q: 'How Does Interactive Range Comparison Diff Mode Help Preflop Study?',
    a: 'Range Comparison Diff Mode Overlays Two Positions Or Stack Depths Directly On One 13x13 Grid So You Immediately Spot Which Borderline Combos Shift Between Open, 3-Bet, Call, And Fold.',
  },
  {
    q: 'Can I Build And Save Custom 13x13 Poker Ranges Without Paying A Monthly Fee?',
    a: 'Yes. Smarter.Poker Includes A Free 13x13 Paint-The-Range Builder With Cloud Range Library Storage At /hub/training/range-builder Alongside 169 Starting Hand Guides At /learn/hands.',
  },
];

export default function BestFreePreflopChartsAndRangeTrainersPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: 'Best Free Poker Preflop Charts & Range Trainers Compared (2027)',
        description: 'Compare The Best Free Poker Preflop Charts And Range Trainers Including Smarter.Poker, FreeBetRange, Preflop Wizard, GTO Wizard Free Tier, And Lucid Poker.',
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
        name: 'Best Free Poker Preflop Charts & Range Trainers',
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
          { '@type': 'ListItem', position: 3, name: 'Best Free Preflop Charts & Range Trainers', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="Best Free Preflop Charts + Range Trainers"
        description="Compare The Best Free Poker Preflop Charts And Range Trainers. Opening Charts, The 13x13 Builder And 169 Hand Guides Are Free On Smarter.Poker."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=compare&title=Best+Free+Preflop+Charts+%26+Range+Trainers&subtitle=Multi-Stack+Charts%2C+13x13+Builder+%26+Range+Diff+Mode+Free&badge=2027+Comparison"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/compare" style={{ color: '#38bdf8' }}>Compare</Link>{' / '}
          <span>Best Free Preflop Charts &amp; Range Trainers</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00d4ff', margin: '0 0 8px' }}>
            2027 Preflop Study Software Comparison
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Best Free Poker Preflop Charts &amp; Range Trainers
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Compare The Top Free And Paid Preflop Chart Viewers, Custom 13x13 Range Builders, And Position Drill Platforms For 6-Max Cash Games And Multi-Table Tournaments.
          </p>
        </header>

        <SmarterScheduleAlertBar
          variant="compare"
          label="Best Free Preflop Charts And Range Trainers"
          redirectPath="/compare/best-free-poker-preflop-charts-and-range-trainers"
        />

        <CompareMiniTryout mode="preflop" />

        <section aria-labelledby="preflop-list" style={{ marginBottom: 28 }}>
          <h2 id="preflop-list" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Top Preflop Charts &amp; Range Trainers Compared</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {OPTIONS.map((o) => (
              <article key={o.rank} style={{ background: '#0a1a2b', border: o.rank === 1 ? '1px solid #00d4ff' : '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 20, color: '#f8fafc' }}>#{o.rank}. {o.name}</h3>
                <p style={{ margin: '0 0 4px', fontSize: 14, color: '#38bdf8' }}><strong>Price:</strong> {o.price}</p>
                <p style={{ margin: '0 0 8px', fontSize: 14, color: '#94a3b8' }}><strong>Core Capabilities:</strong> {o.focus}</p>
                <p style={{ margin: '0 0 10px', fontSize: 15, lineHeight: 1.55, color: '#cbd5e1' }}>{o.highlight}</p>
                {o.ctaHref ? <Link href={o.ctaHref} style={{ fontSize: 14, fontWeight: 700, color: '#00d4ff' }}>{o.ctaLabel}</Link> : null}
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="preflop-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="preflop-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Preflop Charts &amp; Range Trainers FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="More Preflop Tools And Guides" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Related Free Preflop Tools &amp; Guides</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/hub/training/preflop-charts?src=compare-preflop-charts" style={{ color: '#38bdf8' }}>Open Multi-Stack Preflop Range Browser &amp; Diff Mode</Link></li>
            <li><Link href="/tools/preflop-ranges?src=compare-preflop-charts" style={{ color: '#38bdf8' }}>Launch Free Public Preflop Ranges Tool</Link></li>
            <li><Link href="/hub/training/range-builder?src=compare-preflop-charts" style={{ color: '#38bdf8' }}>Paint Custom Grids In The 13x13 Range Builder</Link></li>
            <li><Link href="/compare/finder?src=compare-preflop-charts" style={{ color: '#38bdf8' }}>Take The 4-Question Free Poker Tool Finder</Link></li>
            <li><Link href="/learn/hands?src=compare-preflop-charts" style={{ color: '#38bdf8' }}>Browse All 169 Starting Hand Strategy Guides</Link></li>
            <li><Link href="/compare/smarter-poker-vs-freebetrange" style={{ color: '#38bdf8' }}>Head-To-Head: Smarter.Poker Vs. FreeBetRange</Link></li>
          </ul>
        </section>

        <SmarterAccountUnlockGate variant="video-drill" context="compare-best-free-preflop-charts-and-range-trainers" redirectPath={PAGE_PATH} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher title="Best Free Poker Preflop Charts & Range Trainers" canonicalUrl={PAGE_URL} />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Best Free Poker Preflop Charts & Range Trainers"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="2027 Preflop Comparison"
            badgeValue="Smarter.Poker Benchmarks"
            summary="Comparison of the best free poker preflop charts and range trainers including Smarter.Poker, FreeBetRange, Preflop Wizard, GTO Wizard Free Tier, and Lucid Poker."
            publishedYear="2026"
            slug="best-free-poker-preflop-charts-and-range-trainers"
          />
        </div>
      </main>
    </div>
  );
}
