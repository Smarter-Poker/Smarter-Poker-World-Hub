/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  MTT SESSION SCHEDULE & AVERAGE BUY-IN (ABI) PLANNER (/tools/mtt-grind-planner)
 * ═══════════════════════════════════════════════════════════════════════════════
 * Computes Total Session Capital Exposure ($), Bankroll in ABIs, the probability
 * of zero cashes ((1 - ITM) ^ tournaments, ITM is an input), Expected Session
 * Profit (exposure x ROI) and the bankroll at exactly 100 / 200 effective ABIs.
 * All arithmetic lives in src/lib/poker/tools/mtt-grind-planner.mjs.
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
import {
  MTT_DEFAULTS,
  MTT_FIELD_RULE,
  MTT_METHOD_LINE,
  mttNum,
  mttGrindPlan,
  zeroCashProbability,
  signedDollars,
} from '../../src/lib/poker/tools/mtt-grind-planner.mjs';

const MTT_GRIND_PRESETS = [
  {
    id: 'preset_sunday_online_14',
    label: 'Sunday Online 14-MTT Major Slate ($55 ABI)',
    numTournaments: 14,
    abiDollars: 55,
    bulletAllowancePct: 30,
    avgFieldSize: 800,
    expectedRoiPct: 22,
    totalBankroll: 12000,
  },
  {
    id: 'preset_weekday_low_abi',
    label: 'Weekday 10-Table Low-Stakes Grind ($22 ABI)',
    numTournaments: 10,
    abiDollars: 22,
    bulletAllowancePct: 25,
    avgFieldSize: 450,
    expectedRoiPct: 28,
    totalBankroll: 4500,
  },
  {
    id: 'preset_high_stakes_sunday',
    label: 'High-Stakes Sunday 12-MTT Schedule ($250 ABI)',
    numTournaments: 12,
    abiDollars: 250,
    bulletAllowancePct: 35,
    avgFieldSize: 600,
    expectedRoiPct: 16,
    totalBankroll: 65000,
  },
  {
    id: 'preset_live_series_week',
    label: 'Live Series 6-Event Weekly Slate ($600 ABI)',
    numTournaments: 6,
    abiDollars: 600,
    bulletAllowancePct: 40,
    avgFieldSize: 500,
    expectedRoiPct: 25,
    totalBankroll: 90000,
  },
];

const MTT_GRIND_FAQS = [
  {
    question: 'How Many Average Buy-Ins (ABIs) Do You Need In Your MTT Bankroll?',
    answer:
      'For Modern Large-Field Multi-Table Tournaments (500+ Average Entrants) With Re-Entries, A Common Rule Of Thumb Is 100 To 150 Effective ABIs For Aggressive Grinders And 200 To 300 For Conservative Professionals. These Multiples Are Conventions, Not A Computed Risk Of Ruin.',
  },
  {
    question: 'What Is The Probability Of Bricking An Entire 10-Tournament Session With Zero Cashes?',
    answer:
      `The Chance Of Zero Cashes Is (1 - ITM) ^ Tournaments. A Player Who Cashes 18% Of The Time Has A (1 - 0.18)^10 = ${(zeroCashProbability(0.18, 10) * 100).toFixed(1)}% Chance Of Bricking All 10 Tournaments In A Single Session; At A 15% ITM Rate It Is ${(zeroCashProbability(0.15, 10) * 100).toFixed(1)}%. Enter Your Own ITM Rate Above.`,
  },
  {
    question: 'Why Must You Include Re-Entry Bullet Allowance When Computing Your Effective ABI?',
    answer:
      'If Your Nominal Average Buy-In Is $50 Across 12 Tournaments ($600 Nominal), Adding A 35% Re-Entry Allowance Raises Your True Capital Exposure To $810 Per Session, Meaning Your Effective Per-Event Commitment Is $67.50 Rather Than $50.',
  },
];

export default function MttGrindPlannerPage() {
  const router = useRouter();
  const [numTournaments, setNumTournaments] = useState(MTT_DEFAULTS.mtts);
  const [abiDollars, setAbiDollars] = useState(MTT_DEFAULTS.abi);
  const [bulletAllowancePct, setBulletAllowancePct] = useState(MTT_DEFAULTS.bullets);
  const [avgFieldSize, setAvgFieldSize] = useState(MTT_DEFAULTS.field);
  const [expectedRoiPct, setExpectedRoiPct] = useState(MTT_DEFAULTS.roi);
  const [itmRatePct, setItmRatePct] = useState(MTT_DEFAULTS.itm);
  const [totalBankroll, setTotalBankroll] = useState(MTT_DEFAULTS.br);
  const [activePresetId, setActivePresetId] = useState('preset_sunday_online_14');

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
    // mttNum keeps a legitimate 0: a freezeout slate is bullets=0 and a break-even player is roi=0.
    if (q.mtts !== undefined) setNumTournaments(mttNum(q.mtts, MTT_DEFAULTS.mtts, 1, 100));
    if (q.abi !== undefined) setAbiDollars(mttNum(q.abi, MTT_DEFAULTS.abi, 0.01, 1000000));
    if (q.bullets !== undefined) setBulletAllowancePct(mttNum(q.bullets, MTT_DEFAULTS.bullets, 0, 200));
    if (q.field !== undefined) setAvgFieldSize(mttNum(q.field, MTT_DEFAULTS.field, 2, 1000000));
    if (q.roi !== undefined) setExpectedRoiPct(mttNum(q.roi, MTT_DEFAULTS.roi, -100, 1000));
    if (q.itm !== undefined) setItmRatePct(mttNum(q.itm, MTT_DEFAULTS.itm, 0, 100));
    if (q.br !== undefined) setTotalBankroll(mttNum(q.br, MTT_DEFAULTS.br, 0, 1000000000));
  }, [router.isReady, router.query]);

  useSolvedSpotUrlSync({
    mtts: numTournaments,
    abi: abiDollars,
    bullets: bulletAllowancePct,
    field: avgFieldSize,
    roi: expectedRoiPct,
    itm: itmRatePct,
    br: totalBankroll,
  });

  const handleSelectPreset = (preset) => {
    setActivePresetId(preset.id);
    setNumTournaments(preset.numTournaments);
    setAbiDollars(preset.abiDollars);
    setBulletAllowancePct(preset.bulletAllowancePct);
    setAvgFieldSize(preset.avgFieldSize);
    setExpectedRoiPct(preset.expectedRoiPct);
    setItmRatePct(MTT_DEFAULTS.itm);
    setTotalBankroll(preset.totalBankroll);
    if (router.isReady) {
      router.replace(
        {
          pathname: '/tools/mtt-grind-planner',
          query: {
            mtts: preset.numTournaments,
            abi: preset.abiDollars,
            bullets: preset.bulletAllowancePct,
            field: preset.avgFieldSize,
            roi: preset.expectedRoiPct,
            itm: MTT_DEFAULTS.itm,
            br: preset.totalBankroll,
          },
        },
        undefined,
        { shallow: true }
      );
    }
  };

  const metrics = useMemo(() => {
    const plan = mttGrindPlan({
      mtts: numTournaments,
      abi: abiDollars,
      bullets: bulletAllowancePct,
      field: avgFieldSize,
      roi: expectedRoiPct,
      itm: itmRatePct,
      br: totalBankroll,
    });

    return {
      safeMtts: plan.mtts,
      safeAbi: plan.abi,
      safeBulletPct: plan.bullets,
      safeField: plan.field,
      safeRoi: plan.roi,
      safeItm: plan.itm,
      safeBr: plan.br,
      totalSessionExposure: Math.round(plan.totalExposure),
      bankrollInAbis: Math.round(plan.bankrollInAbis),
      bankrollInEffectiveAbis: Math.round(plan.bankrollInEffectiveAbis),
      sessionBrickProbPct: plan.zeroCashPct.toFixed(1),
      expectedSessionEvText: signedDollars(plan.expectedProfit, 2),
      bankroll100: Math.round(plan.bankroll100),
      bankroll200: Math.round(plan.bankroll200),
      fieldBandLabel: plan.fieldBandLabel,
      fieldAbiLow: plan.fieldAbiLow,
      fieldAbiHigh: plan.fieldAbiHigh,
      fieldBankrollLow: Math.round(plan.fieldBankrollLow),
      fieldBankrollHigh: Math.round(plan.fieldBankrollHigh),
    };
  }, [numTournaments, abiDollars, bulletAllowancePct, avgFieldSize, expectedRoiPct, itmRatePct, totalBankroll]);

  const canonicalPath = '/tools/mtt-grind-planner';
  const canonicalUrl = `https://smarter.poker${canonicalPath}`;
  const pageDesc =
    'Plan Your Multi-Table Tournament (MTT) Session Schedule And Average Buy-In (ABI): Calculate Capital Exposure, Session Brick Risk %, Expected Session EV, And 100-200 ABI Bankroll Requirements.';

  const schema = useMemo(() => {
    return hubProductSchema({
      path: canonicalPath,
      name: 'MTT Schedule And ABI Grind Planner',
      description: pageDesc,
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'MTT Session Schedule & Average Buy-In Bankroll Planner',
      trail: [
        ['Hub', '/hub'],
        ['Poker Tools', '/tools'],
        ['MTT Schedule & ABI Planner', canonicalPath],
      ],
      faqs: MTT_GRIND_FAQS,
      howTo: {
        name: 'How To Plan An MTT Session Schedule And ABI Bankroll',
        description: pageDesc,
        steps: [
          {
            name: 'Enter Planned Tournaments, Average Buy-In (ABI), And Re-Entry Allowance',
            text: 'Set The Number Of MTTs In Your Session, Your Average Buy-In, And Expected Re-Entry Bullet Percentage.',
          },
          {
            name: 'Input Average Field Size, Expected ROI, And Total Bankroll',
            text: 'Specify Your Average Tournament Field Size, Projected ROI Percentage, And Dedicated MTT Bankroll.',
          },
          {
            name: 'Evaluate Total Session Exposure, Zero-Cash Brick Risk, And ABI Cushion',
            text: 'Review Your Effective ABI Bankroll Multiple, Session Brick Probability, And Expected Net Session EV.',
          },
        ],
      },
    });
  }, [pageDesc]);

  const summaryText = `${metrics.safeMtts}-MTT Session ($${metrics.safeAbi} ABI + ${metrics.safeBulletPct}% Bullets): Total Session Exposure = $${metrics.totalSessionExposure.toLocaleString('en-US')} | Expected Session Profit = ${metrics.expectedSessionEvText} | Bankroll Cushion = ${metrics.bankrollInAbis} Nominal ABIs (${metrics.bankrollInEffectiveAbis} Eff ABIs) | Zero-Cash Probability = ${metrics.sessionBrickProbPct}% At ${metrics.safeItm}% ITM`;

  return (
    <div style={{ minHeight: '100vh', background: '#020608', color: '#e2e8f0', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <SEOHead
        title="MTT Schedule And ABI Grind Planner"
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
            <span>MTT Schedule &amp; ABI Grind Planner</span>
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
          MTT Session Schedule &amp; Average Buy-In (ABI) Planner
        </h1>

        <p style={{ fontSize: 16, lineHeight: 1.65, color: '#cbd5e1', margin: '0 0 24px 0' }}>
          <strong>Direct Answer:</strong> A Sustainable Tournament Schedule Keeps Single-Session Capital Exposure (Including Re-Entry Bullets) Below <strong>5% To 10% Of Your Liquid Bankroll</strong> While Maintaining <strong>100 To 200 Effective ABIs</strong> Dependent On Average Field Size.
        </p>

        <CalculatorShareAndPresets
          toolTitle="MTT Schedule And ABI Grind Planner"
          toolPath={canonicalPath}
          summaryText={summaryText}
          presets={MTT_GRIND_PRESETS}
          onSelectPreset={handleSelectPreset}
          activePresetId={activePresetId}
        />

        <section
          aria-label="Interactive MTT Session Schedule & ABI Planner"
          style={{
            background: '#101a20',
            border: '1px solid #1e293b',
            borderRadius: '2px',
            padding: 24,
            marginBottom: 36,
          }}
        >
          <h2 style={{ fontSize: 20, fontWeight: 700, color: '#25c8ff', margin: '0 0 16px 0' }}>
            Configure Session Tournament Count, ABI, Bullet Allowance &amp; Bankroll
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 20 }}>
            {[
              { label: 'Tournaments In Session', val: numTournaments, set: setNumTournaments, step: 1, color: '#25c8ff' },
              { label: 'Average Buy-In ($ ABI)', val: abiDollars, set: setAbiDollars, step: 5, color: '#34d399' },
              { label: 'Re-Entry Bullet Allowance (%)', val: bulletAllowancePct, set: setBulletAllowancePct, step: 5, color: '#38bdf8' },
              { label: 'Average Field Size (Entrants)', val: avgFieldSize, set: setAvgFieldSize, step: 50, color: '#f8fafc' },
              { label: 'Player Expected ROI (%)', val: expectedRoiPct, set: setExpectedRoiPct, step: 1, color: '#34d399' },
              { label: `Your ITM Rate (% Of Tournaments Cashed, Default ${MTT_DEFAULTS.itm}%)`, val: itmRatePct, set: setItmRatePct, step: 1, color: '#f87171' },
              { label: 'Total Available Bankroll ($)', val: totalBankroll, set: setTotalBankroll, step: 500, color: '#25c8ff' },
            ].map((input) => (
              <div key={input.label}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#cbd5e1', marginBottom: 6 }}>
                  {input.label}
                  <input
                    type="number"
                    step={input.step}
                    value={input.val}
                    onChange={(e) => input.set(e.target.value)}
                    style={{
                      width: '100%',
                      marginTop: 6,
                      padding: '10px 12px',
                      borderRadius: '2px',
                      border: '1px solid #334155',
                      background: '#020608',
                      color: input.color,
                      fontSize: 15,
                      fontWeight: 700,
                    }}
                  />
                </label>
              </div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(215px, 1fr))', gap: 14 }}>
            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #25c8ff' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Total Session Capital Exposure
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#25c8ff', marginTop: 4 }}>
                ${metrics.totalSessionExposure.toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                {metrics.safeMtts} Events At ${metrics.safeAbi} + {metrics.safeBulletPct}% Bullets
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #34d399' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Effective ABI Bankroll Depth
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#34d399', marginTop: 4 }}>
                {metrics.bankrollInAbis} ABIs ({metrics.bankrollInEffectiveAbis} Eff)
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Expected Session Profit (Exposure × ROI): {metrics.expectedSessionEvText}
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #f87171' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Probability Of Zero Cashes
              </div>
              <div style={{ fontSize: 24, fontWeight: 800, color: '#f87171', marginTop: 4 }}>
                {metrics.sessionBrickProbPct}%
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                (1 - {metrics.safeItm}% ITM) ^ {metrics.safeMtts} Tournaments
              </div>
            </div>

            <div style={{ background: '#020608', padding: 16, borderRadius: '2px', border: '1px solid #38bdf8' }}>
              <div style={{ fontSize: 12, color: '#94a3b8', textTransform: 'uppercase' }}>
                Bankroll At 100 / 200 Effective ABIs
              </div>
              <div style={{ fontSize: 18, fontWeight: 800, color: '#38bdf8', marginTop: 4 }}>
                ${metrics.bankroll100.toLocaleString('en-US')} / ${metrics.bankroll200.toLocaleString('en-US')}
              </div>
              <div style={{ fontSize: 12, color: '#cbd5e1', marginTop: 4 }}>
                Field-Size Rule Of Thumb ({metrics.fieldBandLabel}): {metrics.fieldAbiLow} / {metrics.fieldAbiHigh} Effective ABIs = ${metrics.fieldBankrollLow.toLocaleString('en-US')} / ${metrics.fieldBankrollHigh.toLocaleString('en-US')}
              </div>
            </div>
          </div>
          <p style={{ fontSize: 12, color: '#94a3b8', lineHeight: 1.55, margin: '12px 0 0 0' }}>
            {MTT_METHOD_LINE} {MTT_FIELD_RULE.text}.
          </p>
        </section>

        <div style={{ marginBottom: 32 }}>
          <SmarterCalculatorSaveBar
            toolSlug="mtt-grind-planner"
            toolName="MTT Schedule & ABI Grind Planner"
            eyebrow="Free MTT Schedule Cloud Sync"
            title="Save This MTT Session Schedule & ABI Plan Free"
            description="Sync Average Buy-In Budgets, Re-Entry Buffers & Expected Session Volume In Your Free Account."
            ctaLabel="Save MTT Plan Free"
            summaryText={summaryText}
            redirectPath={canonicalPath}
          />
          <SmarterAccountUnlockGate
            variant="calculator-pro"
            context="tools-mtt-grind-planner"
            redirectPath={canonicalPath}
          />
        </div>

        <SmarterConversionCta
          compact
          eyebrow="Free Smarter.Poker Account"
          title="Save Your MTT Schedule & Track Average Buy-In Free"
          description="Log Every Tournament Session In Bankroll Manager, Monitor Live ROI, And Unlock 107 Free GTO Games."
          primaryLabel="Create Free Account"
          primaryHref="/auth/signup?redirect=/tools/mtt-grind-planner&src=mtt-planner"
          secondaryLabel="Sign In"
          secondaryHref="/auth/login?redirect=/tools/mtt-grind-planner"
        />

        <FaqSection faqs={MTT_GRIND_FAQS} />

        <CitationBacklinkBox
          title="MTT Schedule And ABI Grind Planner"
          canonicalUrl={canonicalUrl}
          badgeType="gto"
          badgeLabel="MTT ABI Engine"
          badgeValue="Session Exposure & Zero-Cash Risk"
          summary="Calculates MTT Session Capital Exposure, Effective ABI Bankroll Ratios, Zero-Cash Probability From Your ITM Rate, And Expected Profit."
          slug="mtt-grind-planner"
        />

        <AiPromptLauncher
          title="MTT Schedule And ABI Grind Planner"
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
    const md = renderHubToolMarkdown('/tools/mtt-grind-planner', query);
    if (md) {
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(md);
      res.end();
      return { props: {} };
    }
  }
  setPublicSeoHtmlCache(res);
  return { props: {} };
}
