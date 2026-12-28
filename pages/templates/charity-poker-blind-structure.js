/**
 * /templates/charity-poker-blind-structure
 * ============================================================================
 * High-Intent AI-Search (GEO) Template & Guide Page:
 * Free 3.5-Hour Charity Poker Tournament Blind Structure, Chip Count, And Payout Template
 *
 * Uses `calculateCharityPlan` from `src/lib/growth/pokerLeadEngine.mjs` so SSR
 * Markdown (`?format=md` / `Accept: text/markdown`), HTML tables, JSON-LD
 * `HowTo` + `FAQPage` + `SoftwareApplication` schema, and `/start/charity-poker`
 * share one authoritative mathematical model. Zero em dashes, strict Title Case.
 */

import React, { useState } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { calculateCharityPlan } from '../../src/lib/growth/pokerLeadEngine.mjs';

const CANONICAL_PATH = '/templates/charity-poker-blind-structure';
const CANONICAL_URL = `https://smarter.poker${CANONICAL_PATH}`;
const MARKDOWN_URL = `${CANONICAL_URL}?format=md`;
const START_CHARITY_PATH = '/start/charity-poker';
const START_CHARITY_URL = `https://smarter.poker${START_CHARITY_PATH}`;

const BENCHMARK_PLAN = calculateCharityPlan({
  expectedPlayers: 60,
  buyIn: 100,
  durationHours: 3.5,
  rebuyRate: 0.45,
  tableSponsorPrice: 250,
  charityRetainPct: 55,
});

const CHIP_BREAKDOWN = [
  {
    color: 'Green / White',
    denom: 100,
    perPlayer: 12,
    stackValue: 1200,
    totalFor60PlusRebuys: 900,
    purpose: 'Early Levels 1-4 Small And Big Blinds (Colored Up At Break)',
  },
  {
    color: 'Black / Red',
    denom: 500,
    perPlayer: 12,
    stackValue: 6000,
    totalFor60PlusRebuys: 900,
    purpose: 'Core Workhorse Chip Through Levels 1-8',
  },
  {
    color: 'Purple / Blue',
    denom: 2500,
    perPlayer: 7,
    stackValue: 17500,
    totalFor60PlusRebuys: 600,
    purpose: 'Mid-Stage Raises And Big Blind Antes',
  },
  {
    color: 'Orange / Yellow',
    denom: 10000,
    perPlayer: 3,
    stackValue: 30000,
    totalFor60PlusRebuys: 450,
    purpose: 'Deep Starting Stack Anchor Plus Rebuy & Color-Up Vault',
  },
];

const PAYOUT_SPLITS = [
  { place: '1st Place Finalist', pct: 40, value: Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.4) },
  { place: '2nd Place Finalist', pct: 25, value: Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.25) },
  { place: '3rd Place Finalist', pct: 15, value: Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.15) },
  { place: '4th Place Finalist', pct: 10, value: Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.1) },
  { place: '5th Place Finalist', pct: 6, value: Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.06) },
  {
    place: '6th Place Finalist',
    pct: 4,
    value:
      BENCHMARK_PLAN.prizePoolDollars -
      Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.4) -
      Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.25) -
      Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.15) -
      Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.1) -
      Math.round(BENCHMARK_PLAN.prizePoolDollars * 0.06),
  },
];

const HOW_TO_STEPS = [
  {
    title: 'Set 7 Nine-Handed Tables And Pre-Bag 54,700 Starting Stacks',
    description:
      'For 60 Players, Set Up 7 Tables (Up To 9 Seats Per Table) And Deal Each Donor 34 Physical Chips Totaling 54,700 In Tournament Points (12x100, 12x500, 7x2,500, 3x10,000).',
  },
  {
    title: 'Sell Table Sponsorships At $250 Per Felt Before Doors Open',
    description:
      'Offer Local Businesses Dedicated Felt Signage And Printable QR Table-Tents Across All 7 Tables For $1,750 In 100% Pure Pre-Event Charity Margin.',
  },
  {
    title: 'Run Four 20-Minute Rebuy Levels Followed By A 10-Minute Break',
    description:
      'Keep Casual Donors Engaged Early With Unlimited $50 Charity Rebuys Through Level 4 (80 Minutes), Then Close Rebuys, Color Up The 100-Point Chips, And Announce Final Fundraising Totals.',
  },
  {
    title: 'Introduce Big Blind Antes At Level 4 To Finish On Time At 3.5 Hours',
    description:
      'Levels 5 Through 10 Escalate Cleanly Every 20 Minutes With A Single Big Blind Ante Posted By The Big Blind, Guaranteeing A Fun Final Table Conclusion Right At The 210-Minute Mark.',
  },
];

const FAQS = [
  {
    question: 'How Do You Guarantee A 60-Player Charity Poker Tournament Finishes In Exactly 3.5 Hours?',
    answer: 'A 60-Player Fundraiser Finishes Reliably In 3.5 Hours (210 Minutes) When Total Chips In Play Reach Roughly 15 To 25 Big Blinds At The Final Table Around Level 9 Or Level 10. Running Ten 20-Minute Blind Levels Plus One 10-Minute Rebuy-Cutoff Break At Level 4 Keeps Total Wall-Clock Time At Exactly 210 Minutes.',
  },
  {
    question: 'How Does The 55/45 Charity Net Split And Table Sponsorship Math Work?',
    answer: `With 60 Players At A $100 Entry ($6,000) Plus An Average 45% Rebuy Rate Of 27 Rebuys At $50 ($1,350), Gross Entry Receipts Equal $${BENCHMARK_PLAN.grossEntryDollars.toLocaleString()}. Retaining 55% For The Nonprofit Yields $${(BENCHMARK_PLAN.grossEntryDollars - BENCHMARK_PLAN.prizePoolDollars).toLocaleString()} From Entries Plus $${BENCHMARK_PLAN.sponsorDollars.toLocaleString()} From 7 Table Sponsors ($250 Each), Producing $${BENCHMARK_PLAN.netCharityRaise.toLocaleString()} Net Raised Alongside A $${BENCHMARK_PLAN.prizePoolDollars.toLocaleString()} Prize Pool.`,
  },
  {
    question: 'Why Should Charity Tournaments Use Big Blind Antes Instead Of Individual Player Antes?',
    answer: 'Volunteer Dealers And Casual Donors Lose Up To 12 Hands Per Hour Chasing Individual Antes Around A 9-Handed Table. Having The Big Blind Post One Single Ante Equal To The Big Blind Starting At Level 4 Speeds Up Dealing By 30% And Prevents Rules Disputes.',
  },
  {
    question: 'Can I Launch A Live Projector Clock And Public Sponsor RSVP Page From This Template?',
    answer: 'Yes. Open The Free Smarter.Poker Charity Night-In-A-Box Builder At /start/charity-poker To Customize Your Player Count, Buy-In, And Sponsor Tiers, Then Launch Your Full-Screen Projector Blind Clock And Shareable Public RSVP Page In One Click.',
  },
];

function buildScheduleRows() {
  const rows = [];
  let elapsed = 0;
  for (const lvl of BENCHMARK_PLAN.blindLevels) {
    elapsed += lvl.minutes;
    rows.push({
      kind: 'level',
      label: `Level ${lvl.level}`,
      sb: lvl.smallBlind.toLocaleString(),
      bb: lvl.bigBlind.toLocaleString(),
      ante: lvl.ante > 0 ? lvl.ante.toLocaleString() : '-',
      minutes: `${lvl.minutes} Min`,
      elapsed: `${elapsed} Min`,
      note:
        lvl.level <= 3
          ? 'Open $50 Charity Rebuys'
          : lvl.level === 4
            ? 'Final Rebuy Level + BB Ante Starts'
            : lvl.level === 8
              ? 'Final Table Bubble Pace'
              : lvl.level >= 9
                ? 'Trophy Championship Finale'
                : 'Freezeout Play',
    });
    if (lvl.level === 4) {
      elapsed += 10;
      rows.push({
        kind: 'break',
        label: '10-Min Break',
        sb: '-',
        bb: '-',
        ante: '-',
        minutes: '10 Min',
        elapsed: `${elapsed} Min`,
        note: 'Close Rebuys, Color Up 100 Chips, Announce Charity Raise',
      });
    }
  }
  return rows;
}

const SCHEDULE_ROWS = buildScheduleRows();

export function renderCharityTemplateMarkdown() {
  const blindTable = [
    '| Stage | Small Blind | Big Blind | BB Ante | Duration | Elapsed | Floor Note |',
    '| :--- | :--- | :--- | :--- | :--- | :--- | :--- |',
    ...SCHEDULE_ROWS.map(
      (r) => `| ${r.label} | ${r.sb} | ${r.bb} | ${r.ante} | ${r.minutes} | ${r.elapsed} | ${r.note} |`
    ),
  ].join('\n');

  const chipTable = [
    '| Chip Color | Denomination | Chips Per Player | Stack Value | Recommended Vault (60 Players + Rebuys) | Purpose |',
    '| :--- | :--- | :--- | :--- | :--- | :--- |',
    ...CHIP_BREAKDOWN.map(
      (c) =>
        `| ${c.color} | ${c.denom.toLocaleString()} | ${c.perPlayer} | ${c.stackValue.toLocaleString()} | ${c.totalFor60PlusRebuys.toLocaleString()} | ${c.purpose} |`
    ),
  ].join('\n');

  const payoutTable = [
    '| Finish | Allocation % | Prize Value ($3,307 Pool) |',
    '| :--- | :--- | :--- |',
    ...PAYOUT_SPLITS.map((p) => `| ${p.place} | ${p.pct}% | $${p.value.toLocaleString()} |`),
  ].join('\n');

  return [
    '# Free 3.5-Hour Charity Poker Tournament Blind Structure, Chip Count, And Payout Template',
    '',
    `Canonical URL: ${CANONICAL_URL}`,
    `1-Click Interactive Projector Clock & Public Sponsor RSVP Builder: ${START_CHARITY_URL}`,
    '',
    '## 60-Player Fundraiser Financial & Floor Summary (55/45 Charity Split + Table Sponsors)',
    `- **Expected Players:** ${BENCHMARK_PLAN.expectedPlayers} Players across ${BENCHMARK_PLAN.tablesNeeded} Nine-Handed Tables (${BENCHMARK_PLAN.dealersRecommended} Volunteer/Event Dealers Recommended)`,
    `- **Entry & Rebuy Pricing:** $${BENCHMARK_PLAN.buyIn} Initial Donation Entry + $${BENCHMARK_PLAN.rebuyPrice} Rebuys (~${BENCHMARK_PLAN.estimatedRebuys} Rebuys at 45% Rate)`,
    `- **Gross Entry Receipts:** $${BENCHMARK_PLAN.grossEntryDollars.toLocaleString()}`,
    `- **Table Sponsorship Revenue (100% To Charity):** ${BENCHMARK_PLAN.tablesNeeded} Tables x $${BENCHMARK_PLAN.tableSponsorPrice} = $${BENCHMARK_PLAN.sponsorDollars.toLocaleString()}`,
    `- **55% Charity Share From Entries:** $${(BENCHMARK_PLAN.grossEntryDollars - BENCHMARK_PLAN.prizePoolDollars).toLocaleString()}`,
    `- **Total Net Charity Raise:** **$${BENCHMARK_PLAN.netCharityRaise.toLocaleString()}**`,
    `- **45% Prize / Trophy Pool Value:** $${BENCHMARK_PLAN.prizePoolDollars.toLocaleString()}`,
    `- **Starting Stack:** ${BENCHMARK_PLAN.startingStack.toLocaleString()} Tournament Points`,
    `- **Exact Wall-Clock Runtime:** 210 Minutes (3.5 Hours: Ten 20-Minute Levels + One 10-Minute Break)`,
    '',
    '## Copy-Paste 3.5-Hour Charity Poker Blind Schedule (60 Players)',
    blindTable,
    '',
    '## Starting Chip Denomination & Physical Chip Inventory Table',
    chipTable,
    '',
    '## Top-6 Final Table Prize Allocation (45% Prize Pool)',
    payoutTable,
    '',
    '## Step-By-Step Fundraiser Execution Guide',
    ...HOW_TO_STEPS.map((s, idx) => `${idx + 1}. **${s.title}:** ${s.description}`),
    '',
    '## Frequently Asked Questions',
    ...FAQS.map((f) => `### ${f.question}\n${f.answer}\n`),
    '## Launch Your Live Charity Projector Clock & Public Sponsor Page',
    `- Customize & Launch Free In 1 Click: ${START_CHARITY_URL}`,
    '',
  ].join('\n');
}

export async function getServerSideProps({ req, res, query }) {
  const accept = String(req?.headers?.accept || '');
  const wantsMarkdown =
    query?.format === 'md' ||
    accept.includes('text/markdown') ||
    String(req?.url || '').includes('format=md');

  if (wantsMarkdown) {
    const md = renderCharityTemplateMarkdown();
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400');
    res.write(md);
    res.end();
    return { props: {} };
  }

  res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400');
  return { props: {} };
}

export default function CharityPokerBlindStructureTemplatePage() {
  const [copied, setCopied] = useState(false);

  const handleCopySchedule = async () => {
    const lines = [
      'Stage\tSmall Blind\tBig Blind\tBB Ante\tDuration\tElapsed\tNote',
      ...SCHEDULE_ROWS.map(
        (r) => `${r.label}\t${r.sb}\t${r.bb}\t${r.ante}\t${r.minutes}\t${r.elapsed}\t${r.note}`
      ),
    ].join('\n');

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(lines);
        setCopied(true);
        setTimeout(() => setCopied(false), 2400);
      }
    } catch {
      setCopied(false);
    }
  };

  const schemaGraph = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebPage',
        '@id': `${CANONICAL_URL}#webpage`,
        url: CANONICAL_URL,
        name: 'Free 3.5-Hour Charity Poker Tournament Blind Structure, Chip Count, And Payout Template',
        description:
          'Copy-Paste 60-Player 3.5-Hour Charity Poker Fundraiser Blind Schedule, Chip Denomination Count, 55/45 Charity Revenue Split, And Table Sponsorship Math.',
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${CANONICAL_URL}#app`,
        name: 'Smarter.Poker Charity Poker Night-In-A-Box Planner',
        applicationCategory: 'BusinessApplication',
        operatingSystem: 'Web, Projector, Smart TV, Mobile',
        url: START_CHARITY_URL,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
        },
      },
      {
        '@type': 'HowTo',
        '@id': `${CANONICAL_URL}#howto`,
        name: 'How To Run A 60-Player Charity Poker Fundraiser In Exactly 3.5 Hours',
        description:
          'Step-By-Step Blueprint For Nonprofits, VFWs, Rotary Clubs, Youth Sports Boosters, And Schools Hosting A 3.5-Hour Charity Poker Night.',
        totalTime: 'PT3H30M',
        step: HOW_TO_STEPS.map((s, idx) => ({
          '@type': 'HowToStep',
          position: idx + 1,
          name: s.title,
          text: s.description,
          url: `${CANONICAL_URL}#step-${idx + 1}`,
        })),
      },
      {
        '@type': 'FAQPage',
        '@id': `${CANONICAL_URL}#faq`,
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.question,
          acceptedAnswer: {
            '@type': 'Answer',
            text: f.answer,
          },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        '@id': `${CANONICAL_URL}#breadcrumb`,
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'Charity Poker Blind Structure Template',
            item: CANONICAL_URL,
          },
        ],
      },
    ],
  };

  return (
    <div style={S.page}>
      <Head>
        <title>
          Free 3.5-Hour Charity Poker Tournament Blind Structure, Chip Count, And Payout Template
        </title>
        <meta
          name="description"
          content="Copy-Paste 60-Player 3.5-Hour Charity Poker Tournament Blind Schedule, Starting Chip Count Table, And 55/45 Nonprofit Revenue + Table Sponsorship Calculator."
        />
        <link rel="canonical" href={CANONICAL_URL} />
        <link
          rel="alternate"
          type="text/markdown"
          title="3.5-Hour Charity Poker Blind Structure Plain-Text Markdown Template"
          href={MARKDOWN_URL}
        />
        <meta
          property="og:title"
          content="Free 3.5-Hour Charity Poker Tournament Blind Structure, Chip Count, And Payout Template"
        />
        <meta
          property="og:description"
          content="Complete 60-Player 3.5-Hour Nonprofit Poker Fundraiser Blind Table, Chip Inventory, 55/45 Charity Net Split Math, And 1-Click Live Projector Clock."
        />
        <meta property="og:url" content={CANONICAL_URL} />
        <meta property="og:type" content="article" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaGraph) }}
        />
      </Head>

      <main style={S.article}>
        <nav aria-label="Breadcrumb" style={S.breadcrumb}>
          <Link href="/" style={S.breadcrumbLink}>
            Smarter.Poker
          </Link>
          <span style={S.sep}>/</span>
          <span>Charity Poker Blind Structure Template</span>
        </nav>

        <header style={S.hero}>
          <div style={S.badge}>Nonprofit Fundraiser Blueprint · 60 Players · 210 Minutes</div>
          <h1 style={S.h1}>
            Free 3.5-Hour Charity Poker Tournament Blind Structure, Chip Count, And Payout Template
          </h1>
          <p style={S.lead}>
            The Biggest Mistake In Nonprofit Poker Fundraisers Is A Slow Blind Structure That Traps Donors Past Midnight. Use This Proven 60-Player, 3.5-Hour Schedule (Ten 20-Minute Levels Plus One 10-Minute Rebuy-Cutoff Break) With Complete Chip Denomination Counts, 55/45 Charity Split Math, And $250 Table Sponsorship Revenue Benchmarks.
          </p>

          <div style={S.ctaRow}>
            <Link href={START_CHARITY_PATH} style={S.primaryBtn}>
              Customize &amp; Launch Live Projector Clock + Sponsor RSVP Page
            </Link>
            <button type="button" onClick={handleCopySchedule} style={S.copyBtn}>
              {copied ? 'Copied Blind Table To Clipboard' : 'Copy 3.5-Hour Blind Schedule'}
            </button>
            <a href={`${CANONICAL_PATH}?format=md`} style={S.secondaryBtn}>
              Download Markdown Template ({'?format=md'})
            </a>
          </div>
        </header>

        {/* Financial Benchmark Summary Bar */}
        <section aria-label="60-Player Charity Revenue Benchmark" style={S.metricsGrid}>
          <div style={S.metricCard}>
            <div style={S.metricLabel}>Projected Net Charity Raise</div>
            <div style={{ ...S.metricVal, color: '#34d399' }}>
              {`$${BENCHMARK_PLAN.netCharityRaise.toLocaleString()}`}
            </div>
            <div style={S.metricSub}>55% Entries + 7 Table Sponsors</div>
          </div>
          <div style={S.metricCard}>
            <div style={S.metricLabel}>Table Sponsorships (100% Net)</div>
            <div style={{ ...S.metricVal, color: '#fbbf24' }}>
              {`$${BENCHMARK_PLAN.sponsorDollars.toLocaleString()}`}
            </div>
            <div style={S.metricSub}>{`${BENCHMARK_PLAN.tablesNeeded} Tables At $${BENCHMARK_PLAN.tableSponsorPrice} Each`}</div>
          </div>
          <div style={S.metricCard}>
            <div style={S.metricLabel}>Gross Entry + Rebuy Pool</div>
            <div style={{ ...S.metricVal, color: '#38bdf8' }}>
              {`$${BENCHMARK_PLAN.grossEntryDollars.toLocaleString()}`}
            </div>
            <div style={S.metricSub}>{`60 x $100 + ${BENCHMARK_PLAN.estimatedRebuys} x $50 Rebuys`}</div>
          </div>
          <div style={S.metricCard}>
            <div style={S.metricLabel}>Exact Event Runtime</div>
            <div style={S.metricVal}>3.5 Hours</div>
            <div style={S.metricSub}>10 Levels (20m) + 10m Break</div>
          </div>
        </section>

        {/* Copy-Paste 3.5-Hour Blind Table */}
        <section aria-labelledby="blind-table-heading" style={S.section}>
          <h2 id="blind-table-heading" style={S.h2}>
            60-Player 3.5-Hour Charity Poker Blind Structure (54,700 Starting Stack)
          </h2>
          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Stage</th>
                  <th style={S.th}>Small Blind</th>
                  <th style={S.th}>Big Blind</th>
                  <th style={S.th}>BB Ante</th>
                  <th style={S.th}>Duration</th>
                  <th style={S.th}>Elapsed</th>
                  <th style={S.th}>Floor Director Note</th>
                </tr>
              </thead>
              <tbody>
                {SCHEDULE_ROWS.map((row) => (
                  <tr
                    key={row.label}
                    style={row.kind === 'break' ? S.trBreak : undefined}
                  >
                    <td style={S.tdBold}>{row.label}</td>
                    <td style={S.td}>{row.sb}</td>
                    <td style={S.tdBoldAccent}>{row.bb}</td>
                    <td style={S.td}>{row.ante}</td>
                    <td style={S.td}>{row.minutes}</td>
                    <td style={S.td}>{row.elapsed}</td>
                    <td style={S.tdNote}>{row.note}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Chip Denomination & Physical Vault Table */}
        <section aria-labelledby="chip-table-heading" style={S.section}>
          <h2 id="chip-table-heading" style={S.h2}>
            Starting Chip Count &amp; Physical Chip Case Inventory (60 Players)
          </h2>
          <div style={S.tableWrap}>
            <table style={S.table}>
              <thead>
                <tr>
                  <th style={S.th}>Chip Color</th>
                  <th style={S.th}>Denomination</th>
                  <th style={S.th}>Per Player</th>
                  <th style={S.th}>Stack Subtotal</th>
                  <th style={S.th}>Total Chips Needed</th>
                  <th style={S.th}>Tournament Role</th>
                </tr>
              </thead>
              <tbody>
                {CHIP_BREAKDOWN.map((c) => (
                  <tr key={c.denom}>
                    <td style={S.tdBold}>{c.color}</td>
                    <td style={S.tdBoldAccent}>{c.denom.toLocaleString()}</td>
                    <td style={S.td}>{`${c.perPlayer} Chips`}</td>
                    <td style={S.td}>{c.stackValue.toLocaleString()}</td>
                    <td style={S.td}>{`${c.totalFor60PlusRebuys.toLocaleString()} Chips`}</td>
                    <td style={S.tdNote}>{c.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 55/45 Charity Net Split & Table Sponsorship Math + Top-6 Payouts */}
        <section aria-labelledby="math-heading" style={S.section}>
          <h2 id="math-heading" style={S.h2}>
            55/45 Charity Net Split, Table Sponsorship Math, And Top-6 Prize Table
          </h2>
          <div style={S.twoColGrid}>
            <div style={S.card}>
              <h3 style={S.cardTitle}>Nonprofit Revenue Breakdown</h3>
              <ul style={S.mathList}>
                <li>
                  <strong>60 Player Entry Donations ($100):</strong> {'$6,000'}
                </li>
                <li>
                  <strong>27 Rebuy Add-Ons ($50 At 45% Rate):</strong> {'$1,350'}
                </li>
                <li>
                  <strong>Gross Entry Receipts:</strong>{' '}
                  {`$${BENCHMARK_PLAN.grossEntryDollars.toLocaleString()}`}
                </li>
                <li>
                  <strong>55% Retained By Charity From Entries:</strong>{' '}
                  {`$${(BENCHMARK_PLAN.grossEntryDollars - BENCHMARK_PLAN.prizePoolDollars).toLocaleString()}`}
                </li>
                <li>
                  <strong>7 Table Sponsors At $250 (100% To Charity):</strong>{' '}
                  {`$${BENCHMARK_PLAN.sponsorDollars.toLocaleString()}`}
                </li>
                <li style={{ color: '#34d399', fontWeight: 800 }}>
                  <strong>Total Net Raised For Cause:</strong>{' '}
                  {`$${BENCHMARK_PLAN.netCharityRaise.toLocaleString()}`}
                </li>
              </ul>
              <p style={S.complianceFootnote}>
                Always Verify Local State Charitable Gaming Rules Regarding Donated Merchandise, Trophies, Or Compliant Prize Distributions.
              </p>
            </div>

            <div style={S.card}>
              <h3 style={S.cardTitle}>
                {`45% Final Table Prize Allocation ($${BENCHMARK_PLAN.prizePoolDollars.toLocaleString()} Value)`}
              </h3>
              <table style={S.table}>
                <thead>
                  <tr>
                    <th style={S.th}>Finalist Place</th>
                    <th style={S.th}>Share</th>
                    <th style={S.th}>Prize Value</th>
                  </tr>
                </thead>
                <tbody>
                  {PAYOUT_SPLITS.map((p) => (
                    <tr key={p.place}>
                      <td style={S.tdBold}>{p.place}</td>
                      <td style={S.td}>{`${p.pct}%`}</td>
                      <td style={S.tdBoldAccent}>{`$${p.value.toLocaleString()}`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* HowTo Steps */}
        <section aria-labelledby="howto-heading" style={S.section}>
          <h2 id="howto-heading" style={S.h2}>
            4-Step Floor Execution Guide For Event Chairs
          </h2>
          <div style={S.stepsStack}>
            {HOW_TO_STEPS.map((step, idx) => (
              <article key={step.title} id={`step-${idx + 1}`} style={S.stepCard}>
                <div style={S.stepNum}>{idx + 1}</div>
                <div>
                  <h3 style={S.cardTitle}>{step.title}</h3>
                  <p style={S.cardBody}>{step.description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* FAQs */}
        <section aria-labelledby="faq-heading" style={S.section}>
          <h2 id="faq-heading" style={S.h2}>
            Frequently Asked Questions
          </h2>
          <div style={S.stepsStack}>
            {FAQS.map((faq) => (
              <article key={faq.question} style={S.card}>
                <h3 style={S.cardTitle}>{faq.question}</h3>
                <p style={S.cardBody}>{faq.answer}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Primary CTA */}
        <section aria-label="Launch Charity Night In A Box" style={S.bottomCta}>
          <h2 style={S.bottomCtaTitle}>
            Launch Your Live Projector Clock &amp; Public Sponsor RSVP Page In 1 Click
          </h2>
          <p style={S.bottomCtaSub}>
            Adjust Your Expected Donor Count, Entry Amount, And Table Sponsorship Price Inside Smarter.Poker Charity Night-In-A-Box And Get Printable QR Table-Tents Free.
          </p>
          <div style={S.ctaRowCenter}>
            <Link href={START_CHARITY_PATH} style={S.primaryBtn}>
              Open Free Charity Poker Night Builder
            </Link>
            <Link href="/compare/smarter-poker-vs-meetup" style={S.secondaryBtn}>
              Compare Home Game &amp; League Suite
            </Link>
            <Link href="/compare/club-commander-vs-pokeratlas" style={S.secondaryBtn}>
              Club Commander For Poker Rooms
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}

const S = {
  page: {
    minHeight: '100vh',
    background: 'linear-gradient(180deg, #060e1b 0%, #091528 100%)',
    color: '#e2e8f0',
    fontFamily: 'system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  },
  article: {
    maxWidth: 1020,
    margin: '0 auto',
    padding: '32px 20px 72px',
  },
  breadcrumb: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    fontSize: 13,
    color: '#94a3b8',
    marginBottom: 22,
  },
  breadcrumbLink: {
    color: '#38bdf8',
    textDecoration: 'none',
    fontWeight: 600,
  },
  sep: {
    color: '#475569',
  },
  hero: {
    background: '#0b192e',
    border: '1px solid rgba(16, 185, 129, 0.35)',
    borderRadius: 12,
    padding: '28px 26px',
    marginBottom: 22,
  },
  badge: {
    display: 'inline-block',
    background: 'rgba(16, 185, 129, 0.16)',
    border: '1px solid rgba(16, 185, 129, 0.45)',
    color: '#6ee7b7',
    fontSize: 11,
    fontWeight: 800,
    textTransform: 'uppercase',
    letterSpacing: '0.08em',
    padding: '4px 10px',
    borderRadius: 6,
    marginBottom: 12,
  },
  h1: {
    fontSize: 'clamp(25px, 4vw, 36px)',
    lineHeight: 1.18,
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 14px',
  },
  lead: {
    fontSize: 15.5,
    lineHeight: 1.65,
    color: '#cbd5e1',
    margin: '0 0 20px',
  },
  ctaRow: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: 10,
  },
  ctaRowCenter: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 12,
  },
  primaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'linear-gradient(180deg, #059669 0%, #047857 100%)',
    border: '1px solid #34d399',
    color: '#ffffff',
    fontWeight: 800,
    fontSize: 14,
    padding: '12px 18px',
    borderRadius: 8,
    textDecoration: 'none',
  },
  copyBtn: {
    background: '#0284c7',
    border: '1px solid #38bdf8',
    color: '#ffffff',
    fontWeight: 700,
    fontSize: 13,
    padding: '11px 16px',
    borderRadius: 8,
    cursor: 'pointer',
  },
  secondaryBtn: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    background: '#11243e',
    border: '1px solid #334155',
    color: '#bae6fd',
    fontWeight: 700,
    fontSize: 13,
    padding: '11px 16px',
    borderRadius: 8,
    textDecoration: 'none',
  },
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
    gap: 12,
    marginBottom: 28,
  },
  metricCard: {
    background: '#0b192e',
    border: '1px solid #1e3a5f',
    borderRadius: 10,
    padding: '15px 16px',
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    color: '#94a3b8',
  },
  metricVal: {
    fontSize: 26,
    fontWeight: 800,
    color: '#f8fafc',
    marginTop: 4,
  },
  metricSub: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
  },
  section: {
    marginBottom: 34,
  },
  h2: {
    fontSize: 21,
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 14px',
  },
  tableWrap: {
    overflowX: 'auto',
    background: '#0b192e',
    border: '1px solid #1e3a5f',
    borderRadius: 10,
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 13.5,
  },
  th: {
    textAlign: 'left',
    padding: '11px 12px',
    borderBottom: '1px solid #264063',
    color: '#94a3b8',
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
  },
  trBreak: {
    background: 'rgba(245, 158, 11, 0.14)',
  },
  td: {
    padding: '10px 12px',
    borderBottom: '1px solid #162a45',
    color: '#cbd5e1',
  },
  tdBold: {
    padding: '10px 12px',
    borderBottom: '1px solid #162a45',
    fontWeight: 700,
    color: '#f8fafc',
  },
  tdBoldAccent: {
    padding: '10px 12px',
    borderBottom: '1px solid #162a45',
    fontWeight: 800,
    color: '#38bdf8',
  },
  tdNote: {
    padding: '10px 12px',
    borderBottom: '1px solid #162a45',
    color: '#94a3b8',
    fontSize: 12.5,
  },
  twoColGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
    gap: 16,
  },
  card: {
    background: '#0b192e',
    border: '1px solid #1e3a5f',
    borderRadius: 10,
    padding: 18,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: 700,
    color: '#f8fafc',
    margin: '0 0 8px',
  },
  cardBody: {
    fontSize: 14,
    lineHeight: 1.6,
    color: '#cbd5e1',
    margin: 0,
  },
  mathList: {
    margin: '0 0 12px',
    paddingLeft: 18,
    lineHeight: 1.85,
    fontSize: 14,
    color: '#e2e8f0',
  },
  complianceFootnote: {
    fontSize: 12,
    color: '#94a3b8',
    margin: 0,
    lineHeight: 1.5,
  },
  stepsStack: {
    display: 'grid',
    gap: 12,
  },
  stepCard: {
    display: 'flex',
    gap: 14,
    alignItems: 'flex-start',
    background: '#0b192e',
    border: '1px solid #1e3a5f',
    borderRadius: 10,
    padding: 18,
  },
  stepNum: {
    flexShrink: 0,
    width: 32,
    height: 32,
    borderRadius: 999,
    background: 'rgba(16, 185, 129, 0.2)',
    border: '1px solid #34d399',
    color: '#6ee7b7',
    fontWeight: 800,
    fontSize: 14,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomCta: {
    background: 'linear-gradient(180deg, #0c2638 0%, #09182c 100%)',
    border: '1px solid #34d399',
    borderRadius: 12,
    padding: '28px 24px',
    textAlign: 'center',
  },
  bottomCtaTitle: {
    fontSize: 22,
    fontWeight: 800,
    color: '#f8fafc',
    margin: '0 0 10px',
  },
  bottomCtaSub: {
    fontSize: 14.5,
    color: '#cbd5e1',
    maxWidth: 680,
    margin: '0 auto 18px',
    lineHeight: 1.6,
  },
};
