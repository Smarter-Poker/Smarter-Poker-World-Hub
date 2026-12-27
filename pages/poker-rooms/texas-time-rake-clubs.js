import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';

const PAGE_URL = 'https://smarter.poker/poker-rooms/texas-time-rake-clubs';
const PAGE_TITLE = 'Texas Time-Rake & No-Rake Poker Clubs';
const PAGE_DESC =
  'Complete 2027 Guide To Texas Social Poker Clubs Using Hourly Seat Fees Instead Of Pot Rake Across Austin, Houston, Dallas-Fort Worth, And San Antonio.';

const TEXAS_METROS = [
  { city: 'Austin & Round Rock', highlights: 'Home To The Lodge Card Club, Texas Card House Austin, And Shuffle 512 With Deep NLH And PLO Action.', commanderHref: '/club-commander/cities/austin', airportHref: '/poker-rooms/near-airport/aus' },
  { city: 'Houston Metro', highlights: 'High-Volume Card Houses Including Texas Card House Houston, Champions Club Texas, And Legends Poker Room.', commanderHref: '/club-commander/cities/houston', airportHref: '/poker-rooms/near-airport/iah' },
  { city: 'Dallas-Fort Worth', highlights: 'Fast-Growing DFW Social Clubs Including Texas Card House Dallas, Poker House Dallas, And Shuffle 214.', commanderHref: '/club-commander/cities/dallas', airportHref: '/poker-rooms/near-airport/dfw' },
  { city: 'San Antonio', highlights: 'Active Daily Deepstack Tournaments And Friendly Low-To-Mid Stakes Cash Games Across South Central Texas.', commanderHref: '/club-commander/cities/san-antonio', airportHref: '/daily-tournaments/texas' },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Texas Hourly Seat-Fee & No-Rake Social Poker Clubs (2027 Guide)',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## How Texas Social Poker Clubs Work',
      '- Zero Pot Rake: Clubs Charge A Membership Fee Plus An Hourly Seat Time Fee ($10 To $15/Hr Typical).',
      '- Larger Pots & Deeper Action: Keeping 100% Of Every Pot On The Table Fuels Deeper Stacks And Active PLO Games.',
      '',
      '## Major Texas Poker Metros',
      ...TEXAS_METROS.map((m) => `- **${m.city}**: ${m.highlights}`),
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

export default function TexasTimeRakeClubsPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: 'How Do Texas Time-Rake Poker Clubs Work?',
          acceptedAnswer: {
            '@type': 'Answer',
            text: 'Texas Social Poker Clubs Do Not Take A Percentage Rake From Pots. Instead, Players Pay A Daily Or Monthly Membership Fee And An Hourly Seat Time Fee, Typically $10 To $15 Per Hour.',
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
        { '@type': 'ListItem', position: 3, name: 'Texas Time-Rake Clubs', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/poker-rooms/texas-time-rake-clubs"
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
          <span>Texas Time-Rake Clubs</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Zero Pot Rake - Hourly Seat Fee Model
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Texas Time-Rake &amp; Social Poker Clubs Guide
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: 0, maxWidth: 840 }}>{PAGE_DESC}</p>
        </header>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginBottom: 24 }}>
          {TEXAS_METROS.map((m) => (
            <section key={m.city} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.26)', padding: 18 }}>
              <h2 style={{ fontSize: 18, color: '#f8fafc', margin: '0 0 6px' }}>{m.city}</h2>
              <p style={{ fontSize: 14, color: '#cbd5e1', margin: '0 0 12px', lineHeight: 1.55 }}>{m.highlights}</p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <Link href={m.airportHref} style={{ color: '#38bdf8', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
                  Travel &amp; Schedule Guide
                </Link>
                <Link href={m.commanderHref} style={{ color: '#34d399', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}>
                  Club Software
                </Link>
              </div>
            </section>
          ))}
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
          <Link href="/daily-tournaments/texas" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, textDecoration: 'none' }}>
            Live Texas Daily Tournaments
          </Link>
          <Link href="/club-commander/states/texas" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#34d399', border: '1px solid rgba(52, 211, 153, 0.45)', fontWeight: 800, textDecoration: 'none' }}>
            Own A Texas Club? Explore Club Commander TX
          </Link>
        </div>
        <div style={{ marginTop: 28 }}>
          <SmarterAccountUnlockGate surface="poker-rooms-texas-time-rake-clubs" context="poker-rooms-texas-time-rake-clubs" redirectPath="/poker-rooms/texas-time-rake-clubs" />
        </div>
      </main>
    </div>
  );
}
