/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  FINAL TABLE DEAL & ICM CHOP CALCULATOR (/tools/chop-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive Final Table Deal Calculator comparing Exact Malmuth-Harville ICM
 * Chop, Linear Chip Chop, and Hybrid Save-Amount Chop side by side with deep-link
 * scenario permalinks.
 *
 * House style: Title Case, zero em dashes, #SmarterCasinoRealism theme.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import { buildInternalBridgeHref } from '../../src/components/growth/GrowthContextualSeoBridge';
import r3 from '../../src/components/tools/ToolPagesR3.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderChopCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  CHOP_DEFAULTS,
  CHOP_METHOD_LINE,
  SAVE_DEAL_DEFINITION,
  chopBenchmarkRows,
  solveChop,
} from '../../src/lib/poker/tools/chop-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const DEFAULT_STACKS = [...CHOP_DEFAULTS.stacks];
const DEFAULT_PAYOUTS = [...CHOP_DEFAULTS.payouts];

// Every figure in the reference table is computed by the shared chop module
// for the scenario named in its first column. Nothing here is typed in.
const CHOP_BENCHMARK_TABLE = chopBenchmarkRows();

const CHOP_CALCULATOR_FAQS = [
  {
    question: 'What Is The Difference Between An ICM Chop And A Chip Chop?',
    answer:
      'An Independent Chip Model (ICM) Chop Uses Recursive Malmuth-Harville Probability To Value Each Stack Based On The Exact Likelihood Of Finishing 1st, 2nd, 3rd, Or Lower. A Linear Chip Chop Simply Awards Every Player The Minimum Remaining Payout Plus A Share Of The Surplus Proportional To Their Chip Count, Which Heavily Overpays The Big Stack.',
  },
  {
    question: 'How Does A Save-Amount Final Table Deal Work?',
    answer:
      'In A Save-Amount Deal, Players Agree To Set Aside A Fixed Dollar Amount (Typically 10% Of The Remaining Prize Pool) Plus The Championship Trophy For The Eventual Winner, And Distribute The Remaining 90% Immediately Using Either ICM Or Chip Chop Math.',
  },
  {
    question: 'Why Do Short Stacks Prefer ICM While Chip Leaders Ask For Chip Chop?',
    answer:
      'Because A Tournament Chip Leader Cannot Win More Than First Place Even If They Hold 75% Of The Chips In Play, Tournament Chips Have Diminishing Marginal Dollar Value. ICM Captures This Diminishing Return, Whereas Chip Chop Pretends Every Chip Has Equal Linear Cash Value.',
  },
];

export default function ChopCalculatorPage({
  initialPlayerCount = 4,
  initialStacks = DEFAULT_STACKS.slice(0, 6),
  initialPayouts = DEFAULT_PAYOUTS.slice(0, 6),
  initialSaveAmount = 1500,
}) {
  const router = useRouter();
  const [playerCount, setPlayerCount] = useState(initialPlayerCount);
  const [stacks, setStacks] = useState(initialStacks);
  const [payouts, setPayouts] = useState(initialPayouts);
  const [saveAmount, setSaveAmount] = useState(initialSaveAmount);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const captureMountedRef = useRef(Date.now() - 2500);
  const [organizerEmail, setOrganizerEmail] = useState('');
  const [organizerVertical, setOrganizerVertical] = useState('poker_clubs');
  const [captureBusy, setCaptureBusy] = useState(false);
  const [captureFeedback, setCaptureFeedback] = useState(null);
  const [capturedTableCode, setCapturedTableCode] = useState('');

  useSolvedSpotUrlSync(
    {
      n: playerCount,
      stacks: stacks.slice(0, playerCount).join(','),
      payouts: payouts.slice(0, playerCount).join(','),
      save: saveAmount,
    },
    {}
  );

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    if (q.stacks) {
      const parsedStacks = String(q.stacks)
        .split(',')
        .map((v) => Math.max(1, Number(v) || 0))
        .filter((v) => v > 0);
      if (parsedStacks.length >= 2 && parsedStacks.length <= 6) {
        setPlayerCount(parsedStacks.length);
        const nextStacks = [...DEFAULT_STACKS];
        parsedStacks.forEach((val, idx) => {
          nextStacks[idx] = val;
        });
        setStacks(nextStacks);
      }
    }
    if (q.payouts) {
      const parsedPayouts = String(q.payouts)
        .split(',')
        .map((v) => Math.max(0, Number(v) || 0));
      if (parsedPayouts.length >= 2) {
        const nextPayouts = [...DEFAULT_PAYOUTS];
        parsedPayouts.slice(0, 6).forEach((val, idx) => {
          nextPayouts[idx] = val;
        });
        setPayouts(nextPayouts);
      }
    }
    if (q.save !== undefined) {
      setSaveAmount(Math.max(0, Math.min(50000, Number(q.save) || 0)));
    }
  }, [router.isReady, router.query]);

  const dealMetrics = useMemo(() => {
    const safeCount = Math.max(2, Math.min(6, Math.round(Number(playerCount) || 4)));
    const activeStacks = stacks.slice(0, safeCount).map((s) => Math.max(1, Number(s) || 0));
    const activePayouts = payouts.slice(0, safeCount).map((p) => Math.max(0, Number(p) || 0));

    // ICM chop, chip chop and the save deal all come from the one shared
    // module, the same one the Markdown twin, the share card, the MCP tool
    // and the stream command use.
    const deal = solveChop({
      stacks: activeStacks,
      payouts: activePayouts,
      save: Math.max(0, Math.min(50000, Number(saveAmount) || 0)),
    });

    const rows = deal.players.map((pl) => ({
      seat: pl.seat,
      stack: pl.stack,
      chipPct: pl.chipSharePct.toFixed(1),
      scheduledPrize: pl.scheduledPrize,
      icmChop: Math.round(pl.icmChop),
      chipChop: Math.round(pl.chipChop),
      saveChop: Math.round(pl.saveChop),
      deltaIcmVsChip: Math.round(pl.icmMinusChipChop),
    }));

    return {
      safeCount,
      activeStacks,
      activePayouts,
      totalChips: deal.totalChips,
      totalPrizePool: deal.totalPrizePool,
      minPayout: deal.minPayout,
      safeSave: deal.saveAmount,
      poolAfterSave: deal.poolAfterSave,
      rows,
    };
  }, [playerCount, stacks, payouts, saveAmount]);

  const handleStackChange = (idx, value) => {
    const next = [...stacks];
    next[idx] = value;
    setStacks(next);
  };

  const handlePayoutChange = (idx, value) => {
    const next = [...payouts];
    next[idx] = value;
    setPayouts(next);
  };

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const sParam = dealMetrics.activeStacks.join(',');
    const pParam = dealMetrics.activePayouts.join(',');
    const shareUrl = `${window.location.origin}/tools/chop-calculator?stacks=${sParam}&payouts=${pParam}&save=${dealMetrics.safeSave}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleCopyDealSummary = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const lines = [
      `Smarter.Poker Final Table Deal Summary (${dealMetrics.safeCount}-Handed | Pool: $${dealMetrics.totalPrizePool.toLocaleString('en-US')} | Save: $${dealMetrics.safeSave.toLocaleString('en-US')})`,
      ...dealMetrics.rows.map(
        (r) =>
          `Seat ${r.seat} (${r.stack.toLocaleString('en-US')} Chips / ${r.chipPct}%): ICM $${r.icmChop.toLocaleString('en-US')} | Chip Chop $${r.chipChop.toLocaleString('en-US')} | Save Deal $${r.saveChop.toLocaleString('en-US')}`
      ),
    ];
    navigator.clipboard.writeText(lines.join('\n'));
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2500);
  };

  const canonicalPath = '/tools/chop-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Final Table Deal & ICM Chop Calculator';
  const pageDesc =
    'Compare Exact Malmuth-Harville ICM Chop, Chip Chop, And Save-Amount Final Table Deal Payouts Side By Side With Shareable Scenario Permalinks.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Final Table Deal & ICM Chop Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Final Table ICM & Chip Chop Deal Calculator',
      featureList: [
        'Exact Recursive Malmuth-Harville Final Table ICM Equity Solver',
        'Side-By-Side ICM Chop, Linear Chip Chop, And Winner Save-Amount Comparison',
        'Shareable Final Table Deal Scenario Permalinks For Floor Verification',
        '1-Click 4K Lobby TV Final Table Clock & Live Club JAQK Tournament Room Handoff',
      ],
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Final Table Chop Calculator', canonicalPath],
      ],
      faqs: CHOP_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate A Fair Poker Final Table Chop',
        description: pageDesc,
        steps: [
          {
            name: 'Select Remaining Final Table Players And Enter Chip Stacks',
            text: 'Choose Between 2 And 6 Remaining Players And Input Exact Chip Counts For Every Seat.',
          },
          {
            name: 'Input Remaining Prize Pool Payouts And Optional Winner Save',
            text: 'Enter Scheduled Payouts For 1st Through Nth Place And Any Mandatory Cash Save Reserved For First Place.',
          },
          {
            name: 'Compare ICM Chop, Chip Chop, And Save-Amount Payouts',
            text: 'Review Exact Dollar Differences Between ICM And Linear Chip Chop And Copy The Shareable Deal Permalink.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const handleOrganizerCaptureSubmit = async (e) => {
    e.preventDefault();
    if (captureBusy) return;
    const cleanEmail = organizerEmail.trim();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      setCaptureFeedback({ type: 'error', text: 'Enter A Valid Organizer Email To Receive This Chop Sheet.' });
      return;
    }
    setCaptureBusy(true);
    setCaptureFeedback(null);
    const roleByVertical = {
      poker_clubs: 'club_manager',
      home_games: 'host',
      charities: 'charity_organizer',
      bar_leagues: 'bar_league_host',
    };
    const resolvedRoleType = roleByVertical[organizerVertical] || 'host';
    const payoutSchedule = dealMetrics.rows.map((r) => ({
      place: r.seat,
      seat: r.seat,
      stack: r.stack,
      pct: Math.round(Number(r.chipPct) || 0),
      amount: dealMetrics.safeSave > 0 ? r.saveChop : r.icmChop,
      icmChop: r.icmChop,
      chipChop: r.chipChop,
      saveChop: r.saveChop,
    }));
    const summaryLines = [
      `${dealMetrics.safeCount}-Handed Final Table Deal | Remaining Pool: $${dealMetrics.totalPrizePool.toLocaleString('en-US')} | Winner Save: $${dealMetrics.safeSave.toLocaleString('en-US')}`,
      ...dealMetrics.rows.map(
        (r) =>
          `Seat #${r.seat} (${r.stack.toLocaleString('en-US')} Chips / ${r.chipPct}%): ICM $${r.icmChop.toLocaleString('en-US')} | Chip Chop $${r.chipChop.toLocaleString('en-US')} | Save Deal $${r.saveChop.toLocaleString('en-US')}`
      ),
    ];
    try {
      const res = await fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          vertical: organizerVertical,
          roleType: resolvedRoleType,
          expectedPlayers: dealMetrics.safeCount,
          elapsedMs: Math.max(1800, Date.now() - captureMountedRef.current),
          honeypot: '',
          landingPath: canonicalPath,
          toolConfig: {
            sourceTool: 'chop-calculator',
            playerCount: dealMetrics.safeCount,
            expectedPlayers: dealMetrics.safeCount,
            totalPrizePool: dealMetrics.totalPrizePool,
            saveAmount: dealMetrics.safeSave,
            stacks: dealMetrics.activeStacks,
            payouts: dealMetrics.activePayouts,
            payoutSchedule,
            summaryLines,
          },
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json?.ok) {
        setCaptureFeedback({
          type: 'error',
          text: json?.error || 'Unable To Email Final Table Chop Sheet Right Now. Please Try Again.',
        });
        return;
      }
      if (json.tableCode) setCapturedTableCode(String(json.tableCode));
      setCaptureFeedback({
        type: 'ok',
        text: json.tableCode
          ? `Final Table Chop Saved To Table ${json.tableCode}. Check Your Inbox Or Launch On 4K Lobby TV Below.`
          : 'Final Table Chop Sheet Sent To Your Inbox.',
      });
    } catch {
      setCaptureFeedback({
        type: 'error',
        text: 'Network Error Saving Final Table Chop Sheet. Please Try Again.',
      });
    } finally {
      setCaptureBusy(false);
    }
  };

  const isEmbed = isEmbedQuery(router.query?.embed);

  const chopHomeGameHandoffHref = useMemo(() => {
    const estimatedBuyIn = Math.max(10, Math.round(dealMetrics.totalPrizePool / Math.max(2, dealMetrics.safeCount)));
    const handoffTitle = `${dealMetrics.safeCount}-Handed Final Table Chop Night`;
    return `/start/home-game?players=${encodeURIComponent(String(dealMetrics.safeCount))}&buyIn=${encodeURIComponent(String(estimatedBuyIn))}&title=${encodeURIComponent(handoffTitle)}`;
  }, [dealMetrics.safeCount, dealMetrics.totalPrizePool]);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> An <strong>Independent Chip Model (ICM) Chop</strong> Recursively Computes Each Seat Exact Probability Of Finishing In Every Remaining Payout Spot Using The Malmuth-Harville Theorem, Whereas A <strong>Linear Chip Chop</strong> Awards Everyone Last-Place Money And Splits The Surplus Strictly By Chip Percentage. Adding A <strong>10% Winner Save Amount</strong> Locks Up Immediate Equity While Preserving Championship Competition.
    </p>
  );

  return (
    <>
      <SEOHead
        title="Final Table Deal & ICM Chop Calculator"
        description="Compare Exact Malmuth-Harville ICM Chop, Chip Chop, And Save-Amount Final Table Deal Payouts Side By Side With Shareable Scenario Permalinks."
        canonical="/tools/chop-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="chop-calculator"
        crumb="Final Table Chop Calculator"
        heading="Final Table Deal & ICM Chop Calculator"
        helpAnswer={directAnswer}
        faqs={CHOP_CALCULATOR_FAQS}
        embed={isEmbed}
        intro={isEmbed ? null : directAnswer}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Final Table Deal And ICM Chop Calculator"
            toolPath={canonicalPath}
            summaryText={`${dealMetrics.safeCount}-Handed Final Table (Prize Pool $${dealMetrics.totalPrizePool.toLocaleString('en-US')}, Save $${dealMetrics.safeSave.toLocaleString('en-US')}): Leader ICM = $${dealMetrics.rows[0]?.icmChop.toLocaleString('en-US')} Vs Chip Chop = $${dealMetrics.rows[0]?.chipChop.toLocaleString('en-US')}`}
            presets={[
              { id: 'ft_4h_leader', label: '4-Handed Dominant Leader (450K / 320K / 210K / 120K)', count: 4, stacks: [450000, 320000, 210000, 120000, 80000, 50000], payouts: [15000, 10000, 7000, 5000, 3500, 2500], save: 1500 },
              { id: 'ft_3h_even', label: '3-Handed Balanced Podium ($30K / $20K / $14K)', count: 3, stacks: [400000, 360000, 320000, 120000, 80000, 50000], payouts: [30000, 20000, 14000, 5000, 3500, 2500], save: 3000 },
              { id: 'ft_2h_hu', label: 'Heads-Up 2:1 Chip Lead ($25K Vs $15K)', count: 2, stacks: [800000, 400000, 210000, 120000, 80000, 50000], payouts: [25000, 15000, 7000, 5000, 3500, 2500], save: 2000 },
            ]}
            onSelectPreset={(p) => {
              setPlayerCount(p.count);
              setStacks(p.stacks);
              setPayouts(p.payouts);
              setSaveAmount(p.save);
            }}
          />
        )}

        {/* Interactive Final Table Deal Panel */}
        <section className="sd-panel sd-tool-panel" aria-label="Interactive Final Table Chop Calculator">
          <h2 className="sd-section-title">
            Interactive Final Table ICM Vs. Chip Chop Solver
          </h2>
          <div className="sd-tool-actions">
            <button
              type="button"
              className="sd-button sd-primary"
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
            <button
              type="button"
              className="sd-button"
              onClick={handleCopyDealSummary}
            >
              {copiedSummary ? 'Copied Deal Summary!' : 'Copy Final Table Deal Summary'}
            </button>
          </div>

          {/* Top Controls: Remaining Players & Optional Save Amount */}
          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Remaining Final Table Players (2 To 6)</span>
              <select
                className="sd-select"
                value={playerCount}
                onChange={(e) => setPlayerCount(Number(e.target.value))}
              >
                <option value={2}>2 Players (Heads-Up Deal)</option>
                <option value={3}>3 Players (3-Handed Podium)</option>
                <option value={4}>4 Players (4-Handed Final Table)</option>
                <option value={5}>5 Players (5-Handed Final Table)</option>
                <option value={6}>6 Players (6-Max Final Table)</option>
              </select>
            </label>

            <label className="sd-field">
              <span className="sd-field-label">Optional Save Amount For Winner ($0 To $50,000)</span>
              <input
                className="sd-input"
                type="number"
                inputMode="decimal"
                min="0"
                max="50000"
                step="100"
                value={saveAmount}
                onChange={(e) => setSaveAmount(e.target.value)}
              />
            </label>
          </div>

          {/* Seat Stacks & Scheduled Payouts Grid */}
          <div className={r3.seatInputs}>
            {Array.from({ length: dealMetrics.safeCount }).map((_, idx) => (
              <div key={`seat-input-${idx + 1}`} className={r3.card + ' ' + r3.pair}>
                <label className="sd-field">
                  <span className="sd-field-label">Seat #{idx + 1} Chip Stack</span>
                  <input
                    className="sd-input"
                    type="number"
                    inputMode="numeric"
                    min="1"
                    step="5000"
                    value={stacks[idx]}
                    onChange={(e) => handleStackChange(idx, e.target.value)}
                  />
                </label>

                <label className="sd-field">
                  <span className="sd-field-label">Place #{idx + 1} Payout ($)</span>
                  <input
                    className="sd-input"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="250"
                    value={payouts[idx]}
                    onChange={(e) => handlePayoutChange(idx, e.target.value)}
                  />
                </label>
              </div>
            ))}
          </div>

          {/* KPI Summary Row */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Remaining Prize Pool</span>
              <span className="sd-metric-value sd-emphasis">${dealMetrics.totalPrizePool.toLocaleString('en-US')}</span>
              <span className="sd-metric-note">Guaranteed Floor: ${dealMetrics.minPayout.toLocaleString('en-US')}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Trophy Save Set Aside</span>
              <span className="sd-metric-value">${dealMetrics.safeSave.toLocaleString('en-US')}</span>
              <span className="sd-metric-note">Chopped Immediately: ${dealMetrics.poolAfterSave.toLocaleString('en-US')}</span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Total Chips In Play</span>
              <span className="sd-metric-value">{dealMetrics.totalChips.toLocaleString('en-US')}</span>
              <span className="sd-metric-note">Average Stack: {Math.round(dealMetrics.totalChips / dealMetrics.safeCount).toLocaleString('en-US')}</span>
            </div>
          </div>

          {/* Side-By-Side Comparison Table */}
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Side-By-Side Final Table Deal Comparison: Exact Malmuth-Harville ICM Vs. Linear Chip Chop Vs. Save-Amount Hybrid
              </caption>
              <thead>
                <tr>
                  <th scope="col">Seat</th>
                  <th scope="col">Chip Stack (%)</th>
                  <th scope="col">Original Payout</th>
                  <th scope="col">Exact ICM Chop ($)</th>
                  <th scope="col">Linear Chip Chop ($)</th>
                  <th scope="col">Save Deal, ICM ($)</th>
                  <th scope="col">ICM Vs Chip Chop Delta</th>
                </tr>
              </thead>
              <tbody>
                {dealMetrics.rows.map((row) => (
                  <tr key={row.seat}>
                    <td className="sd-cell-head" data-label="Seat">
                      Seat #{row.seat}
                    </td>
                    <td data-label="Chip Stack (%)">
                      {row.stack.toLocaleString('en-US')} ({row.chipPct}%)
                    </td>
                    <td data-label="Original Payout">
                      ${row.scheduledPrize.toLocaleString('en-US')}
                    </td>
                    <td className="sd-cell-emphasis" data-label="Exact ICM Chop ($)">
                      ${row.icmChop.toLocaleString('en-US')}
                    </td>
                    <td className="sd-cell-value" data-label="Linear Chip Chop ($)">
                      ${row.chipChop.toLocaleString('en-US')}
                    </td>
                    <td className="sd-cell-emphasis" data-label="Save Deal, ICM ($)">
                      ${row.saveChop.toLocaleString('en-US')}
                    </td>
                    <td className={row.deltaIcmVsChip >= 0 ? r3.gain : r3.loss} data-label="ICM Vs Chip Chop Delta">
                      {row.deltaIcmVsChip >= 0 ? '+' : '-'}${Math.abs(row.deltaIcmVsChip).toLocaleString('en-US')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p data-chop-method-line="true" className="sd-tool-note">
            {CHOP_METHOD_LINE} Save Deal: {SAVE_DEAL_DEFINITION}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="chop-calculator"
              toolName="Final Table ICM Deal & Chop Calculator"
              eyebrow="Free Deal Cloud Sync"
              title="Save This Final-Table Chop & ICM Deal Free"
              description="Keep ICM Payout Splits, Chip-Chop Comparisons & Save-For-First Deal Numbers Synced Free."
              ctaLabel="Save Chop Deal Free"
              summaryText={`${dealMetrics.safeCount}-Handed Final Table (Prize Pool ${dealMetrics.totalPrizePool.toLocaleString('en-US')}, Save ${dealMetrics.safeSave.toLocaleString('en-US')}): Leader ICM = ${dealMetrics.rows[0]?.icmChop.toLocaleString('en-US')} Vs Chip Chop = ${dealMetrics.rows[0]?.chipChop.toLocaleString('en-US')}`}
              redirectPath={canonicalPath}
            />

            <section
              className="sd-panel sd-tool-panel"
              aria-label="Organizer Final Table Chop Conversion Bar"
              data-testid="organizer-tool-conversion-bar"
            >
              <h2 className="sd-section-title">
                Email Me This Structure, Launch On 4K Lobby TV, Or Test Live 24/7 Club JAQK
              </h2>
              <p className="sd-tool-readout">
                Email This {dealMetrics.safeCount}-Handed (${dealMetrics.totalPrizePool.toLocaleString('en-US')} Pool) ICM &amp; Save-Deal Sheet For Floor Sign-Off Or Project Live Final-Table Clocks On Any Smart TV.
              </p>

              <form onSubmit={handleOrganizerCaptureSubmit}>
                <div className="sd-tool-fields">
                  <label className="sd-field">
                    <span className="sd-field-label">Organizer Email Address</span>
                    <input
                      className="sd-input"
                      type="email"
                      required
                      value={organizerEmail}
                      onChange={(e) => setOrganizerEmail(e.target.value)}
                      placeholder="td@yourpokerroom.com"
                    />
                  </label>
                  <label className="sd-field">
                    <span className="sd-field-label">Organizer Format</span>
                    <select
                      className="sd-select"
                      value={organizerVertical}
                      onChange={(e) => setOrganizerVertical(e.target.value)}
                    >
                      <option value="poker_clubs">Poker Room / Card Club</option>
                      <option value="home_games">Home Poker Game</option>
                      <option value="charities">Nonprofit Charity Gala</option>
                      <option value="bar_leagues">Bar / Pub Poker League</option>
                    </select>
                  </label>
                </div>
                <div className="sd-tool-actions">
                  <button
                    type="submit"
                    className="sd-button sd-primary"
                    disabled={captureBusy}
                  >
                    {captureBusy ? 'Sending Deal Sheet...' : 'Email Me This Structure'}
                  </button>
                </div>
              </form>

              {captureFeedback ? (
                <p role="status" className="sd-tool-note">
                  {captureFeedback.text}
                </p>
              ) : null}

              <div className="sd-tool-links">
                <Link
                  href={
                    capturedTableCode
                      ? `/tv/${encodeURIComponent(capturedTableCode)}`
                      : chopHomeGameHandoffHref
                  }
                  className="sd-button sd-primary"
                >
                  Launch On 4K Lobby TV
                </Link>
                <a
                  href="https://commander.smarter.poker/commander/tournaments?demo=jaqk&fast=1&role=td"
                  className="sd-button"
                >
                  Test Full 24/7 Live Club JAQK Room
                </a>
                <Link href="/start/home-game" className="sd-button">
                  Free Home Game TV Clock Kit
                </Link>
                <Link href="/start/charity-poker" className="sd-button">
                  Charity Poker Gala Kit
                </Link>
              </div>
            </section>
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-chop-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Final Table Deal Negotiation Benchmarks: ICM Vs. Chip Chop
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack sd-stack-text">
              <caption>
                How Stack Distribution Affects Malmuth-Harville ICM Equity Compared To Linear Chip Chop, Computed By This Calculator For Each Scenario
              </caption>
              <thead>
                <tr>
                  <th scope="col">Final Table Configuration</th>
                  <th scope="col">Exact ICM Allocation</th>
                  <th scope="col">Linear Chip Chop Allocation</th>
                  <th scope="col">Difference</th>
                  <th scope="col">What It Shows</th>
                </tr>
              </thead>
              <tbody>
                {CHOP_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.scenario}>
                    <td className="sd-cell-head" data-label="Final Table Configuration">{row.scenario}</td>
                    <td className="sd-cell-emphasis" data-label="Exact ICM Allocation">{row.icmShare}</td>
                    <td className="sd-cell-value" data-label="Linear Chip Chop Allocation">{row.chipChopShare}</td>
                    <td data-label="Difference">{row.winnerBias}</td>
                    <td data-label="What It Shows">{row.negotiationNote}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Tournament ICM &amp; Payout Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/icm-calculator" className="sd-button sd-primary">
              Full Tournament ICM &amp; Bubble Factor Solver
            </Link>
            <Link href="/tools/payout-calculator" className="sd-button">
              TDA Tournament Payout Calculator
            </Link>
            <Link href="/tools/staking-calculator" className="sd-button">
              Staking &amp; Markup Split Calculator
            </Link>
            <Link href="/tools/poker-tax-calculator" className="sd-button">
              US Poker Tax &amp; Form W-2G Calculator
            </Link>
            <Link href="/tools" className="sd-button">
              Explore All 52 Free Poker Calculators
            </Link>
          </div>
        </section>

        {!isEmbed && (
          <>
            <SmarterConversionCta
              compact
              eyebrow="Free Smarter.Poker Account"
              title="Save Final Table ICM Chops & Track MTT Scores Free"
              description="Log Tournament Cashes In Bankroll Manager, Save Deal Splits, And Try 107 GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/chop-calculator&src=chop-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/chop-calculator"
            />

            <section
              className="sd-panel sd-tool-related"
              aria-label="Home Game And Bar League Live TD Kit"
              data-vertical="home_games"
            >
              <div className="sd-card">
                <h2 className="sd-section-title">
                  Run Your Next {dealMetrics.safeCount}-Handed Final Table With A Live Smart-TV Blind Clock &amp; QR Table-Tent
                </h2>
                <p className="sd-tool-readout">
                  Project Synchronized Blinds, Antes, And Final-Table Payouts On Any Smart TV And Track Recurring League Points Automatically At Zero Cost.
                </p>
                <div className="sd-tool-links">
                  <Link
                    href={chopHomeGameHandoffHref}
                    className="sd-button sd-primary"
                  >
                    Launch This Setup On A Live TV Clock &amp; Printable QR Tents
                  </Link>
                  <Link
                    href={buildInternalBridgeHref('/start/charity-poker', 'chop-calculator')}
                    className="sd-button"
                  >
                    Plan Charity Poker Fundraiser
                  </Link>
                  <Link
                    href={buildInternalBridgeHref('/start/bar-league', 'chop-calculator')}
                    className="sd-button"
                  >
                    Launch Bar &amp; Pub Poker League Suite
                  </Link>
                </div>
              </div>
            </section>

            <FaqSection faqs={CHOP_CALCULATOR_FAQS} />

            <CitationBacklinkBox
              title="Final Table Deal & ICM Chop Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Final Table ICM Deal Engine"
              badgeValue="ICM Vs. Chip Chop & Save Solver"
              summary="Interactive Final Table Deal Calculator Comparing Exact Malmuth-Harville ICM Chop, Linear Chip Chop, And Hybrid Save-Amount Payouts."
              slug="chop-calculator"
            />

            <AiPromptLauncher
              title="Final Table Deal & ICM Chop Calculator"
              canonicalUrl={canonicalUrl}
              markdownUrl={`${canonicalUrl}.md`}
            />
          </>
        )}
      </ToolPageShell>
    </>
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
    const renderToolDocumentationMarkdown = () =>
      renderChopCalculatorMarkdown({
        stacks: query?.stacks,
        payouts: query?.payouts,
        save: query?.save,
      });
    const md = renderToolDocumentationMarkdown('chop-calculator');
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('X-Robots-Tag', 'noindex, follow');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
