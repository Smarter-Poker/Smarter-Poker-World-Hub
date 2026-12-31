import React, { useState } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { handleCommanderLinkClick } from '../../src/lib/commander/openClubCommander';

const PAGE_URL = 'https://smarter.poker/club-commander/bar-poker-league-software';
const PAGE_TITLE = 'Bar Poker League & Pub Poker Management Software';
const PAGE_DESC =
  'Run Weekly Bar Poker Leagues, Tavern Tournaments, And Multi-Venue Pub Poker Series In A Browser With Club Commander: Smart TV Blind Clocks, QR Player Check-In, Automated Waitlists, And Season Point Leaderboards From $29 A Month After 3 Months At $1 A Month.';

const CAPABILITIES = [
  {
    title: 'Smart TV Tournament Clocks Across Every Bar Table',
    desc: 'Cast Synchronized Blind Levels, Antes, Break Countdowns, Remaining Players, And Average Stacks To Any Bar Smart TV Or Tablet With Zero Proprietary Hardware.',
  },
  {
    title: 'QR Code Check-In & Mobile Seat Requests',
    desc: 'Players Scan A Table QR Code To Join The Nightly Roster Or Waitlist From Their Phone, Eliminating Paper Sign-In Clipboards And Bottlenecks At Level 1.',
  },
  {
    title: 'Season Points, Attendance & Championship Standings',
    desc: 'Track Weekly Finishes, Attendance Bonuses, And Season Qualification Across Recurring Nights Without Manual Spreadsheet Formulas.',
  },
  {
    title: 'Public Local Discovery & Free Partner Badges',
    desc: 'Publish Your Weekly Bar Poker Schedule To Smarter.Poker Home Games And Embed Free Verified HTML Badges On Your Bar Or League Website.',
  },
];

const COMPARISON_ROWS = [
  { feature: 'Browser-Based Smart TV Blind Clock', spreadsheets: 'Manual Timer App', commander: 'Built-In Synchronized Display' },
  { feature: 'Mobile Seat Requests & Waitlist', spreadsheets: 'Paper Clipboard / Group Text', commander: 'QR Check-In & Instant Alerts' },
  { feature: 'Season League Standings & Points', spreadsheets: 'Manual Weekly Spreadsheet Edits', commander: 'Automated Roster & League Tracking' },
  { feature: 'Public Local Player Discovery', spreadsheets: 'Word Of Mouth Only', commander: 'Indexed On Smarter.Poker By City & State' },
  { feature: 'Monthly Software Cost', spreadsheets: 'Hours Of Director Admin Time', commander: '$29 A Month After 3 Months At $1 A Month (Free For Players)' },
];

const LEAGUE_FAQS = [
  {
    q: 'How Much Does Club Commander Bar Poker League Software Cost?',
    a: 'Club Commander Home Game & League Software Starts At $29 A Month After 3 Months At $1 A Month For Organizers, And Is Free For Players. The Plan Includes Your Listing In The Home Games Directory.',
  },
  {
    q: 'Do Bar Poker Leagues Need Special Hardware Or A Dedicated Server?',
    a: 'No. Club Commander Runs 100% In A Standard Browser On Any Laptop, iPad, Tablet, Or Smart TV. Directors Can Manage Registration From A Phone Or Tablet While Casting The Blind Clock To Bar Screens.',
  },
  {
    q: 'Can Pub Poker Leagues Embed Badges And Link Their Own Website?',
    a: 'Yes. Use Our Free Home Game Partner Badge Generator (/club-commander/home-game-partners) And Printable Host Templates (/club-commander/home-game-templates) To Connect Your Bar Website, Meetup, Facebook Group, Or Discord Directly To Your Schedule.',
  },
  {
    q: 'Does Smarter.Poker Handle Buy-Ins Or Take Rake From Bar Poker Leagues?',
    a: 'Never. Smarter.Poker Takes No Rake And Handles No Money. Club Commander Provides Software Operations For Registration, Waitlists, Blind Clocks, And Standings Only.',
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
      '## Pricing',
      '- Club Commander Home Game & League Plan: $29 A Month After 3 Months At $1 A Month (Charity $199, Club $299; Free For Players).',
      '- Home Games Directory: Free To Browse For Players; Listing Comes With The Home Game Plan. Zero Rake.',
      '',
      '## Core Bar & Pub Poker League Capabilities',
      ...CAPABILITIES.map((c) => `- **${c.title}**: ${c.desc}`),
      '',
      '## Related Home Game & League Links',
      '- Home Game & League Software: https://smarter.poker/club-commander/home-game-and-league-software',
      '- Partner Badges & Embeds: https://smarter.poker/club-commander/home-game-partners',
      '- Free Printable Host Templates: https://smarter.poker/club-commander/home-game-templates',
      '- Free Browser Blind Clock: https://smarter.poker/tools/home-game-director',
      '- Home Games Directory By State: https://smarter.poker/hub/home-games/in',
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

export default function BarPokerLeagueSoftwarePage() {
  const [leaguePlayers, setLeaguePlayers] = useState(24);
  const [finishPlace, setFinishPlace] = useState(1);
  const safeEntrants = Math.max(4, Math.min(200, Number(leaguePlayers) || 24));
  const safePlace = Math.max(1, Math.min(safeEntrants, Number(finishPlace) || 1));
  const basePoints = Math.round(Math.sqrt(safeEntrants) * (10 / Math.sqrt(safePlace)));
  const attendanceBonus = 5;
  const totalSeasonPoints = basePoints + attendanceBonus;

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${PAGE_URL}#software`,
      isPartOf: { '@id': 'https://smarter.poker/club-commander#software' },
      provider: { '@type': 'Organization', '@id': 'https://smarter.poker/#organization', name: 'Smarter.Poker', url: 'https://smarter.poker' },
      name: 'Club Commander Bar Poker League & Pub Poker Management Software',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: {
        '@type': 'Offer',
        price: '29',
        priceCurrency: 'USD',
        description: '$29 A Month After 3 Months At $1 A Month; Free For Players.',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: LEAGUE_FAQS.map((item) => ({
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
        { '@type': 'ListItem', position: 3, name: 'Bar Poker League Software', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=LEAGUES&statValue=%241+FIRST+MO`}
      />
      <Head>
        <link
          rel="alternate"
          type="application/rss+xml"
          title="Bar Poker League Software Updates - Smarter.Poker"
          href="https://smarter.poker/api/feeds/home-games.xml"
        />
        <link
          rel="alternate"
          type="application/feed+json"
          title="Bar Poker League Software JSON Feed - Smarter.Poker"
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
          <span style={{ color: '#f8fafc' }}>Bar Poker League Software</span>
        </nav>

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            Club Commander For Bar &amp; Pub Poker Leagues
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Bar Poker League &amp; Pub Poker Management Software
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Replace Paper Sign-In Sheets, Manual Spreadsheets, And Disconnected Blind Timers. Run Your Weekly Bar Poker
            League Or Multi-Venue Pub Series In Any Browser With Synchronized Smart TV Clocks, QR Check-In, Mobile
            Waitlists, And Season Standings Starting At $29 A Month After 3 Months At $1 A Month.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}
            >
              Start For $1 A Month
            </Link>
            <Link
              href="/club-commander/demo"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Try Interactive Demo
            </Link>
            <Link
              href="/club-commander/home-game-templates"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Free League Point &amp; Rule Templates
            </Link>
            <Link
              href="/tools/home-game-director?players=18&buyin=40&levelMins=15"
              data-testid="preset-18p-bar-clock"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(56,189,248,0.4)', color: '#7dd3fc', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Launch 18-Player Bar League Clock
            </Link>
          </div>
        </header>

        <section aria-labelledby="league-capabilities-heading" data-testid="bar-league-capabilities" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 230px), 1fr))', gap: 14, marginBottom: 24 }}>
          {CAPABILITIES.map((cap) => (
            <div key={cap.title} style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
              <h2 id={cap.title === CAPABILITIES[0].title ? 'league-capabilities-heading' : undefined} style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
                {cap.title}
              </h2>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#94a3b8' }}>{cap.desc}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="league-compare-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24, overflowX: 'auto' }}>
          <h2 id="league-compare-heading" style={{ margin: '0 0 12px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Paper Clipboards &amp; Spreadsheets Vs. Club Commander Bar League Software
          </h2>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13.5 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid rgba(56,189,248,0.35)', textAlign: 'left' }}>
                <th style={{ padding: '10px 8px', color: '#38bdf8' }}>League Workflow</th>
                <th style={{ padding: '10px 8px', color: '#94a3b8' }}>Manual Setup</th>
                <th style={{ padding: '10px 8px', color: '#f8fafc' }}>Club Commander</th>
              </tr>
            </thead>
            <tbody>
              {COMPARISON_ROWS.map((row) => (
                <tr key={row.feature} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)' }}>
                  <td style={{ padding: '10px 8px', fontWeight: 700, color: '#f8fafc' }}>{row.feature}</td>
                  <td style={{ padding: '10px 8px', color: '#94a3b8' }}>{row.spreadsheets}</td>
                  <td style={{ padding: '10px 8px', color: '#7dd3fc', fontWeight: 700 }}>{row.commander}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section aria-labelledby="league-points-calc-heading" data-testid="bar-league-points-calculator" style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: 22, marginBottom: 24 }}>
          <h2 id="league-points-calc-heading" style={{ margin: '0 0 8px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Interactive Bar Poker League Season Points Calculator
          </h2>
          <p style={{ margin: '0 0 14px', fontSize: 13.5, color: '#94a3b8' }}>
            Preview Weekly Bar League Points Using Our Balanced Field-Size Formula (5-Point Attendance Bonus + Finish Multiplier).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, alignItems: 'flex-end' }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
              Total Entrants Tonight
              <input type="number" min={4} max={200} value={leaguePlayers} onChange={(e) => setLeaguePlayers(e.target.value)} style={{ width: 130, minHeight: 40, padding: '6px 10px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }} />
            </label>
            <label style={{ display: 'grid', gap: 4, fontSize: 12, fontWeight: 700, color: '#cbd5e1' }}>
              Finish Position
              <input type="number" min={1} max={safeEntrants} value={finishPlace} onChange={(e) => setFinishPlace(e.target.value)} style={{ width: 130, minHeight: 40, padding: '6px 10px', background: '#050b14', border: '1px solid rgba(148,184,224,0.35)', color: '#f8fafc', fontSize: 14 }} />
            </label>
            <div style={{ padding: '10px 16px', background: '#06101f', border: '1px solid rgba(56,189,248,0.4)', minHeight: 40 }}>
              <span style={{ fontSize: 12, color: '#94a3b8', display: 'block' }}>Weekly League Score</span>
              <strong style={{ fontSize: 20, color: '#38bdf8' }}>{totalSeasonPoints} Pts</strong>
              <span style={{ fontSize: 11.5, color: '#cbd5e1', marginLeft: 8 }}>({basePoints} Finish + {attendanceBonus} Attendance)</span>
            </div>
          </div>
        </section>

        <section aria-labelledby="league-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="league-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Bar Poker League Software FAQ
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {LEAGUE_FAQS.map((item) => (
              <div key={item.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/club-commander/bar-poker-league-software"
          title={PAGE_TITLE}
          slug="bar-poker-league-software"
          summary="Club Commander Bar Poker League Software Runs Weekly Tavern Tournaments, Pub Poker Series, And Recurring Home Leagues In Any Browser With Smart TV Blind Clocks, QR Check-In, Automated Waitlists, And Season Standings Starting At $29 A Month After 3 Months At $1 A Month."
        />
      </main>
    </div>
  );
}
