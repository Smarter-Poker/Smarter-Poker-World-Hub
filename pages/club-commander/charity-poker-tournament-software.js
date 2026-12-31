import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { handleCommanderLinkClick } from '../../src/lib/commander/openClubCommander';

const PAGE_URL = 'https://smarter.poker/club-commander/charity-poker-tournament-software';
const PAGE_TITLE = 'Charity Poker Tournament & Fundraiser Management Software';
const PAGE_DESC =
  'Run Nonprofit Poker Fundraisers, Multi-Table Charity Tournaments, And Social Club Events In A Browser With Club Commander: Smart TV Blind Clocks, Mobile Registration, Waitlists, And Dealer Rotations From $199 A Month For Charity Rooms (First Month $1; Home Games Free).';

const CHARITY_FEATURES = [
  {
    title: 'Multi-Table Smart TV Tournament Clocks',
    desc: 'Display Synchronized Blind Levels, Antes, Break Timers, Rebuy Windows, And Player Counts Across Every Screen In Your Charity Hall Or Banquet Room.',
  },
  {
    title: 'Fast QR Check-In & Automated Seat Assignments',
    desc: 'Eliminate Registration Lines Before Level 1. Players Scan A Table Poster QR Code To Join The Roster, Check In, Or Enter The Alternate Waitlist From Their Phone.',
  },
  {
    title: 'Table Balancing, Rebuys & Payout Tracking',
    desc: 'Keep Multi-Table Nonprofit Events Moving On Schedule With Structured Blind Sheets, Prize Pool Payout Splits, And Clean Organizer Operations.',
  },
  {
    title: 'Zero Proprietary Servers Or Hardware Lock-In',
    desc: 'Run Your Entire Fundraiser From Standard Laptops, Tablets, And Smart TVs. Free For Players; Paid Monthly Plans For Rooms Start At $1 For The First Month.',
  },
];

const CHARITY_FAQS = [
  {
    q: 'How Much Does Club Commander Charity Poker Software Cost?',
    a: 'Club Commander Is Free For Home Games. Paid Monthly Plans For Rooms Are Charity $199 And Club $299, With A $1 First Month. Players Always Use Smarter.Poker Free.',
  },
  {
    q: 'Does Smarter.Poker Handle Charity Buy-Ins Or Take A Cut Of Donations?',
    a: 'Never. Smarter.Poker Takes No Rake, Takes Zero Percentage Of Fundraiser Proceeds, And Handles No Money. Club Commander Provides Event Operations Software Only.',
  },
  {
    q: 'Can We Print QR Posters And Rules Sheets For Our Charity Poker Night?',
    a: 'Yes. Use Our Free Home Game QR Poster Generator (/club-commander/home-game-qr-poster) And Printable Rules & Bank Sheet Templates (/club-commander/home-game-templates) To Prepare Every Table In Minutes.',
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
      '## Pricing For Rooms',
      '- Home Game Free; Charity $199, Club $299 A Month, First Month $1. Free For Players.',
      '- Smarter.Poker Takes No Rake And Handles No Money.',
      '',
      '## Core Charity Tournament Capabilities',
      ...CHARITY_FEATURES.map((f) => `- **${f.title}**: ${f.desc}`),
      '',
      '## Related Links',
      '- Club Commander Overview: https://smarter.poker/club-commander',
      '- Home Game QR Poster Generator: https://smarter.poker/club-commander/home-game-qr-poster',
      '- Printable Host Templates: https://smarter.poker/club-commander/home-game-templates',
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

export default function CharityPokerTournamentSoftwarePage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${PAGE_URL}#software`,
      isPartOf: { '@id': 'https://smarter.poker/club-commander#software' },
      provider: { '@type': 'Organization', '@id': 'https://smarter.poker/#organization', name: 'Smarter.Poker', url: 'https://smarter.poker' },
      name: 'Club Commander Charity Poker Tournament Software',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: {
        '@type': 'Offer',
        price: '199',
        priceCurrency: 'USD',
        description: 'Charity $199 A Month After A $1 First Month (Home Games Free, Club $299); Free For Players.',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: CHARITY_FAQS.map((item) => ({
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
        { '@type': 'ListItem', position: 3, name: 'Charity Poker Tournament Software', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=CHARITY&statValue=%241+FIRST+MO`}
      />
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Charity Poker Tournament Software Updates - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Charity Poker Tournament Software JSON Feed - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.json"
        />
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
          <span style={{ color: '#f8fafc' }}>Charity Poker Tournament Software</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            Club Commander For Charity Rooms &amp; Fundraisers
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Charity Poker Tournament &amp; Fundraiser Management Software
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Run Multi-Table Nonprofit Poker Nights, Licensed Charity Cardrooms, And Annual Fundraiser Tournaments
            From Any Browser. Synchronized Smart TV Blind Clocks, QR Check-In, Automated Waitlists, And Floor Displays
            At Charity $199 A Month After A $1 First Month (Home Games Free, Club $299; Free For Players).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=charity"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=charity')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}
            >
              Start Charity Plan ($1 First Month)
            </Link>
            <Link
              href="/club-commander/demo"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Try Interactive Demo
            </Link>
            <Link
              href="/club-commander/home-game-qr-poster"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Print Event QR Posters
            </Link>
          </div>
          <div
            data-testid="charity-calculator-presets"
            style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid rgba(148,184,224,0.18)', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
          >
            <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8' }}>1-Click Charity Presets:</span>
            <Link
              href="/tools/home-game-director?players=36&buyin=100&levelMins=20"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '0 12px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.35)', color: '#7dd3fc', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}
            >
              36-Player Fundraiser ($100, 20m)
            </Link>
            <Link
              href="/tools/home-game-director?players=54&buyin=150&levelMins=20"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '0 12px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.35)', color: '#7dd3fc', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}
            >
              54-Player Multi-Table ($150, 20m)
            </Link>
            <Link
              href="/tools/home-game-kit?format=tournament&players=10&set=1000&preset=t25000"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 34, padding: '0 12px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 12, textDecoration: 'none' }}
            >
              Charity 1,000-Chip Set Calculator
            </Link>
          </div>
        </header>

        <section aria-label="Charity Tournament Features" data-testid="charity-software-features" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: 14, marginBottom: 24 }}>
          {CHARITY_FEATURES.map((feat) => (
            <div key={feat.title} style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
              <h2 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>{feat.title}</h2>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#94a3b8' }}>{feat.desc}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="charity-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="charity-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Charity Poker Tournament Software FAQ
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {CHARITY_FAQS.map((item) => (
              <div key={item.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/club-commander/charity-poker-tournament-software"
          title={PAGE_TITLE}
          slug="charity-poker-tournament-software"
          summary="Club Commander Charity Poker Tournament Software Powers Nonprofit Fundraisers And Licensed Charity Rooms With Smart TV Blind Clocks, QR Check-In, And Automated Waitlists At Charity $199 A Month After A $1 First Month (Home Games Free, Club $299; Free For Players)."
        />
      </main>
    </div>
  );
}
