import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../../src/components/commander/CommanderDemoCallout';
import CommanderRoiCalculator from '../../../src/components/commander/CommanderRoiCalculator';
import ClubCommanderSeoFooterKit from '../../../src/components/commander/ClubCommanderSeoFooterKit';
import SmarterScheduleEmbedBox from '../../../src/components/seo/SmarterScheduleEmbedBox';
import {
  COMMANDER_CITY_MARKETS,
  findCommanderCityMarket,
  getCityTournamentsHref,
} from '../../../src/content/commander/cityMarkets.mjs';
import { getCityRooms } from '../../../src/lib/server/venueStats.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const market = findCommanderCityMarket(params?.city);
  if (!market) {
    return { notFound: true };
  }

  const { count: liveRoomCount, topRooms, isCityExact } = await getCityRooms(market.stateCode, market.city, { limit: 6 }).catch(() => ({
    count: 0,
    topRooms: [],
    isCityExact: false,
  }));

  const pageUrl = `https://smarter.poker/club-commander/cities/${market.slug}`;
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      `# ${market.heading} | Club Commander`,
      '',
      `URL: ${pageUrl}`,
      ...(liveRoomCount > 0 ? [`Tracked Local Rooms: ${liveRoomCount}`] : []),
      '',
      market.description,
      '',
      '## Key Capabilities',
      ...market.highlights.map((h) => `- ${h}`),
      ...(topRooms.length > 0
        ? [
            '',
            `## Tracked ${isCityExact ? market.city : market.stateCode} Poker Rooms`,
            ...topRooms.map((r) => `- ${r.name}${r.city ? ` (${r.city})` : ''}: https://smarter.poker/hub/venues/${r.id}`),
          ]
        : []),
      '',
      '## Related Links',
      `- Live ${market.city} Daily Tournaments: https://smarter.poker${getCityTournamentsHref(market)}`,
      `- ${market.stateCode} State Poker Software: https://smarter.poker/club-commander/states/${market.stateSlug}`,
      '- Claim Your Poker Room Free: https://smarter.poker/hub/poker-near-me/claim-venue',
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
      market,
      liveRoomCount,
      topRooms,
      isCityExact,
      otherCities: COMMANDER_CITY_MARKETS.filter((c) => c.slug !== market.slug).map((c) => ({
        slug: c.slug,
        city: c.city,
        stateCode: c.stateCode,
      })),
    },
  };
}

export default function ClubCommanderCityMarketPage({ market, liveRoomCount = 0, topRooms = [], isCityExact = false, otherCities = [] }) {
  if (!market) return null;
  const pageUrl = `https://smarter.poker/club-commander/cities/${market.slug}`;
  const ogImage = `https://smarter.poker/api/og/club-commander?title=${encodeURIComponent(market.title)}&category=${encodeURIComponent(`${market.city}, ${market.stateCode} Poker Software`)}`;

  const cityFaqs = [
    {
      q: `How Much Does Club Commander Cost For Poker Rooms In ${market.city}, ${market.stateCode}?`,
      a: `Club Commander Is Free For Home Games. Plans For Rooms Start At $199 A Month After A $1 First Month With Zero Proprietary Server Purchases Or Per-Table Hardware Fees.`,
    },
    {
      q: `Does Club Commander Require Proprietary Casino Servers In ${market.city}?`,
      a: `No. Club Commander Runs 100% In The Cloud On Standard iPads, Android Tablets, And Browser-Capable Smart TVs Already In Your ${market.city} Cardroom.`,
    },
    {
      q: `Can ${market.city} Players Join Cash-Game Waitlists Remotely?`,
      a: `Yes. Players In ${market.city}, ${market.stateCode} Can View Live Open Tables, Join Remote Waitlists From Mobile, And Receive Automated SMS Seat Alerts.`,
    },
  ];

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: `Club Commander ${market.city} Poker Room Software`,
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      url: pageUrl,
      description: market.description,
      featureList: market.highlights,
      offers: { '@type': 'Offer', price: '199', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: cityFaqs.map((f) => ({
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
        { '@type': 'ListItem', position: 3, name: `${market.city}, ${market.stateCode}`, item: pageUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={market.title}
        description={market.description}
        canonical={`/club-commander/cities/${market.slug}`}
        markdownUrl={`${pageUrl}.md`}
        ogImage={ogImage}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={3} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <Link href={`/club-commander/states/${market.stateSlug}`} style={{ color: '#38bdf8' }}>{market.stateCode}</Link>
          {' / '}
          <span>{market.city}</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            {market.city}, {market.stateCode} Cloud Poker Room Software
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 10px' }}>
            {market.heading}
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px' }}>
            {market.description}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href="/hub/poker-near-me/claim-venue" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Claim Your {market.city} Room Free
            </Link>
            <Link href={getCityTournamentsHref(market)} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Live {market.city} Tournaments
            </Link>
            <Link href="/club-commander/room-audit" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#34d399', border: '1px solid rgba(52, 211, 153, 0.45)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Free Room Audit Score
            </Link>
            {market.stateCode && (
              <Link
                href={`/hub/home-games/in/${String(market.stateCode).toLowerCase()}`}
                data-testid="commander-city-home-games-crosslink"
                style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#7dd3fc', border: '1px solid rgba(56, 189, 248, 0.35)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}
              >
                Home Games &amp; Bar Leagues In {market.city}
              </Link>
            )}
          </div>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Built For {market.city} Poker Rooms &amp; Card Houses
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75, color: '#cbd5e1', fontSize: 14.5 }}>
            {market.highlights.map((h) => (
              <li key={h} style={{ marginBottom: 6 }}>{h}</li>
            ))}
          </ul>
        </section>

        {topRooms.length > 0 && (
          <section style={{ background: '#0a1a2b', border: '1px solid rgba(52, 211, 153, 0.35)', borderRadius: 0, padding: 22, marginBottom: 24 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>
              Live Verified {isCityExact ? market.city : market.stateCode} Directory ({liveRoomCount} Tracked Rooms)
            </div>
            <h2 style={{ fontSize: 20, color: '#f8fafc', margin: '0 0 12px' }}>
              Featured {isCityExact ? market.city : market.stateCode} Poker Rooms On Smarter.Poker
            </h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: 12 }}>
              {topRooms.map((room) => (
                <div key={room.id} style={{ background: '#06101f', border: '1px solid rgba(148,184,224,0.22)', padding: 14, borderRadius: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginBottom: 4 }}>{room.name}</div>
                  <div style={{ fontSize: 12.5, color: '#94a3b8', marginBottom: 10 }}>
                    {room.city ? `${room.city}, ${market.stateCode}` : market.city}
                    {room.pokerTables > 0 ? ` · ${room.pokerTables} Tables` : ''}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    <Link href={`/hub/venues/${room.id}`} style={{ color: '#38bdf8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                      View Listing
                    </Link>
                    <Link href={`/hub/poker-near-me/claim-venue?venueId=${room.id}`} style={{ color: '#34d399', fontSize: 13, fontWeight: 800, textDecoration: 'none' }}>
                      Claim Room Free
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        <CommanderRoiCalculator />

        <SmarterScheduleEmbedBox
          label={`Embed Live ${market.city}, ${market.stateCode} Poker Schedules Free`}
          description={`Paste One Free Zero-Cookie Iframe To Display Always-Updated ${market.city} Daily Poker Schedules On Your Website.`}
          embedUrl={`https://smarter.poker/embed/daily-tournaments?state=${market.stateCode}&city=${market.slug}`}
          iframeTitle={`Club Commander ${market.city} Schedule Widget`}
        />

        <section style={{ marginTop: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginBottom: 12 }}>
            Club Commander Software In Other Major U.S. Poker Cities
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {otherCities.map((c) => (
              <Link
                key={c.slug}
                href={`/club-commander/cities/${c.slug}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '8px 14px',
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.28)',
                  color: '#38bdf8',
                  fontSize: 13.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  borderRadius: 0,
                }}
              >
                {c.city}, {c.stateCode}
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="city-faq-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22, marginTop: 24 }}>
          <h2 id="city-faq-heading" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            {market.city}, {market.stateCode} Poker Room Software FAQ
          </h2>
          {cityFaqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath={`/club-commander/cities/${market.slug}`}
          title={`Club Commander Poker Room Software In ${market.city}, ${market.stateCode}`}
          summary={`Cloud-Based Poker Room Management Software For ${market.city}, ${market.stateCode} Cardrooms: Live Mobile Waitlists, Smart TV Tournament Clocks, Hourly Comps, And High-Hand Jackpots Starting At $199 A Month After A $1 First Month, And Free For Home Games.`}
          slug={`city-${market.slug}`}
          quickAnswerLabel={`Quick Answer: Poker Room Software In ${market.city}, ${market.stateCode} (2027)`}
        />
      </main>
    </div>
  );
}
