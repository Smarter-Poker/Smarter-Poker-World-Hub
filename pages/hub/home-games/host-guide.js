import { useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../src/components/poker-near-me/PnmImageHeader';
import HomeGameSeoFooterKit from '../../../src/components/home-games/HomeGameSeoFooterKit';
import NextStepSessionChain from '../../../src/components/seo/NextStepSessionChain';
import { ZERO_RAKE_SOCIAL_PLEDGE_TEXT } from '../../../src/lib/home-games/homeGameSolvers.mjs';
import { safeCopyToClipboard } from '../../../src/lib/clipboard';
import { HOST_GUIDE_DESCRIPTION, HOST_GUIDE_FAQ, HOST_GUIDE_PATH, HOST_GUIDE_SECTIONS, HOST_GUIDE_TITLE } from '../../../src/lib/home-games/hostGuide.mjs';

// The public host guide. Static content, no data reads, safe to cache.
const HOST_READINESS_STEPS = [
  { id: 'chips', label: 'Calculate Chip Set Denominations & Starting Stacks', href: '/tools/home-game-kit', cta: 'Chip Calculator' },
  { id: 'clock', label: 'Configure Blind Levels & Payout Splits In Browser', href: '/tools/home-game-director', cta: 'Blind Clock' },
  { id: 'rules', label: 'Print House Rules & Cash Bank Sheet Templates', href: '/club-commander/home-game-templates', cta: 'Templates' },
  { id: 'poster', label: 'Print 1-Page QR Table Tent & Calendar Invite (.ICS)', href: '/club-commander/home-game-qr-poster', cta: 'QR Poster' },
  { id: 'listing', label: 'Publish Your Home Game Directory Listing', href: '/hub/commander/home-games/create', cta: 'Create Listing' },
  { id: 'commander', label: 'See The Club Commander Home Game Plan ($1 A Month For 3 Months, Then $29 A Month)', href: '/club-commander/home-game-and-league-software', cta: 'Club Commander' },
];

export default function HomeGameHostGuide() {
  const [checkedSteps, setCheckedSteps] = useState({});
  const [copiedPledge, setCopiedPledge] = useState(false);
  const toggleStep = (id) => setCheckedSteps((prev) => ({ ...prev, [id]: !prev[id] }));
  const completedCount = Object.values(checkedSteps).filter(Boolean).length;
  const faq = {
    '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: HOST_GUIDE_FAQ.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  };
  const howTo = {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name: HOST_GUIDE_TITLE,
    description: HOST_GUIDE_DESCRIPTION,
    step: HOST_GUIDE_SECTIONS.map((s, idx) => ({
      '@type': 'HowToStep',
      position: idx + 1,
      name: s.heading,
      text: s.points.join(' '),
    })),
  };
  return <>
    <SEOHead
      title={HOST_GUIDE_TITLE + ' | Smarter.Poker'}
      description={HOST_GUIDE_DESCRIPTION}
      canonical={'https://smarter.poker' + HOST_GUIDE_PATH}
      ogImage={`https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(HOST_GUIDE_TITLE)}&statLabel=HOST+GUIDE&statValue=HOME+GAMES`}
    />
    <Head>
      <link rel="alternate" type="application/rss+xml" title="Smarter.Poker Home Game Host Guide RSS Feed" href="https://smarter.poker/api/feeds/home-games.xml" />
      <link rel="alternate" type="application/feed+json" title="Smarter.Poker Home Game Host Guide JSON Feed" href="https://smarter.poker/api/feeds/home-games.json" />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faq).replace(/</g, '\\u003c') }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(howTo).replace(/</g, '\\u003c') }} />
    </Head>
    <div className="hg-guide">
      <UniversalHeader pageDepth={2} />
      <PokerNearMeFamilyNav />
      <div className="smarterdesign pnm-sd-top">
        <PnmImageHeader route="home-games" title={HOST_GUIDE_TITLE}/>
      </div>
      <main className="hg-guide-main">
        <nav aria-label="Guide Sections" className="hg-guide-toc">
          {HOST_GUIDE_SECTIONS.map((s) => <a key={s.id} href={'#' + s.id}>{s.heading}</a>)}
        </nav>
        {HOST_GUIDE_SECTIONS.map((s) => <section key={s.id} id={s.id} className="hg-guide-card">
          <h2>{s.heading}</h2>
          <ul>{s.points.map((p) => <li key={p}>{p}</li>)}</ul>
        </section>)}
        <section className="hg-guide-card" data-testid="host-readiness-checklist">
          <h2>Interactive Host Readiness Checklist ({completedCount}/{HOST_READINESS_STEPS.length} Ready)</h2>
          <div style={{ display: 'grid', gap: 8, marginTop: 10 }}>
            {HOST_READINESS_STEPS.map((item) => (
              <div key={item.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', padding: '8px 10px', background: 'rgba(5,11,20,0.65)', border: '1px solid rgba(148,184,224,0.2)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, color: checkedSteps[item.id] ? '#7dd3fc' : '#eaf3ff', textDecoration: checkedSteps[item.id] ? 'line-through' : 'none' }}>
                  <input type="checkbox" checked={Boolean(checkedSteps[item.id])} onChange={() => toggleStep(item.id)} />
                  <span>{item.label}</span>
                </label>
                <Link href={item.href} style={{ fontSize: 12.5, fontWeight: 800, color: '#38bdf8', textDecoration: 'none' }}>
                  {item.cta} →
                </Link>
              </div>
            ))}
          </div>
        </section>
        <section className="hg-guide-card" data-testid="host-night-planner">
          <h2>First-Time Host Night Planner (30-Second Recommender)</h2>
          <p>Choose Your Group Size And Format To Jump Directly Into Pre-Loaded Smarter.Poker Host Tools:</p>
          <div className="hg-guide-actions">
            <Link href="/tools/home-game-director?players=8&buyin=40&levelMins=20" className="hg-guide-btn hg-guide-primary">
              8-Player Beginner Night (3.5-Hour MTT)
            </Link>
            <Link href="/tools/home-game-director?players=10&buyin=50&levelMins=20#cash-ledger" className="hg-guide-btn">
              Casual Cash Night ($0.25/$0.50 Ledger)
            </Link>
            <Link href="/tools/home-game-kit?format=tournament&players=9&set=500&preset=t10000" className="hg-guide-btn">
              500-Chip Set Setup Card
            </Link>
          </div>
        </section>
        <section className="hg-guide-card" data-testid="interactive-demo-console">
          <h2>Preview Interactive Host Console (Sample Room)</h2>
          <p>See How Clean Your Weekly Game Desk Looks Before Creating A Club (Zero Setup, Zero Rake):</p>
          <div style={{ display: 'grid', gap: 8, padding: 12, borderRadius: 8, background: 'rgba(5,13,26,0.75)', border: '1px solid rgba(56,189,248,0.3)', marginBottom: 10 }}>
            <div style={{ fontWeight: 700, color: '#7dd3fc' }}>Friday Night Regulars | 9-Max $1/$2 NLH | 7/9 Seated | 2 Waitlisted (Regulars Priority)</div>
            <div style={{ fontSize: 13, color: '#cbd5e1' }}>Roll-Call: 6 Confirmed | Potluck: Pizza, Ice, Extra Chips Claimed | Short Link: Smarter.Poker/Hg/Friday-Regulars</div>
          </div>
          <div className="hg-guide-actions">
            <Link href="/hub/commander/home-games/create" className="hg-guide-btn hg-guide-primary">Create Your Club Now</Link>
          </div>
        </section>
        <section className="hg-guide-card" data-testid="zero-rake-social-pledge">
          <h2>Zero-Rake Social Game &amp; Privacy Pledge (Copy For Your Group)</h2>
          <p>Paste This Pledge Into Your Meetup, Facebook Group, Or Discord Invite So New Players Know Your Table Is Friendly, Rake-Free, And Privacy-First:</p>
          <div className="hg-guide-actions">
            <button
              type="button"
              className="hg-guide-btn hg-guide-primary"
              onClick={async () => {
                const ok = await safeCopyToClipboard(ZERO_RAKE_SOCIAL_PLEDGE_TEXT);
                if (ok) {
                  setCopiedPledge(true);
                  setTimeout(() => setCopiedPledge(false), 2500);
                }
              }}
            >
              {copiedPledge ? 'Copied Zero-Rake Pledge!' : 'Copy Zero-Rake Social Game Pledge'}
            </button>
          </div>
        </section>
        <section className="hg-guide-card">
          <h2>Common Questions</h2>
          <dl>{HOST_GUIDE_FAQ.map(([q, a]) => <div key={q}><dt>{q}</dt><dd>{a}</dd></div>)}</dl>
        </section>
        <div className="hg-guide-actions">
          <Link href="/hub/commander/home-games/create" className="hg-guide-btn hg-guide-primary">Host A Game</Link>
          <p>Every Player Gets 500+ Free Diamonds When They Sign Up. No Buy-In Necessary.</p>
          <Link href="/hub/home-games/in" className="hg-guide-btn">Find Home Games By State</Link>
          <Link href="/club-commander/home-game-partners" className="hg-guide-btn">Partner Badges &amp; Embeds</Link>
        </div>
        <NextStepSessionChain
          heading="Launch & Grow Your Poker Home Game"
          steps={[
            { href: '/tools/home-game-director', label: 'Live Home Game Director' },
            { href: '/tools/home-game-kit', label: 'Home Game Kit & Seating' },
            { href: '/hub/home-games', label: 'Browse Local Home Games' },
            { href: '/club-commander/demo', label: 'Try Club Commander Free Demo' },
          ]}
        />
        <HomeGameSeoFooterKit
          canonicalPath={HOST_GUIDE_PATH}
          title={HOST_GUIDE_TITLE}
          slug="host-guide"
          summary="Complete Guide To Hosting A Poker Home Game On Smarter.Poker, Free For Players. Upgrade Recurring Home Games And Leagues To Club Commander Home Game Software ($29 A Month After 3 Months At $1 A Month) For Smart TV Blind Clocks, Mobile Waitlists, And Season Standings."
        />
      </main>
    </div>
    <style jsx>{`
      .hg-guide { min-height: 100vh; background: radial-gradient(circle at 50% -10%, #1d3550 0%, #08111d 55%, #050a12 100%); color: #eaf3ff; }
      .hg-guide-main { width: min(100% - 24px, 920px); margin: 0 auto; padding: 16px 0 48px; display: grid; gap: 14px; }
      .hg-guide-toc { display: flex; flex-wrap: wrap; gap: 8px; }
      .hg-guide-toc a, .hg-guide-btn { display: inline-flex; align-items: center; justify-content: center; box-sizing: border-box; min-height: 44px; padding: 10px 16px; font-weight: 700; color: #f2f7ff; text-decoration: none;
        border: 3px solid transparent; border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch); border-radius: var(--sd-body-radius); outline: var(--sd-body-outline); outline-offset: var(--sd-body-offset);
        background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box; }
      .hg-guide-primary { background: linear-gradient(180deg, #2f7fd6, #124a8c 45%, #0a2f5c 80%, #1a5aa3) padding-box; box-shadow: 0 0 14px #2f8cff66; }
      .hg-guide-card { padding: 18px 20px; border-radius: var(--sd-body-radius, 4px); border: 3px solid transparent; border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch); outline: var(--sd-body-outline); outline-offset: var(--sd-body-offset);
        background: linear-gradient(170deg, #22364d 0%, #0f1c2c 55%, #16263a 100%) padding-box; box-shadow: inset 0 1px #d6ecff33; }
      .hg-guide-card h2 { margin: 0 0 8px; font-size: 1.25rem; color: #ffffff; text-shadow: 0 1px 0 #000a, 0 0 10px #4fb3ff55; }
      .hg-guide-card ul { margin: 0; padding-left: 20px; display: grid; gap: 6px; line-height: 1.5; color: #d7e7f8; }
      .hg-guide-card dt { font-weight: 800; margin-top: 10px; }
      .hg-guide-card dd { margin: 4px 0 0; color: #d7e7f8; line-height: 1.5; }
      .hg-guide-actions { display: flex; flex-wrap: wrap; gap: 10px; }
    `}</style>
  </>;
}
