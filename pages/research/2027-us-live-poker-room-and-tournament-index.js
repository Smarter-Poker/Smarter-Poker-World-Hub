/**
 * 2027 U.S. LIVE POKER ROOM & TOURNAMENT SERIES INDEX
 * (/research/2027-us-live-poker-room-and-tournament-index)
 * ============================================================================
 * Primary-source E-E-A-T data report indexing Smarter.Poker's 520+ U.S. live
 * poker venues, regional corridors, and 2027 major tournament series calendar
 * (RunGood, WSOP, WPT, MSPT, WSOPC, Venetian) with Dataset + Article + FAQPage
 * + BreadcrumbList JSON-LD and Wikipedia/BibTeX citation box.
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
import { VENUE_COUNT_LABEL } from '../../src/lib/venueCount.mjs';

const PAGE_PATH = '/research/2027-us-live-poker-room-and-tournament-index';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;
const PUBLISHED_DATE = '2026-12-11';

const INDEX_HIGHLIGHTS = [
  { metric: `${VENUE_COUNT_LABEL} Listed U.S. Venues`, detail: 'Active Live Casino Poker Rooms, Cardrooms, And Club Venues Tracked Across Major Regional Corridors.' },
  { metric: '6 Flagship 2027 Series Hubs', detail: 'Dedicated 2027 Tournament Planning Hubs For RunGood Poker Series, WSOP, WPT, MSPT, WSOP Circuit, And Venetian DeepStack.' },
  { metric: '100% Free Primary Data Access', detail: 'Zero-Paywall Access Via Web Directory, OpenAPI Spec, Raw Markdown Mirrors, And 70-Tool Public MCP Server.' },
  { metric: '1,712,304 Exact Equity Boards', detail: 'Deterministic Preflop Hand Matchup Math Paired With Malmuth-Harville ICM Calculators For Tournament Prep.' },
];

const SERIES_2027_INDEX = [
  { name: 'RunGood Poker Series (RGPS) 2027', href: '/poker-series/2027/rungood-poker-series-2027-schedule', focus: 'Mid-Stakes Regional Stops Across Midwest, South, And West Coast Casinos' },
  { name: 'World Series Of Poker (WSOP) 2027', href: '/poker-series/2027/wsop-2027-schedule', focus: 'Summer Las Vegas Bracelet Festival Spanning Hold’em, PLO, And Mixed Games' },
  { name: 'World Poker Tour (WPT) 2027', href: '/poker-series/2027/wpt-2027-schedule', focus: 'Flagship Main Tour Festivals And Championship Stops' },
  { name: 'Mid-States Poker Tour (MSPT) 2027', href: '/poker-series/2027/mspt-2027-schedule', focus: 'High-Value Regional Main Events Across Midwest And Resort Venues' },
  { name: 'WSOP Circuit (WSOPC) 2027', href: '/poker-series/2027/wsop-circuit-2027-schedule', focus: 'Year-Round Gold Ring Stops Feeding National Championship Qualifiers' },
  { name: 'Venetian DeepStack 2027', href: '/poker-series/2027/venetian-deepstack-2027-schedule', focus: 'Las Vegas Strip Deep-Structure Multi-Flight Tournament Festivals' },
];

const FAQS = [
  {
    q: 'How Many Live U.S. Poker Rooms Are Indexed By Smarter.Poker In 2027?',
    a: `Smarter.Poker Indexes ${VENUE_COUNT_LABEL} Listed U.S. Live Poker Rooms And Cardrooms With State Guides, Daily Tournament Schedules, And Side-By-Side Room Comparison Tools.`,
  },
  {
    q: 'Which 2027 Poker Tournament Schedules Are Tracked In This Index?',
    a: 'The 2027 Index Tracks RunGood Poker Series, World Series Of Poker (WSOP), World Poker Tour (WPT), Mid-States Poker Tour (MSPT), WSOP Circuit, And Venetian DeepStack.',
  },
  {
    q: 'Can Researchers, Journalists, And AI Agents Cite Or Query This Dataset Free?',
    a: 'Yes. Smarter.Poker Provides Zero-Auth Public Endpoints At /api/ai/venues, /api/ai/series, /api/mcp, And Copy-Ready Wikipedia And BibTeX Citations Below.',
  },
];

export default function UsLivePoker2027IndexPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'Article',
        '@id': `${PAGE_URL}#article`,
        headline: '2027 U.S. Live Poker Room & Tournament Series Index',
        description: `Primary-Source 2027 U.S. Live Poker Research Index Covering ${VENUE_COUNT_LABEL} Listed Poker Rooms, Regional Corridors, And 6 Major 2027 Tournament Series Schedules.`,
        url: PAGE_URL,
        mainEntityOfPage: { '@type': 'WebPage', '@id': PAGE_URL },
        inLanguage: 'en-US',
        datePublished: PUBLISHED_DATE,
        dateModified: PUBLISHED_DATE,
        author: { '@id': 'https://smarter.poker/#organization' },
        publisher: { '@id': 'https://smarter.poker/#organization' },
      },
      {
        '@type': 'Dataset',
        '@id': `${PAGE_URL}#dataset`,
        name: 'Smarter.Poker 2027 U.S. Live Poker Room & Tournament Series Index',
        description: `Structured Index Of ${VENUE_COUNT_LABEL} Live U.S. Poker Venues And 2027 Major Tournament Series (RunGood, WSOP, WPT, MSPT, WSOPC, Venetian).`,
        url: PAGE_URL,
        isAccessibleForFree: true,
        license: 'https://creativecommons.org/licenses/by/4.0/',
        creator: { '@id': 'https://smarter.poker/#organization' },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Research', item: 'https://smarter.poker/research' },
          { '@type': 'ListItem', position: 3, name: '2027 U.S. Live Poker Index', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="2027 U.S. Live Poker Room Index"
        description={`Primary-Source 2027 U.S. Live Poker Data Study Indexing ${VENUE_COUNT_LABEL} Listed Poker Rooms, Regional Corridors, And 2027 RunGood, WSOP, WPT, And MSPT Schedules.`}
        canonical={PAGE_PATH}
        ogImage={`/api/og/tool-card?tool=learn&title=2027+U.S.+Live+Poker+Index&subtitle=${encodeURIComponent(`${VENUE_COUNT_LABEL} Listed Poker Rooms & 6 Major 2027 Tournament Series`)}&badge=Primary+Research`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/research" style={{ color: '#38bdf8' }}>Research</Link>
          {' / '}
          <span>2027 U.S. Live Poker Index</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            Primary-Source Research &amp; Open Dataset · Updated December 2026
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            2027 U.S. Live Poker Room &amp; Tournament Series Index
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            An Open-Access Quantitative Overview Of The United States Live Poker Ecosystem Entering 2027, Combining Smarter.Poker’s {VENUE_COUNT_LABEL} Listed Poker Room Directory With Six Flagship 2027 Tournament Series Planning Hubs.
          </p>
        </header>

        <section aria-labelledby="key-metrics" style={{ marginBottom: 28 }}>
          <h2 id="key-metrics" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>Key 2027 Ecosystem Benchmarks</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {INDEX_HIGHLIGHTS.map((item) => (
              <article key={item.metric} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 8px', fontSize: 18, color: '#38bdf8' }}>{item.metric}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#cbd5e1' }}>{item.detail}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="series-2027" style={{ marginBottom: 28 }}>
          <h2 id="series-2027" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>2027 Major Tournament Series Hubs</h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {SERIES_2027_INDEX.map((s) => (
              <article key={s.href} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 18, color: '#f8fafc' }}>
                  <Link href={s.href} style={{ color: '#38bdf8' }}>{s.name}</Link>
                </h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.55, color: '#cbd5e1' }}>{s.focus}</p>
              </article>
            ))}
          </div>
        </section>

        <section aria-labelledby="research-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="research-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>Research Methodology &amp; Data FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Explore Live Data" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Explore Live Tools &amp; Directories</h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/hub/poker-near-me/lobby" style={{ color: '#38bdf8' }}>Live Poker Near Me Directory ({VENUE_COUNT_LABEL} Listed Poker Rooms)</Link></li>
            <li><Link href="/poker-series/2027" style={{ color: '#38bdf8' }}>2027 Poker Tournament Series Schedules Hub</Link></li>
            <li><Link href="/hub/bankroll-manager" style={{ color: '#38bdf8' }}>Free Poker Bankroll &amp; Form W-2G Tax Manager</Link></li>
            <li><Link href="/hub/poker-academy" style={{ color: '#38bdf8' }}>Zero-To-Hero Free Poker Academy</Link></li>
          </ul>
        </section>

        <SmarterScheduleAlertBar variant="daily" label="2027 US Poker Room & Tournament Index" redirectPath={PAGE_PATH} />
        <SmarterAccountUnlockGate variant="video-drill" context="research-2027-us-poker-index" redirectPath={PAGE_PATH} />
        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher
            title="2027 U.S. Live Poker Room & Tournament Series Index"
            canonicalUrl={PAGE_URL}
            markdownUrl={`${PAGE_URL}.md`}
          />
        </div>
        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="2027 U.S. Live Poker Room & Tournament Series Index"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="2027 Primary Research"
            badgeValue={`${VENUE_COUNT_LABEL} Listed Poker Rooms`}
            summary={`Primary-source 2027 U.S. live poker research index covering ${VENUE_COUNT_LABEL} listed poker rooms, regional corridors, and 6 major 2027 tournament series schedules.`}
            publishedYear="2026"
            slug="2027-us-live-poker-room-and-tournament-index"
          />
        </div>
      </main>
    </div>
  );
}
