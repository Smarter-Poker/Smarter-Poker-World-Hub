import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';
import bravo from '../../src/content/compare/competitors/bravo.mjs';
import pokeratlas from '../../src/content/compare/competitors/pokeratlas.mjs';
import facts from '../../src/content/product/facts/club-commander.mjs';
import CompetitorSources from '../../src/components/compare/CompetitorSources';
import { competitorSources, competitorSourcesMarkdown, factsOf } from '../../src/content/compare/competitorSources.mjs';

const CHECKED = competitorSources(factsOf(bravo, pokeratlas));

const PAGE_URL = 'https://smarter.poker/club-commander/compare';
const PAGE_TITLE = 'Club Commander Software Comparison';
const PAGE_DESC =
  'Compare Club Commander Against Bravo Poker Live, PokerAtlas TableCaptain, And Manual Spreadsheets Across Casinos, Texas Social Clubs, Charity Rooms, And Leagues.';

const ROOM_TYPES = [
  { id: 'all', label: 'All Room Types' },
  { id: 'casino', label: 'Commercial Casinos' },
  { id: 'social', label: 'Texas & Social Clubs' },
  { id: 'charity', label: 'Charity Rooms & Leagues' },
];

const MATRIX_ROWS = [
  {
    feature: 'Pricing',
    commander: facts.price,
    bravo: bravo.facts.roomPrice.value,
    tablecaptain: pokeratlas.facts.roomPrice.value,
    manual: 'Free',
    types: ['all', 'casino', 'social', 'charity'],
  },
  {
    feature: 'Live Waitlist',
    commander: 'Players Can Add Themselves From Their Phones',
    bravo: bravo.facts.roomWaitlist.value,
    tablecaptain: pokeratlas.facts.roomWaitlist.value,
    manual: 'Updated By Hand',
    types: ['all', 'casino', 'social', 'charity'],
  },
  {
    feature: 'Tournaments',
    commander: 'Registration And Synced Clocks',
    bravo: bravo.facts.roomTournaments.value,
    tablecaptain: pokeratlas.facts.roomTournaments.value,
    manual: 'Updated By Hand',
    types: ['all', 'casino', 'social', 'charity'],
  },
  {
    feature: 'Hardware Needed',
    commander: 'Any Tablet And Smart TV Browser',
    bravo: bravo.facts.hardware.value,
    tablecaptain: pokeratlas.facts.hardware.value,
    manual: 'Any Computer',
    types: ['all', 'casino', 'social', 'charity'],
  },
  {
    feature: 'Where Players Look',
    commander: 'Smarter.Poker In Any Browser',
    bravo: bravo.facts.platforms.value,
    tablecaptain: pokeratlas.facts.platforms.value,
    manual: 'Nowhere Online',
    types: ['all', 'casino', 'social', 'charity'],
  },
];

const SHIPPED_ENTERPRISE_CAPABILITIES = [
  {
    title: 'FinCEN CTR XML, IRS IRIS XML (W-2G & $600+ 1099-MISC), Form 8027 & IRS FIRE Pub. 1220 E-Filing + Confidential 30-Day SAR Vault & OFAC Gate',
    detail:
      'Cage And Compliance Officers Export FinCEN CTR XML, IRS IRIS XML (W-2G & $600+ 1099-MISC), Form 8027 Tip Reporting, And IRS FIRE Pub. 1220 Files, Run OFAC Sanctions Screening Before Disbursement, And Seal Confidential 30-Day SAR Investigations.',
  },
  {
    title: '4-Hour LAN Offline Relay & IndexedDB Cryptographic Queue',
    detail:
      'Brush Desks, Table Timers, And Tournament Clocks Continue Operating Through A 4-Hour LAN Offline Relay Backed By A Tamper-Evident IndexedDB Cryptographic Queue During ISP Outages.',
  },
  {
    title: 'Signed 1920x1080 RFID OBS Stream Overlay & 15-Minute Security Embargo',
    detail:
      'Feature Tables Output A Cryptographically Signed 1920x1080 RFID OBS Stream Overlay While Enforcing A 15-Minute Security Embargo Before Hole-Card Replays Reach Public Feeds.',
  },
  {
    title: '5-Locale (EN/ES/VI/ZH/KO) Walk-Up Kiosk + Apple/Google Wallet Live Push & 250m Geofence Passes',
    detail:
      'Patrons Check In Across English, Spanish, Vietnamese, Chinese, And Korean Walk-Up Kiosks And Carry Apple Wallet Or Google Wallet Passes With Live Push Queue Updates And 250m Geofence Arrival Prompts.',
  },
  {
    title: '10-Minute Bravo / PokerAtlas / Tournament Director TDT Switchover Importer',
    detail:
      'Operators Migrate Existing Player Rosters, Blind Ladders, And TDT Tournament Files Into Club Commander In 10 Minutes Without Re-Entering Member Cards By Hand.',
  },
];

const FAQS = [
  {
    q: 'What Is The Best Modern Alternative To Bravo Poker Live And PokerAtlas TableCaptain?',
    a: 'Club Commander By Smarter.Poker Runs In A Browser On The Tablets And Smart TVs You Already Have. Ask Bravo And PokerAtlas For A Quote, Then Compare The First-Year Cost.',
  },
  {
    q: 'Can Social Poker Clubs And Charity Rooms Use Club Commander Without Buying Hardware?',
    a: 'Yes. Operators Launch Live Waitlists, Synced Tournament Clocks, And High-Hand Boards Directly In Any Modern Tablet Or Smart TV Browser With Zero Proprietary Hardware CapEx.',
  },
  {
    q: 'How Fast Can A Cardroom Migrate Existing Rosters And TDT Structures Into Club Commander?',
    a: 'Club Commander Includes A 10-Minute Switchover Importer For Member CSVs, Blind Structures, And TDT Tournament Templates, Alongside 5-Locale (EN/ES/VI/ZH/KO) Walk-Up Kiosks And Apple/Google Wallet Live Push Passes.',
  },
  {
    q: 'Does Club Commander Support Cage Compliance, Offline Continuity, And RFID Feature Streams?',
    a: 'Yes. Club Commander Ships FinCEN CTR XML, IRS IRIS XML (W-2G & $600+ 1099-MISC), Form 8027, And IRS FIRE Pub. 1220 E-Filing With A Confidential 30-Day SAR Vault And OFAC Gate, A 4-Hour LAN Offline Relay With IndexedDB Cryptographic Queueing, And A Signed 1920x1080 RFID OBS Stream Overlay With A 15-Minute Security Embargo.',
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Club Commander Vs. Bravo Poker Live Vs. PokerAtlas TableCaptain (2027 Matrix)',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '| Feature | Club Commander | Bravo Poker Live | PokerAtlas TableCaptain | Manual Spreadsheets |',
      '|---|---|---|---|---|',
      ...MATRIX_ROWS.map((r) => `| ${r.feature} | ${r.commander} | ${r.bravo} | ${r.tablecaptain} | ${r.manual} |`),
      '',
      ...competitorSourcesMarkdown(CHECKED),
      '',
      '## Club Commander Shipped Enterprise Capabilities',
      ...SHIPPED_ENTERPRISE_CAPABILITIES.map((item) => `- **${item.title}**: ${item.detail}`),
      '',
      '## Deep-Dive Migration Guides',
      '- Vs. Bravo Poker Live: https://smarter.poker/club-commander/vs-bravo-poker-live',
      '- Migrate From Bravo: https://smarter.poker/club-commander/migrate-from-bravo-poker-live',
      '- Vs. PokerAtlas TableCaptain: https://smarter.poker/club-commander/vs-pokeratlas-tablecaptain',
      '- Migrate From TableCaptain: https://smarter.poker/club-commander/migrate-from-pokeratlas-tablecaptain',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
  }
  return { props: {} };
}

export default function ClubCommanderComparePage() {
  const [roomType, setRoomType] = useState('all');
  const filteredRows =
    roomType === 'all'
      ? MATRIX_ROWS
      : MATRIX_ROWS.filter((r) => r.types.includes(roomType));

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander Poker Room Management Software',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQS.map((f) => ({
        '@type': 'Question',
        name: f.q,
        acceptedAnswer: { '@type': 'Answer', text: f.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'Software Comparison Matrix', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0', fontFamily: "var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif" }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/compare"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Club%20Commander%20Comparison%20Matrix&category=2027%20Software%20Guide"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1120, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Software Comparison Matrix</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 22 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            2027 Poker Room Software Matrix
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Club Commander Vs. Bravo Poker Live &amp; PokerAtlas TableCaptain
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 860 }}>
            {PAGE_DESC}
          </p>
        </header>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 16 }}>
          {ROOM_TYPES.map((rt) => (
            <button
              key={rt.id}
              type="button"
              onClick={() => setRoomType(rt.id)}
              style={{
                minHeight: 44,
                padding: '8px 16px',
                background: roomType === rt.id ? '#00d4ff' : '#0a1a2b',
                color: roomType === rt.id ? '#04101d' : '#cbd5e1',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                borderRadius: 0,
                fontWeight: 800,
                fontSize: 13.5,
                cursor: 'pointer',
              }}
            >
              {rt.label}
            </button>
          ))}
        </div>

        <div style={{ overflowX: 'auto', marginBottom: 26, border: '1px solid rgba(148,184,224,0.28)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', background: '#0a1a2b', fontSize: 13.5 }}>
            <thead>
              <tr style={{ background: '#06101f', textAlign: 'left' }}>
                <th style={{ padding: 14, color: '#f8fafc', borderBottom: '1px solid rgba(148,184,224,0.25)' }}>Capability</th>
                <th style={{ padding: 14, color: '#00d4ff', borderBottom: '1px solid rgba(148,184,224,0.25)' }}>Club Commander</th>
                <th style={{ padding: 14, color: '#cbd5e1', borderBottom: '1px solid rgba(148,184,224,0.25)' }}>Bravo Poker Live</th>
                <th style={{ padding: 14, color: '#cbd5e1', borderBottom: '1px solid rgba(148,184,224,0.25)' }}>PokerAtlas TableCaptain</th>
                <th style={{ padding: 14, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.25)' }}>Manual / Sheets</th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.map((row) => (
                <tr key={row.feature} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)' }}>
                  <td style={{ padding: 14, fontWeight: 700, color: '#f8fafc' }}>{row.feature}</td>
                  <td style={{ padding: 14, fontWeight: 800, color: '#5cc8fb' }}>{row.commander}</td>
                  <td style={{ padding: 14, color: '#cbd5e1' }}>{row.bravo}</td>
                  <td style={{ padding: 14, color: '#cbd5e1' }}>{row.tablecaptain}</td>
                  <td style={{ padding: 14, color: '#94a3b8' }}>{row.manual}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <CompetitorSources checked={CHECKED} />

        <section
          aria-label="Shipped Enterprise Capabilities"
          style={{ background: '#0B1426', border: '1px solid #1054AE', padding: 22, marginBottom: 24 }}
        >
          <h2 style={{ fontSize: 20, color: '#F2F7FF', marginTop: 0 }}>
            Club Commander Enterprise Compliance, Continuity And Broadcast Capabilities
          </h2>
          <p style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.55 }}>
            Every Capability Below Ships Built Into Club Commander With Verified Source And Schema Enforcement:
          </p>
          <div style={{ display: 'grid', gap: 12 }}>
            {SHIPPED_ENTERPRISE_CAPABILITIES.map((cap) => (
              <div
                key={cap.title}
                style={{ background: '#06101f', border: '1px solid rgba(56, 189, 248, 0.28)', padding: 14 }}
              >
                <h3 style={{ fontSize: 15, fontWeight: 800, color: '#F2F7FF', margin: '0 0 4px' }}>{cap.title}</h3>
                <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, lineHeight: 1.55 }}>{cap.detail}</p>
              </div>
            ))}
          </div>
        </section>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>Club Commander Vs Spreadsheets And Group Chats</h2>
          <p style={{ fontSize: 14, color: '#cbd5e1', lineHeight: 1.55 }}>
            This Comparison Uses Only What Club Commander Does And What A Spreadsheet Or Group Chat Does. It Makes No Claim About Other Software Brands.
          </p>
          <ul style={{ color: '#cbd5e1', lineHeight: 1.6 }}>
            <li>Club Commander Keeps One Live Waitlist Players Can Join From A Phone. A Spreadsheet Or Group Chat Needs Someone To Edit The List.</li>
            <li>The Floor Can Text A Player When A Seat Opens. A Chat Thread Relies On Someone Seeing The Message In Time.</li>
            <li>A Browser Clock Can Drive A TV Display. A Spreadsheet Does Not Run Levels Or Breaks.</li>
            <li>A Spreadsheet And A Group Chat Have No Software Fee. They Also Have No Shared Live List.</li>
          </ul>
        </section>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>Operator Comparison FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, color: '#cbd5e1', margin: 0, lineHeight: 1.55 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link href="/club-commander/demo" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, textDecoration: 'none' }}>
            Try Live Interactive Demo
          </Link>
          <Link href="/club-commander/vs-bravo-poker-live" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.45)', fontWeight: 700, textDecoration: 'none' }}>
            Deep-Dive: Vs. Bravo Poker Live
          </Link>
          <Link href="/club-commander/vs-pokeratlas-tablecaptain" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.45)', fontWeight: 700, textDecoration: 'none' }}>
            Deep-Dive: Vs. PokerAtlas TableCaptain
          </Link>
        </div>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/compare"
          title="Compare Club Commander Vs. Bravo Poker Live & PokerAtlas"
          summary="Side-By-Side Comparison Of Club Commander By Smarter.Poker Against Bravo Poker Live And PokerAtlas TableCaptain Across Monthly Pricing, Hardware Requirements, Mobile Waitlists, And Tournament Clocks."
          slug="compare"
        />
      </main>
    </div>
  );
}
