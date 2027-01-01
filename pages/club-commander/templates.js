import React, { useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoCallout from '../../src/components/commander/CommanderDemoCallout';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';

const PAGE_URL = 'https://smarter.poker/club-commander/templates';
const PAGE_TITLE = 'Poker Room Operator Templates & Sheets';
const PAGE_DESC =
  'Free Printable Poker Room Floor Rules, Dealer Rotation Logs, High-Hand Promotion Sheets, Tournament Director Checklists, And W-2G Payout Guides By Club Commander.';

const TEMPLATES = [
  {
    id: 'floor-rules',
    title: 'House Cash Game Floor Rules Posting',
    audience: 'Cardrooms, Social Clubs & Charity Rooms',
    items: [
      'One Player Per Hand Strictly Enforced At All Active Cash Tables.',
      'Verbal Declarations Are Binding In Turn; Oversized Single Chip Is A Call Unless Raise Announced.',
      'Missed Blind Buttons And Table Change Requests Managed Exclusively Through Floor Brush Waitlist.',
      'English Only At The Table During Live Hands; Electronic Devices Must Remain Off The Felt.',
    ],
  },
  {
    id: 'dealer-rotation',
    title: '30-Minute Dealer Push & Toke Rotation Sheet',
    audience: 'Floor Supervisors & Brush Staff',
    items: [
      'Standard 30-Minute Down Rotation With Dedicated Break Chair Tracking.',
      'Table Start Chip Verification Signed By Incoming Dealer And Floor Supervisor.',
      'High-Hand Verification Stamp Initialed Before Mucking Qualifying Winning Hands.',
      'Shift Drop & Toke Pool Reconciliation Recorded At End Of Each Gaming Day.',
    ],
  },
  {
    id: 'high-hand-rules',
    title: 'High-Hand Promotion Qualification Template',
    audience: 'Marketing & Poker Room Managers',
    items: [
      'Minimum Qualifying Hand: Aces Full Of Tens Or Better Using Both Hole Cards.',
      'Minimum Pot Requirement And Active Table Player Minimum Posted Clearly On Smart TV Boards.',
      'Qualifying Period Runs Every 30 Or 60 Minutes Synced To Club Commander Floor Clock.',
      'Floor Supervisor Must Verify Exact Board, Hole Cards, And Timestamp Before Payout.',
    ],
  },
  {
    id: 'td-checklist',
    title: 'Tournament Director Pre-Flight Checklist',
    audience: 'Tournament Directors & Charity Organizers',
    items: [
      'Verify Starting Chip Stacks, Color-Up Schedule, And Late Registration Cutoff Level.',
      'Confirm Synced Club Commander Smart TV Clocks And Audio Level-Change Alerts.',
      'Publish Official Payout Table And Prize Pool Guarantee Immediately After Registration Closes.',
      'Prepare W-2G Tax Reporting Forms For Qualifying Net Tournament Payouts Over Threshold.',
    ],
  },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Free Printable Poker Room Operator Templates & Checklists',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      ...TEMPLATES.flatMap((t) => [
        `## ${t.title} (${t.audience})`,
        ...t.items.map((item) => `- ${item}`),
        '',
      ]),
      '## Automate These Workflows With Club Commander',
      '- Live Interactive Demo: https://smarter.poker/club-commander/demo',
      '- Printable Blind Structures: https://smarter.poker/club-commander/blind-structures',
      '- Printable Payout Structures: https://smarter.poker/club-commander/payout-structures',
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

export default function ClubCommanderTemplatesPage() {
  const [copiedId, setCopiedId] = useState('');

  const handleCopy = (tpl) => {
    const text = `${tpl.title}\n${tpl.audience}\n\n${tpl.items.map((i, idx) => `${idx + 1}. ${i}`).join('\n')}\n\nPowered By Club Commander (Smarter.Poker)`;
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(() => {});
    }
    setCopiedId(tpl.id);
    setTimeout(() => setCopiedId(''), 2500);
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'HowTo',
      name: 'Standardize Poker Room Floor Operations With Printable Templates',
      description: PAGE_DESC,
      step: TEMPLATES.map((t, i) => ({
        '@type': 'HowToStep',
        position: i + 1,
        name: t.title,
        text: t.items.join(' '),
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'Operator Templates', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/templates"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Operator%20Templates%20And%20Sheets&category=Free%20Printable%20Toolkit"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Operator Templates</span>
        </nav>

        <CommanderDemoCallout />

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Free Printable Poker Room Operations Kit
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Poker Room Floor Rules, Dealer Logs &amp; TD Checklists
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px', maxWidth: 820 }}>
            {PAGE_DESC}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={() => typeof window !== 'undefined' && window.print()}
              style={{
                minHeight: 44,
                padding: '10px 18px',
                background: '#00d4ff',
                color: '#04101d',
                border: 'none',
                borderRadius: 0,
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              Print All Operator Templates
            </button>
            <Link
              href="/club-commander/blind-structures"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Printable Blind Structures
            </Link>
            <Link
              href="/club-commander/payout-structures"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Printable Payout Sheets
            </Link>
          </div>
        </header>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))', gap: 18 }}>
          {TEMPLATES.map((tpl) => (
            <section
              key={tpl.id}
              style={{
                background: '#0a1a2b',
                border: '1px solid rgba(148,184,224,0.26)',
                borderRadius: 0,
                padding: 20,
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', marginBottom: 4 }}>
                {tpl.audience}
              </div>
              <h2 style={{ fontSize: 19, color: '#f8fafc', margin: '0 0 12px' }}>{tpl.title}</h2>
              <ul style={{ margin: '0 0 16px', paddingLeft: 18, color: '#cbd5e1', fontSize: 14, lineHeight: 1.6 }}>
                {tpl.items.map((item) => (
                  <li key={item} style={{ marginBottom: 6 }}>{item}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => handleCopy(tpl)}
                style={{
                  minHeight: 44,
                  padding: '8px 16px',
                  background: '#06101f',
                  color: copiedId === tpl.id ? '#f4f8ff' : '#38bdf8',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 13.5,
                  cursor: 'pointer',
                }}
              >
                {copiedId === tpl.id ? 'Copied Template Text' : 'Copy Template Text'}
              </button>
            </section>
          ))}
        </div>

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/templates"
          title={PAGE_TITLE}
          summary={PAGE_DESC}
          slug="templates"
        />
      </main>
    </div>
  );
}
