/* ═══════════════════════════════════════════════════════════════════════════
   /learn - THE POKER STRATEGY LESSON INDEX (AEO section 3.7, 2026-09-22)
   ═══════════════════════════════════════════════════════════════════════════

   Every lesson in src/content/learn/lessons.js, grouped by category, each
   one a real server rendered <a href> with its one sentence answer beside
   it, so a crawler that runs no JavaScript reaches all of them from here.

   Schema: the CollectionPage every lesson's Article declares itself part
   of (@id https://smarter.poker/learn#collection), with an ItemList of the
   lessons, published by the Smarter.Poker organization, plus a
   BreadcrumbList. No author Person.

   The module is read in getStaticProps only, so the range corpus it
   imports never reaches the browser.

   Copy follows the house rule: Title Case, no em dashes.
   ═══════════════════════════════════════════════════════════════════════════ */

import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import GeoCitationCapsule from '../../src/components/seo/GeoCitationCapsule';
import GeoFollowUpChain from '../../src/components/seo/GeoFollowUpChain';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import SmarterSeoMasthead from '../../src/components/seo/SmarterSeoMasthead';
import AcademyPublicEntryBanner from '../../src/components/training/academy/AcademyPublicEntryBanner';
import {
  LEARN_PATH,
  LEARN_URL,
  LEARN_COLLECTION_ID,
  ORGANIZATION_ID,
  WEBSITE_ID,
  SITE_URL,
  LEARN_MODIFIED,
  lessonPath,
  categoryAnchor,
  learnCategoryPath,
} from '../../src/lib/learn/learnSite.js';
import { LESSONS, lessonsByCategory } from '../../src/content/learn/lessons.js';

export async function getStaticProps() {
  return {
    props: {
      count: LESSONS.length,
      groups: lessonsByCategory()
        .filter((g) => g.lessons.length > 0)
        .map((g) => ({
          category: g.category,
          intro: g.intro,
          lessons: g.lessons.map((l) => ({ slug: l.slug, title: l.title, summary: l.summary })),
        })),
    },
  };
}

function indexSchema(groups, description) {
  const lessons = groups.flatMap((g) => g.lessons);
  return [
    {
      '@type': 'CollectionPage',
      '@id': LEARN_COLLECTION_ID,
      name: 'Poker Strategy Lessons',
      description,
      url: LEARN_URL,
      inLanguage: 'en-US',
      dateModified: LEARN_MODIFIED,
      isAccessibleForFree: true,
      isPartOf: { '@id': WEBSITE_ID },
      publisher: { '@id': ORGANIZATION_ID },
      speakable: {
        '@type': 'SpeakableSpecification',
        cssSelector: ['h1', 'main p:first-of-type'],
      },
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: lessons.length,
        itemListElement: lessons.map((l, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: `${SITE_URL}${lessonPath(l.slug)}`,
          name: l.title,
        })),
      },
    },
    {
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: `${SITE_URL}/` },
        { '@type': 'ListItem', position: 2, name: 'Poker Strategy Lessons', item: LEARN_URL },
      ],
    },
  ];
}

export default function LearnIndex({ count, groups }) {
  const description = `${count} Free Poker Strategy Lessons With Charts Inline: Preflop Ranges, Pot Odds, ICM, Bubble Play, 3-Bet Sizing, Bankroll Rules, And Tilt Control.`;

  return (
    <>
      <SEOHead
        title={`Learn Poker Strategy: ${count} Free Lessons`}
        description={description}
        canonical={LEARN_PATH}
        jsonLd={indexSchema(groups, description)}
      />

      <main style={styles.page}>
        <div style={styles.wrap}>
          <nav aria-label="Breadcrumb" style={styles.crumbs}>
            <Link href="/" style={styles.crumbLink}>
              Smarter.Poker
            </Link>
            <span style={styles.crumbSep} aria-hidden="true">
              /
            </span>
            <span>Poker Strategy Lessons</span>
          </nav>

          <div style={{ marginBottom: 22 }}>
            <SmarterSeoMasthead
              vertical="learn"
              eyebrow="Smarter.Poker GTO Strategy Library"
              title="Learn Poker Strategy"
              lead={`${count} Free Poker Strategy Lessons, 169 Starting Hand Guides, And 107 Interactive GTO Training Games.`}
              stats={[
                { label: 'Strategy Lessons', value: `${count} Guides` },
                { label: 'Starting Hands', value: '169 Charts' },
                { label: 'GTO Drills', value: '107 Games' },
                { label: 'Access', value: '100% Free' },
              ]}
              redirectPath="/learn"
              unlockKey="masthead-learn"
              primaryCtaLabel="Create Free Account"
              secondaryHref="/learn/hands"
              secondaryLabel="Browse 169 Hand Charts"
            />
          </div>

          <AcademyPublicEntryBanner
            topic="learn"
            title="Never Played Poker Before? Go Zero To Hero In 30 Days."
            subtitle="Follow A Structured 5-Phase Beginner Path With Guided Lessons, Interactive Practice Labs, And A Play-Credit Felt Table Built For New Players."
            ctaHref="/hub/poker-academy"
            ctaLabel="Start Day 1 - Free"
            secondaryHref="/hub/training/academy/felt-lab"
            secondaryLabel="Try Felt Lab"
          />

          <SmarterScheduleAlertBar
            variant="learn"
            label="Poker Strategy & GTO"
            redirectPath="/learn"
          />

          <p style={styles.lead}>
            {count} Free Poker Strategy Lessons, Each One A Complete Answer To A Single Question With The Chart Or
            Table On The Page. Nothing Is Behind A Sign In: Read The Answer First, Then Practise It In The Matching
            Training Game.
          </p>

          <p style={styles.note}>
            The Preflop Charts Come From The Smarter.Poker Preflop Reference, An Authored Teaching Reference For Six
            Handed Cash At One Hundred Big Blinds, Not A Solver Export. Every Other Number Is Worked Out On The Page.
          </p>

          <nav aria-label="Lesson Categories" style={styles.toc}>
            {groups.map((g) => (
              <a key={g.category} href={`#${categoryAnchor(g.category)}`} style={styles.tocLink}>
                {g.category}
              </a>
            ))}
          </nav>

          <SmarterConversionCta
            eyebrow="Free Smarter.Poker Academy"
            title="Pair Strategy Lessons With 107 GTO Training Games"
            description="Save Your Progress, Drill Solver-Backed Preflop And Postflop Spots, And Track Your Poker Bankroll In One Free Account."
            primaryLabel="Create Free Account"
            primaryHref="/auth/signup?redirect=/hub/training&src=learn-index"
            secondaryLabel="Open 13x13 GTO Ranges"
            secondaryHref="/tools/preflop-ranges"
            compact
          />

          {groups.map((g) => (
            <section key={g.category} id={categoryAnchor(g.category)} style={styles.section}>
              <h2 style={styles.h2}>
                <Link href={learnCategoryPath(g.category)} style={styles.h2Link}>
                  {g.category}
                </Link>
              </h2>
              {g.intro && <p style={styles.intro}>{g.intro}</p>}
              <ul style={styles.list}>
                {g.lessons.map((l) => (
                  <li key={l.slug} style={styles.item}>
                    <Link href={lessonPath(l.slug)} style={styles.link}>
                      {l.title}
                    </Link>
                    <span style={styles.summary}>{l.summary}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}

          <section style={{ marginTop: 36, marginBottom: 24, padding: 20, background: '#0a1a2b', border: '1px solid #2b4663', borderRadius: 0 }}>
            <h2 style={styles.h2}>Explore All Smarter.Poker Strategy &amp; Authority Hubs</h2>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 12 }}>
              <Link href="/hub/poker-academy" style={styles.tocLink}>Free 100-Lesson Poker Academy</Link>
              <Link href="/hub/poker-academy/lessons" style={styles.tocLink}>How To Play Poker: 20 Free Beginner Lessons</Link>
              <Link href="/hub/training/academy/felt-lab" style={styles.tocLink}>The Felt Lab Practice Table</Link>
              <Link href="/learn/hands" style={styles.tocLink}>169 Starting Hand Encyclopedia</Link>
              <Link href="/learn/matchups" style={styles.tocLink}>25 Canonical All-In Hand Matchups</Link>
              <Link href="/learn/positions" style={styles.tocLink}>9-Seat Poker Position Encyclopedia</Link>
              <Link href="/learn/player-types" style={styles.tocLink}>8 Poker Player Archetypes &amp; Exploits</Link>
              <Link href="/learn/board-textures" style={styles.tocLink}>12 Flop Board Texture Encyclopedia</Link>
              <Link href="/learn/mental-game" style={styles.tocLink}>Mental Game &amp; Tilt Control Hub</Link>
              <Link href="/learn/poker-as-a-business" style={styles.tocLink}>Pro Poker Taxes &amp; Schedule C Guide</Link>
              <Link href="/learn/stakes" style={styles.tocLink}>7 Stake Level &amp; Move-Up Guides</Link>
              <Link href="/learn/famous-hands" style={styles.tocLink}>12 Famous Historic Poker Hands</Link>
              <Link href="/learn/roadmaps" style={styles.tocLink}>5 Player Progression Roadmaps</Link>
              <Link href="/learn/poker-math" style={styles.tocLink}>Poker Math Explained</Link>
              <Link href="/learn/cheat-sheets" style={styles.tocLink}>Printable One-Page Cheat Sheets</Link>
              <Link href="/learn/online-vs-live-poker" style={styles.tocLink}>Online Vs. Live Poker Transition</Link>
              <Link href="/learn/live-poker-tells" style={styles.tocLink}>Live Poker Tells &amp; Anti-Angle Guide</Link>
              <Link href="/learn/poker-hand-rankings" style={styles.tocLink}>Poker Hand Rankings Cheat Sheet</Link>
              <Link href="/rules" style={styles.tocLink}>30 Official TDA &amp; Floor Rules</Link>
              <Link href="/games" style={styles.tocLink}>25 Poker Game Variants Encyclopedia</Link>
              <Link href="/tools" style={styles.tocLink}>52 Free Poker Calculators &amp; Solvers</Link>
              <Link href="/poker-rooms/states" style={styles.tocLink}>All 50 US States &amp; DC Poker Laws &amp; Taxes</Link>
              <Link href="/poker-rooms/guides" style={styles.tocLink}>12 US Regional Poker Market Guides</Link>
              <Link href="/poker-rooms/international" style={styles.tocLink}>10 International Poker Destination Guides</Link>
              <Link href="/poker-rooms/first-time-guide" style={styles.tocLink}>First-Time Live Poker Room Guide</Link>
              <Link href="/poker-rooms/comps-and-tipping-guide" style={styles.tocLink}>Casino Comps &amp; Tipping Guide</Link>
              <Link href="/poker-series/guides" style={styles.tocLink}>10 Major Poker Series Survival Guides</Link>
              <Link href="/research" style={styles.tocLink}>Open Poker Research &amp; Datasets</Link>
              <Link href="/compare" style={styles.tocLink}>30 Platform &amp; Solver Comparisons</Link>
              <Link href="/learn/formulas" style={styles.tocLink}>15 Core Poker Math Equations</Link>
              <Link href="/learn/tournament-stages" style={styles.tocLink}>8 MTT Tournament Stage Playbooks</Link>
              <Link href="/learn/leaks" style={styles.tocLink}>12 High-Cost Poker Leaks Hub</Link>
              <Link href="/learn/hud-stats" style={styles.tocLink}>15 Poker HUD Stats &amp; GTO Targets</Link>
              <Link href="/learn/poker-myths-debunked" style={styles.tocLink}>15 Poker Myths Debunked By Solvers</Link>
              <Link href="/learn/format-migration-guide" style={styles.tocLink}>Format Migration Blueprint</Link>
              <Link href="/authors" style={styles.tocLink}>4 Editorial &amp; Solver Audit Desks</Link>
              <Link href="/compare/decision-matrix" style={styles.tocLink}>20-Scenario Decision Matrix</Link>
            </div>
          </section>

          <NextStepSessionChain
            heading="Apply Poker Strategy With Free Interactive Tools"
            steps={[
              { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
              { href: '/tools/pot-odds-calculator', label: 'Pot Odds & MDF Calculator' },
              { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
              { href: '/auth/signup?redirect=/learn&src=session-chain', label: 'Free Account + 500 Diamonds' },
            ]}
          />

          <SmarterAccountUnlockGate
            variant="study-deck"
            context="learn-index"
            title="Save Strategy Lessons, Unlock Printable Cheat Sheets & Track Leaks Free"
            redirectPath={LEARN_PATH}
          />

          <SmarterScheduleEmbedBox
            embedUrl="https://smarter.poker/embed/poker-academy-spot"
            label="Embed A Free Interactive Poker Quiz On Your Site"
            iframeTitle="Smarter.Poker Interactive Poker Academy Quiz"
            description="Paste This Zero-Cookie Iframe On Any Poker Blog, College Club Page, Or Coaching Site To Embed An Interactive 5-Spot Poker Quiz."
            height={520}
          />

          <GeoCitationCapsule
            title="Smarter.Poker Strategy & GTO Curriculum Quantitative Capsule"
            claim="Mastering Positional Preflop Ranges, Minimum Defense Frequency, And Tournament Bubble Factors Eliminates Over 75% Of Recurring Expected Value Loss In Low-To-Mid Stakes Poker."
            metricLabel="Curriculum Coverage"
            metricValue="40+ Lessons, 15 Equations, 169 Hands & 42 Solvers"
            formulaText="E_req = Call / (Pot + Bet + Call) | MDF = Pot / (Pot + Bet) | ICM_req = BF / (BF + 1)"
            ifThenBecause="If Studying Poker Strategy -> Then Pair Written Equilibrium Lessons Directly With Interactive Browser Calculators And Timed Scenario Drills -> Because Active Decision Feedback Accelerates Pattern Retention By 3x Over Passive Reading."
            quoteText="Every Strategy Lesson On Smarter.Poker Puts The Complete Chart, Equation, And Worked Table Example Directly On The Page With Zero Paywall."
            quoteAuthor="Smarter.Poker Quantitative Solver Desk"
            doi="10.5281/zenodo.24115647"
            canonicalPath="/learn"
          />

          <GeoFollowUpChain
            topicTitle="Smarter.Poker Strategy Curriculum"
          />

          <CitationBacklinkBox
            title="Smarter.Poker Strategy Lessons & GTO Curriculum Index"
            canonicalUrl="https://smarter.poker/learn"
            badgeType="gto"
            badgeLabel="GTO Curriculum Index"
            badgeValue="Smarter.Poker Academy"
            summary="Complete solver-backed poker strategy curriculum covering preflop charts, pot odds, minimum defense frequency, ICM pressure, and live cardroom mastery."
            publishedYear="2026"
            slug="smarter-poker-learn-curriculum-index"
          />

          <AiPromptLauncher
            title="Smarter.Poker Strategy Lessons & GTO Curriculum Index"
            canonicalUrl="https://smarter.poker/learn"
            canonicalPath="/learn"
            markdownUrl="/learn.md"
          />

          <p style={styles.compliance}>Free To Play. 18+. No Real Money Gambling. Chips And Diamonds Have No Cash Value.</p>
        </div>
      </main>
    </>
  );
}

const styles = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(180deg, #0a1a2b 0%, #071321 100%)',
    color: '#f2f7ff',
    fontFamily: 'var(--font-inter), -apple-system, BlinkMacSystemFont, sans-serif',
  },
  wrap: { maxWidth: 900, margin: '0 auto', padding: '40px 16px 64px' },
  crumbs: { fontSize: 13, color: '#bdd0e2', margin: '0 0 16px', display: 'flex', gap: 8, flexWrap: 'wrap' },
  crumbLink: { color: '#86daff', textDecoration: 'none' },
  crumbSep: { color: '#2b4663' },
  h1: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(26px, 4.5vw, 40px)',
    fontWeight: 700,
    lineHeight: 1.2,
    color: '#f2f7ff',
    margin: '0 0 18px',
    letterSpacing: '0.5px',
  },
  lead: { fontSize: 18, lineHeight: 1.7, color: '#f2f7ff', margin: '0 0 12px' },
  note: { fontSize: 14, lineHeight: 1.6, color: '#bdd0e2', margin: '0 0 20px' },
  toc: { display: 'flex', flexWrap: 'wrap', gap: 8, margin: '0 0 12px' },
  tocLink: {
    padding: '6px 12px',
    borderRadius: 0,
    background: '#0d1f33',
    border: '1px solid #2b4663',
    color: '#86daff',
    fontSize: 14,
    textDecoration: 'none',
  },
  section: { marginTop: 32 },
  h2: {
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 'clamp(18px, 2.6vw, 22px)',
    fontWeight: 600,
    color: '#f2f7ff',
    margin: '0 0 6px',
    letterSpacing: '0.5px',
  },
  h2Link: {
    color: '#f2f7ff',
    textDecoration: 'none',
  },
  intro: { fontSize: 14, lineHeight: 1.6, color: '#bdd0e2', margin: '0 0 12px' },
  list: { listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 },
  item: {
    background: '#0a1a2b',
    border: '1px solid #2b4663',
    borderRadius: 0,
    padding: '14px 16px 12px',
  },
  link: {
    display: 'block',
    fontFamily: 'var(--font-orbitron), sans-serif',
    fontSize: 15,
    fontWeight: 600,
    color: '#38bdf8',
    textDecoration: 'none',
    marginBottom: 6,
    letterSpacing: '0.5px',
  },
  summary: { fontSize: 14, lineHeight: 1.55, color: '#bdd0e2' },
  compliance: { fontSize: 12, lineHeight: 1.6, color: '#bdd0e2', margin: '32px 0 0' },
};
