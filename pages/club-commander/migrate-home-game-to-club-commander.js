import React from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { handleCommanderLinkClick } from '../../src/lib/commander/openClubCommander';

const PAGE_URL = 'https://smarter.poker/club-commander/migrate-home-game-to-club-commander';
const PAGE_TITLE = 'Migrate Your Home Game Or Poker League To Club Commander';
const PAGE_DESC =
  'Switch Your Weekly Poker Home Game Or Bar League From Spreadsheets, Group Texts, Paper Clipboards, Or Legacy Blind Clocks To Club Commander In 3 Steps ($49 A Month After A $1 First Month; Free For Players).';

const MIGRATION_STEPS = [
  {
    step: '1',
    name: 'Publish Your Public Or Private Roster & Schedule',
    text: 'Create Your Home Game Listing Free On Smarter.Poker Or Start Your Club Commander Home Game Plan ($1 First Month, Then $49 A Month). Set Your Stakes, Format, House Rules, And Recurring Schedule While Keeping Your Exact Street Address Private.',
  },
  {
    step: '2',
    name: 'Share Your 1-Tap Seat Request Link & Printable Table Poster',
    text: 'Send Your Smarter.Poker Seat Request Link To Your Existing Group Text, WhatsApp, Discord, Or Facebook Group, And Print A 1-Page Table Poster (/club-commander/home-game-qr-poster) So Every Regular Joins The Live Roster.',
  },
  {
    step: '3',
    name: 'Launch Your Smart TV Blind Clock & Automated Waitlist',
    text: 'Open Your Browser Blind Clock On Any Smart TV Or Tablet, Approve Seat Requests With Automatic Player Notifications, And Track Season League Standings Without Manual Spreadsheets.',
  },
];

const SOURCE_COMPARISONS = [
  {
    from: 'Excel / Google Sheets & Group Texts',
    pain: 'Manual RSVP Headcounts, Lost Rebuy Tallies, And Endless "Is There A Seat Open?" Texts.',
    gain: 'Live Mobile Seat Requests, Automated Waitlist Notifications, And Printable Bank Sheet Templates.',
  },
  {
    from: 'Legacy Desktop Blind Timers & Clipboards',
    pain: 'Single-Device Timers Disconnected From Player Rosters And Paper Sign-In Bottlenecks.',
    gain: 'Browser-Based Smart TV Clocks, QR Check-In, And Zero Proprietary Hardware Required.',
  },
  {
    from: 'Online-Only Home Game Apps',
    pain: 'Built For Virtual Play-Money Tables Rather Than Live In-Person Home Games And Bar Leagues.',
    gain: 'Purpose-Built For Live In-Person Tables, Host Privacy Controls, And Local Discovery On Smarter.Poker.',
  },
];

const MIGRATION_FAQS = [
  {
    q: 'How Long Does It Take To Move A Weekly Home Game To Club Commander?',
    a: 'Most Hosts Set Up Their Game Profile, Blind Structure, And Printable Table Poster In Under 10 Minutes. Players Do Not Need To Install Special Hardware Or Pay Any Fee.',
  },
  {
    q: 'What Does Club Commander Cost For Home Games And Leagues?',
    a: 'Club Commander Paid Monthly Plans Are Home Game $49, Charity $199, And Club $299 A Month, With A $1 First Month. Listing A Single Home Game In The Smarter.Poker Directory Is Separate And Free For Hosts And Players.',
  },
  {
    q: 'Will My Home Address Stay Private When I Migrate?',
    a: 'Yes. Smarter.Poker Public Listings Only Show City And State. Exact Residential Addresses Are Revealed Only To Players Whose Seat Request You Approve.',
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
      '## 3-Step Migration Checklist',
      ...MIGRATION_STEPS.map((s) => `${s.step}. **${s.name}**: ${s.text}`),
      '',
      '## Pricing',
      '- Home Game $49, Charity $199, Club $299 A Month; First Month $1. Free For Players.',
      '- Directory Listing Is Separate And Free. Smarter.Poker Takes No Rake And Handles No Money.',
      '',
      '## Related Links',
      '- Club Commander Home Game Software: https://smarter.poker/club-commander/home-game-and-league-software',
      '- Free Printable Host Templates: https://smarter.poker/club-commander/home-game-templates',
      '- Printable QR Table Poster: https://smarter.poker/club-commander/home-game-qr-poster',
      '- Home Games RSS Feed: https://smarter.poker/api/feeds/home-games.xml',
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

export default function MigrateHomeGameToClubCommanderPage() {
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: PAGE_TITLE,
      description: PAGE_DESC,
      step: MIGRATION_STEPS.map((s) => ({
        '@type': 'HowToStep',
        position: Number(s.step),
        name: s.name,
        text: s.text,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: MIGRATION_FAQS.map((item) => ({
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
        { '@type': 'ListItem', position: 3, name: 'Migrate Home Game', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=MIGRATE&statValue=3+STEPS`}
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
          <span style={{ color: '#f8fafc' }}>Migrate Home Game</span>
        </nav>

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            3-Step Host Migration Guide
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Migrate Your Home Game Or Poker League To Club Commander
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Move Off Manual Spreadsheets, Chaotic Group Texts, And Disconnected Blind Timers In Under 10 Minutes.
            Keep Your Regulars Organized With Browser-Based Smart TV Clocks, Mobile Waitlists, And Season Standings
            At $49 A Month After A $1 First Month (Free For Players).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', fontWeight: 800, fontSize: 14, textDecoration: 'none' }}
            >
              Start Migration ($1 First Month)
            </Link>
            <Link
              href="/club-commander/home-game-templates"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Get Free Rules &amp; Invite Templates
            </Link>
          </div>
        </header>

        <section aria-label="Migration Steps" data-testid="home-game-migration-steps" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14, marginBottom: 24 }}>
          {MIGRATION_STEPS.map((s) => (
            <div key={s.step} style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}>
              <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
                Step {s.step}
              </div>
              <h2 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 800, color: '#f8fafc' }}>{s.name}</h2>
              <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.55, color: '#94a3b8' }}>{s.text}</p>
            </div>
          ))}
        </section>

        <section aria-labelledby="switching-from-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="switching-from-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            What Improves When You Switch To Club Commander
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {SOURCE_COMPARISONS.map((row) => (
              <div key={row.from} style={{ background: '#06101f', border: '1px solid rgba(56,189,248,0.24)', padding: 16 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>Switching From {row.from}</h3>
                <p style={{ margin: '0 0 6px', fontSize: 13.5, color: '#94a3b8' }}>Before: {row.pain}</p>
                <p style={{ margin: 0, fontSize: 13.5, color: '#7dd3fc', fontWeight: 700 }}>With Club Commander: {row.gain}</p>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="migration-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="migration-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Home Game Migration FAQ
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {MIGRATION_FAQS.map((item) => (
              <div key={item.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/club-commander/migrate-home-game-to-club-commander"
          title={PAGE_TITLE}
          slug="migrate-home-game"
          summary="Switch Your Poker Home Game Or Bar League From Spreadsheets, Group Texts, Or Legacy Blind Timers To Club Commander In 3 Steps ($49 A Month After A $1 First Month; Free For Players)."
        />
      </main>
    </div>
  );
}
