import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/blind-structures';
const PAGE_TITLE = 'Printable Poker Blind Structures';
const PAGE_DESC =
  'Free Printable Poker Tournament Blind Structure Sheets For Cardrooms, Charity Rooms, And Home Games. Turbo, Deepstack, Bounty, And Daily Presets Ready For Print Or Smart TV.';

const PRESETS = {
  turbo: {
    name: 'Nightly Turbo (15-Min Levels)',
    startingStack: '15,000 Chips',
    duration: 'Approx. 3 To 4 Hours',
    levels: [
      ['1', '100 / 200', '200', '15 Min'],
      ['2', '150 / 300', '300', '15 Min'],
      ['3', '200 / 400', '400', '15 Min'],
      ['4', '300 / 600', '600', '15 Min'],
      ['Break', '10-Minute Break & Color Up 100s', '-', '10 Min'],
      ['5', '400 / 800', '800', '15 Min'],
      ['6', '500 / 1,000', '1,000', '15 Min'],
      ['7', '600 / 1,200', '1,200', '15 Min'],
      ['8', '1,000 / 2,000', '2,000', '15 Min'],
      ['9', '1,500 / 3,000', '3,000', '15 Min'],
      ['10', '2,000 / 4,000', '4,000', '15 Min'],
      ['11', '3,000 / 6,000', '6,000', '15 Min'],
      ['12', '5,000 / 10,000', '10,000', '15 Min'],
    ],
  },
  daily: {
    name: 'Standard Daily (20-Min Levels)',
    startingStack: '20,000 Chips',
    duration: 'Approx. 4.5 To 5.5 Hours',
    levels: [
      ['1', '100 / 100', '100', '20 Min'],
      ['2', '100 / 200', '200', '20 Min'],
      ['3', '200 / 300', '300', '20 Min'],
      ['4', '200 / 400', '400', '20 Min'],
      ['5', '300 / 600', '600', '20 Min'],
      ['Break', '15-Minute Break & Late Reg Closes', '-', '15 Min'],
      ['6', '400 / 800', '800', '20 Min'],
      ['7', '500 / 1,000', '1,000', '20 Min'],
      ['8', '600 / 1,200', '1,200', '20 Min'],
      ['9', '1,000 / 1,500', '1,500', '20 Min'],
      ['10', '1,000 / 2,000', '2,000', '20 Min'],
      ['11', '1,500 / 3,000', '3,000', '20 Min'],
      ['12', '2,000 / 4,000', '4,000', '20 Min'],
      ['13', '3,000 / 6,000', '6,000', '20 Min'],
    ],
  },
  deepstack: {
    name: 'Weekend Deepstack (30-Min Levels)',
    startingStack: '30,000 Chips',
    duration: 'Approx. 6.5 To 8 Hours',
    levels: [
      ['1', '100 / 100', '100', '30 Min'],
      ['2', '100 / 200', '200', '30 Min'],
      ['3', '200 / 300', '300', '30 Min'],
      ['4', '200 / 400', '400', '30 Min'],
      ['Break', '15-Minute Break', '-', '15 Min'],
      ['5', '300 / 500', '500', '30 Min'],
      ['6', '300 / 600', '600', '30 Min'],
      ['7', '400 / 800', '800', '30 Min'],
      ['8', '500 / 1,000', '1,000', '30 Min'],
      ['Break', '15-Minute Break & Late Reg Closes', '-', '15 Min'],
      ['9', '600 / 1,200', '1,200', '30 Min'],
      ['10', '1,000 / 1,500', '1,500', '30 Min'],
      ['11', '1,000 / 2,000', '2,000', '30 Min'],
      ['12', '1,500 / 3,000', '3,000', '30 Min'],
      ['13', '2,000 / 4,000', '4,000', '30 Min'],
    ],
  },
  bounty: {
    name: 'Knockout Bounty (20-Min Levels)',
    startingStack: '25,000 Chips',
    duration: 'Approx. 4.5 To 5.5 Hours',
    levels: [
      ['1', '100 / 200', '200', '20 Min'],
      ['2', '200 / 300', '300', '20 Min'],
      ['3', '200 / 400', '400', '20 Min'],
      ['4', '300 / 600', '600', '20 Min'],
      ['Break', '15-Minute Break & Bounty Re-Entry Closes', '-', '15 Min'],
      ['5', '400 / 800', '800', '20 Min'],
      ['6', '500 / 1,000', '1,000', '20 Min'],
      ['7', '600 / 1,200', '1,200', '20 Min'],
      ['8', '1,000 / 2,000', '2,000', '20 Min'],
      ['9', '1,500 / 3,000', '3,000', '20 Min'],
      ['10', '2,000 / 4,000', '4,000', '20 Min'],
      ['11', '3,000 / 6,000', '6,000', '20 Min'],
      ['12', '4,000 / 8,000', '8,000', '20 Min'],
    ],
  },
};

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Free Printable Poker Tournament Blind Structure Sheets | Club Commander',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      ...Object.values(PRESETS).flatMap((p) => [
        `## ${p.name}`,
        `Starting Stack: ${p.startingStack} | Estimated Runtime: ${p.duration}`,
        '',
        ...p.levels.map(([lvl, blinds, ante, dur]) => `- Level ${lvl}: ${blinds} (BB Ante ${ante}) | ${dur}`),
        '',
      ]),
      '## Run This Clock Live On Any Smart TV',
      '- Launch Club Commander Tournament Clock: https://smarter.poker/club-commander/tournament-director-clock',
      '- Home Game & League Software: https://smarter.poker/club-commander/home-game-and-league-software',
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

export default function ClubCommanderBlindStructuresPage() {
  const [presetKey, setPresetKey] = useState('daily');
  const active = PRESETS[presetKey] || PRESETS.daily;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Club Commander Printable Poker Tournament Blind Structure Sheets',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'Printable Blind Structures', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/blind-structures"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Printable+Poker+Blind+Structures&category=Free+Tournament+Sheets"
        jsonLd={jsonLd}
      />
      <style>{`@media print { header, nav, .no-print { display: none !important; } body, main { background: #ffffff !important; color: #111827 !important; } table, th, td { border-color: #cbd5e1 !important; color: #111827 !important; background: #ffffff !important; } }`}</style>
      <div className="no-print">
        <UniversalHeader pageDepth={2} />
      </div>
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" className="no-print" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Printable Blind Structures</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 22 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Free Cardroom &amp; Home Game Utility
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 10px' }}>
            Free Printable Poker Tournament Blind Structure Sheets
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px' }}>
            {PAGE_DESC}
          </p>

          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
            {Object.entries(PRESETS).map(([key, item]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPresetKey(key)}
                aria-pressed={presetKey === key}
                style={{
                  minHeight: 44,
                  padding: '8px 14px',
                  background: presetKey === key ? '#00d4ff' : '#06101f',
                  color: presetKey === key ? '#04101d' : '#cbd5e1',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {item.name}
              </button>
            ))}
          </div>

          <div className="no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <button
              type="button"
              onClick={() => typeof window !== 'undefined' && window.print()}
              style={{
                minHeight: 44,
                padding: '10px 18px',
                background: '#5cc8fb',
                color: '#04101d',
                border: 'none',
                borderRadius: 0,
                fontWeight: 900,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Print / Save PDF Structure Sheet
            </button>
            <Link
              href="/club-commander/tournament-director-clock"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                borderRadius: 0,
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
              }}
            >
              Run This Structure On Live Smart TV Clock
            </Link>
          </div>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', borderRadius: 0, padding: 20 }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
            <h2 style={{ fontSize: 20, color: '#f8fafc', margin: 0 }}>{active.name}</h2>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: '#38bdf8' }}>
              {active.startingStack} | {active.duration}
            </div>
          </div>
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', border: '1px solid rgba(148,184,224,0.24)' }}>
              <thead>
                <tr style={{ background: '#06101f', textAlign: 'left' }}>
                  <th style={{ padding: '10px 12px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Level</th>
                  <th style={{ padding: '10px 12px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Small / Big Blind</th>
                  <th style={{ padding: '10px 12px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Big Blind Ante</th>
                  <th style={{ padding: '10px 12px', fontSize: 13, color: '#94a3b8', borderBottom: '1px solid rgba(148,184,224,0.24)' }}>Duration</th>
                </tr>
              </thead>
              <tbody>
                {active.levels.map(([lvl, blinds, ante, dur], idx) => (
                  <tr key={`${lvl}-${idx}`} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)' }}>
                    <td style={{ padding: '10px 12px', fontWeight: 800, color: lvl === 'Break' ? '#5cc8fb' : '#f8fafc', fontSize: 14 }}>{lvl}</td>
                    <td style={{ padding: '10px 12px', color: '#cbd5e1', fontSize: 14 }}>{blinds}</td>
                    <td style={{ padding: '10px 12px', color: '#cbd5e1', fontSize: 14 }}>{ante}</td>
                    <td style={{ padding: '10px 12px', color: '#38bdf8', fontWeight: 700, fontSize: 14 }}>{dur}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p style={{ marginTop: 14, marginBottom: 0, fontSize: 12.5, color: '#94a3b8' }}>
            Powered By Club Commander By Smarter.Poker
          </p>
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/blind-structures"
          title={PAGE_TITLE}
          summary={PAGE_DESC}
          slug="blind-structures"
        />
      </main>
    </div>
  );
}
