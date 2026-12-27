import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { handleCommanderLinkClick } from '../../src/lib/commander/openClubCommander';

const PAGE_URL = 'https://smarter.poker/club-commander/vs-blind-valet';
const PAGE_TITLE = 'Club Commander Vs. Blind Valet (2027 Home Game & League Comparison)';
const PAGE_DESC =
  'Compare Club Commander By Smarter.Poker Vs. Blind Valet For Home Poker Games, Bar Poker Leagues, And Multi-Table Tournaments: Smart TV Clocks, Public Local Discovery, Mobile Waitlists, And Flat $49/Mo Home Game Pricing After A $1 First Month.';

const COMPARE_ROWS = [
  { capability: 'Browser-Based Smart TV Blind Clock', commander: 'Included (Zero Proprietary Hardware)', competitor: 'Available' },
  { capability: 'Public Local Home Game & League Directory', commander: 'Built-In On Smarter.Poker By City & State', competitor: 'No Public Player Directory' },
  { capability: 'Privacy-First Mobile Seat Requests & Waitlist', commander: 'Included (Exact Address Hidden Until Approval)', competitor: 'Manual Roster Management' },
  { capability: 'Free Browser Blind Clock & Chip Calculator', commander: 'Free Tools On Smarter.Poker (/tools/home-game-director)', competitor: 'Tiered Player Limits' },
  { capability: 'Printable QR Table Posters & Partner Badges', commander: 'Free Built-In Generators', competitor: 'Not Included' },
  { capability: 'Room & League Pricing', commander: 'Home Game $49, Charity $199, Club $299/Mo ($1 First Month); Free For Players', competitor: 'Per-Event Or Tiered Subscription' },
];

const VS_FAQS = [
  {
    q: 'Why Do Home Game Hosts And Bar Leagues Switch From Blind Valet To Club Commander?',
    a: 'Blind Valet Focuses Mainly On Tournament Timers, Whereas Club Commander Combines Smart TV Blind Clocks With Public Local Player Discovery On Smarter.Poker, Mobile Seat Requests, Waitlists, QR Check-In, Printable Host Templates, And Season Standings In One Platform.',
  },
  {
    q: 'Can I Test Smarter.Poker Blind Clocks Before Paying?',
    a: 'Yes. Anyone Can Run Our Free Browser Home Game Tournament Director (/tools/home-game-director) And Chip Set Calculator (/tools/home-game-kit) Free, Or Start Club Commander Home Games For $1 For The First Month ($49 A Month After; Free For Players).',
  },
  {
    q: 'Does Smarter.Poker Take Any Rake Or Fee From League Players?',
    a: 'Never. Smarter.Poker Takes No Rake And Handles No Money. Players Always Use Smarter.Poker Free.',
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
      ...COMPARE_ROWS.map((r) => `- **${r.capability}**: Club Commander = ${r.commander} | Blind Valet = ${r.competitor}`),
      '',
      '## Pricing',
      '- Club Commander Paid Monthly Plans: Home Game $49, Charity $199, Club $299 A Month; First Month $1. Free For Players.',
      '- Free Home Games Directory Listing: Separate And Free For Hosts And Players.',
      '',
      '## Related Links',
      '- Migrate Home Game To Club Commander: https://smarter.poker/club-commander/migrate-home-game-to-club-commander',
      '- Free Browser Blind Clock: https://smarter.poker/tools/home-game-director',
      '- Bar Poker League Software: https://smarter.poker/club-commander/bar-poker-league-software',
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

export default function ClubCommanderVsBlindValetPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander Home Game & League Software',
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
        { '@type': 'ListItem', position: 3, name: 'Vs. Blind Valet', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent('Club Commander Vs. Blind Valet')}&statLabel=COMPARE&statValue=%241+FIRST+MO`}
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
          <span style={{ color: '#f8fafc' }}>Vs. Blind Valet</span>
        </nav>

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            2027 Home Game &amp; League Software Comparison
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Club Commander Vs. Blind Valet
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Looking For A Modern Blind Valet Alternative That Does More Than Count Down Blinds? Club Commander Pairs
            Smart TV Tournament Clocks With Public Local Discovery On Smarter.Poker, Mobile Seat Requests, Waitlists,
            And Season Standings Starting At $49 A Month After A $1 First Month (Free For Players).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}
            >
              Start For $1 First Month
            </Link>
            <Link
              href="/tools/home-game-director?players=18&buyin=40&levelMins=15"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Try Free Browser Blind Clock
            </Link>
            <Link
              href="/club-commander/migrate-home-game-to-club-commander"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              3-Step Migration Guide
            </Link>
          </div>
        </header>

        <section aria-labelledby="vs-bv-table-heading" data-testid="vs-blind-valet-table" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24, overflowX: 'auto' }}>
          <h2 id="vs-bv-table-heading" style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Feature Comparison: Club Commander Vs. Blind Valet
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(56,189,248,0.35)', textAlign: 'left' }}>
                <th style={{ padding: '10px 8px', color: '#38bdf8' }}>Capability</th>
                <th style={{ padding: '10px 8px', color: '#f8fafc' }}>Club Commander (Smarter.Poker)</th>
                <th style={{ padding: '10px 8px', color: '#94a3b8' }}>Blind Valet</th>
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

        <section aria-labelledby="vs-bv-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="vs-bv-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Club Commander Vs. Blind Valet FAQ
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
          canonicalPath="/club-commander/vs-blind-valet"
          title={PAGE_TITLE}
          slug="vs-blind-valet"
          summary="Club Commander By Smarter.Poker Is A Full Home Game & Poker League Alternative To Blind Valet With Smart TV Blind Clocks, Public Local Player Discovery, Mobile Waitlists, And Season Standings From $49 A Month After A $1 First Month."
        />
      </main>
    </div>
  );
}
