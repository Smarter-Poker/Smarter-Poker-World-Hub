import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CommanderRoiCalculator from '../../../src/components/commander/CommanderRoiCalculator';
import SmarterScheduleEmbedBox from '../../../src/components/seo/SmarterScheduleEmbedBox';
import {
  COMMANDER_CITY_MARKETS,
  findCommanderCityMarket,
} from '../../../src/content/commander/cityMarkets.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const market = findCommanderCityMarket(params?.city);
  if (!market) {
    return { notFound: true };
  }

  const pageUrl = `https://smarter.poker/club-commander/cities/${market.slug}`;
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      `# ${market.heading} | Club Commander`,
      '',
      `URL: ${pageUrl}`,
      '',
      market.description,
      '',
      '## Key Capabilities',
      ...market.highlights.map((h) => `- ${h}`),
      '',
      '## Related Links',
      `- Live ${market.city} Daily Tournaments: https://smarter.poker/daily-tournaments/${market.stateSlug}/${market.slug}`,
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
      otherCities: COMMANDER_CITY_MARKETS.filter((c) => c.slug !== market.slug).map((c) => ({
        slug: c.slug,
        city: c.city,
        stateCode: c.stateCode,
      })),
    },
  };
}

export default function ClubCommanderCityMarketPage({ market, otherCities = [] }) {
  if (!market) return null;
  const pageUrl = `https://smarter.poker/club-commander/cities/${market.slug}`;
  const ogImage = `https://smarter.poker/api/og/club-commander?title=${encodeURIComponent(market.title)}&category=${encodeURIComponent(`${market.city}, ${market.stateCode} Poker Software`)}`;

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
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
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
            <Link href={`/daily-tournaments/${market.stateSlug}/${market.slug}`} style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Live {market.city} Tournaments
            </Link>
            <Link href="/club-commander/room-audit" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#34d399', border: '1px solid rgba(52, 211, 153, 0.45)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Free Room Audit Score
            </Link>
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
      </main>
    </div>
  );
}
