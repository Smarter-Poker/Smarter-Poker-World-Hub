/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  CANONICAL FLOP BOARD TEXTURE ENCYCLOPEDIA (/learn/board-textures)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Strategy guides for 12 No-Limit Hold'em flop archetypes: range and nut
 * advantage (qualitative), the c-bet guideline for each example board (read
 * from src/lib/poker/tools/board-texture-analyzer.mjs through the dataset,
 * labelled BOARD_TEXTURE_GUIDELINE_LABEL), check-raise tendencies, and
 * 1-click deep links into /tools/board-texture-analyzer. No figure on this
 * page claims to be solver output; none is (correction BT, 2026-12-17).
 *
 * House style: Title Case, no em or en dashes.
 */

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import AcademyContextualBridge from '../../../src/components/seo/AcademyContextualBridge';
import {
  BOARD_TEXTURES,
  BOARD_TEXTURE_CATEGORIES,
  BOARD_TEXTURES_AS_OF,
  BOARD_TEXTURES_BASE_PATH,
  BOARD_TEXTURES_URL,
  BOARD_TEXTURE_GUIDELINE_LABEL,
  BOARD_TEXTURE_GUIDES_METHOD_LINE,
  boardTexturePath,
} from '../../../src/content/learn/boardTextures';

const namesWhere = (pred) =>
  BOARD_TEXTURES.filter((b) => pred(b)).map((b) => `${b.code} (${b.cbetFrequency})`).join(', ');

const DIRECTORY_FAQS = [
  {
    q: 'What Is The Difference Between Range Advantage And Nut Advantage On The Flop?',
    a: 'Range Advantage Measures Which Player\'s Entire Range Has Higher Average Equity (50%+) On The Flop, Which Drives Continuation Bet Frequency. Nut Advantage Measures Which Player Holds A Higher Concentration Of Unbeatable Hands (Sets, Two Pairs, Straights, Flushes), Which Drives Bet Sizing (33% Small Vs. 75%+ Polarized).',
  },
  {
    q: 'Which Flop Textures Does The Guideline Bet Small With Most Of The Range?',
    a: `By The Analyzer\'s ${BOARD_TEXTURE_GUIDELINE_LABEL}: ${namesWhere((b) => b.cbetSmallBetPct >= 50)}. These Are High-Card, Paired, Trips And Monotone Boards, Where A Small Bet Folds Out Unpaired Hands Or Hands Without The Suit Cheaply.`,
  },
  {
    q: 'On Which Flop Textures Does The Preflop Raiser Check Most Often?',
    a: `By The Same Guideline, The Highest Checking Shares Are: ${namesWhere((b) => b.cbetCheckPct >= 40)}. On Connected And Monotone Boards The Big Blind Holds More Strong Hands And Draws, So Checking Protects The Raiser\'s Range.`,
  },
  {
    q: 'How Many Distinct Flops Exist In A 52-Card Deck?',
    a: 'There Are 22,100 Total Three-Card Flop Combinations In A Standard 52-Card Deck, Which Reduce To 1,755 Strategically Distinct Isomorphic Flops And Cluster Into The 12 Canonical Flop Texture Archetypes Cataloged On This Page.',
  },
];

export default function BoardTexturesIndexPage() {
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTextures = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return BOARD_TEXTURES.filter((b) => {
      const matchesCat = selectedCategory === 'All' || b.category === selectedCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      return (
        b.slug.toLowerCase().includes(q) ||
        b.code.toLowerCase().includes(q) ||
        b.name.toLowerCase().includes(q) ||
        b.exampleBoard.toLowerCase().includes(q) ||
        b.summary.toLowerCase().includes(q)
      );
    });
  }, [selectedCategory, searchQuery]);

  const jsonLd = [
    {
      '@type': 'CollectionPage',
      '@id': `${BOARD_TEXTURES_URL}#collection`,
      name: 'Flop Board Texture Strategy Guides: 12 C-Bet Archetypes',
      description:
        'Strategy Guides For 12 Poker Flop Board Texture Archetypes With Range Advantage, Nut Advantage, An Approximate C-Bet Guideline Per Board From The Flop Board Texture Analyzer, And Check-Raise Tendencies.',
      url: BOARD_TEXTURES_URL,
      inLanguage: 'en-US',
      dateModified: BOARD_TEXTURES_AS_OF,
      isPartOf: { '@id': 'https://smarter.poker/#website' },
      publisher: { '@id': 'https://smarter.poker/#organization' },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'header p:first-of-type'],
      },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: BOARD_TEXTURES.length,
        itemListElement: BOARD_TEXTURES.map((b, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: `${b.name} Strategy`,
          url: `https://smarter.poker${boardTexturePath(b.slug)}`,
        })),
      },
    },
    {
      '@type': 'FAQPage',
      '@id': `${BOARD_TEXTURES_URL}#faq`,
      mainEntity: DIRECTORY_FAQS.map((f) => ({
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
      '@id': `${BOARD_TEXTURES_URL}#breadcrumb`,
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Learn Poker', item: 'https://smarter.poker/learn' },
        { '@type': 'ListItem', position: 3, name: 'Flop Board Textures', item: BOARD_TEXTURES_URL },
      ],
    },
  ];

  return (
    <div style={styles.page}>
      <SEOHead
        title="Poker Flop Board Texture Strategy Hub"
        description="12-Archetype Poker Flop Board Texture Guide With Range Advantage, Nut Advantage, An Approximate C-Bet Guideline Per Board, And Check-Raise Tendencies."
        canonical={BOARD_TEXTURES_BASE_PATH}
        jsonLd={jsonLd}
      />

      <UniversalHeader pageDepth={2} />

      <main style={styles.container}>
        <nav aria-label="Breadcrumb" style={styles.breadcrumbs}>
          <Link href="/" style={styles.crumbLink}>
            Smarter.Poker
          </Link>
          <span style={styles.crumbSep}>/</span>
          <Link href="/learn" style={styles.crumbLink}>
            Learn Poker
          </Link>
          <span style={styles.crumbSep}>/</span>
          <span style={styles.crumbCurrent}>Flop Board Texture Encyclopedia</span>
        </nav>

        <header style={styles.heroPlate}>
          <div style={styles.badgeRow}>
            <span style={styles.cyanBadge}>12 CANONICAL FLOP ARCHETYPES (1,755 ISOMORPHIC FLOPS)</span>
            <span style={styles.emeraldBadge}>C-BET GUIDELINE, SIZING &amp; CHECK-RAISE MATRIX</span>
          </div>

          <h1 style={styles.h1}>
            Flop Board Texture Strategy Guides: C-Bet Guideline, Sizing &amp; Range Advantage
          </h1>

          <p style={styles.lead}>
            <strong>Direct Answer:</strong> All 22,100 Possible Three-Card Flops In No-Limit Texas {"Hold'em"} Cluster Into <strong>12 Canonical Board Texture Archetypes</strong>. Your Continuation Bet Frequency Follows <strong>Range Advantage</strong> (Overall Equity Lead), While Your Bet Size (<strong>Small</strong>, <strong>Big And Polarized</strong>, Or <strong>Check</strong>) Follows <strong>Nut Advantage</strong> And How Much The Board Can Change. The C-Bet Figures Below Are An <strong>{BOARD_TEXTURE_GUIDELINE_LABEL}</strong> From The Analyzer.
          </p>

          <div style={styles.quickCrossLinks}>
            <Link href="/tools/board-texture-analyzer" style={styles.crossBtnCyan}>
              Launch Interactive Flop Board Texture Analyzer
            </Link>
            <Link href="/tools/poker-odds-calculator" style={styles.crossBtnEmerald}>
              Simulate Flop Equity In Odds Calculator
            </Link>
            <Link href="/tools/geometric-bet-calculator" style={styles.crossBtnOutline}>
              3-Street Geometric Bet Sizing Calculator
            </Link>
            <Link href="/tools/pot-odds-calculator" style={styles.crossBtnOutline}>
              Pot Odds &amp; MDF Calculator
            </Link>
          </div>
        </header>

        {/* 12-Flop C-Bet Guideline Matrix Table */}
        <section aria-label="12 Flop Board Textures C-Bet Guideline Matrix" style={styles.sectionPlate}>
          <h2 style={styles.h2}>
            All 12 Flop Archetypes: C-Bet Guideline, Sizing &amp; Check-Raise Tendency
          </h2>
          <p style={styles.lead}>
            <strong>{BOARD_TEXTURE_GUIDELINE_LABEL}:</strong> {BOARD_TEXTURE_GUIDES_METHOD_LINE}
          </p>
          <div style={{ overflowX: 'auto', maxWidth: '100%', WebkitOverflowScrolling: 'touch' }}>
            <table style={styles.table}>
              <thead>
                <tr style={styles.trHead}>
                  <th style={styles.th}>Flop Archetype</th>
                  <th style={styles.th}>Board Example</th>
                  <th style={styles.th}>C-Bet Guideline</th>
                  <th style={styles.th}>C-Bet Size</th>
                  <th style={styles.th}>Defender Check-Raise</th>
                  <th style={styles.th}>Analyzer</th>
                </tr>
              </thead>
              <tbody>
                {BOARD_TEXTURES.map((b) => (
                  <tr key={b.slug} style={styles.trBody}>
                    <td style={styles.tdTitle}>
                      <Link href={boardTexturePath(b.slug)} style={styles.tableLink}>
                        {b.name}
                      </Link>
                    </td>
                    <td style={styles.tdCode}>{b.exampleBoard}</td>
                    <td style={styles.tdCyan}>{b.cbetFrequency}</td>
                    <td style={styles.tdEmerald}>{b.cbetSize}</td>
                    <td style={styles.td}>{b.defenderCheckRaise}</td>
                    <td style={styles.td}>
                      <Link
                        href={`/tools/board-texture-analyzer?board=${encodeURIComponent(b.analyzerQuery)}`}
                        style={styles.smallActionLink}
                      >
                        Analyze {b.code}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Filter & Card Grid */}
        <section aria-label="Browse Individual Flop Archetypes" style={styles.sectionPlate}>
          <div style={styles.filterBar}>
            <div style={styles.filterPills}>
              {['All', ...BOARD_TEXTURE_CATEGORIES].map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  style={selectedCategory === cat ? styles.pillActive : styles.pill}
                >
                  {cat}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              onKeyDown={(e) => { if (e.key === 'Escape' && (searchQuery)) { e.preventDefault(); e.stopPropagation(); setSearchQuery(''); } }}
              placeholder="Filter By Board (A-7-2r, Monotone, Paired)..."
              aria-label="Filter Flop Board Textures"
              style={styles.searchInput}
            />
          </div>

          <div style={styles.cardGrid}>
            {filteredTextures.map((b) => (
              <article key={b.slug} style={styles.card}>
                <div>
                  <div style={styles.cardHeaderRow}>
                    <span style={styles.cardCodeBadge}>{b.exampleBoard}</span>
                    <span style={styles.cardCatBadge}>{b.category}</span>
                  </div>
                  <h3 style={styles.cardTitle}>
                    <Link href={boardTexturePath(b.slug)} style={styles.cardTitleLink}>
                      {b.name}
                    </Link>
                  </h3>
                  <p style={styles.cardSummary}>{b.summary}</p>
                  <div style={styles.statMiniGrid}>
                    <div style={styles.statMiniBox}>
                      <span style={styles.statMiniLabel}>C-BET GUIDELINE</span>
                      <span style={styles.statMiniValCyan}>{b.cbetFrequency}</span>
                    </div>
                    <div style={styles.statMiniBox}>
                      <span style={styles.statMiniLabel}>C-BET SIZE</span>
                      <span style={styles.statMiniValEmerald}>{b.cbetSize}</span>
                    </div>
                    <div style={styles.statMiniBox}>
                      <span style={styles.statMiniLabel}>DEFENDER CHECK-RAISE</span>
                      <span style={styles.statMiniValCyan}>{b.defenderCheckRaise}</span>
                    </div>
                  </div>
                </div>

                <div style={{ marginTop: 14, display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <Link href={boardTexturePath(b.slug)} style={styles.cardCtaBtn}>
                    Read {b.code} Strategy
                  </Link>
                  <Link
                    href={`/tools/board-texture-analyzer?board=${encodeURIComponent(b.analyzerQuery)}`}
                    style={styles.cardOutlineBtn}
                  >
                    Test In Analyzer
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </section>
        <AcademyContextualBridge topic="board-textures" />
        <SmarterAccountUnlockGate
          variant="study-deck"
          context="learn-board-textures-index"
          title="Save All 12 Flop Board Texture Guides & C-Bet Drills Free"
          redirectPath={BOARD_TEXTURES_BASE_PATH}
        />


        {/* FAQs */}
        <section aria-label="Frequently Asked Questions" style={styles.sectionPlate}>
          <h2 style={styles.h2}>Frequently Asked Questions: Flop Board Textures &amp; C-Betting</h2>
          <div style={styles.faqList}>
            {DIRECTORY_FAQS.map((item) => (
              <div key={item.q} style={styles.faqItem}>
                <h3 style={styles.faqQ}>{item.q}</h3>
                <p style={styles.faqA}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <CitationBacklinkBox
          title="Smarter.Poker Flop Board Texture Strategy Guides (12 Archetypes)"
          canonicalUrl={BOARD_TEXTURES_URL}
          badgeType="research"
          badgeLabel="Flop C-Bet Guideline"
          badgeValue="12 Flop Archetypes"
          summary="Strategy guides for 12 No-Limit Hold'em flop textures with range advantage, nut advantage, an approximate c-bet guideline per board from the analyzer (a rule of thumb, not solver output), and check-raise tendencies."
          publishedYear="2026"
          slug="poker-flop-board-textures-encyclopedia"
        />

        <AiPromptLauncher
          title="Flop Board Texture Strategy Guides"
          canonicalUrl={BOARD_TEXTURES_URL}
          canonicalPath={BOARD_TEXTURES_BASE_PATH}
        />
      </main>
    </div>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: '#071321',
    color: '#f2f7ff',
    fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, sans-serif',
  },
  container: {
    maxWidth: 1120,
    margin: '0 auto',
    padding: '32px 20px 80px',
  },
  breadcrumbs: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 8,
    fontSize: 13,
    color: '#bdd0e2',
    marginBottom: 18,
  },
  crumbLink: { color: '#38bdf8', textDecoration: 'none' },
  crumbSep: { color: '#2b4663' },
  crumbCurrent: { color: '#bdd0e2', fontWeight: 600 },
  heroPlate: {
    background: 'linear-gradient(180deg, #0d1f33 0%, #0a1a2b 100%)',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '28px 26px',
    marginBottom: 28,
  },
  badgeRow: { display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 },
  cyanBadge: {
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: '0.06em',
    padding: '4px 10px',
    borderRadius: 0,
    background: 'rgba(56, 189, 248, 0.14)',
    color: '#38bdf8',
    border: '1px solid rgba(56, 189, 248, 0.35)',
  },
  emeraldBadge: {
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: '0.06em',
    padding: '4px 10px',
    borderRadius: 0,
    background: 'rgba(16, 185, 129, 0.14)',
    color: '#34d399',
    border: '1px solid rgba(16, 185, 129, 0.35)',
  },
  h1: {
    fontSize: 'clamp(26px, 3.6vw, 36px)',
    fontWeight: 800,
    color: '#f2f7ff',
    lineHeight: 1.2,
    margin: '0 0 14px 0',
  },
  lead: {
    fontSize: 16,
    lineHeight: 1.68,
    color: '#bdd0e2',
    margin: '0 0 20px 0',
  },
  quickCrossLinks: { display: 'flex', flexWrap: 'wrap', gap: 10 },
  crossBtnCyan: {
    padding: '9px 15px',
    borderRadius: 0,
    background: '#38bdf8',
    color: '#071321',
    fontWeight: 700,
    fontSize: 13,
    textDecoration: 'none',
  },
  crossBtnEmerald: {
    padding: '9px 15px',
    borderRadius: 0,
    background: '#10b981',
    color: '#071321',
    fontWeight: 700,
    fontSize: 13,
    textDecoration: 'none',
  },
  crossBtnOutline: {
    padding: '9px 15px',
    borderRadius: 0,
    background: '#0d1f33',
    color: '#38bdf8',
    border: '1px solid #2b4663',
    fontWeight: 700,
    fontSize: 13,
    textDecoration: 'none',
  },
  sectionPlate: {
    background: '#0a1a2b',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '24px 22px',
    marginBottom: 28,
  },
  h2: { fontSize: 22, fontWeight: 800, color: '#f2f7ff', margin: '0 0 16px 0' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13.5 },
  trHead: { borderBottom: '1px solid #2b4663', textAlign: 'left', color: '#38bdf8' },
  th: { padding: '10px 12px', fontWeight: 700 },
  trBody: { borderBottom: '1px solid #2b4663' },
  tdTitle: { padding: '11px 12px', fontWeight: 700 },
  tdCode: { padding: '11px 12px', color: '#f2f7ff', fontFamily: 'monospace', fontWeight: 700 },
  td: { padding: '11px 12px', color: '#bdd0e2' },
  tdCyan: { padding: '11px 12px', color: '#38bdf8', fontWeight: 700 },
  tdEmerald: { padding: '11px 12px', color: '#34d399', fontWeight: 700 },
  tableLink: { color: '#f2f7ff', textDecoration: 'none' },
  smallActionLink: { color: '#38bdf8', textDecoration: 'none', fontWeight: 700 },
  filterBar: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
    marginBottom: 20,
  },
  filterPills: { display: 'flex', flexWrap: 'wrap', gap: 8 },
  pill: {
    padding: '6px 13px',
    borderRadius: 0,
    border: '1px solid #2b4663',
    background: '#0d1f33',
    color: '#bdd0e2',
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  pillActive: {
    padding: '6px 13px',
    borderRadius: 0,
    border: '1px solid #38bdf8',
    background: '#38bdf8',
    color: '#071321',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  searchInput: {
    padding: '8px 14px',
    borderRadius: 0,
    border: '1px solid #2b4663',
    background: '#071321',
    color: '#f2f7ff',
    fontSize: 16,
    minWidth: 260,
  },
  cardGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: 18,
  },
  card: {
    background: '#0d1f33',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: 20,
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  cardHeaderRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  cardCodeBadge: {
    fontSize: 12,
    fontWeight: 800,
    padding: '3px 9px',
    borderRadius: 0,
    background: 'rgba(56, 189, 248, 0.16)',
    color: '#38bdf8',
    fontFamily: 'monospace',
  },
  cardCatBadge: { fontSize: 11, fontWeight: 700, color: '#bdd0e2' },
  cardTitle: { fontSize: 18, fontWeight: 800, margin: '0 0 8px 0' },
  cardTitleLink: { color: '#f2f7ff', textDecoration: 'none' },
  cardSummary: {
    fontSize: 13.5,
    lineHeight: 1.58,
    color: '#bdd0e2',
    margin: '0 0 14px 0',
  },
  statMiniGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: 8,
    background: '#071321',
    padding: 10,
    borderRadius: 0,
    border: '1px solid #2b4663',
  },
  statMiniBox: { display: 'flex', flexDirection: 'column', gap: 2 },
  statMiniLabel: { fontSize: 10, fontWeight: 700, color: '#bdd0e2' },
  statMiniValCyan: { fontSize: 12, fontWeight: 800, color: '#38bdf8' },
  statMiniValEmerald: { fontSize: 12, fontWeight: 800, color: '#34d399' },
  cardCtaBtn: {
    display: 'inline-block',
    padding: '8px 13px',
    borderRadius: 0,
    background: '#38bdf8',
    color: '#071321',
    fontSize: 12.5,
    fontWeight: 700,
    textDecoration: 'none',
  },
  cardOutlineBtn: {
    display: 'inline-block',
    padding: '8px 13px',
    borderRadius: 0,
    background: '#071321',
    color: '#34d399',
    border: '1px solid #10b981',
    fontSize: 12.5,
    fontWeight: 700,
    textDecoration: 'none',
  },
  faqList: { display: 'grid', gap: 14 },
  faqItem: {
    background: '#0d1f33',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '16px 18px',
  },
  faqQ: { fontSize: 16, fontWeight: 700, color: '#f2f7ff', margin: '0 0 6px 0' },
  faqA: { fontSize: 14, lineHeight: 1.6, color: '#bdd0e2', margin: 0 },
};
