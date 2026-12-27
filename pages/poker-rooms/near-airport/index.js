import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import CarriedComparison from '../../../src/components/seo/CarriedComparison';
import { carriedComparisonFor, carriedComparisonMarkdown } from '../../../src/lib/seo/carriedComparison.mjs';

const AIRPORT_HUBS = [
  { code: 'las', iata: 'LAS', city: 'Las Vegas', stateCode: 'NV', airportName: 'Harry Reid International Airport', heading: 'Closest Poker Rooms To Las Vegas Airport (LAS)' },
  { code: 'lax', iata: 'LAX', city: 'Los Angeles', stateCode: 'CA', airportName: 'Los Angeles International Airport', heading: 'Closest Poker Cardrooms To Los Angeles Airport (LAX)' },
  { code: 'dfw', iata: 'DFW', city: 'Dallas', stateCode: 'TX', airportName: 'Dallas/Fort Worth International Airport', heading: 'Closest Texas Poker Clubs To DFW Airport' },
  { code: 'aus', iata: 'AUS', city: 'Austin', stateCode: 'TX', airportName: 'Austin-Bergstrom International Airport', heading: 'Closest Poker Clubs To Austin Airport (AUS)' },
  { code: 'iah', iata: 'IAH', city: 'Houston', stateCode: 'TX', airportName: 'George Bush Intercontinental Airport', heading: 'Closest Houston Poker Clubs To IAH Airport' },
  { code: 'mia', iata: 'MIA', city: 'Miami', stateCode: 'FL', airportName: 'Miami International Airport', heading: 'Closest Poker Rooms To Miami Airport (MIA)' },
  { code: 'fll', iata: 'FLL', city: 'Fort Lauderdale', stateCode: 'FL', airportName: 'Fort Lauderdale-Hollywood International Airport', heading: 'Closest Poker Rooms To Fort Lauderdale Airport (FLL)' },
  { code: 'tpa', iata: 'TPA', city: 'Tampa', stateCode: 'FL', airportName: 'Tampa International Airport', heading: 'Closest Poker Rooms To Tampa Airport (TPA)' },
  { code: 'phx', iata: 'PHX', city: 'Phoenix', stateCode: 'AZ', airportName: 'Phoenix Sky Harbor International Airport', heading: 'Closest Poker Rooms To Phoenix Airport (PHX)' },
  { code: 'ord', iata: 'ORD', city: 'Chicago', stateCode: 'IL', airportName: 'Chicago O Hare International Airport', heading: 'Closest Poker Rooms To Chicago O Hare Airport (ORD)' },
  { code: 'dtw', iata: 'DTW', city: 'Detroit', stateCode: 'MI', airportName: 'Detroit Metropolitan Airport', heading: 'Closest Poker Rooms To Detroit Airport (DTW)' },
  { code: 'phl', iata: 'PHL', city: 'Philadelphia', stateCode: 'PA', airportName: 'Philadelphia International Airport', heading: 'Closest Poker Rooms To Philadelphia Airport (PHL)' },
];

const PAGE_URL = 'https://smarter.poker/poker-rooms/near-airport';
const PAGE_TITLE = 'Poker Rooms Near Major U.S. Airports';
const PAGE_DESC =
  'Find Live Poker Rooms, Cardrooms, And Daily Tournaments Minutes From 12 Major U.S. Airports Including LAS, LAX, DFW, AUS, IAH, MIA, FLL, TPA, PHX, ORD, DTW, And PHL.';

export async function getServerSideProps({ req, res, query }) {
  const carried = carriedComparisonFor('/poker-rooms/near-airport');
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Poker Rooms Near Major U.S. Airports (2027 Travel Directory)',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## 12 Airport Poker Travel Guides',
      ...AIRPORT_HUBS.map(
        (a) => `- **${a.iata} (${a.city}, ${a.stateCode})**: https://smarter.poker/poker-rooms/near-airport/${a.code} - ${a.airportName}`
      ),
      ...carriedComparisonMarkdown(carried),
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
  return { props: { carried } };
}

export default function AirportPokerIndexPage({ carried = null }) {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: PAGE_TITLE,
      description: PAGE_DESC,
      url: PAGE_URL,
      itemListElement: AIRPORT_HUBS.map((a, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `${a.iata} - ${a.heading}`,
        url: `https://smarter.poker/poker-rooms/near-airport/${a.code}`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Poker Rooms', item: 'https://smarter.poker/poker-rooms' },
        { '@type': 'ListItem', position: 3, name: 'Near Major Airports', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/poker-rooms/near-airport"
        markdownUrl={`${PAGE_URL}.md`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1120, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/poker-rooms" style={{ color: '#38bdf8' }}>Poker Rooms</Link>
          {' / '}
          <span>Near Major Airports</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            2027 Live Poker Travel Directory
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Poker Rooms Near Major U.S. Airports
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 840 }}>
            {PAGE_DESC}
          </p>
        </header>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
          {AIRPORT_HUBS.map((a) => (
            <Link
              key={a.code}
              href={`/poker-rooms/near-airport/${a.code}`}
              style={{
                display: 'block',
                background: '#0a1a2b',
                border: '1px solid rgba(148,184,224,0.28)',
                padding: 18,
                textDecoration: 'none',
                color: '#f8fafc',
                borderRadius: 0,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 900, color: '#00d4ff', letterSpacing: '0.08em', marginBottom: 4 }}>
                {a.iata} AIRPORT - {a.city}, {a.stateCode}
              </div>
              <h2 style={{ fontSize: 18, fontWeight: 800, color: '#f8fafc', margin: '0 0 6px' }}>{a.heading}</h2>
              <p style={{ fontSize: 13.5, color: '#cbd5e1', margin: 0, lineHeight: 1.55 }}>{a.airportName}</p>
            </Link>
          ))}
        </div>
        <div style={{ marginTop: 28 }}>
          <CarriedComparison comparison={carried} />
          <SmarterAccountUnlockGate surface="poker-rooms-near-airport" context="poker-rooms-near-airport" redirectPath="/poker-rooms/near-airport" />
        </div>
      </main>
    </div>
  );
}
