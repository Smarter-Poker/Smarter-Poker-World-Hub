/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  LIVE CASH GAME TABLE-SELECTION & PROFITABILITY SCORECARD (/tools/table-selection-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Shows ONE rule-of-thumb estimate in BB per hour and the tier letter read off
 * it (S-Tier Whale Table, A+ Must Stay, B Solid Grind, C Marginal Rake Trap,
 * F Immediate Table Change). The rule lives in
 * src/lib/poker/tools/table-selection-calculator.mjs and is printed beside the
 * number. It is an estimate, never a measured, exact or solved win rate.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import FaqSection from '../../src/components/seo/FaqSection';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import CalculatorShareAndPresets from '../../src/components/tools/CalculatorShareAndPresets';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import { useRoomLabel, withPageVenueStats } from '../../src/lib/venueStatsContext.mjs';
import { getVenueStatsProps } from '../../src/lib/server/venueStats.mjs';
import {
  TABLE_STAKES,
  TABLE_DEFAULTS,
  TABLE_RULE_TEXT,
  TABLE_TIER_TEXT,
  TABLE_METHOD_LINE,
  tableNum,
  tableEstimate,
} from '../../src/lib/poker/tools/table-selection-calculator.mjs';

const STAKES_OPTIONS = TABLE_STAKES;

const TIER_COLORS = { S: '#34d399', A: '#34d399', B: '#25c8ff', C: '#38bdf8', F: '#ef4444' };

const TABLE_PRESETS = [
  {
    id: 'preset_friday_whale',
    label: 'Friday Night $2/$5 Texas Whale & Straddle Table',
    stakeId: '2_5',
    recPlayers: 5,
    avgStackBb: 220,
    straddleFreqPct: 65,
    bombPotsPerOrbit: 1,
    rakeCapDollars: 6,
  },
  {
    id: 'preset_vegas_1_3_solid',
    label: 'Las Vegas Strip $1/$3 Tourist Table',
    stakeId: '1_3',
    recPlayers: 4,
    avgStackBb: 110,
    straddleFreqPct: 20,
    bombPotsPerOrbit: 0,
    rakeCapDollars: 6,
  },
  {
    id: 'preset_tuesday_reg_trap',
    label: 'Tuesday Morning $1/$2 Short-Stack Rake Trap',
    stakeId: '1_2',
    recPlayers: 1,
    avgStackBb: 55,
    straddleFreqPct: 0,
    bombPotsPerOrbit: 0,
    rakeCapDollars: 8,
  },
  {
    id: 'preset_5_10_deep',
    label: 'High-Action $5/$10 Deep Stack With Bomb Pots',
    stakeId: '5_10',
    recPlayers: 3,
    avgStackBb: 180,
    straddleFreqPct: 40,
    bombPotsPerOrbit: 1,
    rakeCapDollars: 7,
  },
];

// The two worked tables in the first answer are computed by the module, not typed in.
const FAQ_SOFT_TABLE = tableEstimate({ stake: '2_5', recs: 4, depth: 180, straddle: 0, bomb: 0, rake: 6 });
const FAQ_TIGHT_TABLE = tableEstimate({ stake: '1_2', recs: 0, depth: 60, straddle: 0, bomb: 0, rake: 9 });

const TABLE_SELECTION_FAQS = [
  {
    question: 'Why Is Table Selection More Important Than Small Postflop Adjustments In Live Cash Games?',
    answer:
      `Who You Sit With Moves Your Results Far More Than Fine Strategy Tweaks. By This Page's Rule Of Thumb, A $2/$5 Table With Four Loose Recreational Players And 180BB Stacks Under A $6 Rake Cap Estimates ${FAQ_SOFT_TABLE.netBbHr.toFixed(1)} BB/Hr After Rake (${FAQ_SOFT_TABLE.tierLabel}), While A $1/$2 Table With No Recreational Players, 60BB Stacks And A $9 Drop Estimates ${FAQ_TIGHT_TABLE.netBbHr.toFixed(1)} BB/Hr (${FAQ_TIGHT_TABLE.tierLabel}). These Are Estimates From A Stated Rule, Not Measured Win Rates.`,
  },
  {
    question: 'When Should You Request A Table Change In A Live Card Room?',
    answer:
      'As A Guideline, Consider A Table Change When There Are Fewer Than 2 Loose Recreational Players, When Average Stack Depth Falls Below About 75 Big Blinds, Or When This Page Grades The Table C Or F. Your Own Read Of The Players Matters More Than Any Head Count.',
  },
  {
    question: 'How Do Straddles And Bomb Pots Change A Table?',
    answer:
      'A Straddle Doubles The Effective Stakes And Lowers The Stack-To-Pot Ratio, And A Bomb Pot Puts Dead Money From Every Seat Into The Pot Before The Flop. This Page Adds A Fixed Amount To The Estimate For Each (2.8 BB/Hr For A Table That Straddles Every Hand, 2.4 BB/Hr Per Bomb Pot Per Orbit); That Is Part Of The Rule Of Thumb, Not A Measurement.',
  },
];

function TableSelectionCalculatorPage() {
  // This page's room-count read (its venueStats prop, venueStatsContext).
  const roomLabel = useRoomLabel();
  const router = useRouter();
  const [stakeId, setStakeId] = useState('2_5');
  const [recPlayers, setRecPlayers] = useState(5);
  const [avgStackBb, setAvgStackBb] = useState(220);
  const [straddleFreqPct, setStraddleFreqPct] = useState(65);
  const [bombPotsPerOrbit, setBombPotsPerOrbit] = useState(1);
  const [rakeCapDollars, setRakeCapDollars] = useState(6);
  const [activePresetId, setActivePresetId] = useState('preset_friday_whale');

  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        router.push('/search');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [router]);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.stake && STAKES_OPTIONS.some((s) => s.id === q.stake)) setStakeId(q.stake);
    // tableNum keeps a legitimate 0 (no recreational players, no straddles, no bomb pots).
    if (q.recs !== undefined) setRecPlayers(tableNum(q.recs, TABLE_DEFAULTS.recs, 0, 8));
    if (q.depth !== undefined) setAvgStackBb(tableNum(q.depth, TABLE_DEFAULTS.depth, 30, 500));
    if (q.straddle !== undefined) setStraddleFreqPct(tableNum(q.straddle, TABLE_DEFAULTS.straddle, 0, 100));
    if (q.bomb !== undefined) setBombPotsPerOrbit(tableNum(q.bomb, TABLE_DEFAULTS.bomb, 0, 3));
    if (q.rake !== undefined) setRakeCapDollars(tableNum(q.rake, TABLE_DEFAULTS.rake, 0, 50));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    stake: stakeId,
    recs: recPlayers,
    depth: avgStackBb,
    straddle: straddleFreqPct,
    bomb: bombPotsPerOrbit,
    rake: rakeCapDollars,
  });

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setStakeId(preset.stakeId);
    setRecPlayers(preset.recPlayers);
    setAvgStackBb(preset.avgStackBb);
    setStraddleFreqPct(preset.straddleFreqPct);
    setBombPotsPerOrbit(preset.bombPotsPerOrbit);
    setRakeCapDollars(preset.rakeCapDollars);
    if (router.isReady) {
      router.replace(
        {
          pathname: '/tools/table-selection-calculator',
          query: {
            stake: preset.stakeId,
            recs: preset.recPlayers,
            depth: preset.avgStackBb,
            straddle: preset.straddleFreqPct,
            bomb: preset.bombPotsPerOrbit,
            rake: preset.rakeCapDollars,
          },
        },
        undefined,
        { shallow: true }
      );
    }
  };

  const metrics = useMemo(() => {
    const stakeObj = STAKES_OPTIONS.find((s) => s.id === stakeId) || STAKES_OPTIONS[2];
    // One rule-of-thumb estimate for every surface:
    // src/lib/poker/tools/table-selection-calculator.mjs.
    const est = tableEstimate({
      stake: stakeObj.id,
      bb: stakeObj.bb,
      recs: recPlayers,
      depth: avgStackBb,
      straddle: straddleFreqPct,
      bomb: bombPotsPerOrbit,
      rake: rakeCapDollars,
    });
    const dollars = Math.round(est.netDollarsHr);

    return {
      stakeObj,
      safeRecs: est.recs,
      safeDepth: est.depth,
      safeStraddle: est.straddle,
      safeBomb: est.bomb,
      safeRakeCap: est.rake,
      grossBbPerHr: est.grossBbHr.toFixed(1),
      netBbPerHr: est.netBbHr.toFixed(1),
      netDollarsText: `${dollars < 0 ? '-' : ''}$${Math.abs(dollars)}`,
      rakeBbPerHr: est.rakeBbHr.toFixed(1),
      hourlyRakeDollars: est.rakeDollarsHr.toFixed(0),
      rakeBurdenPct: est.rakeSharePct.toFixed(1),
      grade: est.tierLabel,
      gradeColor: TIER_COLORS[est.tierLetter],
    };
  }, [stakeId, recPlayers, avgStackBb, straddleFreqPct, bombPotsPerOrbit, rakeCapDollars]);

  const canonicalPath = '/tools/table-selection-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Grade Any Live Cash Game Poker Table From S-Tier Whale Table To F Immediate Table Change Based On VPIP>40% Players, Stack Depth, Straddles, Bomb Pots, And Rake Cap.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Live Poker Table Selection Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Live Cash Game Table Selection Rule-Of-Thumb Scorecard',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Live Table Selection Calculator', canonicalPath],
      ],
      faqs: TABLE_SELECTION_FAQS,
      howTo: {
        name: 'How To Grade A Live Cash Game Poker Table With A Rule-Of-Thumb Estimate',
        description: pageDesc,
        steps: [
          {
            name: 'Select Stake Level And Count Recreational VPIP>40% Players',
            text: 'Choose Your Live Cash Game Stake And Enter How Many Loose Action Players Are Seated.',
          },
          {
            name: 'Input Average Table Stack Depth, Straddle Frequency, And Bomb Pots',
            text: 'Set Average Effective Stack In Big Blinds, Straddle Percentage, And Bomb Pots Per Orbit.',
          },
          {
            name: 'Read Your Table Tier (S To F) And The Rule-Of-Thumb Estimate After Rake',
            text: 'Inspect The Rule-Of-Thumb Estimate In BB Per Hour After Rake, The Tier Letter Read Off It, And The Rule Printed Beside The Number.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `${metrics.stakeObj.label} (${metrics.safeRecs} VPIP>40% Players, ${metrics.safeDepth}BB Avg Stack, ${metrics.safeStraddle}% Straddle): Grade = ${metrics.grade} | Rule-Of-Thumb Estimate = ${metrics.netBbPerHr} BB/Hr (${metrics.netDollarsText}/Hr) After Rake | Estimated Rake Share = ${metrics.rakeBurdenPct}%`;

  return (
    <div style={{ minHeight: '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="Live Poker Table Selection Calculator"
        description={pageDesc}
        canonical={canonicalPath}
        jsonLd={schema}
      />

      <main style={{ maxWidth: 1060, margin: '0 auto', padding: '40px 20px 80px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 18 }}>
          <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8' }}>
            <Link href="/" style={{ color: '#25c8ff', textDecoration: 'none' }}>Smarter.Poker</Link>
            {' / '}
            <Link href="/tools" style={{ color: '#25c8ff', textDecoration: 'none' }}>Poker Tools</Link>
            {' / '}
            <span>Live Table Selection Calculator</span>
          </nav>
          <Link
            href="/search"
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: '#38bdf8',
              background: '#101a20',
              border: '1px solid #334155',
              borderRadius: '2px',
              padding: '5px 10px',
              textDecoration: 'none',
            }}
          >
            Press Cmd+K To Search All 400+ Tools &amp; Guides
          </Link>
        </div>

        <h1 style={{ fontSize: 32, fontWeight: 800, color: '#f8fafc', margin: '0 0 14px 0', lineHeight: 1.2 }}>
          Live Cash Game Table-Selection &amp; Profitability Scorecard
        </h1>

        <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 24px 0' }}>
          <strong>Direct Answer:</strong> Live Cash Game Winrates Depend Overwhelmingly On <strong>Recreational Player Density (VPIP &gt; 40%)</strong>, <strong>Effective Table Stack Depth</strong>, And <strong>Rake Cap Burden</strong>. Use This Scorecard To Grade Your Table From <strong>S-Tier Whale Table</strong> Down To <strong>F Immediate Table Change</strong>.
        </p>

        <CalculatorShareAndPresets
          toolTitle="Live Poker Table Selection Calculator"
          toolPath={canonicalPath}
          summaryText={summaryText}
          presets={TABLE_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        <section
          aria-label="Interactive Live Table Selection Scorecard"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 16px 0' }}>
            Score Your Current Live Cash Table Conditions
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 20 }}>
            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Cash Game Stakes
                <select
                  value={stakeId}
                  onChange={(e) => setStakeId(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#25c8ff',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                >
                  {STAKES_OPTIONS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                VPIP &gt; 40% Loose Players (0-8)
                <input
                  type="number"
                  min="0"
                  max="8"
                  value={recPlayers}
                  onChange={(e) => setRecPlayers(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#34d399',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Average Table Stack Depth (BB)
                <input
                  type="number"
                  min="30"
                  max="500"
                  step="10"
                  value={avgStackBb}
                  onChange={(e) => setAvgStackBb(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f8fafc',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Straddle Frequency (% Of Hands)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="5"
                  value={straddleFreqPct}
                  onChange={(e) => setStraddleFreqPct(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#38bdf8',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Bomb Pots Per Orbit (0 To 3)
                <input
                  type="number"
                  min="0"
                  max="3"
                  value={bombPotsPerOrbit}
                  onChange={(e) => setBombPotsPerOrbit(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#25c8ff',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                Max Pot Rake + Promo Drop ($/Hand)
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={rakeCapDollars}
                  onChange={(e) => setRakeCapDollars(e.target.value)}
                  style={{
                    width: '100%',
                    marginTop: 6,
                    padding: '10px 12px',
                    borderRadius: '2px',
                    border: '1px solid #334155',
                    background: '#020608',
                    color: '#f87171',
                    fontSize: 15,
                    fontWeight: 700,
                  }}
                />
              </label>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(225px, 1fr))', gap: 14 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: `1px solid ${metrics.gradeColor}` }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Table Tier (From The Estimate)
              </div>
              <div style={{ fontSize: 22, fontWeight: 800, color: metrics.gradeColor, marginTop: 4 }}>
                {metrics.grade}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.safeRecs} VPIP&gt;40% Seats At {metrics.safeDepth}BB Depth
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #34d399' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Rule-Of-Thumb Estimate (After Rake)
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.netBbPerHr} BB/Hr ({metrics.netDollarsText}/Hr)
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Estimate Before Rake: {metrics.grossBbPerHr} BB/Hr
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Estimated Rake Share Of The Pre-Rake Estimate
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                {metrics.rakeBurdenPct}% Rake Drag
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Assumes 3.3 Capped Pots Won Per Hour: ${metrics.hourlyRakeDollars}/Hr ({metrics.rakeBbPerHr} BB/Hr)
              </div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.55, margin: '12px 0 0 0' }}>
            {TABLE_RULE_TEXT} {TABLE_TIER_TEXT} {TABLE_METHOD_LINE}
          </p>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="table-selection-calculator"
            toolName="Live Poker Table Selection Calculator"
            eyebrow="Free Table Estimate Cloud Sync"
            title="Save This Table Selection Estimate Free"
            description="Sync Your Table Inputs And Rule-Of-Thumb Table Estimates Across Devices."
            ctaLabel="Save Table Estimate Free"
            summaryText={summaryText}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-table-selection-calculator"
            redirectPath={canonicalPath}
          />
        </div>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Score Live Tables & Find Softest Poker Rooms Free"
          description={`Compare Live Room Traffic Across ${roomLabel} Venues, Log Session Winrates, And Unlock 107 Free GTO Games.`}
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/table-selection-calculator&src=table-selection"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/table-selection-calculator"
        />

        <FaqSection faqs={TABLE_SELECTION_FAQS} />

        <CitationBacklinkBox
          title="Live Poker Table Selection Calculator"
          canonicalUrl={canonicalUrl}
          badgeType="research"
          badgeLabel="Table Selection Engine"
          badgeValue="Rule-Of-Thumb Table Tier"
          summary="Evaluates Live Cash Game Poker Tables Across Recreational Density, Stack Depth, Straddles, And Rake Drag."
          slug="table-selection-calculator"
        />

        <AiPromptLauncher
          title="Live Poker Table Selection Calculator"
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}.md`}
        />
      </main>
    </div>
  );
}

export async function getServerSideProps({ req, res, query }) {
  const accept = String(req?.headers?.accept || '');
  if (
    query?.format === 'md' ||
    query?.format === 'markdown' ||
    accept.includes('text/markdown') ||
    req?.url?.includes('format=md')
  ) {
    const { renderHubToolMarkdown } = await import('../api/hub-tool-markdown');
    const md = renderHubToolMarkdown('/tools/table-selection-calculator', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: { venueStats: await getVenueStatsProps() } };
}

// The venueStats prop is the room-count read every component on this page states.
export default withPageVenueStats(TableSelectionCalculatorPage);
