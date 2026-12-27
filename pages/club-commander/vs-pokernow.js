import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { handleCommanderLinkClick } from '../../src/lib/commander/openClubCommander';

const PAGE_URL = 'https://smarter.poker/club-commander/vs-pokernow';
const PAGE_TITLE = 'Club Commander Vs. PokerNow (Live Home Games Vs. Browser Tables)';
const PAGE_DESC =
  'Compare Club Commander & Smarter.Poker Home Games Vs. PokerNow: Purpose-Built Live In-Person Home Game Rosters, Smart TV Blind Clocks, Waitlists, And Local Discovery Starting At $49/Mo After A $1 First Month (Plus Free Online Private Clubs In Poker Arena).';

const COMPARE_ROWS = [
  { capability: 'Live In-Person Home Game Waitlists & RSVPs', commander: 'Built-In (With Host Address Privacy)', competitor: 'Online Browser Tables Only' },
  { capability: 'Smart TV Live Tournament Blind Clock', commander: 'Built-In For Live Felt Tables', competitor: 'Online Table Timer Only' },
  { capability: 'Public Local Discovery By City & State', commander: 'Indexed On Smarter.Poker Home Games', competitor: 'Private Link Sharing Only' },
  { capability: 'Printable Table Posters & House Rules Sheets', commander: 'Free Built-In Host Templates & QR Posters', competitor: 'Not Included' },
  { capability: 'Online Private Club Poker Option', commander: 'Smarter.Poker Poker Arena (Free To Create & Join)', competitor: 'Browser Virtual Table' },
  { capability: 'Room & League Software Pricing', commander: 'Home Game $49, Charity $199, Club $299/Mo ($1 First Month); Free For Players', competitor: 'Online Club Subscription Tiers' },
];

const VS_FAQS = [
  {
    q: 'What Is The Main Difference Between Club Commander And PokerNow?',
    a: 'PokerNow Is Designed For Virtual Browser-Based Online Games. Club Commander & Smarter.Poker Home Games Are Built Specifically For Live In-Person Home Games, Bar Poker Leagues, And Cardrooms With Smart TV Blind Clocks, Mobile Waitlists, Privacy-First RSVPs, And Local Discovery.',
  },
  {
    q: 'Can Our Home Game Play Online On Smarter.Poker Between Live Nights Too?',
    a: 'Yes. Smarter.Poker Includes Poker Arena For Private Online Clubs (Free To Create And Join, Free To Run For 30 Days) Alongside Our Live Home Games Directory And Club Commander Software.',
  },
  {
    q: 'How Much Does Listing A Live Home Game Cost?',
    a: 'Listing A Live Home Game In The Smarter.Poker Directory And Requesting A Seat Are Free For Hosts And Players With Zero Rake. Upgrading Recurring Leagues To Club Commander Starts At $49 A Month After A $1 First Month.',
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      `# ${PAGE_TITLE}`,
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Side-By-Side Comparison',
      ...COMPARE_ROWS.map((r) => `- **${r.capability}**: Club Commander = ${r.commander} | PokerNow = ${r.competitor}`),
      '',
      '## Pricing',
      '- Club Commander Paid Monthly Plans: Home Game $49, Charity $199, Club $299 A Month; First Month $1. Free For Players.',
      '- Free Home Games Directory Listing: Separate And Free For Hosts And Players.',
      '',
      '## Related Links',
      '- Home Games Directory By State: https://smarter.poker/hub/home-games/in',
      '- Migrate Home Game To Club Commander: https://smarter.poker/club-commander/migrate-home-game-to-club-commander',
      '- Best Poker Home Game Apps (2027): https://smarter.poker/compare/best-poker-home-game-apps',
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

export default function ClubCommanderVsPokerNowPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander Live Home Game Software',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: {
        '@type': 'Offer',
        price: '49',
        priceCurrency: 'USD',
        description: '$49 A Month After A $1 First Month; Free For Players.',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: VS_FAQS.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Home', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'Vs. PokerNow', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent('Club Commander Vs. PokerNow')}&statLabel=COMPARE&statValue=LIVE+GAMES`}
      />
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
        />
      </Head>

      <UniversalHeader pageDepth={2} />
      <PokerNearMeFamilyNav />

      <main style={{ maxWidth: 1020, margin: '0 auto', padding: '28px 18px 72px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 12, color: '#94a3b8', marginBottom: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link href="/" style={{ color: '#94a3b8', textDecoration: 'none' }}>Home</Link>
          <span>/</span>
          <Link href="/club-commander" style={{ color: '#94a3b8', textDecoration: 'none' }}>Club Commander</Link>
          <span>/</span>
          <span style={{ color: '#f8fafc' }}>Vs. PokerNow</span>
        </nav>

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            Live In-Person Home Games Vs. Browser Tables
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Club Commander Vs. PokerNow
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Hosting A Real-Felt Home Poker Game Or Weekly Bar League? While PokerNow Handles Virtual Browser Tables,
            Club Commander &amp; Smarter.Poker Home Games Give Live Hosts Smart TV Blind Clocks, Mobile Waitlists,
            Privacy-First Seat Requests, And Local Player Discovery Starting At $49 A Month After A $1 First Month.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}
            >
              List Your Live Game Free
            </Link>
            <Link
              href="/club-commander/demo"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Try Club Commander Demo
            </Link>
          </div>
        </header>

        <section aria-labelledby="vs-pn-table-heading" data-testid="vs-pokernow-table" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24, overflowX: 'auto' }}>
          <h2 id="vs-pn-table-heading" style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Feature Comparison: Club Commander Vs. PokerNow
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(56,189,248,0.35)', textAlign: 'left' }}>
                <th style={{ padding: '10px 8px', color: '#38bdf8' }}>Capability</th>
                <th style={{ padding: '10px 8px', color: '#f8fafc' }}>Club Commander (Smarter.Poker)</th>
                <th style={{ padding: '10px 8px', color: '#94a3b8' }}>PokerNow</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map((row) => (
                <tr key={row.capability} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)' }}>
                  <td style={{ padding: '10px 8px', fontWeight: 700, color: '#f8fafc' }}>{row.capability}</td>
                  <td style={{ padding: '10px 8px', color: '#7dd3fc', fontWeight: 700 }}>{row.commander}</td>
                  <td style={{ padding: '10px 8px', color: '#94a3b8' }}>{row.competitor}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="vs-pn-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="vs-pn-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Club Commander Vs. PokerNow FAQ
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {VS_FAQS.map((item) => (
              <div key={item.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/club-commander/vs-pokernow"
          title={PAGE_TITLE}
          slug="vs-pokernow"
          summary="Club Commander & Smarter.Poker Home Games Power Live In-Person Home Games And Bar Leagues With Smart TV Blind Clocks, Mobile Waitlists, Privacy-First RSVPs, And Local Discovery Starting At $49 A Month After A $1 First Month."
        />
      </main>
    </div>
  );
}
