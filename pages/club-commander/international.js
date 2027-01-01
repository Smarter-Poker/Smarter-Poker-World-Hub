import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/international';
const PAGE_TITLE = 'International Poker Room Software';
const PAGE_DESC =
  'Cloud Poker Room Waitlist, Tournament Clock, And Smart TV Display Software For Casinos And Cardrooms In Canada, UK, Ireland, Europe, Australia, And Latin America.';

const REGIONS = [
  { region: 'Canada (Montreal, Toronto, Vancouver, Calgary)', detail: 'Cloud Waitlists, Multi-Table Tournament Clocks, And Bilingual Player Visibility With Zero Cross-Border Hardware Shipping.' },
  { region: 'United Kingdom & Ireland (London, Manchester, Dublin)', detail: 'Browser-Native Floor Displays, Festival Blind Clocks, And Automated Seat Alerts On Existing Smart TVs.' },
  { region: 'Continental Europe (Spain, Germany, Austria, France, Czechia)', detail: 'Instant Cloud Deployment For Casino Poker Floors And Major European Festival Stops Without Proprietary Server Racks.' },
  { region: 'Australia & New Zealand (Sydney, Melbourne, Brisbane)', detail: 'Pub Poker Leagues, Club Series, And Casino Cash Waitlists Powered From Any Tablet Browser.' },
  { region: 'Latin America (Brazil, Mexico, Colombia, Argentina)', detail: 'Dedicated Spanish (/es/club-commander) And Portuguese (/pt/club-commander) Onboarding For Fast-Growing Poker Clubs.' },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# International & Canadian Poker Room Management Software | Club Commander',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Supported Global Poker Markets',
      ...REGIONS.map((r) => `- **${r.region}**: ${r.detail}`),
      '',
      '## Localized B2B Hubs',
      '- English Hub: https://smarter.poker/club-commander',
      '- Spanish Hub (Espanol): https://smarter.poker/es/club-commander',
      '- Portuguese Hub (Portugues): https://smarter.poker/pt/club-commander',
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

export default function ClubCommanderInternationalPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander International Poker Room Software',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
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
        { '@type': 'ListItem', position: 3, name: 'International Markets', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/international"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=International+Poker+Room+Software&category=Global+Cloud+Cardrooms"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>International</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 26, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Global Cloud Cardroom Deployment
          </div>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 10px' }}>
            International &amp; Canadian Poker Room Management Software
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 18px' }}>
            {PAGE_DESC}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <Link href="/hub/poker-near-me/claim-venue" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#00d4ff', color: '#04101d', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Claim Your Venue Free
            </Link>
            <Link href="/es/club-commander" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.5)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Ver En Espanol
            </Link>
            <Link href="/pt/club-commander" style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '10px 18px', background: '#06101f', color: '#5cc8fb', border: '1px solid rgba(92, 200, 251, 0.5)', fontWeight: 800, fontSize: 14, textDecoration: 'none', borderRadius: 0 }}>
              Ver Em Portugues
            </Link>
          </div>
        </header>

        <section style={{ display: 'grid', gap: 14, marginBottom: 24 }}>
          {REGIONS.map((item) => (
            <div key={item.region} style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 20 }}>
              <h2 style={{ fontSize: 18, color: '#f8fafc', margin: '0 0 6px' }}>{item.region}</h2>
              <p style={{ fontSize: 14.5, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>{item.detail}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="intl-cities" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', borderRadius: 0, padding: 22 }}>
          <h2 id="intl-cities" style={{ fontSize: 20, color: '#f8fafc', margin: '0 0 12px' }}>
            Club Commander Software By International Poker City
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {[
              { slug: 'toronto', label: 'Toronto (CA)' },
              { slug: 'montreal', label: 'Montreal (CA)' },
              { slug: 'calgary', label: 'Calgary (CA)' },
              { slug: 'vancouver', label: 'Vancouver (CA)' },
              { slug: 'london', label: 'London (UK)' },
              { slug: 'manchester', label: 'Manchester (UK)' },
              { slug: 'dublin', label: 'Dublin (IE)' },
              { slug: 'sydney', label: 'Sydney (AU)' },
            ].map((c) => (
              <Link
                key={c.slug}
                href={`/club-commander/global/${c.slug}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
                  padding: '8px 14px',
                  background: '#06101f',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#38bdf8',
                  fontSize: 13.5,
                  fontWeight: 700,
                  textDecoration: 'none',
                  borderRadius: 0,
                }}
              >
                {c.label}
              </Link>
            ))}
          </div>
        </section>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/international"
          title="Club Commander International Poker Room Software"
          summary="Cloud Poker Room Management Software For International Casinos And Cardrooms Across Canada, The UK, Europe, Australia, And Latin America With Multi-Currency Tournament Clocks And Mobile Waitlists."
          slug="international"
        />
      </main>
    </div>
  );
}
