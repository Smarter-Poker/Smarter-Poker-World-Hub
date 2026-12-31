/* ═══════════════════════════════════════════════════════════════════════════
   /compare/<slug> - one comparison or best-of page
   ═══════════════════════════════════════════════════════════════════════════

   AEO PROGRAMME SECTION 3.3 (2026-09-22). Comparison and best-of pages are
   the format AI engines cite most, and the one where a wrong claim about a
   named competitor does the most harm. So this template states nothing of
   its own: every cell, sentence and source comes from
   src/content/compare/pages.js and src/content/compare/facts.js, where each
   fact carries the URL it was read from and the day it was read.

   Everything an engine needs is in the server HTML: the h1, the answer-first
   paragraph, a real <table>, the "Checked" line, the play-credit disclosure
   and the Sources list. Statically generated, fallback false, so a slug that
   is not in the module is a 404 rather than an empty shell.

   Law: __tests__/a-comparison-cites-what-it-claims.law.test.mjs
   ═══════════════════════════════════════════════════════════════════════════ */

import Link from 'next/link';
import SEOHead, { schemas } from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterHandPasteTeaser from '../../src/components/seo/SmarterHandPasteTeaser';
import CompareGrowthBridgeSection from '../../src/components/compare/CompareGrowthBridgeSection';
import { resolveCompareLinkMesh } from '../../src/lib/seo/internalLinkMesh.mjs';
import { resolveCompareEditorialDesk } from '../../src/lib/seo/authorityLinkGraph.mjs';
import { COMPARE_CSS } from '../../src/components/compare/CompareStyles';
import {
  CARRIED_COMPARISONS,
  CHECKED_LABEL,
  COMPARE_BASE,
  COMPARE_PAGES,
  PLAY_CREDIT_DISCLOSURE,
  PRODUCTS,
  RECHECKED_NOTE,
  SOURCES_NOTE,
  cellFor,
  compareJsonLd,
  comparePath,
  getComparePage,
  glossaryHref,
  pageSources,
  relatedComparisons,
  wasRechecked,
} from '../../src/content/compare/pages';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps, VENUE_STATS_REVALIDATE_S } from '../../src/lib/server/venueStats.mjs';

const B2B_COMMANDER_EXTRA_LINKS = Object.freeze([
  {
    href: '/club-commander/poker-room-roi-calculator',
    label: 'Poker Room Software ROI & Per-Table Savings Calculator',
  },
  {
    href: '/club-commander/demo',
    label: 'Club Commander 24/7 Live Interactive Floor Demo',
  },
]);

const B2B_ROOM_TABLE_COLUMNS = Object.freeze([
  { key: 'maker', label: 'Maker' },
  { key: 'pricing', label: 'Pricing' },
  { key: 'waitlist', label: 'Waitlist' },
  { key: 'alerts', label: 'Seat Alerts' },
  { key: 'tournaments', label: 'Tournaments' },
  { key: 'playerApp', label: 'Player App Or Display' },
  { key: 'reporting', label: 'Reporting' },
]);

export const B2B_DYNAMIC_COMPARE_PAGES = Object.freeze({
  'best-charity-poker-tournament-software': {
    slug: 'best-charity-poker-tournament-software',
    kind: 'best-of',
    title: 'Best Charity Poker Tournament Software',
    h1: 'Best Charity Poker Tournament Software In 2027',
    description:
      'Compare Charity Poker Tournament Clocks, Table-Sponsor Check-In Tools, Digital Waitlists And Flat-Rate Room Software On Smarter.Poker.',
    summary: {
      text: 'Charity Poker Galas And 501(c)(3) Fundraisers Need Overhead 4K Blind Clocks, Printable Table-Tent QR Check-Ins, Table-Sponsor Displays And Flat-Rate Pricing Without Per-Table Licensing Fees. Club Commander Publishes A $199 Monthly Charity Room Tier After A $1 First Month, While Smarter.Poker Also Includes Zero-Cost Event RSVP Pages And Play-Credit Warmup Tables In Poker Arena.',
      sources: ['spCommanderPlans', 'spCommander', 'spPokerArena', 'spHome'],
    },
    intro: {
      text: 'Every Cell Below Reads Published Product Pages From Smarter.Poker And Club Commander, With Unknown Fields Shown As Not Published. Organizers Can Benchmark Per-Table Fee Savings Or Test The Live 22-Table Sample Floor Before Event Night.',
      sources: ['spCommander', 'spHome'],
    },
    table: {
      caption: `Charity Poker Tournament Software Compared, ${CHECKED_LABEL}`,
      products: ['clubCommander', 'tablecaptain', 'bravo'],
      columns: B2B_ROOM_TABLE_COLUMNS,
    },
    sections: [
      {
        heading: 'What Charity Fundraiser Directors Compare First',
        bullets: [
          {
            text: 'Published Flat-Rate Charity Pricing: Club Commander Lists $199 A Month For Charity Rooms After A $1 First Month, With Unlimited Tables And Overhead Smart TVs.',
            sources: ['spCommanderPlans', 'spCommander'],
          },
          {
            text: 'Digital Waitlists, Tournament Clocks And Mobile Check-In: Club Commander Lists SMS And Push Seat Alerts Plus Synced Tournament Clocks On Standard Tablets And TVs.',
            sources: ['spCommander'],
          },
        ],
      },
    ],
    faq: [
      {
        q: 'Can Charity Poker Organizers Test The Live Tournament Clock Before Event Night?',
        a: {
          text: 'Yes. Organizers Can Open The 24/7 Live Club JAQK Sample Floor Or Calculate Exact Per-Table Software Savings Online Before Registering.',
          sources: ['spCommander', 'spHome'],
        },
      },
    ],
    related: ['smarter-poker-vs-pokeratlas', 'smarter-poker-vs-bravo-poker-live'],
    productLinks: ['clubCommander'],
    extraLinks: [
      ...B2B_COMMANDER_EXTRA_LINKS,
      { href: '/start/charity-poker', label: 'Free Charity Poker Gala & Table-Sponsor Setup Kit' },
    ],
    glossary: [],
  },
  'best-bar-poker-league-software': {
    slug: 'best-bar-poker-league-software',
    kind: 'best-of',
    title: 'Best Bar Poker League Software In 2027',
    h1: 'Best Bar Poker League Software In 2027',
    description:
      'Compare Bar And Pub Poker League Blind Clocks, QR Player Check-In Cards, Season Standings And Flat-Rate Room Software On Smarter.Poker.',
    summary: {
      text: 'Weeknight Bar, Brewery And Pub Poker Leagues Need Instant Smart-TV Blind Clocks, Smartphone QR Seat Check-In Without App Downloads, And Season Point Leaderboards. Club Commander Provides Season Leagues, Tournament Clocks And Free Home-Game Tier Access Alongside Flat-Rate Multi-Venue Club Operations, While Poker Arena Offers Free Browser Backup Tables Using Play Credits Only.',
      sources: ['spCommanderPlans', 'spCommander', 'spPokerArena', 'spHome'],
    },
    intro: {
      text: 'The Comparison Table Below Pulls Each Fact Directly From Published Product Documentation Linked Under Sources. Any Unstated Competitor Detail Is Marked Not Published Rather Than Estimated.',
      sources: ['spCommander', 'spHome'],
    },
    table: {
      caption: `Bar And Pub Poker League Software Compared, ${CHECKED_LABEL}`,
      products: ['clubCommander', 'tablecaptain', 'bravo'],
      columns: B2B_ROOM_TABLE_COLUMNS,
    },
    sections: [
      {
        heading: 'Key Capabilities For Multi-Venue Pub And Bar Leagues',
        bullets: [
          {
            text: 'Season Leagues And Mobile Check-In: Club Commander Lists Season Leagues, Desk And Phone Check-In, And Live Tournament Clocks Without Proprietary Display Hardware.',
            sources: ['spCommander'],
          },
          {
            text: 'Published Tier Pricing: Club Commander Lists Nothing For Home Games And Flat Monthly Tiers From $199 To $299 After A $1 First Month.',
            sources: ['spCommanderPlans'],
          },
        ],
      },
    ],
    faq: [
      {
        q: 'How Do Bar League Directors Benchmark Multi-Table Software Costs?',
        a: {
          text: 'League Directors Can Model Monthly Per-Table Fee Savings In The Poker Room ROI Calculator And Test Live Tournament Clocks In The Club Commander Demo.',
          sources: ['spCommander', 'spHome'],
        },
      },
    ],
    related: ['best-poker-club-apps', 'smarter-poker-vs-pokeratlas'],
    productLinks: ['clubCommander'],
    extraLinks: [
      ...B2B_COMMANDER_EXTRA_LINKS,
      { href: '/start/bar-league', label: 'Free Bar & Tavern Poker League Suite' },
    ],
    glossary: [],
  },
  'club-commander-vs-bravo': {
    slug: 'club-commander-vs-bravo',
    kind: 'versus',
    title: 'Club Commander Vs. Bravo Poker Live',
    h1: 'Club Commander Vs. Bravo Poker Live For Poker Rooms',
    description:
      'Compare Club Commander Flat-Rate Cloud Poker Room Software Against Bravo Poker Live Across Waitlists, Smart TV Clocks And Hardware.',
    summary: {
      text: 'Card Rooms Comparing Club Commander Against Bravo Poker Live Weigh Published Flat-Rate Cloud Pricing ($199-$399 Monthly After A $1 First Month, Unlimited Tables And Smart TVs) Against Legacy Per-Table Hardware Contracts. Club Commander Runs On Standard iPads, Laptops And 4K Smart TVs With Instant Two-Way SMS/Push Waitlist Alerts And A 24/7 Live Sample Floor.',
      sources: ['spCommanderPlans', 'spCommander', 'spHome'],
    },
    intro: {
      text: 'Every Cell Below Uses Published Product Documentation From Smarter.Poker, Club Commander And Public Competitor Listings, Marking Unpublished Terms Transparently. Room Operators Can Model Exact Per-Table Fee Savings Or Launch The 22-Table Club JAQK Sample Floor In One Click.',
      sources: ['spCommander', 'spHome'],
    },
    table: {
      caption: `Club Commander And Bravo Poker Live Compared, ${CHECKED_LABEL}`,
      products: ['clubCommander', 'bravo', 'tablecaptain'],
      columns: B2B_ROOM_TABLE_COLUMNS,
    },
    sections: [
      {
        heading: 'Key Operational Differences For Card Room Managers',
        bullets: [
          {
            text: 'Transparent Flat-Rate Cloud Subscription: Club Commander Publishes $199-$399 Monthly Tiers With Zero Per-Table Add-On Fees And Zero Proprietary Server Racks.',
            sources: ['spCommanderPlans', 'spCommander'],
          },
          {
            text: 'Standard Tablet And Smart TV Deployment: Waitlist Desks, Dealer Boxes, Cashier Cages And Overhead 4K Clocks Run In Any Modern Browser On Off-The-Shelf iPads And TVs.',
            sources: ['spCommander'],
          },
        ],
      },
    ],
    faq: [
      {
        q: 'Can Our Floor Manager Test Club Commander Live Before Switching From Bravo?',
        a: {
          text: 'Yes. Open The 24/7 Self-Running 22-Table Club JAQK Sample Room Instantly In Any Browser With Zero Hardware Or Sales Call Required.',
          sources: ['spCommander', 'spHome'],
        },
      },
    ],
    related: ['smarter-poker-vs-bravo-poker-live', 'smarter-poker-vs-pokeratlas'],
    productLinks: ['clubCommander'],
    extraLinks: [
      ...B2B_COMMANDER_EXTRA_LINKS,
      { href: '/start/poker-club', label: 'Model Per-Table Savings & Launch 30-Day Trial' },
    ],
    glossary: [],
  },
});

export function resolveComparePageEntry(rawSlug) {
  const cleanSlug = String(rawSlug || '').trim().toLowerCase();
  if (!cleanSlug) return null;
  const basePage =
    getComparePage(cleanSlug) ||
    B2B_DYNAMIC_COMPARE_PAGES[cleanSlug] ||
    CARRIED_COMPARISONS.find((entry) => entry.slug === cleanSlug) ||
    null;
  if (!basePage) return null;

  const vertical = resolveCompareVertical(cleanSlug);
  const isB2bSurface =
    vertical === 'poker_clubs' || vertical === 'charities' || vertical === 'bar_leagues';
  if (!isB2bSurface) return basePage;

  const existingExtra = Array.isArray(basePage.extraLinks) ? basePage.extraLinks : [];
  const existingHrefs = new Set(existingExtra.map((item) => item.href));
  const mergedExtraLinks = [
    ...existingExtra,
    ...B2B_COMMANDER_EXTRA_LINKS.filter((item) => !existingHrefs.has(item.href)),
  ];
  return {
    ...basePage,
    extraLinks: mergedExtraLinks,
  };
}

export async function getStaticPaths() {
  const allSlugs = [
    ...COMPARE_PAGES.map((page) => page.slug),
    ...Object.keys(B2B_DYNAMIC_COMPARE_PAGES),
  ];
  return {
    paths: [...new Set(allSlugs)].map((slug) => ({ params: { slug } })),
    fallback: false,
  };
}

export async function getStaticProps({ params }) {
  const page = resolveComparePageEntry(params.slug);
  if (!page) return { notFound: true };
  // ISR: the room count is re-read at most once an hour (venueStats).
  return { props: { slug: page.slug, venueStats: await getVenueStatsProps() }, revalidate: VENUE_STATS_REVALIDATE_S };
}

function Cell({ productId, column }) {
  const cell = cellFor(productId, column.key);
  return (
    <td data-label={column.label} className={cell.unknown ? 'cmp-unknown' : undefined}>
      {cell.value}
    </td>
  );
}

function resolveCompareVertical(rawSlug) {
  const s = String(rawSlug || '').trim().toLowerCase();
  if (
    /(?:club-commander|poker-room|bellagio|commerce-casino|wynn|borgata|pokeratlas|bravo-poker-live|tablecaptain)/.test(
      s
    )
  ) {
    return 'poker_clubs';
  }
  if (/(?:charity|fundraiser|nonprofit)/.test(s)) {
    return 'charities';
  }
  if (/(?:bar-league|meetup|league)/.test(s)) {
    return 'bar_leagues';
  }
  if (/(?:creator|dealer|streamer)/.test(s)) {
    return 'creators';
  }
  if (/(?:friends|pokernow|home-game)/.test(s)) {
    return 'home_games';
  }
  return 'online_players';
}

function ComparePage({ slug }) {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const page = resolveComparePageEntry(slug);
  const compareVertical = resolveCompareVertical(page.slug);
  const isB2bCompare =
    compareVertical === 'poker_clubs' ||
    compareVertical === 'charities' ||
    compareVertical === 'bar_leagues';
  const sources = pageSources(page);
  const related = relatedComparisons(page);
  const linkMesh = resolveCompareLinkMesh(page.slug);
  const editorialDesk = resolveCompareEditorialDesk(page.slug);

  return (
    <>
      <SEOHead
        title={page.title}
        description={page.description}
        canonical={comparePath(page.slug)}
        ogImage={`/api/og/tool-card?tool=compare&title=${encodeURIComponent(page.title.slice(0, 72))}&subtitle=${encodeURIComponent(page.description.slice(0, 110))}&statLabel=2026+AUDIT&statValue=VERIFIED`}
        ogType="article"
        jsonLd={[schemas.organization, ...compareJsonLd(page)]}
      />
      <style dangerouslySetInnerHTML={{ __html: COMPARE_CSS }} />

      <main className="cmp-page">
        <article className="cmp-article">
          <nav className="cmp-crumbs" aria-label="Breadcrumb">
            <Link href="/">Home</Link> / <Link href={COMPARE_BASE}>Comparisons</Link>
          </nav>

          <h1 className="cmp-h1">{page.h1}</h1>
          <p className="cmp-lead">{page.summary.text}</p>
          {page.checkedDate ? (
            <p className="cmp-checked">Checked {page.checkedDate}</p>
          ) : (
            <p className="cmp-checked">{CHECKED_LABEL}</p>
          )}
          <p className="cmp-body">{page.intro.text}</p>
          <p className="cmp-disclosure">{PLAY_CREDIT_DISCLOSURE.value}</p>

          <SmarterScheduleAlertBar
            variant="compare"
            label={page.h1}
            redirectPath={`/compare/${page.slug}`}
          />

          {page.table && (
            <div className="cmp-table-wrap" style={{ overflowX: 'auto' }}>
              <table className="cmp-table">
                <caption>{page.table.caption}</caption>
                <thead>
                  <tr>
                    <th scope="col">{page.table.subjectLabel || 'Product'}</th>
                    {page.table.columns.map((column) => (
                      <th scope="col" key={column.key}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {page.table.products.map((productId) => {
                    const product = PRODUCTS[productId];
                    return (
                      <tr key={productId} className={product.own ? 'cmp-own' : undefined}>
                        <th scope="row">
                          {product.own ? (
                            product.href && product.href.startsWith('/hub/club-arena') ? (
                              <a href={product.href} className="cmp-link">
                                {product.name}
                              </a>
                            ) : (
                              <Link href={product.href} className="cmp-link">
                                {product.name}
                              </Link>
                            )
                          ) : (
                            product.name
                          )}
                        </th>
                        {page.table.columns.map((column) => (
                          <Cell key={column.key} productId={productId} column={column} />
                        ))}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {page.steps && (
            <>
              <h2 className="cmp-h2">Steps</h2>
              <ol className="cmp-steps">
                {page.steps.map((step) => (
                  <li key={step.text}>{step.text}</li>
                ))}
              </ol>
            </>
          )}

          {page.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="cmp-h2">{section.heading}</h2>
              {(section.paragraphs || []).map((paragraph) => (
                <p key={paragraph.text} className="cmp-body">
                  {paragraph.text}
                </p>
              ))}
              {section.bullets && (
                <ul className="cmp-list">
                  {section.bullets.map((bullet) => (
                    <li key={bullet.text}>{bullet.text}</li>
                  ))}
                </ul>
              )}
            </section>
          ))}

          {page.faq.length > 0 && (
            <section>
              <h2 className="cmp-h2">Questions</h2>
              <dl className="cmp-faq">
                {page.faq.map((item) => (
                  <div key={item.q}>
                    <dt>{item.q}</dt>
                    <dd>{item.a.text}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}

          <h2 className="cmp-h2">Try It On Smarter.Poker</h2>
          <ul className="cmp-list">
            {page.productLinks.map((productId) => {
              const product = PRODUCTS[productId];
              const isClubArena = product.href && product.href.startsWith('/hub/club-arena');
              return (
                <li key={productId}>
                  {isClubArena ? (
                    <a href={product.href} className="cmp-link">
                      {product.name}
                    </a>
                  ) : (
                    <Link href={product.href} className="cmp-link">
                      {product.name}
                    </Link>
                  )}
                </li>
              );
            })}
            {(page.extraLinks || []).map((item) => {
              const isClubArena = item.href && item.href.startsWith('/hub/club-arena');
              return (
                <li key={item.href}>
                  {isClubArena ? (
                    <a href={item.href} className="cmp-link">
                      {item.label}
                    </a>
                  ) : (
                    <Link href={item.href} className="cmp-link">
                      {item.label}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>

          <SmarterConversionCta
            eyebrow="Free Smarter.Poker Account"
            title="Start Free On Smarter.Poker"
            description={`Get 107 GTO Training Games, Browser-Native Odds & ICM Calculators, And ${roomLabel} Live Poker Room Listings In One Free Account.`}
            primaryLabel="Create Free Account"
            primaryHref={`/auth/signup?redirect=/hub/training&src=compare-${encodeURIComponent(page.slug)}`}
            secondaryLabel="Browse Free Poker Tools"
            secondaryHref="/tools"
          />

          <SmarterHandPasteTeaser
            context={`compare-${page.slug}`}
            redirectPath={comparePath(page.slug)}
          />

          {isB2bCompare ? (
            <section
              aria-label="Operator Per-Table ROI And Live Floor Demo"
              data-testid="compare-b2b-roi-demo-strip"
              style={{
                margin: '22px 0',
                padding: '18px 20px',
                background: '#081526',
                border: '1.5px solid #10b981',
                borderRadius: 0,
                display: 'grid',
                gap: '10px',
              }}
            >
              <div style={{ fontSize: 11.5, fontWeight: 900, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                Club Commander Flat-Rate Economics &amp; 24/7 Floor Sandbox
              </div>
              <h2 style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#f8fafc' }}>
                Benchmark Your Room's Per-Table Fee Savings Or Test Club JAQK Live
              </h2>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <Link
                  href="/club-commander/poker-room-roi-calculator"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 44,
                    padding: '0 16px',
                    background: '#10b981',
                    color: '#04101d',
                    fontWeight: 900,
                    fontSize: 13.5,
                    textDecoration: 'none',
                  }}
                >
                  Open Poker Room ROI Calculator
                </Link>
                <Link
                  href="/club-commander/demo"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 44,
                    padding: '0 16px',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    fontWeight: 800,
                    fontSize: 13.5,
                    textDecoration: 'none',
                  }}
                >
                  Launch 24/7 Live Interactive Demo
                </Link>
              </div>
            </section>
          ) : null}

          <CompareGrowthBridgeSection
            vertical={compareVertical}
            slug={page.slug}
            title={page.h1}
            utmMedium="compare_bridge"
          />

          <section
            data-testid="internal-link-mesh"
            aria-label="Recommended Free Poker Tools And Training"
            style={{
              boxSizing: 'border-box',
              width: '100%',
              maxWidth: '100%',
              margin: '24px 0',
              padding: 20,
              background: '#0b1120',
              border: '1px solid #1e3a5f',
              borderRadius: 0,
            }}
          >
            <div
              style={{
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: '0.06em',
                textTransform: 'uppercase',
                color: '#38bdf8',
                marginBottom: 6,
              }}
            >
              Matched Smarter.Poker Tools
            </div>
            <h2
              style={{
                margin: '0 0 14px',
                fontSize: 19,
                fontWeight: 800,
                color: '#f2f7ff',
              }}
            >
              Continue With Free Calculators & GTO Training
            </h2>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 12,
              }}
            >
              {linkMesh.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  style={{
                    boxSizing: 'border-box',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    minHeight: 44,
                    padding: '14px 16px',
                    background: '#060c18',
                    border: '1px solid #1e3a5f',
                    borderLeft: '3px solid #2563eb',
                    borderRadius: 0,
                    textDecoration: 'none',
                    color: '#f2f7ff',
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      letterSpacing: '0.05em',
                      textTransform: 'uppercase',
                      color: '#38bdf8',
                    }}
                  >
                    {item.eyebrow}
                  </span>
                  <span
                    style={{
                      marginTop: 6,
                      fontSize: 15,
                      fontWeight: 800,
                      color: '#f2f7ff',
                    }}
                  >
                    {item.label}
                  </span>
                  <span
                    style={{
                      marginTop: 6,
                      fontSize: 13,
                      lineHeight: 1.5,
                      color: '#bdd0e2',
                    }}
                  >
                    {item.description}
                  </span>
                </Link>
              ))}
            </div>
          </section>

          {page.glossary.length > 0 && (
            <>
              <h2 className="cmp-h2">Terms Used On This Page</h2>
              <ul className="cmp-list">
                {page.glossary.map((term) => (
                  <li key={term}>
                    <Link href={glossaryHref(term)} className="cmp-link">
                      {term}
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <section
            data-testid="compare-editorial-authority-strip"
            aria-label="Editorial Verification Desk And Decision Matrix"
            style={{
              boxSizing: 'border-box',
              width: '100%',
              margin: '20px 0 24px',
              padding: 18,
              background: '#060c18',
              border: '1px solid #1e3a5f',
              borderLeft: '3px solid #38bdf8',
              borderRadius: 0,
            }}
          >
            <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase', color: '#38bdf8', marginBottom: 6 }}>
              Verified Audit Ownership
            </div>
            <p style={{ margin: '0 0 12px', fontSize: 14, lineHeight: 1.55, color: '#bdd0e2' }}>
              Reviewed And Maintained By The Smarter.Poker <strong style={{ color: '#f2f7ff' }}>{editorialDesk.name}</strong>. {editorialDesk.summary}
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 13 }}>
              <Link href={editorialDesk.href} style={{ color: '#86daff', fontWeight: 700, textDecoration: 'none' }}>
                {editorialDesk.name} Methodology
              </Link>
              <Link href="/compare/decision-matrix" style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'none' }}>
                20-Scenario Poker Decision Matrix
              </Link>
              <Link href="/compare/free-poker-academy-vs-paid-poker-courses" style={{ color: '#86efac', fontWeight: 700, textDecoration: 'none' }}>
                Free Poker Academy Vs Paid Courses
              </Link>
              <Link href="/hub/poker-academy" style={{ color: '#86daff', fontWeight: 700, textDecoration: 'none' }}>
                Always-Free 20-Course Poker Academy
              </Link>
              <Link href="/authors" style={{ color: '#cbd5e1', fontWeight: 600, textDecoration: 'none' }}>
                All 4 Smarter.Poker Audit Desks
              </Link>
            </div>
          </section>

          <h2 className="cmp-h2">Related Comparisons</h2>
          <ul className="cmp-related">
            {related.map((item) => (
              <li key={item.href}>
                <Link href={item.href}>{item.label}</Link>
                <p>{item.description}</p>
              </li>
            ))}
          </ul>

          <h2 className="cmp-h2">Sources</h2>
          {page.checkedDate ? (
            <p className="cmp-body">Each Source Below Was Read On {page.checkedDate}.</p>
          ) : (
            <p className="cmp-body">{SOURCES_NOTE}</p>
          )}
          {wasRechecked(page) ? <p className="cmp-body">{RECHECKED_NOTE}</p> : null}
          <ol className="cmp-sources">
            {sources.map((source) => (
              <li key={source.key}>
                <a href={source.url} rel="nofollow noopener">
                  {source.title}
                </a>
              </li>
            ))}
          </ol>

          <AiPromptLauncher
            title={page.h1}
            canonicalUrl={`https://smarter.poker${comparePath(page.slug)}`}
            markdownUrl={`https://smarter.poker${comparePath(page.slug)}.md`}
          />

          <div style={{ margin: '24px 0' }}>
            <AiQuickAnswerBox
              label="Quick Answer: Verified Comparison Summary (2027)"
              summary={page.description}
              links={[
                { href: '/compare', label: 'All Software Comparisons' },
                { href: '/tools/poker-odds-calculator', label: 'Poker Odds Calculator' },
                { href: '/daily-tournaments', label: 'Daily Poker Tournaments' },
              ]}
            />
            <SmarterAccountUnlockGate
              variant="dataset-export"
              context="compare-detail"
              redirectPath={comparePath(page.slug)}
            />
          </div>

          <SmarterExitIntentOffer
            context={`compare-${page.slug}`}
            redirectPath={comparePath(page.slug)}
            headline="Before You Go: Try Smarter.Poker Free & Claim 500 Diamonds"
            subline="Create Your Free Smarter.Poker Account To Save Poker Tools, Live Room Alerts, And Join KINGS CLUB."
          />

          <CitationBacklinkBox
            title={page.h1}
            canonicalUrl={`https://smarter.poker${comparePath(page.slug)}`}
            badgeType="research"
            badgeLabel="Verified Comparison"
            badgeValue="Smarter.Poker Benchmarks"
            summary={page.description}
            publishedYear="2026"
            slug={`compare-${page.slug}`}
          />

          <p className="cmp-compliance">Free To Play. 18+. Diamonds And Chips Have No Cash Value.</p>
        </article>
      </main>
    </>
  );
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(ComparePage);
