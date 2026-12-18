/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  POKER STAKING & MARKUP SPLIT CALCULATOR (/tools/staking-calculator)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Interactive tournament staking markup, investor share cost, package EV
 * breakeven ROI, and post-series payout split calculator with copyable X/Discord
 * backing summaries and deep-link scenario permalinks.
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
import { renderStakingCalculatorMarkdown } from '../../src/lib/seo/markdownIngestion.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  MARKUP_TABLE_PAGE_ROI_PCT,
  STAKING_LIMITS,
  STAKING_MODEL_NOTE,
  markupBenchmarkRows,
  solveStaking,
} from '../../src/lib/poker/tools/staking-calculator.mjs';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';

// The page's sliders are narrower than the API. These narrow the accepted
// ranges only; the math is the staking module's.
const PAGE_STAKING_LIMITS = {
  markup: { ...STAKING_LIMITS.markup, max: 1.5 },
  soldPct: { ...STAKING_LIMITS.soldPct, min: 10, max: 90 },
  sharePct: { ...STAKING_LIMITS.sharePct, min: 1, max: 50 },
};

// Rows are computed by the staking module at the true player ROI named in
// the column header. Nothing in this table is typed in.
const MARKUP_BENCHMARK_TABLE = markupBenchmarkRows(MARKUP_TABLE_PAGE_ROI_PCT).map((row) => ({
  markup: `${row.markup.toFixed(2)}x (${row.label})`,
  breakevenRoi: `${row.breakevenRoiPct > 0 ? '+' : ''}${row.breakevenRoiPct.toFixed(1)}% Player ROI`,
  investorEvAt20Roi:
    row.investorRoiPct >= 0
      ? `+${row.investorRoiPct.toFixed(1)}% Net Return`
      : `${row.investorRoiPct.toFixed(1)}% Negative Investor EV At ${MARKUP_TABLE_PAGE_ROI_PCT}% ROI`,
  recommendedField: row.recommendedField,
}));

const STAKING_CALCULATOR_FAQS = [
  {
    question: 'How Do You Calculate Investor Breakeven ROI On A Poker Staking Markup?',
    answer:
      'To Break Even On A Staking Package Sold At Markup M, The Player Must Achieve A Return On Investment Equal To (Markup - 1) * 100%. For Example, If A Player Sells Action At 1.15x Markup, They Must Generate At Least A +15.0% True ROI Over The Series Just For Investors To Reach $0 EV.',
  },
  {
    question: 'Does Markup Apply To Post-Series Tournament Cashes Or Only The Initial Buy-In?',
    answer:
      'In Standard Poker Staking Agreements (Without Make-Up), Markup Applies Only To The Initial Purchase Price Of The Share. If An Investor Buys 10% Of A $10,000 Package At 1.20x Markup For $1,200, That Investor Receives Exactly 10% Of All Gross Tournament Cashes, Refunds, And Bounties.',
  },
  {
    question: 'How Do Unused Bullet Refunds Work In A Tournament Staking Package?',
    answer:
      'When A Scheduled Tournament Or Re-Entry Bullet In A Staking Package Is Not Fired, The Unplayed Buy-In Plus The Exact Markup Charged On That Specific Bullet Must Be Refunded Pro-Rata To Investors So Backers Never Pay Markup On Unplayed Action.',
  },
];

export default function StakingCalculatorPage({
  initialPackageBuyIns = 10000,
  initialMarkup = 1.15,
  initialActionSoldPct = 50,
  initialInvestorSharePct = 10,
  initialTotalCashes = 24000,
  initialTrueRoiPct = 25,
}) {
  const router = useRouter();
  const [packageBuyIns, setPackageBuyIns] = useState(initialPackageBuyIns);
  const [markup, setMarkup] = useState(initialMarkup);
  const [actionSoldPct, setActionSoldPct] = useState(initialActionSoldPct);
  const [investorSharePct, setInvestorSharePct] = useState(initialInvestorSharePct);
  const [totalCashes, setTotalCashes] = useState(initialTotalCashes);
  const [trueRoiPct, setTrueRoiPct] = useState(initialTrueRoiPct);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedPackage, setCopiedPackage] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query;
    // Restores go through the module's parser, so a shared roi=0 or cashes=0
    // stays 0 instead of snapping back to the default.
    const restored = solveStaking(q, PAGE_STAKING_LIMITS);
    if (q.package !== undefined) setPackageBuyIns(restored.packageDollars);
    if (q.markup !== undefined) setMarkup(restored.markup);
    if (q.sold !== undefined) setActionSoldPct(restored.soldPct);
    if (q.share !== undefined) setInvestorSharePct(restored.sharePct);
    if (q.cashes !== undefined) setTotalCashes(restored.cashes);
    if (q.roi !== undefined) setTrueRoiPct(restored.roiPct);
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync(
    {
      package: packageBuyIns,
      markup,
      sold: actionSoldPct,
      share: investorSharePct,
      cashes: totalCashes,
      roi: trueRoiPct,
    },
    {}
  );

  const metrics = useMemo(() => {
    // All math lives in src/lib/poker/tools/staking-calculator.mjs.
    const solved = solveStaking(
      {
        package: packageBuyIns,
        markup,
        sold: actionSoldPct,
        share: investorSharePct,
        // A cleared field means zero here, as it always has on this page.
        cashes: totalCashes === '' ? 0 : totalCashes,
        roi: trueRoiPct === '' ? 0 : trueRoiPct,
      },
      PAGE_STAKING_LIMITS
    );
    const safePackage = solved.packageDollars;
    const safeMarkup = solved.markup;
    const safeSoldPct = solved.soldPct;
    const safeInvestorPct = solved.sharePct;
    const safeCashes = solved.cashes;
    const safeRoi = solved.roiPct;
    const {
      costPerOnePctAtMarkup,
      totalSoldActionCollected,
      markupPremiumCollected,
      playerNetOutOfPocket,
      investorShareCost,
      investorExpectedNetEv,
      investorExpectedRoiPct,
      totalPayoutToAllInvestors,
      singleInvestorPayout,
      singleInvestorNetProfit,
      playerRetainedCashes,
      playerTotalNetProfit,
    } = solved;
    const requiredBreakevenRoiPct = solved.breakevenRoiPct;

    return {
      safePackage,
      safeMarkup: safeMarkup.toFixed(2),
      safeSoldPct,
      safeInvestorPct,
      safeCashes,
      safeRoi,
      costPerOnePctAtMarkup: costPerOnePctAtMarkup.toFixed(2),
      totalSoldActionCollected: Math.round(totalSoldActionCollected),
      markupPremiumCollected: Math.round(markupPremiumCollected),
      playerNetOutOfPocket: Math.round(playerNetOutOfPocket),
      investorShareCost: Math.round(investorShareCost),
      requiredBreakevenRoiPct: requiredBreakevenRoiPct.toFixed(1),
      investorExpectedNetEv: Math.round(investorExpectedNetEv),
      investorExpectedRoiPct: investorExpectedRoiPct.toFixed(1),
      totalPayoutToAllInvestors: Math.round(totalPayoutToAllInvestors),
      singleInvestorPayout: Math.round(singleInvestorPayout),
      singleInvestorNetProfit: Math.round(singleInvestorNetProfit),
      playerRetainedCashes: Math.round(playerRetainedCashes),
      playerTotalNetProfit: Math.round(playerTotalNetProfit),
    };
  }, [packageBuyIns, markup, actionSoldPct, investorSharePct, totalCashes, trueRoiPct]);

  const handleCopyScenarioLink = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const shareUrl = `${window.location.origin}/tools/staking-calculator?package=${metrics.safePackage}&markup=${metrics.safeMarkup}&sold=${metrics.safeSoldPct}&share=${metrics.safeInvestorPct}&cashes=${metrics.safeCashes}&roi=${metrics.safeRoi}`;
    navigator.clipboard.writeText(shareUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2500);
  };

  const handleCopyStakingPackage = () => {
    if (typeof window === 'undefined' || !navigator?.clipboard) return;
    const summaryText = [
      `Tournament Staking Package Summary (Verified On Smarter.Poker)`,
      `Total Package Buy-Ins: $${metrics.safePackage.toLocaleString('en-US')} @ ${metrics.safeMarkup}x Markup`,
      `Action Available: ${metrics.safeSoldPct}% Total ($${metrics.costPerOnePctAtMarkup} Per 1% | $${(Number(metrics.costPerOnePctAtMarkup) * 5).toFixed(0)} Per 5% | $${(Number(metrics.costPerOnePctAtMarkup) * 10).toFixed(0)} Per 10%)`,
      `Investor Breakeven ROI: +${metrics.requiredBreakevenRoiPct}% | Unused Bullets Refunded With Markup`,
      `Verify Math: ${window.location.origin}/tools/staking-calculator?package=${metrics.safePackage}&markup=${metrics.safeMarkup}&sold=${metrics.safeSoldPct}`,
    ].join('\n');
    navigator.clipboard.writeText(summaryText);
    setCopiedPackage(true);
    setTimeout(() => setCopiedPackage(false), 2500);
  };

  const canonicalPath = '/tools/staking-calculator';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Calculate Tournament Staking Markup, Investor Share Cost, Package EV Breakeven ROI, And Post-Series Payout Splits With Copyable Backing Summaries.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Tournament Staking & Markup Split Calculator',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker Tournament Staking & Markup Calculator',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['Poker Staking & Markup Calculator', canonicalPath],
      ],
      faqs: STAKING_CALCULATOR_FAQS,
      howTo: {
        name: 'How To Calculate Poker Tournament Staking Markup And Payout Splits',
        description: pageDesc,
        steps: [
          {
            name: 'Input Total Package Buy-Ins, Markup Multiplier, And Action Sold %',
            text: 'Enter Your Total Tournament Schedule Buy-Ins ($), Markup Multiplier (1.00x To 1.50x), And Total Percentage Sold (10% To 90%).',
          },
          {
            name: 'Select Investor Share % And Estimated True Player ROI',
            text: 'Check Exact Cost Per 1%, Required Breakeven ROI, And Expected Dollar EV For Any Backer Tranche.',
          },
          {
            name: 'Compute Post-Series Investor Payouts And Copy Backing Summary',
            text: 'Enter Total Series Cashes To Split Investor Distributions From Player Retained Profit And Copy Your X/Discord Staking Post.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const isEmbed = isEmbedQuery(router.query?.embed);

  const directAnswer = (
    <p className="sd-tool-lead">
      <strong>Direct Answer:</strong> In Tournament Staking, An Investor Buying Share <strong>S%</strong> Of A Package At <strong>Markup M</strong> Pays <strong>Package * S% * M</strong> Upfront And Receives <strong>S% Of Gross Cashes</strong>. For An Investor To Break Even ($0 EV), The Player True ROI Must At Least Equal <strong>(Markup - 1) * 100%</strong>.
    </p>
  );
  const fields = [
    { label: 'Total Package Buy-Ins ($)', value: packageBuyIns, set: setPackageBuyIns, min: '100', step: '500' },
    { label: 'Markup Multiplier (1.00x To 1.50x)', value: markup, set: setMarkup, min: '1.00', max: '1.50', step: '0.01' },
    { label: 'Action Sold Percentage (10% To 90%)', value: actionSoldPct, set: setActionSoldPct, min: '10', max: '90', step: '5' },
    { label: 'Investor Share Purchased (1% To 50%)', value: investorSharePct, set: setInvestorSharePct, min: '1', max: '50', step: '1' },
    { label: 'Total Series Cashes ($)', value: totalCashes, set: setTotalCashes, min: '0', step: '1000' },
    { label: 'Player True Estimated ROI (%)', value: trueRoiPct, set: setTrueRoiPct, min: '-50', max: '200', step: '5' },
  ];

  return (
    <>
      <SEOHead
        title="Poker Staking & Markup Split Calculator"
        description="Calculate Tournament Staking Markup, Investor Share Cost, Package EV Breakeven ROI, And Post-Series Payout Splits With Copyable Backing Summaries."
        canonical="/tools/staking-calculator"
        jsonLd={schema}
      />

      <ToolPageShell
        slug="staking-calculator"
        crumb="Poker Staking & Markup Split Calculator"
        heading="Poker Staking & Markup Split Calculator"
        helpAnswer={directAnswer}
        faqs={STAKING_CALCULATOR_FAQS}
        intro={isEmbed ? null : directAnswer}
        embed={isEmbed}
      >
        {!isEmbed && (
          <CalculatorShareAndPresets
            toolTitle="Poker Staking And Markup Split Calculator"
            toolPath={canonicalPath}
            summaryText={`$${metrics.safePackage.toLocaleString('en-US')} Package @ ${metrics.safeMarkup}x Markup (${metrics.safeSoldPct}% Sold): 1% Costs $${metrics.costPerOnePctAtMarkup} | Breakeven ROI = +${metrics.requiredBreakevenRoiPct}%`}
            presets={[
              { id: 'wsop_10k_pack', label: '$10,000 WSOP Package @ 1.15x Markup (50% Sold)', pkg: 10000, mu: 1.15, sold: 50, share: 10, cashes: 24000, roi: 25 },
              { id: 'regional_5k', label: '$5,000 Circuit Series @ 1.08x Markup (40% Sold)', pkg: 5000, mu: 1.08, sold: 40, share: 10, cashes: 11000, roi: 22 },
              { id: 'high_roller_25k', label: '$25,000 High Roller Shot @ 1.00x Par (60% Sold)', pkg: 25000, mu: 1.0, sold: 60, share: 20, cashes: 45000, roi: 15 },
            ]}
            onSelectPreset={(p) => {
              setPackageBuyIns(p.pkg);
              setMarkup(p.mu);
              setActionSoldPct(p.sold);
              setInvestorSharePct(p.share);
              setTotalCashes(p.cashes);
              setTrueRoiPct(p.roi);
            }}
          />
        )}

        {/* Interactive Staking Calculator */}
        <section
          aria-label="Interactive Poker Staking Calculator"
          className="sd-panel sd-tool-panel"
        >
          <h2 className="sd-section-title">
            Interactive Staking Package, Markup EV &amp; Settlement Builder
          </h2>
          <div className="sd-tool-links">
            <button
              type="button"
              className="sd-button"
              data-state={copiedPackage ? 'done' : undefined}
              onClick={handleCopyStakingPackage}
            >
              {copiedPackage ? 'Copied X / Discord Post!' : 'Copy Staking Package For X / Discord'}
            </button>
            <button
              type="button"
              className="sd-button sd-primary"
              data-state={copiedLink ? 'done' : undefined}
              onClick={handleCopyScenarioLink}
            >
              {copiedLink ? 'Copied Scenario Link!' : 'Copy Shareable Scenario Link'}
            </button>
          </div>

          {/* 6 Interactive Inputs */}
          <div className="sd-tool-fields">
            {fields.map((field) => (
              <label key={field.label} className="sd-field">
                <span className="sd-field-label">{field.label}</span>
                <input
                  className="sd-input"
                  type="number"
                  inputMode="decimal"
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  value={field.value}
                  onChange={(e) => field.set(e.target.value)}
                />
              </label>
            ))}
          </div>

          {/* KPI Output Grid */}
          <div className="sd-tool-metrics">
            <div className="sd-metric">
              <span className="sd-metric-label">Total Sold Action Collected</span>
              <span className="sd-metric-value sd-emphasis">
                ${metrics.totalSoldActionCollected.toLocaleString('en-US')}
              </span>
              <span className="sd-metric-note">
                Cost Per 1%: ${metrics.costPerOnePctAtMarkup} | Player Net Risk: ${metrics.playerNetOutOfPocket.toLocaleString('en-US')}
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Investor Breakeven ROI &amp; EV ({metrics.safeInvestorPct}%)</span>
              <span className={'sd-metric-value ' + (metrics.investorExpectedNetEv >= 0 ? ink.gain : ink.loss)}>
                {metrics.investorExpectedNetEv >= 0 ? '+' : '-'}${Math.abs(metrics.investorExpectedNetEv).toLocaleString('en-US')}<span className="sd-metric-unit">EV ({metrics.investorExpectedRoiPct}%)</span>
              </span>
              <span className="sd-metric-note">
                Share Cost: ${metrics.investorShareCost.toLocaleString('en-US')} | Breakeven ROI: +{metrics.requiredBreakevenRoiPct}%
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Post-Series Payout To Investors ({metrics.safeSoldPct}%)</span>
              <span className="sd-metric-value">
                ${metrics.totalPayoutToAllInvestors.toLocaleString('en-US')}
              </span>
              <span className="sd-metric-note">
                {metrics.safeInvestorPct}% Investor Payout: ${metrics.singleInvestorPayout.toLocaleString('en-US')} (Net {metrics.singleInvestorNetProfit >= 0 ? '+' : '-'}${Math.abs(metrics.singleInvestorNetProfit).toLocaleString('en-US')})
              </span>
            </div>

            <div className="sd-metric">
              <span className="sd-metric-label">Player Retained Profit (After Splits)</span>
              <span className={'sd-metric-value ' + (metrics.playerTotalNetProfit >= 0 ? ink.gain : ink.loss)}>
                {metrics.playerTotalNetProfit >= 0 ? '+' : '-'}${Math.abs(metrics.playerTotalNetProfit).toLocaleString('en-US')}
              </span>
              <span className="sd-metric-note">
                Retained Cashes: ${metrics.playerRetainedCashes.toLocaleString('en-US')} + Markup: ${metrics.markupPremiumCollected.toLocaleString('en-US')}
              </span>
            </div>
          </div>
          <p className="sd-tool-note">
            {STAKING_MODEL_NOTE}
          </p>
        </section>

        {!isEmbed && (
          <>
            <SmarterCalculatorSaveBar
              toolSlug="staking-calculator"
              toolName="Poker Staking & Markup Split Calculator"
              eyebrow="Free Staking Cloud Sync"
              title="Save This Staking Package & Markup Split Free"
              description="Sync Package Percentages, Markup Costs & Backer Break-Even ROI Numbers In Your Free Account."
              ctaLabel="Save Staking Split Free"
              summaryText={`${metrics.safePackage.toLocaleString('en-US')} Package @ ${metrics.safeMarkup}x Markup (${metrics.safeSoldPct}% Sold): 1% Costs ${metrics.costPerOnePctAtMarkup} | Breakeven ROI = +${metrics.requiredBreakevenRoiPct}%`}
              redirectPath={canonicalPath}
            />
            <SmarterAccountUnlockGate
              variant="calculator-pro"
              context="tools-staking-calculator"
              redirectPath={canonicalPath}
            />
          </>
        )}

        {/* Reference Matrix */}
        <section className="sd-panel sd-tool-panel">
          <h2 className="sd-section-title">
            Tournament Staking Markup &amp; Investor EV Benchmark Matrix
          </h2>
          <div className="sd-tool-table-frame">
            <table className="sd-tool-table sd-stack">
              <caption>
                How Markup Multipliers Affect Investor Breakeven ROI And Net Expected Return
              </caption>
              <thead>
                <tr>
                  <th scope="col">Markup Tier</th>
                  <th scope="col">Required Breakeven ROI</th>
                  <th scope="col">Investor Net Return (At {MARKUP_TABLE_PAGE_ROI_PCT}% Player ROI)</th>
                  <th scope="col">Appropriate Tournament Environment</th>
                </tr>
              </thead>
              <tbody>
                {MARKUP_BENCHMARK_TABLE.map((row) => (
                  <tr key={row.markup}>
                    <td className="sd-cell-head" data-label="Markup Tier">{row.markup}</td>
                    <td className="sd-cell-emphasis" data-label="Required Breakeven ROI">{row.breakevenRoi}</td>
                    <td className="sd-cell-value" data-label={`Investor Net Return (At ${MARKUP_TABLE_PAGE_ROI_PCT}% Player ROI)`}>{row.investorEvAt20Roi}</td>
                    <td data-label="Appropriate Tournament Environment">{row.recommendedField}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Cross-Links */}
        <section className="sd-panel sd-tool-related">
          <h2 className="sd-section-title">
            Related Smarter.Poker Tournament, Chop &amp; Tax Tools
          </h2>
          <div className="sd-tool-links">
            <Link href="/tools/chop-calculator" className="sd-button sd-primary">
              Final Table Deal &amp; ICM Chop Calculator
            </Link>
            <Link href="/tools/poker-tax-calculator" className="sd-button">
              US Poker Tax &amp; Form W-2G Calculator
            </Link>
            <Link href="/tools/payout-calculator" className="sd-button">
              Tournament Payout Calculator
            </Link>
            <Link href="/tools/variance-calculator" className="sd-button">
              Variance &amp; Downswing Simulator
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
              title="Save Staking & Markup Splits & Track Series Action Free"
              description="Bookmark Backer ROI Calculations, Log Sold Action In Bankroll Manager, And Unlock 107 Free GTO Games."
              primaryLabel="Create Free Account"
              primaryHref="/auth/signup?redirect=/tools/staking-calculator&src=staking-calc"
              secondaryLabel="Sign In"
              secondaryHref="/auth/login?redirect=/tools/staking-calculator"
            />

            <FaqSection faqs={STAKING_CALCULATOR_FAQS} />

            <CitationBacklinkBox
              title="Poker Staking & Markup Split Calculator"
              canonicalUrl={canonicalUrl}
              badgeType="gto"
              badgeLabel="Tournament Backing Engine"
              badgeValue="Staking Markup & Payout Splits"
              summary="Interactive Tournament Staking Markup, Investor Share Cost, Package EV Breakeven ROI, And Post-Series Payout Split Calculator."
              slug="staking-calculator"
            />

            <AiPromptLauncher
              title="Poker Staking & Markup Split Calculator"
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
    const renderToolDocumentationMarkdown = () => renderStakingCalculatorMarkdown();
    const md = renderToolDocumentationMarkdown('staking-calculator');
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
