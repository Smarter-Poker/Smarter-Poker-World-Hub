import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';

const PAGE_URL = 'https://smarter.poker/poker-rooms/24-hour';
const PAGE_TITLE = '24-Hour Poker Rooms Near Me (U.S.)';
const PAGE_DESC =
  'Find Always-Open 24-Hour Live Poker Rooms Across Las Vegas, Los Angeles, Florida, Texas, Atlantic City, Pennsylvania, Detroit, And Oklahoma On Smarter.Poker.';

const REGIONS_24H = [
  { market: 'Las Vegas Strip & Locals (NV)', rooms: 'Bellagio, ARIA, Wynn, Venetian, Horseshoe, South Point, Resorts World', href: '/daily-tournaments/nevada' },
  { market: 'Los Angeles & Southern California (CA)', rooms: 'Commerce Casino, The Bike, Hustler Casino, Hollywood Park, Gardens Casino', href: '/daily-tournaments/california' },
  { market: 'South Florida & Tampa Bay (FL)', rooms: 'Seminole Hard Rock Hollywood, Seminole Hard Rock Tampa, BestBet Jacksonville', href: '/daily-tournaments/florida' },
  { market: 'Texas Social Poker Hubs (TX)', rooms: 'The Lodge Round Rock, Texas Card House Austin, Houston & Dallas Late-Night Action', href: '/poker-rooms/texas-time-rake-clubs' },
  { market: 'Northeast & Mid-Atlantic (NJ / PA)', rooms: 'Borgata Atlantic City, Parx Casino Bensalem, Live! Casino Philadelphia, Rivers', href: '/daily-tournaments/pennsylvania' },
  { market: 'Midwest & Oklahoma (MI / OK / AZ)', rooms: 'MGM Grand Detroit, WinStar World Casino, Choctaw Durant, Talking Stick Resort', href: '/daily-tournaments/oklahoma' },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# 24-Hour Live Poker Rooms In The United States (2027 Guide)',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Top 24-Hour U.S. Poker Markets',
      ...REGIONS_24H.map((r) => `- **${r.market}**: ${r.rooms} (https://smarter.poker${r.href})`),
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

export default function TwentyFourHourPokerRoomsPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'Which U.S. Cities Have 24-Hour Live Poker Rooms?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Las Vegas, Los Angeles, South Florida, Tampa Bay, Atlantic City, Philadelphia, Detroit, Phoenix, And Major Oklahoma Border Casinos Offer 24-Hour Live Cash Games Seven Days A Week.',
          },
        },
      ],
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Poker Rooms', item: 'https://smarter.poker/poker-rooms' },
        { '@type': 'ListItem', position: 3, name: '24-Hour Poker Rooms', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/poker-rooms/24-hour"
        markdownUrl={`${PAGE_URL}.md`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/poker-rooms" style={{ color: '#38bdf8' }}>Poker Rooms</Link>
          {' / '}
          <span>24-Hour Poker Rooms</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Always-Open Cash Action Directory
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            24-Hour &amp; Late-Night U.S. Poker Rooms
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 840 }}>{PAGE_DESC}</p>
        </header>

        <div style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
          {REGIONS_24H.map((r) => (
            <section key={r.market} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.26)', padding: 18 }}>
              <h2 style={{ fontSize: 18, color: '#f8fafc', margin: '0 0 6px' }}>{r.market}</h2>
              <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 10px', lineHeight: 1.55 }}>{r.rooms}</p>
              <Link href={r.href} style={{ color: '#38bdf8', fontWeight: 700, fontSize: 13.5, textDecoration: 'none' }}>
                View Live Daily Tournaments &amp; Schedules
              </Link>
            </section>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link href="/poker-rooms/near-airport" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, textDecoration: 'none' }}>
            Browse Poker Rooms Near Airports
          </Link>
          <Link href="/club-commander" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.45)', fontWeight: 700, textDecoration: 'none' }}>
            Run A 24-Hour Room? Explore Club Commander
          </Link>
        </div>
        <div style={{ marginTop: 28 }}>
          <SmarterAccountUnlockGate surface="poker-rooms-24-hour" context="poker-rooms-24-hour" redirectPath="/poker-rooms/24-hour" />
        </div>
      </main>
    </div>
  );
}
