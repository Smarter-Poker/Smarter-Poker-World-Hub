import React, { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import Head from 'next/head';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../src/components/poker-near-me/PokerNearMeFamilyNav';
import HomeGameSeoFooterKit from '../../src/components/home-games/HomeGameSeoFooterKit';
import { handleCommanderLinkClick } from '../../src/lib/commander/openClubCommander';

const PAGE_URL = 'https://smarter.poker/club-commander/home-game-templates';
const PAGE_TITLE = 'Free Poker Home Game Templates, Rules & Invite Scripts';
const PAGE_DESC =
  'Copy-Paste And Printable Poker Home Game House Rules, Cash Game Buy-In Ledgers, Season League Point Tables, Chip Color-Up Sheets, And Meetup, Discord & Facebook Invite Scripts Powered By Smarter.Poker & Club Commander.';

const TEMPLATES = [
  {
    id: 'house-rules',
    category: 'Table Operations',
    title: 'Standard Home Poker Game House Rules & Etiquette Sheet',
    summary: 'Eliminate Table Disputes Before The First Hand Is Dealt With Clear Cash And Tournament Rules.',
    body: `HOME POKER GAME HOUSE RULES (SMARTER.POKER STANDARD)
1. ONE PLAYER TO A HAND: No Coaching, Showing Folded Cards, Or Discussing Action While A Hand Is Live.
2. STRING BETS & VERBAL DECLARATIONS: Verbal Action Is Binding. Announce "Raise" Before Moving Chips Or Put The Full Raise In One Motion.
3. BUY-INS & REBUYS: Cash Game Buy-Ins Are Paid To The Host Bank Before Receiving Chips. Table Stakes Only (No Going Into Your Pocket Mid-Hand).
4. DEALER BUTTON & MISDEALS: Exposed First Or Second Card Is A Misdeal. Players Protect Their Own Cards At All Times.
5. SHOWDOWN ORDER: Last Aggressor Shows First On The River; If Checked Down, First Active Seat Left Of The Button Shows First.
6. SEAT RESERVATIONS & WAITLIST: Request Seats And Track Live Waitlists On Smarter.Poker (https://smarter.poker/hub/home-games).`,
  },
  {
    id: 'cash-ledger',
    category: 'Host Bank',
    title: 'Cash Game Buy-In, Rebuy & Bank Sheet Template',
    summary: 'Keep Your Home Cash Game Bank Balanced To The Penny Every Night.',
    body: `HOME CASH GAME BANK LEDGER
Date: ____________   Stakes: $___ / $___   Host: __________________

Player Name | Buy-In #1 | Rebuy #2 | Rebuy #3 | Total In | Cash Out | Net (+/-)
------------|-----------|----------|----------|----------|----------|----------
1.          | $         | $        | $        | $        | $        | $
2.          | $         | $        | $        | $        | $        | $
3.          | $         | $        | $        | $        | $        | $
4.          | $         | $        | $        | $        | $        | $
5.          | $         | $        | $        | $        | $        | $
6.          | $         | $        | $        | $        | $        | $
7.          | $         | $        | $        | $        | $        | $
8.          | $         | $        | $        | $        | $        | $
9.          | $         | $        | $        | $        | $        | $

Bank Reconciliation Check: Total In Must Equal Total Cash Out ($0 Variance).
Run Your Clock & Payouts Free: https://smarter.poker/tools/home-game-director`,
  },
  {
    id: 'league-points',
    category: 'Poker Leagues',
    title: 'Season Home Game Poker League Points & Leaderboard Formula',
    summary: 'Reward Attendance, Deep Runs, And Final Table Finishes Across A 10-To-16 Week Season.',
    body: `HOME GAME LEAGUE SEASON POINTS SYSTEM
- Attendance Bonus: +5 Points For Playing Before Level 2 Ends
- Knockout / Bounty Bonus: +2 Points Per Elimination (Optional)
- Finish Points:
  1st Place: 30 Points | 2nd Place: 22 Points | 3rd Place: 17 Points
  4th Place: 13 Points | 5th Place: 10 Points | 6th Place: 8 Points
  7th Place: 6 Points  | 8th Place: 5 Points  | 9th Place: 4 Points
- Championship Qualification: Top 9 Players By Season Points Qualify For The Season Finale Table.
- Automate League Standings, QR Check-In & Smart TV Clocks With Club Commander Home Games ($29 A Month After 3 Months At $1 A Month): https://smarter.poker/club-commander/home-game-and-league-software`,
  },
  {
    id: 'chip-denoms',
    category: 'Chip Setup',
    title: 'Home Game Chip Denomination & Color-Up Quick Card',
    summary: 'Recommended 4-Color Chip Breakdowns For 1/2 Cash Games And 10,000-Stack Tournaments.',
    body: `HOME GAME CHIP BREAKDOWN REFERENCE
CASH GAME ($0.25/$0.50 OR $1/$2 - 100BB BUY-IN):
- White ($1): 20 Chips = $20
- Red ($5): 16 Chips = $80
- Green ($25): 4 Chips = $100 (For $200 Buy-In)
- Black ($100): Rebuys & High-Stack Consolidation

TOURNAMENT (10,000 STARTING STACK - 25/50 OPENING BLINDS):
- 12 x 25   = 300
- 12 x 100  = 1,200
- 7  x 500  = 3,500
- 5  x 1000 = 5,000
- Color-Up 25s After Level 4; Color-Up 100s After Level 8.
Calculate Exact Chip Counts For Your Player Count: https://smarter.poker/tools/home-game-kit`,
  },
  {
    id: 'community-invite',
    category: 'Player Recruiting',
    title: 'Meetup, Facebook Group, Discord & SMS Home Game Invite Script',
    summary: 'Fill Empty Seats Faster While Keeping Your Exact Street Address Private.',
    body: `WEEKLY POKER HOME GAME - OPEN SEATS THIS [DAY] AT [TIME]
Location: [City, State] (Contact The Host Directly For The Address)
Game: [No-Limit Hold'em / PLO] | Stakes / Buy-In: [$___] | Zero Rake Friendly Game
Amenities: [Dedicated Poker Table, Custom Chips, Food & Drinks, Smart TV Blind Clock]

How To Request A Seat:
1. View Our Live Schedule, Stakes & House Rules On Smarter.Poker: https://smarter.poker/hub/home-games
2. Tap "Request A Seat" To Join The Roster Or Waitlist.
3. Contact The Host Directly For The Address, Even After Approval.

Running Your Own Weekly Game? List It With Club Commander Home Games: https://smarter.poker/club-commander/home-game-and-league-software`,
  },
];

const TEMPLATE_FAQS = [
  {
    q: 'Are These Poker Home Game Templates Free To Copy And Print?',
    a: 'Yes. Every House Rules Sheet, Cash Game Bank Ledger, Season League Points Formula, Chip Breakdown Card, And Community Invite Script On This Page Is Free To Copy, Print, And Share With Your Home Game Or Poker League.',
  },
  {
    q: 'How Do I Recruit Reliable Players For My Local Poker Home Game Safely?',
    a: 'List Your Game In The Smarter.Poker Home Games Directory ($1 A Month For 3 Months, Then $29 A Month) Using The Community Invite Script Above. Public Listings Only Show Your City And State, And Players Must Contact The Host Directly For The Address.',
  },
  {
    q: 'When Should A Home Game Upgrade To Club Commander Home Game Software?',
    a: 'Once Your Weekly Game Or Bar Poker League Outgrows Spreadsheets And Group Texts, Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month) Gives You Smart TV Tournament Clocks, Automated Seat Waitlists, QR Player Check-In, And Season Point Leaderboards.',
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
      ...TEMPLATES.flatMap((t) => [
        `## ${t.title} (${t.category})`,
        t.summary,
        '',
        '```text',
        t.body,
        '```',
        '',
      ]),
      '## Links',
      '- Home Games Directory: https://smarter.poker/hub/home-games',
      '- Home Games By State: https://smarter.poker/hub/home-games/in',
      '- Home Game Partner Badges: https://smarter.poker/club-commander/home-game-partners',
      '- Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month): https://smarter.poker/club-commander/home-game-and-league-software',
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

export default function HomeGameTemplatesPage() {
  const [copiedId, setCopiedId] = useState('');
  const timerRef = useRef(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
  }, []);

  const handleCopy = (id, text) => {
    const markCopied = () => {
      setCopiedId(id);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopiedId(''), 2500);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(markCopied).catch(() => {
        try {
          const ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        } catch (_err) {
          // ignore
        }
        markCopied();
      });
    } else {
      markCopied();
    }
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      '@id': `${PAGE_URL}#software`,
      isPartOf: { '@id': 'https://smarter.poker/club-commander#software' },
      provider: { '@type': 'Organization', '@id': 'https://smarter.poker/#organization', name: 'Smarter.Poker', url: 'https://smarter.poker' },
      name: 'Smarter.Poker Free Home Game Templates & Host Pack',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: TEMPLATE_FAQS.map((item) => ({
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
        { '@type': 'ListItem', position: 2, name: 'Home Games', item: 'https://smarter.poker/hub/home-games' },
        { '@type': 'ListItem', position: 3, name: 'Host Templates', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#050b14', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title={`${PAGE_TITLE} | Smarter.Poker`}
        description={PAGE_DESC}
        canonical={PAGE_URL}
        ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(PAGE_TITLE)}&statLabel=TEMPLATES&statValue=5+FREE+SHEETS`}
      />
      <Head>
        <link rel="alternate" type="application/rss+xml" title="Smarter.Poker Home Game Templates RSS Feed" href="https://smarter.poker/api/feeds/home-games.xml" />
        <link rel="alternate" type="application/feed+json" title="Smarter.Poker Home Game Templates JSON Feed Feed" href="https://smarter.poker/api/feeds/home-games.json" />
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
          <Link href="/hub/home-games" style={{ color: '#94a3b8', textDecoration: 'none' }}>Home Games</Link>
          <span>/</span>
          <span style={{ color: '#f8fafc' }}>Free Host Templates</span>
        </nav>

        <header style={{ background: '#0a1628', border: '1px solid rgba(56,189,248,0.32)', padding: '24px 22px', marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: 8 }}>
            Free Printable &amp; Copy-Paste Host Kit
          </div>
          <h1 style={{ margin: '0 0 10px', fontSize: 'clamp(1.6rem, 3.2vw, 2.3rem)', fontWeight: 900, color: '#f8fafc', lineHeight: 1.15 }}>
            Free Poker Home Game Templates, Rules &amp; Invite Scripts
          </h1>
          <p style={{ margin: '0 0 18px', fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', maxWidth: 820 }}>
            Five Ready-To-Use Templates For Home Poker Hosts And Bar Poker Leagues: House Rules, Cash Bank Ledger,
            Season League Points Formula, Chip Denomination Card, And Community Invite Scripts. Copy Any Sheet In One
            Click, Print For Your Table, Or Upgrade To Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month).
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              data-testid="print-host-starter-packet"
              onClick={() => typeof window !== 'undefined' && window.print && window.print()}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0284c7', color: '#fff', border: 'none', fontWeight: 800, fontSize: 14, cursor: 'pointer' }}
            >
              Print Complete Host Starter Packet
            </button>
            <button
              type="button"
              data-testid="templates-weekly-ics-download"
              onClick={() => {
                const now = new Date();
                const pad = (n) => String(n).padStart(2, '0');
                const dtStart = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T190000Z`;
                const dtEnd = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T230000Z`;
                const ics = [
                  'BEGIN:VCALENDAR',
                  'VERSION:2.0',
                  'PRODID:-//Smarter.Poker//Weekly Home Game Template//EN',
                  'BEGIN:VEVENT',
                  `UID:sp-weekly-${Date.now()}@smarter.poker`,
                  `DTSTAMP:${dtStart}`,
                  `DTSTART:${dtStart}`,
                  `DTEND:${dtEnd}`,
                  'RRULE:FREQ=WEEKLY;COUNT=12',
                  'SUMMARY:Weekly Poker Home Game Night',
                  'DESCRIPTION:Weekly Friendly Zero-Rake Poker Night. Request A Seat & View Blind Clock Free: https://smarter.poker/hub/home-games',
                  'URL:https://smarter.poker/hub/home-games',
                  'END:VEVENT',
                  'END:VCALENDAR',
                ].join('\r\n');
                const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = 'weekly-poker-home-game.ics';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 16px', background: '#0f2744', color: '#7dd3fc', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 800, fontSize: 13.5, cursor: 'pointer' }}
            >
              Download Recurring Weekly .ICS
            </button>
            <a
              href={`https://www.reddit.com/submit?url=${encodeURIComponent(PAGE_URL)}&title=${encodeURIComponent('Free Printable Poker Home Game Templates, Rules & Blind Clock (Smarter.Poker)')}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="share-templates-reddit"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}
            >
              Share On Reddit
            </a>
            <a
              href={`https://wa.me/?text=${encodeURIComponent(`Free Poker Home Game Templates, Rules & Blind Clock: ${PAGE_URL}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 14px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 13, textDecoration: 'none' }}
            >
              Share On WhatsApp
            </a>
            <Link
              href="/club-commander/home-game-partners"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#0f2744', border: '1px solid rgba(56,189,248,0.45)', color: '#e2e8f0', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Get Partner Badges &amp; Embeds
            </Link>
            <Link
              href="https://commander.smarter.poker/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate"
              onClick={(e) => handleCommanderLinkClick(e, '/commander/register?tier=home_game&return=%2Fhub%2Fcommander%2Fhome-games%2Fcreate')}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(148,184,224,0.3)', color: '#cbd5e1', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              List Your Home Game
            </Link>
            <Link
              href="/tools/home-game-director?players=9&buyin=20&levelMins=15"
              data-testid="preset-9p-clock"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(56,189,248,0.4)', color: '#7dd3fc', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Launch 9-Player Blind Clock
            </Link>
            <Link
              href="/tools/home-game-kit?players=9"
              data-testid="preset-9p-chips"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44, padding: '0 18px', background: '#06101f', border: '1px solid rgba(56,189,248,0.4)', color: '#7dd3fc', fontWeight: 700, fontSize: 14, textDecoration: 'none' }}
            >
              Load 9-Player Chip Breakdown
            </Link>
          </div>
        </header>

        <section aria-label="Home Game Templates" data-testid="home-game-templates-grid" style={{ display: 'grid', gap: 18, marginBottom: 24 }}>
          {TEMPLATES.map((tpl, idx) => (
            <article key={tpl.id} id={tpl.id} style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 4 }}>
                    Template {idx + 1} - {tpl.category}
                  </div>
                  <h2 style={{ margin: '0 0 4px', fontSize: 19, fontWeight: 800, color: '#f8fafc' }}>{tpl.title}</h2>
                  <p style={{ margin: 0, fontSize: 13.5, color: '#94a3b8' }}>{tpl.summary}</p>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(tpl.id, tpl.body)}
                  style={{ minHeight: 40, padding: '0 16px', background: copiedId === tpl.id ? '#0369a1' : '#0284c7', color: '#fff', border: 'none', fontWeight: 800, fontSize: 13, cursor: 'pointer', whiteSpace: 'nowrap' }}
                >
                  {copiedId === tpl.id ? 'Copied Template!' : 'Copy Template'}
                </button>
              </div>
              <pre style={{ margin: 0, padding: 14, background: '#040812', border: '1px solid rgba(148,184,224,0.2)', overflowX: 'auto', fontSize: 12, lineHeight: 1.55, color: '#cbd5e1', whiteSpace: 'pre-wrap' }}>
                {tpl.body}
              </pre>
            </article>
          ))}
        </section>

        <section aria-labelledby="templates-faq-heading" style={{ background: '#0a1628', border: '1px solid rgba(148,184,224,0.24)', padding: 22, marginBottom: 24 }}>
          <h2 id="templates-faq-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
            Poker Home Game Templates FAQ
          </h2>
          <div style={{ display: 'grid', gap: 14 }}>
            {TEMPLATE_FAQS.map((item) => (
              <div key={item.q} style={{ borderBottom: '1px solid rgba(148,184,224,0.16)', paddingBottom: 12 }}>
                <h3 style={{ margin: '0 0 6px', fontSize: 15, fontWeight: 800, color: '#f8fafc' }}>{item.q}</h3>
                <p style={{ margin: 0, fontSize: 14, lineHeight: 1.6, color: '#cbd5e1' }}>{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        <HomeGameSeoFooterKit
          canonicalPath="/club-commander/home-game-templates"
          title={PAGE_TITLE}
          slug="home-game-templates"
          summary="Copy-Paste And Printable Poker Home Game House Rules, Cash Bank Ledger, League Points Structure, Chip Breakdown Card, And Community Invite Scripts. List Your Home Game With Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month)."
        />
      </main>
    </div>
  );
}
