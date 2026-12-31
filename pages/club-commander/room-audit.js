import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import CommanderRoomAudit from '../../src/components/commander/CommanderRoomAudit';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/room-audit';
const PAGE_TITLE = 'Poker Room Discoverability Audit';
const PAGE_DESC =
  'Score Your Casino, Cardroom, Or Social Poker Club From 0 To 100 Across Live Waitlists, Daily Tournaments, Floor TVs, And Free Website Embeds.';

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Free Poker Room Discoverability Audit | Club Commander',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## 5 Pillars Scored',
      '- Claimed & Verified Venue Listing On Smarter.Poker (20 Points)',
      '- Live Cash Tables & Mobile Waitlists Broadcasted Online (25 Points)',
      '- Daily & Nightly Tournament Schedules Published With Guarantees (20 Points)',
      '- Floor Smart TV Waitlist, Clock & High-Hand Displays (15 Points)',
      '- Zero-Cookie Live Schedule Widget Embedded On Room Website (20 Points)',
      '',
      '## Next Steps',
      '- Claim Your Room Free: https://smarter.poker/hub/poker-near-me/claim-venue',
      '- Explore Club Commander: https://smarter.poker/club-commander',
      '- Build Free Website Embed: https://smarter.poker/club-commander/embeds',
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

export default function ClubCommanderRoomAuditPage() {
  const ogImage =
    'https://smarter.poker/api/og/club-commander?title=Poker+Room+Discoverability+Audit&category=Free+B2B+Scorecard';

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebApplication',
      name: 'Club Commander Poker Room Discoverability Audit',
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
        { '@type': 'ListItem', position: 3, name: 'Room Audit', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/room-audit"
        ogImage={ogImage}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Room Audit</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <h1 style={{ fontSize: 'clamp(26px, 4vw, 36px)', color: '#f8fafc', margin: '0 0 10px' }}>
            Free Poker Room Discoverability &amp; Operations Audit
          </h1>
          <p style={{ fontSize: 15.5, lineHeight: 1.65, color: '#cbd5e1', margin: 0 }}>
            {PAGE_DESC}
          </p>
        </header>

        <CommanderRoomAudit />

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/room-audit"
          title={PAGE_TITLE}
          summary={PAGE_DESC}
          slug="room-audit"
        />
      </main>
    </div>
  );
}
