import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

const PAGE_URL = 'https://smarter.poker/club-commander/demo';
const PAGE_TITLE = 'Club Commander Live Interactive Demo';
const PAGE_DESC =
  'Test Club Commander In Your Browser With Zero Login. Preview Live Cash Waitlists, Interactive Tournament Director Clocks, And Smart TV Floor Display Modes.';

const INITIAL_WAITLIST = [
  { id: 1, player: 'M. Rivera', game: '$1/$3 NLH', status: 'Waiting' },
  { id: 2, player: 'D. Kowalski', game: '$1/$3 NLH', status: 'Waiting' },
  { id: 3, player: 'A. Patel', game: '$2/$5 NLH', status: 'Called' },
  { id: 4, player: 'S. Brooks', game: '$2/$5 PLO', status: 'Waiting' },
];

const BLIND_LEVELS = [
  { level: 1, blinds: '100 / 200', ante: '200 BB Ante', minutes: 20 },
  { level: 2, blinds: '200 / 400', ante: '400 BB Ante', minutes: 20 },
  { level: 3, blinds: '300 / 600', ante: '600 BB Ante', minutes: 20 },
  { level: 4, blinds: '500 / 1,000', ante: '1,000 BB Ante', minutes: 20 },
];

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');

  if (wantsMd && res) {
    const md = [
      '# Club Commander Live Interactive Browser Demo',
      '',
      `URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      '## Interactive Modules Included In This Preview',
      '- **Live Cash Game Waitlist Board**: Add Players, Filter By Stake, Seat Or Call Players From Any Floor Tablet.',
      '- **Synced Tournament Director Clock**: Play, Pause, And Advance Blind Levels In Real Time Without Proprietary Display Hardware.',
      '- **Floor Smart TV Mode**: Switch Between Floor Brush View And High-Contrast Lobby TV Display Layout.',
      '',
      '## Next Steps For Room Operators',
      '- Launch Full Live Console: https://smarter.poker/hub/commander',
      '- Claim Your Poker Room Free: https://smarter.poker/hub/poker-near-me/claim-venue',
      '- Compare Other Systems: https://smarter.poker/club-commander/compare',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    setPublicSeoHtmlCache(res, { req });
  }
  return { props: {} };
}

export default function ClubCommanderDemoPage() {
  const [waitlist, setWaitlist] = useState(INITIAL_WAITLIST);
  const [selectedStake, setSelectedStake] = useState('All Stakes');
  const [levelIdx, setLevelIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(1185);
  const [clockRunning, setClockRunning] = useState(false);
  const [tvMode, setTvMode] = useState(false);

  useEffect(() => {
    if (!clockRunning) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 1200));
    }, 1000);
    return () => clearInterval(id);
  }, [clockRunning]);

  const currentLevel = BLIND_LEVELS[levelIdx];
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const visibleWaitlist =
    selectedStake === 'All Stakes'
      ? waitlist
      : waitlist.filter((row) => row.game === selectedStake);

  const handleAddSamplePlayer = () => {
    const nextNum = waitlist.length + 1;
    setWaitlist((prev) => [
      ...prev,
      {
        id: Date.now(),
        player: `Walk-In Player ${nextNum}`,
        game: selectedStake === 'All Stakes' ? '$1/$3 NLH' : selectedStake,
        status: 'Waiting',
      },
    ]);
  };

  const handleSeatPlayer = (id) => {
    setWaitlist((prev) => prev.filter((row) => row.id !== id));
  };

  const handleNextLevel = () => {
    setLevelIdx((prev) => (prev + 1) % BLIND_LEVELS.length);
    setSecondsLeft(1200);
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander Interactive Poker Room Demo',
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
        { '@type': 'ListItem', position: 3, name: 'Live Interactive Demo', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/demo"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Live%20Interactive%20Room%20Demo&category=Zero-Login%20Sandbox"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1120, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Live Interactive Demo</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Zero-Login B2B Browser Sandbox
          </div>
          <h1 style={{ fontSize: 30, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Test Club Commander Waitlists &amp; Tournament Clocks Live
          </h1>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px', maxWidth: 840 }}>
            {PAGE_DESC}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={() => setTvMode((prev) => !prev)}
              style={{
                minHeight: 44,
                padding: '10px 18px',
                background: tvMode ? '#34d399' : '#06101f',
                color: tvMode ? '#04101d' : '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                borderRadius: 0,
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {tvMode ? 'Smart TV Floor Mode: Active' : 'Preview Smart TV Display Mode'}
            </button>
            <Link
              href="/hub/poker-near-me/claim-venue"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#00d4ff',
                color: '#04101d',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Claim Your Poker Room Free
            </Link>
            <Link
              href="/hub/commander"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#f8fafc',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Open Full Club Commander Console
            </Link>
          </div>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
            gap: 20,
            marginBottom: 28,
          }}
        >
          <section
            aria-labelledby="demo-waitlist-heading"
            style={{
              background: tvMode ? '#020812' : '#0a1a2b',
              border: tvMode ? '2px solid #00d4ff' : '1px solid rgba(148,184,224,0.28)',
              borderRadius: 0,
              padding: 20,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <h2 id="demo-waitlist-heading" style={{ fontSize: 19, color: '#f8fafc', margin: 0 }}>
                Live Cash Waitlist Board ({visibleWaitlist.length})
              </h2>
              <button
                type="button"
                onClick={handleAddSamplePlayer}
                style={{
                  minHeight: 44,
                  padding: '8px 14px',
                  background: '#00d4ff',
                  color: '#04101d',
                  border: 'none',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                + Add Walk-In Player
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {['All Stakes', '$1/$3 NLH', '$2/$5 NLH', '$2/$5 PLO'].map((stake) => (
                <button
                  key={stake}
                  type="button"
                  onClick={() => setSelectedStake(stake)}
                  style={{
                    minHeight: 40,
                    padding: '6px 12px',
                    background: selectedStake === stake ? '#0d2e4d' : '#06101f',
                    color: selectedStake === stake ? '#00d4ff' : '#cbd5e1',
                    border: '1px solid rgba(148,184,224,0.3)',
                    borderRadius: 0,
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                  }}
                >
                  {stake}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {visibleWaitlist.map((row) => (
                <div
                  key={row.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#06101f',
                    border: '1px solid rgba(148,184,224,0.2)',
                    padding: '10px 12px',
                    borderRadius: 0,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, color: '#f8fafc', fontSize: tvMode ? 17 : 14.5 }}>{row.player}</div>
                    <div style={{ fontSize: 12.5, color: '#38bdf8' }}>{row.game} - {row.status}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSeatPlayer(row.id)}
                    style={{
                      minHeight: 40,
                      padding: '6px 12px',
                      background: '#0a2b22',
                      color: '#34d399',
                      border: '1px solid rgba(52, 211, 153, 0.45)',
                      borderRadius: 0,
                      fontWeight: 800,
                      fontSize: 12.5,
                      cursor: 'pointer',
                    }}
                  >
                    Seat Player
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="demo-clock-heading"
            style={{
              background: tvMode ? '#020812' : '#0a1a2b',
              border: tvMode ? '2px solid #34d399' : '1px solid rgba(148,184,224,0.28)',
              borderRadius: 0,
              padding: 20,
            }}
          >
            <h2 id="demo-clock-heading" style={{ fontSize: 19, color: '#f8fafc', margin: '0 0 12px' }}>
              Synced Tournament Director Clock
            </h2>
            <div style={{ background: '#06101f', border: '1px solid rgba(56, 189, 248, 0.35)', padding: 20, textAlign: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Level {currentLevel.level} - Nightly Deepstack
              </div>
              <div style={{ fontSize: tvMode ? 60 : 48, fontWeight: 900, color: '#00d4ff', fontVariantNumeric: 'tabular-nums', margin: '8px 0' }}>
                {mins}:{secs}
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
                Blinds: {currentLevel.blinds}
              </div>
              <div style={{ fontSize: 14, color: '#94a3b8', marginTop: 4 }}>
                {currentLevel.ante}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                onClick={() => setClockRunning((prev) => !prev)}
                style={{
                  flex: 1,
                  minHeight: 44,
                  background: clockRunning ? '#f87171' : '#34d399',
                  color: '#04101d',
                  border: 'none',
                  borderRadius: 0,
                  fontWeight: 900,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                {clockRunning ? 'Pause Clock' : 'Start Clock'}
              </button>
              <button
                type="button"
                onClick={handleNextLevel}
                style={{
                  flex: 1,
                  minHeight: 44,
                  background: '#06101f',
                  color: '#38bdf8',
                  border: '1px solid rgba(56, 189, 248, 0.5)',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Advance Blind Level
              </button>
            </div>
          </section>
        </div>

        <section style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20 }}>
          <h2 style={{ fontSize: 18, color: '#f8fafc', margin: '0 0 10px' }}>
            Explore More Club Commander Operator Resources
          </h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/club-commander/compare" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>Compare Other Systems</Link>
            <Link href="/club-commander/templates" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>Printable Operator Templates</Link>
            <Link href="/club-commander/badges" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>Verified Room Badges</Link>
            <Link href="/club-commander/pricing" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>Pricing &amp; Hardware ROI</Link>
          </div>
        </section>

        <NextStepSessionChain
          heading="Ready To Launch Club Commander In Your Room?"
          steps={[
            { href: '/club-commander/pricing', label: 'View Pricing ($1 First Month)' },
            { href: '/club-commander/vs-bravo-poker-live', label: 'Compare Vs. Bravo Poker Live' },
            { href: '/club-commander/home-game-and-league-software', label: 'Home Game & League Software' },
            { href: '/hub/poker-near-me/claim-venue', label: 'Claim Your Poker Room Free' },
          ]}
        />

        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/demo"
          title="Club Commander Interactive Cardroom Demo"
          summary="Explore The Live Interactive Club Commander Demo For Poker Rooms: Test Mobile Waitlists, Floor Tablet Table Management, Smart TV Tournament Clocks, And High-Hand Displays Without Installing Hardware."
          slug="demo"
        />
      </main>
    </div>
  );
}
