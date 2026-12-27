/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MAJOR POKER SERIES & TOUR STRATEGY GUIDES DIRECTORY (/poker-series/guides)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Index hub for the 10 premier North American live poker tournament series and
 * festivals (WSOP, WPT, WSOPC, MSPT, RGPS, SHRPO, Borgata, Wynn, Venetian, Texas).
 *
 * House style: Title Case, zero em dashes.
 */

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import SmarterSeoMasthead from '../../../src/components/seo/SmarterSeoMasthead';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { WEEKLY_TOURNAMENT_LABEL } from '../../../src/lib/research/tournamentDirectoryFacts.mjs';
import {
  SERIES_GUIDES,
  SERIES_GUIDES_AS_OF,
  SERIES_GUIDES_BASE_PATH,
  SERIES_GUIDES_URL,
  seriesGuidePath,
} from '../../../src/content/guides/seriesGuides';
import { VENUE_COUNT_LABEL } from '../../../src/lib/venueCount.mjs';

const INDEX_FAQS = [
  {
    q: 'Which Live Poker Series Has The Best Blind Structures In North America?',
    a: 'The $10,000 WSOP Main Event Leads All Annual Tournaments With 120-Minute Blind Levels And A 300 BB Starting Stack, While Wynn Las Vegas (WPT World Championship And Wynn Summer Classic) Ranks #1 Overall Across Prelim And Mid-Stakes Events With 40-Minute To 90-Minute Levels.',
  },
  {
    q: 'How Many Buy-Ins Do I Need In My Bankroll For A Major Live Poker Series?',
    a: 'Because Live Multi-Flight Tournament Fields Regularly Exceed 1,000 To 5,000 Entries, Professional Bankroll Management Requires 75 To 100 Average Buy-Ins For Regional Tours (MSPT, RGPS, WSOPC) And 100 To 150 Buy-Ins For Large-Field Las Vegas Or Florida Festivals.',
  },
  {
    q: 'Is Late Registration Profitable In Major Series Tournaments?',
    a: 'Yes. Under Independent Chip Model (ICM) Mathematics, Entering A Freezeout Or Multi-Flight Tournament At 35 BB To 50 BB Captures Immediate Prize Pool Equity From Early Eliminations While Reducing Total Hotel And Hourly Grind Overhead.',
  },
];

export default function PokerSeriesGuidesIndexPage() {
  const [searchQuery, setSearchQuery] = useState('');

  const filteredSeries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SERIES_GUIDES;
    return SERIES_GUIDES.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.shortName.toLowerCase().includes(q) ||
        s.hostVenue.toLowerCase().includes(q) ||
        s.cityState.toLowerCase().includes(q) ||
        s.buyInRange.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const jsonLd = [
    {
      '@type': 'CollectionPage',
      '@id': `${SERIES_GUIDES_URL}#collection`,
      name: 'Major Poker Series & Tour Strategy Guides',
      description:
        'Complete Tournament Series Strategy Guides For WSOP, WPT, WSOP Circuit, MSPT, RGPS, Wynn, Venetian, Borgata, SHRPO, And Texas Major Festivals.',
      url: SERIES_GUIDES_URL,
      inLanguage: 'en-US',
      dateModified: SERIES_GUIDES_AS_OF,
      isPartOf: { '@id': 'https://smarter.poker/#website' },
      publisher: { '@id': 'https://smarter.poker/#organization' },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: SERIES_GUIDES.length,
        itemListElement: SERIES_GUIDES.map((s, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: s.name,
          url: `https://smarter.poker${seriesGuidePath(s.slug)}`,
        })),
      },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'main p:first-of-type'],
      },
    },
    {
      '@type': 'FAQPage',
      '@id': `${SERIES_GUIDES_URL}#faq`,
      mainEntity: INDEX_FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: f.a,
        },
      })),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${SERIES_GUIDES_URL}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Poker Series', item: 'https://smarter.poker/hub/poker-series' },
        { '@type': 'ListItem', position: 3, name: 'Major Series Strategy Guides', item: SERIES_GUIDES_URL },
      ],
    },
  ];

  return (
    <div style={styles.page}>
      <SEOHead
        title="Major Poker Series And Tour Strategy Guides"
        description="Complete Tournament Series Strategy Guides For WSOP, WPT, WSOP Circuit, MSPT, RGPS, Wynn, Venetian, Borgata, SHRPO, And Texas Major Festivals."
        canonical="/poker-series/guides"
        ogImage="/api/og/tool-card?tool=series&title=Major%20Poker%20Series%20%26%20Tour%20Guides&statLabel=Tournament%20Strategy&statValue=10%20Major%20Festivals"
        jsonLd={jsonLd}
      />

      <UniversalHeader pageDepth={2} />

      <main style={styles.container}>
        <nav aria-label="Breadcrumb" style={styles.breadcrumbs}>
          <Link href="/" style={styles.crumbLink}>
            Smarter.Poker
          </Link>
          <span style={styles.crumbSep}>/</span>
          <Link href="/hub/poker-series" style={styles.crumbLink}>
            Poker Series
          </Link>
          <span style={styles.crumbSep}>/</span>
          <span style={styles.crumbCurrent}>Major Series Strategy Guides</span>
        </nav>

        <div style={{ marginBottom: 20 }}>
          <SmarterSeoMasthead
            vertical="series"
            eyebrow="Major North American Live Poker Tours"
            title="Major Live Poker Series, Tour & Festival Strategy Guides"
            lead="Complete Bankroll, Structure, Late-Reg & Satellite Strategy Guides For WSOP, WPT, WSOPC, MSPT, RGPS & SHRPO."
            stats={[
              { label: 'Major Series', value: `${SERIES_GUIDES.length} Guides` },
              { label: 'Weekly MTTs', value: `${WEEKLY_TOURNAMENT_LABEL} Events` },
              { label: 'Listed Venues', value: `${VENUE_COUNT_LABEL} Rooms` },
              { label: 'Schedule Sync', value: 'Free Account' },
            ]}
            redirectPath="/poker-series/guides"
            unlockKey="masthead-series"
            primaryCtaLabel="Unlock Live Series Alerts"
            secondaryHref="/hub/poker-series"
            secondaryLabel="Live Series Calendar"
          />
        </div>

        <section aria-label="Series Guides Quick Filter" style={styles.heroPlate}>
          <p style={styles.lead}>
            <strong>Direct Answer:</strong> Maximizing Return On Investment (ROI) At A Major Live Poker Festival Requires Matching Your Bankroll And Schedule To Each Host Room {"Venue's"} Exact Blind Structure, Late-Registration Window, Milestone Satellite Format, And Cash Game Spillover. Explore Our <strong>10 Comprehensive Poker Series Strategy Guides</strong> Covering The <strong>WSOP</strong>, <strong>WPT World Championship</strong>, <strong>WSOP Circuit</strong>, <strong>MSPT</strong>, <strong>RunGood (RGPS)</strong>, <strong>Seminole Hard Rock (SHRPO)</strong>, <strong>Borgata</strong>, <strong>Wynn</strong>, <strong>Venetian</strong>, And <strong>Texas Major Card Club Championships</strong>.
          </p>

          <div style={styles.quickCrossLinks}>
            <Link href="/tools/bankroll-calculator" style={styles.crossBtnCyan}>
              Tournament Bankroll Calculator
            </Link>
            <Link href="/tools/staking-calculator" style={styles.crossBtnEmerald}>
              Tournament Staking &amp; Markup Calculator
            </Link>
            <Link href="/tools/icm-calculator" style={styles.crossBtnOutline}>
              Final Table ICM Chop Solver
            </Link>
            <Link href="/tools" style={styles.crossBtnOutline}>
              52 Free Poker Calculators
            </Link>
            <Link href="/poker-rooms/guides" style={styles.crossBtnOutline}>
              12 Regional Cash Market Guides
            </Link>
            <Link href="/poker-rooms/first-time-guide" style={styles.crossBtnOutline}>
              First-Time Live Poker Room Guide
            </Link>
            <Link href="/learn" style={styles.crossBtnOutline}>
              GTO Strategy Academy
            </Link>
            <Link href="/learn/matchups" style={styles.crossBtnOutline}>
              25 All-In Hand Matchups
            </Link>
            <Link href="/hub/poker-series" style={styles.crossBtnOutline}>
              Live Poker Series Calendar
            </Link>
            <Link href="/hub/daily-tournaments" style={styles.crossBtnOutline}>
              Daily Poker Tournaments
            </Link>
            <Link href="/hub/poker-near-me/lobby" style={styles.crossBtnOutline}>
              Poker Near Me Live Lobby
            </Link>
          </div>
        </section>

        <HubPageSummary page="poker-series-guides" path={SERIES_GUIDES_BASE_PATH} />

        <section aria-label="Search Series Guides" style={styles.filterPlate}>
          <label htmlFor="series-search" style={styles.searchLabel}>
            Filter By Tour, Host Casino, City, Or Buy-In Range
          </label>
          <input
            id="series-search"
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            autoComplete="off"
            spellCheck={false}
            onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
            placeholder="Search WSOP, Wynn, Venetian, Borgata, Seminole, MSPT, Texas..."
            style={styles.searchInput}
          />
        </section>

        <section aria-label="Master Comparison Table Of Major Poker Series" style={styles.tablePlate}>
          <div style={styles.sectionHeader}>
            <h2 style={styles.h2}>National Comparison Matrix: 10 Major Poker Tours &amp; Festivals</h2>
            <span style={styles.asOfText}>Verified {SERIES_GUIDES_AS_OF}</span>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.trHead}>
                  <th style={styles.th}>Series / Tour</th>
                  <th style={styles.th}>Host Venue &amp; Hub</th>
                  <th style={styles.th}>Buy-In Range</th>
                  <th style={styles.th}>Main Event</th>
                  <th style={styles.th}>Level Length</th>
                  <th style={styles.th}>Structure Rating</th>
                </tr>
              </thead>
              <tbody>
                {filteredSeries.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ padding: '24px 16px', textAlign: 'center', color: '#cbd5e1', fontSize: '14px' }}>
                      <div>No Series Guides Match &ldquo;{searchQuery.trim()}&rdquo;.</div>
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        style={{
                          marginTop: '10px',
                          minHeight: '38px',
                          padding: '6px 14px',
                          borderRadius: '8px',
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: 'rgba(2, 132, 199, 0.16)',
                          color: '#7dd3fc',
                          fontSize: '13px',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Reset Guide Filter
                      </button>
                    </td>
                  </tr>
                ) : filteredSeries.map((s) => (
                  <tr key={s.slug} style={styles.trBody}>
                    <td style={styles.tdTitle}>
                      <Link href={seriesGuidePath(s.slug)} style={styles.seriesLink}>
                        {s.shortName}
                      </Link>
                    </td>
                    <td style={styles.tdCell}>{s.cityState}</td>
                    <td style={styles.tdCell}>{s.buyInRange}</td>
                    <td style={styles.tdEmerald}>{s.mainEventBuyIn}</td>
                    <td style={styles.tdCell}>{s.levelMinutes}</td>
                    <td style={styles.tdCyan}>{s.blindStructureRating}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-label="Detailed Series Cards" style={styles.cardsSection}>
          <h2 style={styles.h2}>Complete Festival Blueprints &amp; Registration Playbooks</h2>
          <div style={styles.cardGrid}>
            {filteredSeries.map((s) => (
              <article key={s.slug} style={styles.cardPlate}>
                <div>
                  <div style={styles.cardTopMeta}>
                    <span style={styles.cardCityBadge}>{s.cityState}</span>
                    <span style={styles.cardRatingBadge}>{s.blindStructureRating}</span>
                  </div>

                  <h3 style={styles.h3}>
                    <Link href={seriesGuidePath(s.slug)} style={styles.cardTitleLink}>
                      {s.name}
                    </Link>
                  </h3>

                  <div style={styles.metaGrid}>
                    <div style={styles.metaItem}>
                      <span style={styles.metaLabel}>Host Venue</span>
                      <span style={styles.metaValue}>{s.hostVenue}</span>
                    </div>
                    <div style={styles.metaItem}>
                      <span style={styles.metaLabel}>Calendar Window</span>
                      <span style={styles.metaValue}>{s.typicalMonths}</span>
                    </div>
                    <div style={styles.metaItem}>
                      <span style={styles.metaLabel}>Buy-In Bracket</span>
                      <span style={styles.metaValue}>{s.buyInRange}</span>
                    </div>
                    <div style={styles.metaItem}>
                      <span style={styles.metaLabel}>Starting Stack</span>
                      <span style={styles.metaValue}>{s.startingStackBB}</span>
                    </div>
                  </div>

                  <p style={styles.cardSummary}>{s.registrationStrategy}</p>
                </div>

                <div style={styles.cardFooter}>
                  <Link href={seriesGuidePath(s.slug)} style={styles.readGuideLink}>
                    Open Full Series Strategy Guide
                  </Link>
                  <Link href="/tools/bankroll-calculator" style={styles.toolLink}>
                    Bankroll Sizing
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section style={styles.faqPlate}>
          <h2 style={styles.h2}>Frequently Asked Questions On Live Poker Series Strategy</h2>
          <div style={styles.faqList}>
            {INDEX_FAQS.map((item) => (
              <div key={item.q} style={styles.faqItem}>
                <h3 style={styles.faqQ}>{item.q}</h3>
                <p style={styles.faqA}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <div style={{ margin: '24px 0' }}>
          <SmarterScheduleAlertBar
            variant="series"
            label="U.S. Poker Series Guides"
            redirectPath="/poker-series/guides"
          />
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={"poker-series-guides-index"}
            title={"Track Major Live Poker Series Schedules, Buy-Ins & Seat Alerts Free"}
            redirectPath={"/poker-series/guides"}
          />
        </div>

        <CitationBacklinkBox
          title="Major Live Poker Series, Tour & Festival Strategy Guides"
          canonicalUrl={SERIES_GUIDES_URL}
          badgeType="research"
          badgeLabel="Tournament Series Intelligence"
          badgeValue="10 Major US Tours & Festivals"
          summary="Complete Tournament Series Strategy Guides For WSOP, WPT, WSOP Circuit, MSPT, RGPS, Wynn, Venetian, Borgata, SHRPO, And Texas Major Festivals."
          publishedYear="2026"
          slug="poker-series-strategy-guides"
        />

        <AiPromptLauncher
          title="Major Live Poker Series, Tour & Festival Strategy Guides"
          canonicalUrl={SERIES_GUIDES_URL}
          canonicalPath="/poker-series/guides"
          markdownUrl="/poker-series/guides.md"
        />
      </main>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#071321',
    color: '#e2e8f0',
    fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
  },
  container: {
    maxWidth: '1160px',
    margin: '0 auto',
    padding: '28px 20px 80px',
  },
  breadcrumbs: {
    display: 'flex',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px',
    fontSize: '13px',
    color: '#94a3b8',
    marginBottom: '20px',
  },
  crumbLink: {
    color: '#00d4ff',
    textDecoration: 'none',
    fontWeight: 600,
  },
  crumbSep: {
    color: '#475569',
  },
  crumbCurrent: {
    color: '#e2e8f0',
    fontWeight: 600,
  },
  heroPlate: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '28px',
    marginBottom: '24px',
  },
  badgeRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
    marginBottom: '14px',
  },
  cyanBadge: {
    backgroundColor: 'rgba(0, 212, 255, 0.12)',
    border: '1px solid #00d4ff',
    color: '#00d4ff',
    fontSize: '11px',
    fontWeight: 700,
    padding: '4px 10px',
    borderRadius: 0,
    letterSpacing: '0.06em',
  },
  emeraldBadge: {
    backgroundColor: 'rgba(16, 185, 129, 0.12)',
    border: '1px solid #10b981',
    color: '#10b981',
    fontSize: '11px',
    fontWeight: 700,
    padding: '4px 10px',
    borderRadius: 0,
    letterSpacing: '0.06em',
  },
  h1: {
    fontSize: '32px',
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 14px',
    lineHeight: 1.2,
  },
  lead: {
    fontSize: '15.5px',
    lineHeight: 1.65,
    color: '#cbd5e1',
    margin: '0 0 22px',
  },
  quickCrossLinks: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '10px',
  },
  crossBtnCyan: {
    backgroundColor: '#00d4ff',
    color: '#0a0f18',
    fontWeight: 700,
    fontSize: '13px',
    padding: '9px 16px',
    borderRadius: 0,
    textDecoration: 'none',
  },
  crossBtnEmerald: {
    backgroundColor: '#10b981',
    color: '#0a0f18',
    fontWeight: 700,
    fontSize: '13px',
    padding: '9px 16px',
    borderRadius: 0,
    textDecoration: 'none',
  },
  crossBtnOutline: {
    backgroundColor: '#071321',
    border: '1px solid #2b4663',
    color: '#e2e8f0',
    fontWeight: 600,
    fontSize: '13px',
    padding: '9px 16px',
    borderRadius: 0,
    textDecoration: 'none',
  },
  filterPlate: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '20px',
    marginBottom: '24px',
  },
  searchLabel: {
    display: 'block',
    fontSize: '12.5px',
    fontWeight: 700,
    color: '#00d4ff',
    marginBottom: '6px',
  },
  searchInput: {
    width: '100%',
    backgroundColor: '#071321',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '11px 14px',
    color: '#f8fafc',
    fontSize: '16px',
    boxSizing: 'border-box',
  },
  tablePlate: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '22px',
    marginBottom: '28px',
  },
  sectionHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '10px',
    marginBottom: '14px',
  },
  h2: {
    fontSize: '22px',
    fontWeight: 800,
    color: '#f8fafc',
    margin: 0,
  },
  asOfText: {
    fontSize: '12.5px',
    color: '#10b981',
    fontWeight: 700,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '13.5px',
  },
  trHead: {
    backgroundColor: '#071321',
    borderBottom: '2px solid #00d4ff',
    textAlign: 'left',
  },
  th: {
    padding: '11px 12px',
    color: '#00d4ff',
    fontWeight: 700,
    fontSize: '12px',
  },
  trBody: {
    borderBottom: '1px solid #2b4663',
  },
  tdTitle: {
    padding: '12px',
    fontWeight: 700,
  },
  seriesLink: {
    color: '#00d4ff',
    textDecoration: 'none',
    fontWeight: 700,
  },
  tdCell: {
    padding: '12px',
    color: '#cbd5e1',
  },
  tdCyan: {
    padding: '12px',
    color: '#00d4ff',
    fontWeight: 700,
  },
  tdEmerald: {
    padding: '12px',
    color: '#10b981',
    fontWeight: 700,
  },
  cardsSection: {
    marginBottom: '32px',
  },
  cardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fill, minmax(min(500px, 100%), 1fr))',
    gap: '18px',
    marginTop: '16px',
  },
  cardPlate: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '22px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  cardTopMeta: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px',
    marginBottom: '10px',
  },
  cardCityBadge: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#00d4ff',
    backgroundColor: '#071321',
    border: '1px solid #2b4663',
    padding: '4px 9px',
    borderRadius: 0,
  },
  cardRatingBadge: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#10b981',
  },
  h3: {
    fontSize: '19px',
    fontWeight: 800,
    margin: '0 0 14px',
    lineHeight: 1.3,
  },
  cardTitleLink: {
    color: '#f8fafc',
    textDecoration: 'none',
  },
  metaGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(2, 1fr)',
    gap: '10px',
    backgroundColor: '#071321',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '12px',
    marginBottom: '14px',
  },
  metaItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  metaLabel: {
    fontSize: '11px',
    fontWeight: 700,
    color: '#94a3b8',
    textTransform: 'uppercase',
  },
  metaValue: {
    fontSize: '13px',
    fontWeight: 600,
    color: '#f8fafc',
  },
  cardSummary: {
    fontSize: '13.5px',
    lineHeight: 1.6,
    color: '#cbd5e1',
    margin: '0 0 16px',
  },
  cardFooter: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTop: '1px solid #2b4663',
    paddingTop: '12px',
  },
  readGuideLink: {
    color: '#00d4ff',
    fontSize: '13px',
    fontWeight: 700,
    textDecoration: 'none',
  },
  toolLink: {
    color: '#10b981',
    fontSize: '13px',
    fontWeight: 700,
    textDecoration: 'none',
  },
  faqPlate: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #071321 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '24px',
    marginBottom: '28px',
  },
  faqList: {
    display: 'grid',
    gap: '14px',
    marginTop: '16px',
  },
  faqItem: {
    backgroundColor: '#071321',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '16px',
  },
  faqQ: {
    fontSize: '15.5px',
    fontWeight: 700,
    color: '#00d4ff',
    margin: '0 0 8px',
  },
  faqA: {
    fontSize: '14px',
    lineHeight: 1.6,
    color: '#cbd5e1',
    margin: 0,
  },
};
