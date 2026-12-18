/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  LIVE CASH GAME SESSION, STOP-LOSS & ANNUAL HOURLY PLANNER (/tools/session-planner)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Computes Gross & Net Hourly Win Rate ($/hr including Casino Comps minus Tips &
 * Expenses), Projected Monthly & Annual Net Income, Recommended Stop-Loss Limit,
 * Hydration/Break Milestones, and Required Bankroll (20-35 Buy-Ins).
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
import ToolPageShell from '../../src/components/tools/ToolPageShell';
import ink from '../../src/components/tools/toolResultInk.module.css';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';
import { useSolvedSpotUrlSync } from '../../src/lib/seo/solvedSpotEngine';
import { renderSessionPlannerMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  SESSION_STAKES,
  SESSION_DEFAULTS,
  SESSION_STOP_LOSS_RULE,
  SESSION_BANKROLL_RULE,
  SESSION_METHOD_LINE,
  sessionNum,
  sessionPlan,
  sessionBenchmarkRows,
} from '../../src/lib/poker/tools/session-planner.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

const STAKES = SESSION_STAKES;

const usd = (n, digits = 0) =>
  Number(n).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });

// Generated from the planner module at each stake's benchmark win rate (an
// input convention) with every other input at its default. Nothing is typed in.
const SESSION_BENCHMARK_TABLE = sessionBenchmarkRows().map(({ label, benchmarkWrBbHr, plan }) => ({
  stake: `${label} ($${usd(plan.buyInDollars)} Buy-In)`,
  targetWinrate: `${benchmarkWrBbHr.toFixed(1)} BB/Hr ($${usd(plan.grossHourly, 2)}/Hr Gross)`,
  stopLoss: `${plan.stopLossBuyIns.toFixed(1)} Buy-Ins ($${usd(plan.stopLossDollars)})`,
  bankrollRange: `$${usd(plan.minBankroll)} To $${usd(plan.proBankroll)} (${SESSION_BANKROLL_RULE.minBuyIns}-${SESSION_BANKROLL_RULE.proBuyIns} Buy-Ins)`,
  annualNet: `$${usd(Math.round(plan.annualNet))} / Year ($${usd(plan.netHourly, 2)}/Hr Net)`,
}));
const BENCHMARK_ANNUAL_HOURS = SESSION_DEFAULTS.hrs * SESSION_DEFAULTS.sess * SESSION_DEFAULTS.weeks;

const SESSION_PLANNER_FAQS = [
  {
    question: 'What Is The Optimal Stop-Loss Limit For A Live Cash Game Session?',
    answer:
      'Most Professional Live Cash Grinders Set A Hard Session Stop-Loss Of 2.5 To 3.0 Full Buy-Ins (250 To 300 Big Blinds). Once You Lose Three Buy-Ins In A Single Sitting, Table Image Deteriorates And Fatigue Or Tilt Degrades Your A-Game Winrate.',
  },
  {
    question: 'How Do Casino Comps And Dealer Tips Affect Net Live Hourly Winrates?',
    answer:
      'Casino Player Card Comps ($1.50 To $3.00 Per Hour) Offset Food And Lodging Costs, While Dealer Tips ($1 To $2 Per Won Pot), Parking, And Meals Subtract $3 To $6 Per Hour From Your Gross Table Winrate. Tracking Net Hourly Winrate Prevents Overestimating Annual Income.',
  },
  {
    question: 'How Many Buy-Ins Do You Need For Live Cash Game Bankroll Management?',
    answer:
      'A Common Rule Of Thumb For A Winning Live Player Is 20 Buy-Ins For Aggressive Shot-Taking And 35 Buy-Ins For Full-Time Play. That Range Is A Convention, Not A Computed Risk Of Ruin: The Bankroll And Risk Of Ruin Calculator Works The Exact Figure From Your Own Win Rate And Standard Deviation.',
  },
];

export default function SessionPlannerPage({
  initialStake = SESSION_DEFAULTS.stake,
  initialBuyInBb = SESSION_DEFAULTS.buyInBb,
  initialWinRateBbHr = SESSION_DEFAULTS.wrBbHr,
  initialHoursPerSession = SESSION_DEFAULTS.hrs,
  initialSessionsPerWeek = SESSION_DEFAULTS.sess,
  initialWeeksPerYear = SESSION_DEFAULTS.weeks,
  initialCompRate = SESSION_DEFAULTS.comp,
  initialExpensesPerSession = SESSION_DEFAULTS.exp,
}) {
  const router = useRouter();
  const [stake, setStake] = useState(initialStake);
  const [buyInBb, setBuyInBb] = useState(initialBuyInBb);
  const [winRateBbHr, setWinRateBbHr] = useState(initialWinRateBbHr);
  const [hoursPerSession, setHoursPerSession] = useState(initialHoursPerSession);
  const [sessionsPerWeek, setSessionsPerWeek] = useState(initialSessionsPerWeek);
  const [weeksPerYear, setWeeksPerYear] = useState(initialWeeksPerYear);
  const [compRate, setCompRate] = useState(initialCompRate);
  const [expensesPerSession, setExpensesPerSession] = useState(initialExpensesPerSession);
  const [copiedLink, setCopiedLink] = useState(false);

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
    if (q.stake && STAKES.some((s) => s.id === q.stake)) setStake(String(q.stake));
    // sessionNum keeps a legitimate 0 (a comp rate or expense of 0 is a real input).
    if (q.buyin !== undefined) setBuyInBb(sessionNum(q.buyin, SESSION_DEFAULTS.buyInBb, 40, 300));
    if (q.wr !== undefined) setWinRateBbHr(sessionNum(q.wr, SESSION_DEFAULTS.wrBbHr, -50, 100));
    if (q.hrs !== undefined) setHoursPerSession(sessionNum(q.hrs, SESSION_DEFAULTS.hrs, 1, 24));
    if (q.sess !== undefined) setSessionsPerWeek(sessionNum(q.sess, SESSION_DEFAULTS.sess, 1, 7));
    if (q.weeks !== undefined) setWeeksPerYear(sessionNum(q.weeks, SESSION_DEFAULTS.weeks, 1, 52));
    if (q.comp !== undefined) setCompRate(sessionNum(q.comp, SESSION_DEFAULTS.comp, 0, 1000));
    if (q.exp !== undefined) setExpensesPerSession(sessionNum(q.exp, SESSION_DEFAULTS.exp, 0, 100000));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    stake,
    buyin: buyInBb,
    wr: winRateBbHr,
    hrs: hoursPerSession,
    sess: sessionsPerWeek,
    weeks: weeksPerYear,
    comp: compRate,
    exp: expensesPerSession,
  });

  const metrics = useMemo(() => {
    const stakeObj = STAKES.find((s) => s.id === stake) || STAKES[2];
    // All arithmetic lives in src/lib/poker/tools/session-planner.mjs.
    const plan = sessionPlan({
      stake: stakeObj.id,
      bb: stakeObj.bb,
      buyInBb,
      wrBbHr: winRateBbHr,
      hrs: hoursPerSession,
      sess: sessionsPerWeek,
      weeks: weeksPerYear,
      comp: compRate,
      exp: expensesPerSession,
    });

    return {
      stakeObj,
      bbDollars: plan.bb,
      safeBuyInBb: plan.buyInBb,
      buyInDollars: plan.buyInDollars,
      safeWrBbHr: plan.wrBbHr,
      grossHourly: plan.grossHourly.toFixed(2),
      netHourly: plan.netHourly.toFixed(2),
      safeHrs: plan.hrs,
      safeSess: plan.sess,
      safeWeeks: plan.weeks,
      safeComp: plan.comp.toFixed(2),
      safeExp: plan.exp,
      expensePerHour: plan.expensePerHour.toFixed(2),
      monthlyHours: Math.round(plan.monthlyHours),
      annualHours: plan.annualHours,
      monthlyNet: Math.round(plan.monthlyNet),
      annualNet: Math.round(plan.annualNet),
      stopLossBuyIns: plan.stopLossBuyIns,
      stopLossDollars: Math.round(plan.stopLossDollars),
      minBankroll: plan.minBankroll,
      proBankroll: plan.proBankroll,
      breakCount: plan.breakCount,
    };
  }, [stake, buyInBb, winRateBbHr, hoursPerSession, sessionsPerWeek, weeksPerYear, compRate, expensesPerSession]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/session-planner?stake=${encodeURIComponent(stake)}&buyin=${metrics.safeBuyInBb}&wr=${metrics.safeWrBbHr}&hrs=${metrics.safeHrs}&sess=${metrics.safeSess}&weeks=${metrics.safeWeeks}&comp=${metrics.safeComp}&exp=${metrics.safeExp}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const canonicalPath = '/tools/session-planner';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageTitle = 'Live Cash Game Session, Stop-Loss & Annual Hourly Planner';
  const pageDesc =
    'Plan Your Live Cash Game Sessions With Gross And Net Hourly Winrates, Casino Comps, A-Game Stop-Loss Limits, Annual Income Projections, And Bankroll Requirements.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: pageTitle,
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Cash Game Session & Stop-Loss Planner',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Live Cash Session Planner', canonicalPath],
      ],
      faqs: SESSION_PLANNER_FAQS,
      howTo: {
        name: 'How To Plan A Live Cash Game Session And Annual Poker Schedule',
        description: pageDesc,
        steps: [
          {
            name: 'Select Your Live Cash Game Stake And Buy-In Depth',
            text: 'Choose Between $1/$2, $1/$3, $2/$5, $5/$10, Or $10/$25 And Enter Your Standard Buy-In In Big Blinds.',
          },
          {
            name: 'Input Target Hourly Winrate, Session Hours, And Comps/Expenses',
            text: 'Enter Expected BB/Hr Winrate, Weekly Session Schedule, Casino Comp Rate, And Per-Session Expenses.',
          },
          {
            name: 'Apply Net Hourly EV, Stop-Loss Limit, And Required Bankroll',
            text: 'Review Your Projected Monthly And Annual Net Income, Hard Stop-Loss Threshold, And 20-35 Buy-In Bankroll Range.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> True Live Cash Game Profitability Equals <strong>Gross Hourly Winrate + Casino Comps Minus Session Expenses And Tips</strong>. A Session Stop-Loss Of <strong>2.5 To 3.0 Buy-Ins</strong> And A Bankroll Of <strong>20 To 35 Full Buy-Ins</strong> Are Common Rules Of Thumb, Not Computed Guarantees.
    </p>
  );
  // Green and red only for a real gain or loss.
  const signInk = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n === 0) return '';
    return n < 0 ? ink.loss : ink.gain;
  };

  return (
    <>
      <SEOHead
        title="Live Cash Game Session And Hourly Planner"
        description="Plan Your Live Cash Game Sessions With Gross And Net Hourly Winrates, Casino Comps, A-Game Stop-Loss Limits, Annual Income Projections, And Bankroll Requirements."
        canonical="/tools/session-planner"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="session-planner"
        crumb="Live Cash Game Session Planner"
        heading="Live Cash Game Session, Stop-Loss & Annual Hourly Planner"
        helpAnswer={directAnswer}
        faqs={SESSION_PLANNER_FAQS}
        intro={isEmbed ? null : (
          <>
            {directAnswer}
            <div className="sd-tool-actions">
              <Link href="/search" className="sd-button">
                Press Cmd+K To Search All 400+ Tools &amp; Guides
              </Link>
            </div>
          </>
        )}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Live Cash Game Session And Hourly Planner"
            toolPath={canonicalPath}
            summaryText={`${metrics.stakeObj.label} (${metrics.safeBuyInBb}BB Buy-In, ${metrics.safeWrBbHr} BB/Hr): Net Hourly = $${metrics.netHourly}/Hr | Projected Annual Net = $${metrics.annualNet.toLocaleString('en-US')} | Stop-Loss = $${metrics.stopLossDollars}`}
            presets={[
              { id: 'wknd_1_3', label: 'Weekend $1/$3 Side Hustle (12 Hrs/Wk)', stake: '1/3', buyin: 100, wr: 9.5, hrs: 6, sess: 2 },
              { id: 'pro_2_5', label: 'Full-Time $2/$5 Grinder (32 Hrs/Wk)', stake: '2/5', buyin: 100, wr: 9, hrs: 8, sess: 4 },
              { id: 'deep_5_10', label: 'High-Action $5/$10 Pro (30 Hrs/Wk)', stake: '5/10', buyin: 150, wr: 7.5, hrs: 6, sess: 5 },
            ]}
            onSelectPreset={(p) => {
              setStake(p.stake);
              setBuyInBb(p.buyin);
              setWinRateBbHr(p.wr);
              setHoursPerSession(p.hrs);
              setSessionsPerWeek(p.sess);
            }}
          />
        )}

        <section
          aria-label="Interactive Live Cash Game Session Planner"
          className="sd-panel sd-tool-panel"
        >
          <div className="sd-tool-panel-head">
            <h2 className="sd-section-title">
              Interactive Session Net Hourly, Stop-Loss &amp; Bankroll Planner
            </h2>
            <button
              type="button"
              className="sd-button sd-primary"
              data-state={copiedLink ? 'done' : undefined}
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          <div className="sd-tool-fields">
            <label className="sd-field">
              <span className="sd-field-label">Live Cash Game Stake</span>
              <select
                className="sd-select"
                value={stake}
                onChange={(e) => setStake(e.target.value)}
              >
                {STAKES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>

            {[
              { label: 'Buy-In Depth (BBs)', val: buyInBb, set: setBuyInBb, step: 10 },
              { label: 'Expected Win Rate (BB/Hr)', val: winRateBbHr, set: setWinRateBbHr, step: 0.5 },
              { label: 'Hours Per Session', val: hoursPerSession, set: setHoursPerSession, step: 1 },
              { label: 'Sessions Per Week', val: sessionsPerWeek, set: setSessionsPerWeek, step: 1 },
              { label: 'Weeks Played Per Year', val: weeksPerYear, set: setWeeksPerYear, step: 1 },
              { label: 'Casino Comp Rate ($/Hr)', val: compRate, set: setCompRate, step: 0.5 },
              { label: 'Tips & Expenses / Session ($)', val: expensesPerSession, set: setExpensesPerSession, step: 2 },
            ].map((input) => (
              <label key={input.label} className="sd-field">
                <span className="sd-field-label">{input.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step={input.step}
                  value={input.val}
                  onChange={(e) => input.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Gross &amp; Net Hourly Win Rate</span>
              <span className={'sd-metric-value ' + signInk(metrics.netHourly)}>
                ${metrics.netHourly}<span className="sd-metric-unit">/Hr Net</span>
              </span>
              <span className="sd-metric-note">
                Gross ${metrics.grossHourly}/Hr + ${metrics.safeComp}/Hr Comps - ${metrics.expensePerHour}/Hr Expenses
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Projected Monthly &amp; Annual Net</span>
              <span className={'sd-metric-value ' + signInk(metrics.annualNet)}>
                ${metrics.annualNet.toLocaleString('en-US')}<span className="sd-metric-unit">/Yr</span>
              </span>
              <span className="sd-metric-note">
                ${metrics.monthlyNet.toLocaleString('en-US')}/Mo ({metrics.annualHours} Hrs/Yr)
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Stop-Loss Limit (Rule Of Thumb)</span>
              <span className={'sd-metric-value ' + ink.loss}>
                -${metrics.stopLossDollars.toLocaleString('en-US')}
              </span>
              <span className="sd-metric-note">
                {metrics.stopLossBuyIns} Buy-Ins (${metrics.buyInDollars} Buy-In)
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Bankroll Range (Rule Of Thumb, 20-35 Buy-Ins)</span>
              <span className="sd-metric-value sd-emphasis sd-metric-status">
                ${metrics.minBankroll.toLocaleString('en-US')} - ${metrics.proBankroll.toLocaleString('en-US')}
              </span>
              <span className="sd-metric-note">
                20 Buy-Ins For Shot-Taking, 35 For Full-Time Play
              </span>
            </div>
          </div>

          <div className="sd-metric">
            <span className="sd-calc-subpanel-title">
              Optimal Session Duration &amp; Hydration / Break Milestones
            </span>
            <p className="sd-tool-readout">
              For Your {metrics.safeHrs}-Hour Session Plan, Schedule <strong>{metrics.breakCount} Mandatory 10-Minute Table Walk &amp; Hydration Breaks</strong> (Every 120 Minutes On The Button Pass) And Quit Immediately If Your Stack Drops Below The <strong>-${metrics.stopLossDollars.toLocaleString('en-US')} A-Game Stop-Loss</strong>.
            </p>
          </div>
          <p className="sd-tool-note">
            {SESSION_METHOD_LINE} {SESSION_STOP_LOSS_RULE.text}. {SESSION_BANKROLL_RULE.text}.
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="session-planner"
              toolName="Live Cash Session & Stop-Loss Planner"
              eyebrow="Free Session Cloud Sync"
              title="Save This Cash Session & Stop-Loss Plan Free"
              description="Keep Stake Buy-In Caps, Stop-Loss Rules & Annual Hourly Winrate Projections Synced Free."
              ctaLabel="Save Session Plan Free"
              summaryText={`${metrics.stakeObj.label} (${metrics.safeBuyInBb}BB Buy-In, ${metrics.safeWrBbHr} BB/Hr): Net Hourly = ${metrics.netHourly}/Hr | Projected Annual Net = ${metrics.annualNet.toLocaleString('en-US')} | Stop-Loss = ${metrics.stopLossDollars}`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-session-planner"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Live Cash Game Stake, Stop-Loss &amp; Annual Income Benchmark Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                Benchmark Win Rates (Inputs), With Stop-Loss, Bankroll Range And Annual Net Computed By This Planner At {BENCHMARK_ANNUAL_HOURS.toLocaleString('en-US')} Hours/Year ({SESSION_DEFAULTS.hrs} Hrs × {SESSION_DEFAULTS.sess} Sessions × {SESSION_DEFAULTS.weeks} Weeks, ${SESSION_DEFAULTS.comp}/Hr Comps, ${SESSION_DEFAULTS.exp}/Session Expenses, {SESSION_DEFAULTS.buyInBb} BB Buy-In)
              </caption>
              <thead>
                <tr>
                  <th scope="col">Live Cash Stake</th>
                  <th scope="col">Benchmark Win Rate (Input)</th>
                  <th scope="col">Stop-Loss (Rule Of Thumb)</th>
                  <th scope="col">Bankroll Range (Rule Of Thumb)</th>
                  <th scope="col">Annual Net ({BENCHMARK_ANNUAL_HOURS.toLocaleString('en-US')} Hrs)</th>
                </tr>
              </thead>
              <tbody>
                {SESSION_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.stake}>
                    <td className="sd-cell-head" data-label="Live Cash Stake">{row.stake}</td>
                    <td className="sd-cell-value" data-label="Benchmark Win Rate (Input)">{row.targetWinrate}</td>
                    <td className="sd-cell-value" data-label="Stop-Loss (Rule Of Thumb)">{row.stopLoss}</td>
                    <td className="sd-cell-value" data-label="Bankroll Range (Rule Of Thumb)">{row.bankrollRange}</td>
                    <td className="sd-cell-emphasis" data-label={`Annual Net (${BENCHMARK_ANNUAL_HOURS.toLocaleString('en-US')} Hrs)`}>{row.annualNet}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Bankroll &amp; Live Cash Game Calculators
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/bankroll-calculator" className="sd-button sd-primary">
              Bankroll &amp; Risk Of Ruin Calculator
            </Link>
            <Link href="/tools/poker-winrate-calculator" className="sd-button">
              Winrate (BB/100 To $/Hr) Calculator
            </Link>
            <Link href="/tools/rake-calculator" className="sd-button">
              Live Cash Game Rake Calculator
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
              title="Save Your Session Plan & Track Live Stop-Losses Free"
              description="Log Every Cash Session In Bankroll Manager, Enforce Stop-Loss Discipline, And Unlock 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/session-planner&src=session-planner"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/session-planner"
            />

            <FaqSection faqs={SESSION_PLANNER_FAQS} />

            <CitationBacklinkBox
              title="Live Cash Game Session And Hourly Planner"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Live Cash Session Planner"
              badgeValue="Hourly EV, Stop-Loss & Bankroll"
              summary="Interactive Live Cash Game Session Planner Computing Net Hourly Winrate With Comps, Stop-Loss Limits, Annual Income, And Bankroll Depth."
              slug="session-planner"
            />

            <AiPromptLauncher
              title="Live Cash Game Session And Hourly Planner"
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
    const md = renderSessionPlannerMarkdown({
      // The page's own URL keys; `wr` is BB per hour, exactly as the page reads it.
      stake: query?.stake,
      buyin: query?.buyin,
      wr: query?.wr,
      hrs: query?.hrs,
      sess: query?.sess,
      weeks: query?.weeks,
      comp: query?.comp,
      exp: query?.exp,
    });
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.setHeader('Cache-Control', 'public, s-maxage=3600, stale-while-revalidate=86400');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
