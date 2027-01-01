import React from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../../src/components/commander/ClubCommanderSeoFooterKit';
import CommanderRoiCalculator from '../../../src/components/commander/CommanderRoiCalculator';
import {
  COMMANDER_INTL_CITY_MARKETS,
  findCommanderIntlCityMarket,
} from '../../../src/content/commander/internationalCityMarkets.mjs';

export async function getServerSideProps({ params, req, res, query }) {
  const market = findCommanderIntlCityMarket(params?.city);
  if (!market) {
    return { notFound: true };
  }

  const pageUrl = `https://smarter.poker/club-commander/global/${market.slug}`;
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
      '## Related Resources',
      '- International Poker Room Hub: https://smarter.poker/club-commander/international',
      '- Live Interactive Demo: https://smarter.poker/club-commander/demo',
      '- Hardware Compatibility Guide: https://smarter.poker/club-commander/hardware-guide',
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
      otherCities: COMMANDER_INTL_CITY_MARKETS.filter((c) => c.slug !== market.slug).map((c) => ({
        slug: c.slug,
        city: c.city,
        countryCode: c.countryCode,
      })),
    },
  };
}

export default function ClubCommanderGlobalCityPage({ market, otherCities = [] }) {
  if (!market) return null;
  const pageUrl = `https://smarter.poker/club-commander/global/${market.slug}`;
  const ogImage = `https://smarter.poker/api/og/club-commander?title=${encodeURIComponent(market.title)}&category=${encodeURIComponent(`${market.city}, ${market.country}`)}`;

  const globalFaqs = [
    {
      q: `Does Club Commander Support Multi-Currency Poker Rooms In ${market.city}?`,
      a: `Yes. Club Commander Supports Local Currency Buy-Ins, Multi-Language Floor Interfaces, And Cloud Tournament Clocks For ${market.city} (${market.countryCode}) Venues.`,
    },
    {
      q: `How Much Does Club Commander Cost For Cardrooms In ${market.city}?`,
      a: `Club Commander Is Free For Home Games. Plans For Rooms Start At $199 A Month After A $1 First Month With Zero Proprietary On-Premise Servers Required.`,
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
      mainEntity: globalFaqs.map((f) => ({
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
        { '@type': 'ListItem', position: 3, name: 'International', item: 'https://smarter.poker/club-commander/international' },
        { '@type': 'ListItem', position: 4, name: market.city, item: pageUrl },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={market.title}
        description={market.description}
        canonical={`/club-commander/global/${market.slug}`}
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
          <Link href="/club-commander/international" style={{ color: '#38bdf8' }}>International</Link>
          {' / '}
          <span>{market.city}</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            {market.city}, {market.country} Cloud Poker Room Software
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 10px' }}>
            {market.heading}
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px' }}>
            {market.description}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href="/hub/commander" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Launch {market.city} Cloud Console
            </Link>
            <Link href="/club-commander/demo" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Try Live Interactive Demo
            </Link>
            <Link href="/club-commander/hardware-guide" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#5cc8fb', border: '1px solid rgba(92, 200, 251, 0.45)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Zero-Hardware Setup Guide
            </Link>
          </div>
        </header>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22, marginBottom: 24 }}>
          <h2 style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Built For {market.city} Cardrooms, Casinos &amp; Poker Leagues
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.75, color: '#cbd5e1', fontSize: 14.5 }}>
            {market.highlights.map((h) => (
              <li key={h} style={{ marginBottom: 6 }}>{h}</li>
            ))}
          </ul>
        </section>

        <CommanderRoiCalculator />

        <section style={{ marginTop: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginBottom: 12 }}>
            Club Commander In Other International Poker Cities
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {otherCities.map((c) => (
              <Link
                key={c.slug}
                href={`/club-commander/global/${c.slug}`}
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
                {c.city} ({c.countryCode})
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="global-faq-heading" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22, marginTop: 24 }}>
          <h2 id="global-faq-heading" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            {market.city} ({market.countryCode}) Poker Room Software FAQ
          </h2>
          {globalFaqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath={`/club-commander/global/${market.slug}`}
          title={`Club Commander Poker Room Software In ${market.city} (${market.countryCode})`}
          summary={`Cloud Poker Room Software For ${market.city} (${market.countryCode}) Cardrooms And Casinos: Live Waitlists, Multi-Currency Tournament Clocks, And Smart TV Signage Starting At $199 A Month After A $1 First Month, And Free For Home Games.`}
          slug={`global-${market.slug}`}
          quickAnswerLabel={`Quick Answer: Cardroom Software In ${market.city} (2027)`}
        />
      </main>
    </div>
  );
}
