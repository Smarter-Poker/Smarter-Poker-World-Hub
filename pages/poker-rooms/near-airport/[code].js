import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import {
  AIRPORT_POKER_GUIDES,
  findAirportPokerGuide,
} from '../../../src/content/guides/airportPokerGuides.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const guide = findAirportPokerGuide(params?.code);
  if (!guide) {
    return { notFound: true };
  }

  const pageUrl = `https://smarter.poker/poker-rooms/near-airport/${guide.code}`;
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      `# ${guide.heading}`,
      '',
      `URL: ${pageUrl}`,
      '',
      guide.description,
      '',
      `## Closest Poker Rooms To ${guide.airportName} (${guide.iata})`,
      ...guide.nearestRooms.map((r) => `- **${r.name}** (${r.drive}): ${r.stakes}`),
      '',
      '## Live Schedules & Room Software',
      `- Live ${guide.stateCode} Daily Tournaments: https://smarter.poker${guide.tournamentsHref}`,
      `- Club Commander ${guide.city} Room Software: https://smarter.poker/club-commander/cities/${guide.commanderCitySlug}`,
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

  return {
    props: {
      guide,
      otherAirports: AIRPORT_POKER_GUIDES.filter((a) => a.code !== guide.code).map((a) => ({
        code: a.code,
        iata: a.iata,
        city: a.city,
      })),
    },
  };
}

export default function AirportPokerGuidePage({ guide, otherAirports = [] }) {
  if (!guide) return null;
  const pageUrl = `https://smarter.poker/poker-rooms/near-airport/${guide.code}`;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: guide.heading,
      description: guide.description,
      url: pageUrl,
      itemListElement: guide.nearestRooms.map((r, idx) => ({
        '@type': 'ListItem',
        position: idx + 1,
        name: `${r.name} (${r.drive})`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Poker Rooms', item: 'https://smarter.poker/poker-rooms' },
        { '@type': 'ListItem', position: 3, name: 'Near Airports', item: 'https://smarter.poker/poker-rooms/near-airport' },
        { '@type': 'ListItem', position: 4, name: `${guide.iata} Airport`, item: pageUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={guide.title}
        description={guide.description}
        canonical={`/poker-rooms/near-airport/${guide.code}`}
        markdownUrl={`${pageUrl}.md`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={3} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/poker-rooms" style={{ color: '#38bdf8' }}>Poker Rooms</Link>
          {' / '}
          <Link href="/poker-rooms/near-airport" style={{ color: '#38bdf8' }}>Near Airports</Link>
          {' / '}
          <span>{guide.iata}</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            {guide.airportName} ({guide.iata}) Poker Guide
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 34px)', color: '#f8fafc', margin: '0 0 10px' }}>{guide.heading}</h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px' }}>{guide.description}</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href={guide.tournamentsHref} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}>
              Live {guide.stateCode} Daily Tournaments
            </Link>
            <Link href="/hub/poker-near-me/lobby" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}>
              Open Live Poker Near Me Map
            </Link>
          </div>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', margin: '0 0 14px' }}>
            Closest Poker Rooms To {guide.iata} Airport
          </h2>
          <div style={{ display: 'grid', gap: 12 }}>
            {guide.nearestRooms.map((room) => (
              <div key={room.name} style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.2)', padding: 14, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>{room.name}</div>
                  <div style={{ fontSize: 13.5, color: '#cbd5e1', marginTop: 2 }}>{room.stakes}</div>
                </div>
                <div style={{ fontSize: 13, fontWeight: 800, color: '#34d399', alignSelf: 'center' }}>{room.drive}</div>
              </div>
            ))}
          </div>
        </section>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(52, 211, 153, 0.35)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 18, color: '#f8fafc', margin: '0 0 8px' }}>
            Manage A Poker Room Near {guide.iata}?
          </h2>
          <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 12px', lineHeight: 1.55 }}>
            Broadcast Your Live Cash Waitlists And Nightly Tournaments To Visiting Travelers Free With Club Commander.
          </p>
          <Link href={`/club-commander/cities/${guide.commanderCitySlug}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '8px 16px', background: '#06101f', color: '#34d399', border: '1px solid rgba(52, 211, 153, 0.5)', fontWeight: 800, fontSize: 13.5, textDecoration: 'none' }}>
            Explore Club Commander For {guide.city} Rooms
          </Link>
        </section>

        <section>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginBottom: 12 }}>Other Major U.S. Airport Poker Guides</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {otherAirports.map((a) => (
              <Link key={a.code} href={`/poker-rooms/near-airport/${a.code}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '8px 14px', background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', color: '#38bdf8', fontSize: 13.5, fontWeight: 700, textDecoration: 'none' }}>
                {a.iata} ({a.city})
              </Link>
            ))}
          </div>
        </section>
        <div style={{ marginTop: 28 }}>
          <SmarterAccountUnlockGate surface={`poker-rooms-near-airport-${guide.code}`} />
        </div>
      </main>
    </div>
  );
}
