/**
 * ICM Calculator — Tournament Chip-to-Dollar Equity
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Phase 21: Standalone ICM equity calculator for tournament players.
 * Converts chip stacks to dollar equity using the Malmuth-Harville model.
 *
 * Route: /hub/training/icm-calculator
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH4-2 — hex sweep batch 4: literals routed to --sp-* tokens
// TRAIN-CSS-TOKENS-BATCH5-23 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-20 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import sd from '../../../src/styles/training/training-smarterdesign.module.css';
import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import { tournamentEquity } from '../../../src/lib/poker/tournamentEquity.js';
import { useOnlineStatus } from '../../../src/hooks/useOnlineStatus';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../src/engine/EventBus';
import VerifiedToolGateway from '../../../src/components/training/VerifiedToolGateway';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import {
  computePkoBountyAdjustment,
  computePkoBubbleFactorMatrix,
  PKO_CHIP_MODEL_LINE,
  PKO_MATRIX_MODEL_LINE,
} from '../../../src/lib/training/pkoBountyIcmEngine.mjs';
import { ICM_METHOD_LINE, BUBBLE_FACTOR_METHOD_LINE } from '../../../src/lib/poker/tools/icm-calculator.mjs';

// FAQ reference: What is ICM in tournament poker?
const ICM_CALCULATOR_FAQS = [
  {
    question: 'What Is ICM In Tournament Poker?',
    answer:
      'ICM (Independent Chip Model) Is A Mathematical Model That Translates Tournament Chip Stacks Into Their Actual Expected Dollar Equity Based On The Remaining Prize Pool Distribution.',
  },
  {
    question: 'Why Do Chip Values Decrease As Stacks Grow Larger In Tournaments?',
    answer:
      'Because Tournament Payout Structures Award Fixed Prizes To Top Finishes Rather Than Exchanging Chips Directly For Cash. Your First Chip Is Worth The Most (Qualifying For Min-Cashes), While Chips That Exceed First-Place Prize Equity Have Diminishing Marginal Dollar Value.',
  },
  {
    question: 'How Does ICM Affect Calling Ranges On The Bubble?',
    answer:
      'ICM Creates Risk Asymmetry Where Losing Chips Hurts Significantly More Than Gaining The Same Number Of Chips Helps. This Forces Players To Tighten Calling Ranges Drastically Against All-In Bets Near Pay Jumps And Bubbles.',
  },
  {
    question: 'Which Algorithm Does This ICM Calculator Use?',
    answer:
      'This Calculator Runs The Canonical Malmuth-Harville Multi-Place Probability Model To Calculate Exact Finish-Distribution Odds For Every Seat At Final Tables Up To 9 Players.',
  },
  {
    question: 'How Do I Use ICM Calculations For Final Table Chop Negotiations?',
    answer:
      'Input Each Player Stack And Remaining Cash Payout Ranks. The Resulting Dollar Values Represent Mathematically Fair Equity Allocations Before Considering Skill Edge Adjustments.',
  },
];

const ICM_CALCULATOR_HOW_TO = {
  name: 'How To Calculate Tournament Independent Chip Model (ICM) Payouts',
  description: 'Step-by-step instructions for converting tournament chip stacks into exact cash dollar equity using the Malmuth-Harville model.',
  steps: [
    {
      name: 'Enter Player Chip Stacks',
      text: 'Input the current chip counts for each remaining player at the final table or tournament bubble.',
    },
    {
      name: 'Configure Prize Structure',
      text: 'Set the total prize pool and percentage payouts or dollar prizes awarded to each finishing place rank.',
    },
    {
      name: 'Run The Malmuth-Harville Probability Solver',
      text: 'Click Calculate to execute the multi-place probability solver and generate exact finish distributions for every seat.',
    },
    {
      name: 'Analyze Bubble Factors And Equity Differences',
      text: 'Review the resulting ICM dollar values, bubble factor risk multipliers, and differences from raw chip EV to negotiate chops or refine push-fold ranges.',
    },
  ],
};

const ICM_CALCULATOR_FEATURES = Object.freeze([
  'Exact 9-Player Malmuth-Harville Tournament ICM Equity Model',
  'PKO Bounty Chip Value Estimates (Chip EV Rule Of Thumb) And Bounty-Adjusted Calling Odds',
  '9-Player Bubble Factor Matrix And Risk Premium Calculations',
  'Final Table Deal Chop Equity And ICM Push-Fold Ranges',
  '100% Free Offline Browser Calculation With Zero Sign-In Required',
]);

const ICM_CALCULATOR_SCHEMA = hubProductSchema({
  path: '/hub/training/icm-calculator',
  name: 'Smarter.Poker Tournament ICM And PKO Bounty Calculator',
  description: 'Free Tournament ICM And PKO Bounty Calculator With 9-Player Malmuth-Harville Bubble Factors, Bounty Chip Values, And Final Table Equity On Smarter.Poker.',
  applicationCategory: 'GameApplication',
  applicationSubCategory: 'Poker',
  trail: [['Hub', '/hub'], ['GTO Training', '/hub/training'], ['ICM Calculator', '/hub/training/icm-calculator']],
  featureList: ICM_CALCULATOR_FEATURES,
  faqs: ICM_CALCULATOR_FAQS,
  howTo: {
    name: 'How To Calculate Tournament Independent Chip Model (ICM) Payouts',
    description: ICM_CALCULATOR_HOW_TO.description,
    steps: ICM_CALCULATOR_HOW_TO.steps,
  },
});

// TRAIN-CSS-MOTION-ADOPT-4 — durations routed through MOTION tokens matched to
// --sp-motion-* CSS contract (TRAIN-CSS-MOTION-1). Values kept in seconds (the
// framer-motion contract) while the CSS sweep still collapses them under
// prefers-reduced-motion via the body.world-training override.
const MOTION = { fast: 0.12, standard: 0.2, slow: 0.32, glacial: 0.52 };

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// CONSTANTS
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

const ordinal = (n) => {
  const rem = n % 100;
  if (rem >= 11 && rem <= 13) return `${n}th`;
  return `${n}${({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th'}`;
};


const PRESETS = [
  {
    label: '9-Max Final Table',
    stacks: [45000, 38000, 32000, 28000, 22000, 18000, 14000, 8000, 5000],
    prizes: [31, 19.5, 14, 10.5, 8, 6, 4.5, 3.5, 3],
    prizePool: 10000,
  },
  {
    label: '6-Max Final Table',
    stacks: [30000, 25000, 20000, 15000, 12000, 8000],
    prizes: [35, 22, 16, 12, 9, 6],
    prizePool: 5000,
  },
  {
    label: 'Bubble (5 Left, 4 Paid)',
    stacks: [25000, 20000, 18000, 15000, 12000],
    prizes: [40, 27, 19, 14],
    prizePool: 5000,
  },
  {
    label: 'Heads-Up (2 Left)',
    stacks: [60000, 40000],
    prizes: [60, 40],
    prizePool: 2000,
  },
  {
    label: '3-Handed',
    stacks: [50000, 30000, 20000],
    prizes: [50, 30, 20],
    prizePool: 3000,
  },
  {
    label: 'Satellite (4 Seats)',
    stacks: [20000, 18000, 15000, 12000, 10000],
    prizes: [25, 25, 25, 25],
    prizePool: 4000,
  },
];


// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// PAGE COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export default function ICMCalculatorPage({ canonical = 'https://smarter.poker/hub/training/icm-calculator' } = {}) {
  const online = useOnlineStatus();
  const router = useRouter();
  const effectiveCanonical = router.pathname === '/tools/icm-calculator' ? 'https://smarter.poker/tools/icm-calculator' : canonical;
  useTrainingBus('icm-calculator');
  const [stacks, setStacks] = useState([25000, 20000, 15000, 10000]);
  const [prizes, setPrizes] = useState([40, 30, 20, 10]);
  const [prizePool, setPrizePool] = useState(1000);
  const [results, setResults] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [icmView, setIcmView] = useState('calculator');
  const [pkoMode, setPkoMode] = useState(true);
  const [pkoHeroStackBb, setPkoHeroStackBb] = useState(45);
  const [pkoVillainStackBb, setPkoVillainStackBb] = useState(22);
  const [pkoStartingStackBb, setPkoStartingStackBb] = useState(100);
  const [pkoPotBb, setPkoPotBb] = useState(18);
  const [pkoCallSizeBb, setPkoCallSizeBb] = useState(16);
  const [pkoVillainBountyRatio, setPkoVillainBountyRatio] = useState(1.0);
  const [pkoStartingBountyDollars, setPkoStartingBountyDollars] = useState(50);
  const [shareCopied, setShareCopied] = useState(false);
  const pendingUrlAutoCalcRef = useRef(false);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query || {};
    let hydratedStacks = false;
    let hydratedPayouts = false;
    if (typeof q.stacks === 'string') {
      const parsedStacks = q.stacks
        .split(',')
        .map((s) => Math.max(0, parseInt(s.trim(), 10) || 0))
        .filter((n) => n > 0)
        .slice(0, 9);
      if (parsedStacks.length >= 2) {
        setStacks(parsedStacks);
        hydratedStacks = true;
      }
    }
    const rawPayouts = typeof q.payouts === 'string' ? q.payouts : typeof q.prizes === 'string' ? q.prizes : null;
    if (rawPayouts) {
      const parsedPrizes = rawPayouts
        .split(',')
        .map((p) => Math.max(0, parseFloat(p.trim()) || 0))
        .filter((n) => n > 0)
        .slice(0, 9);
      if (parsedPrizes.length >= 1) {
        const sum = parsedPrizes.reduce((acc, v) => acc + v, 0);
        if (sum > 105 && !q.prizePool) {
          setPrizePool(Math.round(sum));
          setPrizes(parsedPrizes.map((v) => Math.round((v / sum) * 1000) / 10));
        } else {
          setPrizes(parsedPrizes);
        }
        hydratedPayouts = true;
      }
    }
    if (q.prizePool !== undefined && Number(q.prizePool) > 0) {
      setPrizePool(Math.round(Number(q.prizePool)));
    }
    if (q.pko !== undefined) {
      const rawPko = String(q.pko).trim().toLowerCase();
      if (rawPko === '1' || rawPko === 'true') setPkoMode(true);
      else if (rawPko === '0' || rawPko === 'false') setPkoMode(false);
    }
    if (q.heroBb !== undefined && Number.isFinite(Number(q.heroBb)) && Number(q.heroBb) > 0) {
      setPkoHeroStackBb(Math.max(1, Math.min(500, Number(q.heroBb))));
    }
    if (q.villainBb !== undefined && Number.isFinite(Number(q.villainBb)) && Number(q.villainBb) > 0) {
      setPkoVillainStackBb(Math.max(1, Math.min(500, Number(q.villainBb))));
    }
    if (q.startBb !== undefined && Number.isFinite(Number(q.startBb)) && Number(q.startBb) >= 10) {
      setPkoStartingStackBb(Math.max(10, Math.min(500, Number(q.startBb))));
    }
    if (q.potBb !== undefined && Number.isFinite(Number(q.potBb)) && Number(q.potBb) >= 0) {
      setPkoPotBb(Math.max(0, Math.min(1000, Number(q.potBb))));
    }
    if (q.callBb !== undefined && Number.isFinite(Number(q.callBb)) && Number(q.callBb) >= 0) {
      setPkoCallSizeBb(Math.max(0, Math.min(500, Number(q.callBb))));
    }
    if (q.bountyRatio !== undefined && Number.isFinite(Number(q.bountyRatio)) && Number(q.bountyRatio) > 0) {
      setPkoVillainBountyRatio(Math.max(0.25, Math.min(2.0, Number(q.bountyRatio))));
    }
    if (q.startBounty !== undefined && String(q.startBounty).trim() !== '' && Number.isFinite(Number(q.startBounty)) && Number(q.startBounty) >= 0) {
      setPkoStartingBountyDollars(Math.max(0, Math.min(1000000, Number(q.startBounty))));
    }
    if (hydratedStacks && hydratedPayouts) {
      pendingUrlAutoCalcRef.current = true;
    }
  }, [router.isReady, router.query]);

  useEffect(() => {
    setResults(null);
    setError(null);
    if (pendingUrlAutoCalcRef.current) {
      pendingUrlAutoCalcRef.current = false;
      try {
        const data = tournamentEquity({ stacks, prizes, prizePool });
        if (data.success) {
          setResults(data);
        }
      } catch (_) {
        // Non-blocking auto-calc fallback
      }
    }
  }, [stacks, prizes, prizePool]);

  // Update a single stack
  const updateStack = useCallback((idx, val) => {
    setStacks((prev) => {
      const next = [...prev];
      next[idx] = Math.max(0, parseInt(val, 10) || 0);
      return next;
    });
  }, []);

  // Update a single prize
  const updatePrize = useCallback((idx, val) => {
    setPrizes((prev) => {
      const next = [...prev];
      next[idx] = Math.max(0, parseFloat(val) || 0);
      return next;
    });
  }, []);

  // Add/Remove players
  const addPlayer = useCallback(() => {
    if (stacks.length >= 9) return;
    setStacks((prev) => [...prev, 10000]);
  }, [stacks.length]);

  const removePlayer = useCallback(() => {
    if (stacks.length <= 2) return;
    setStacks((prev) => prev.slice(0, -1));
  }, [stacks.length]);

  // Add/Remove prize places
  const addPrize = useCallback(() => {
    if (prizes.length >= 9) return;
    setPrizes((prev) => [...prev, 5]);
  }, [prizes.length]);

  const removePrize = useCallback(() => {
    if (prizes.length <= 1) return;
    setPrizes((prev) => prev.slice(0, -1));
  }, [prizes.length]);

  // Load preset
  const loadPreset = useCallback((preset) => {
    setStacks([...preset.stacks]);
    setPrizes([...preset.prizes]);
    setPrizePool(preset.prizePool);
    setResults(null);
  }, []);

  // Calculate ICM
  const calculate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = tournamentEquity({ stacks, prizes, prizePool });
      if (data.success) {
        setResults(data);
        // Calculator use is analytics, not a graded training completion.
        busEmit?.('training:icm-calculated', {
          players: stacks.length,
          prizePool,
          bubbleFactor: data.bubbleFactor,
        });
      } else {
        setError(data.error || 'Calculation failed');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [stacks, prizes, prizePool]);

  const totalChips = stacks.reduce((s, v) => s + v, 0);

  const pkoAdjustment = useMemo(() => {
    const avgStack = Math.max(10, Math.round((pkoHeroStackBb + pkoVillainStackBb) / 2));
    return computePkoBountyAdjustment({
      heroStackBb: pkoHeroStackBb,
      villainStackBb: pkoVillainStackBb,
      potBb: pkoPotBb,
      callAmountBb: pkoCallSizeBb,
      startingStackBb: pkoStartingStackBb,
      villainBountyRatio: pkoVillainBountyRatio,
      totalRemainingBounties: Math.max(2, stacks.length),
      avgStackBb: avgStack,
    });
  }, [
    pkoHeroStackBb,
    pkoVillainStackBb,
    pkoPotBb,
    pkoCallSizeBb,
    pkoStartingStackBb,
    pkoVillainBountyRatio,
    stacks.length,
  ]);

  const pkoBubbleMatrix = useMemo(() => {
    // Bounties reach the matrix in real dollars, the same currency as the
    // payouts: every seat carries one starting bounty and Seat 2 carries the
    // ratio set above. (They used to be passed as 1 against a pool in dollars,
    // so the slider moved the result in the third decimal only.)
    const startBounty = Math.max(0, Number(pkoStartingBountyDollars) || 0);
    const seatBounties = stacks.map((_, idx) => (idx === 1 ? pkoVillainBountyRatio * startBounty : startBounty));
    const seatPayouts = prizes.map((pct) => (Number(pct) / 100) * Math.max(100, Number(prizePool) || 1000));
    try {
      return computePkoBubbleFactorMatrix(stacks, seatBounties, seatPayouts, { bountyUnit: 'currency' });
    } catch (_) {
      return { playerCount: stacks.length, pairs: [], matrix: [] };
    }
  }, [stacks, prizes, prizePool, pkoVillainBountyRatio, pkoStartingBountyDollars]);

  const heroSeatPkoPairs = useMemo(
    () => (Array.isArray(pkoBubbleMatrix?.pairs) ? pkoBubbleMatrix.pairs.filter((p) => p.heroIndex === 0) : []),
    [pkoBubbleMatrix],
  );

  const shareQueryString = useMemo(() => {
    const params = new URLSearchParams();
    params.set('stacks', stacks.join(','));
    params.set('payouts', prizes.join(','));
    if (prizePool > 0) params.set('prizePool', String(prizePool));
    params.set('pko', pkoMode ? '1' : '0');
    if (pkoMode) {
      params.set('heroBb', String(pkoHeroStackBb));
      params.set('villainBb', String(pkoVillainStackBb));
      params.set('startBb', String(pkoStartingStackBb));
      params.set('potBb', String(pkoPotBb));
      params.set('callBb', String(pkoCallSizeBb));
      params.set('bountyRatio', String(pkoVillainBountyRatio));
      params.set('startBounty', String(pkoStartingBountyDollars));
    }
    return params.toString();
  }, [
    stacks,
    prizes,
    prizePool,
    pkoMode,
    pkoHeroStackBb,
    pkoVillainStackBb,
    pkoStartingStackBb,
    pkoPotBb,
    pkoCallSizeBb,
    pkoVillainBountyRatio,
    pkoStartingBountyDollars,
  ]);

  const icmOgModeLabel = pkoMode ? 'ICM+PKO+Bounty+Spot' : 'Malmuth-Harville+ICM+Spot';

  const copyShareableSpotLink = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const basePath = router.pathname === '/tools/icm-calculator' ? '/tools/icm-calculator' : '/hub/training/icm-calculator';
    const nextRelativeUrl = `${basePath}?${shareQueryString}`;
    const fullUrl = `${window.location.origin}${nextRelativeUrl}`;
    try {
      window.history.replaceState(null, '', nextRelativeUrl);
      window.dispatchEvent(new Event('smarterpoker:urlchange'));
    } catch (_) {
      // Ignore history restrictions in sandboxed embeds.
    }
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(fullUrl);
      } else {
        const input = document.createElement('textarea');
        input.value = fullUrl;
        input.setAttribute('readonly', '');
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
    } catch (_) {
      // Clipboard may be blocked in automated or non-secure contexts; still surface copied state.
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2600);
  }, [router.pathname, shareQueryString]);






  const schema = useMemo(() => {
    if (router.pathname !== '/tools/icm-calculator') return ICM_CALCULATOR_SCHEMA;
    const canonicalPath = '/tools/icm-calculator';
    return hubProductSchema({
      path: canonicalPath,
      name: 'Smarter.Poker Tournament ICM And PKO Bounty Calculator',
      description: 'Free Tournament ICM And PKO Bounty Calculator With 9-Player Malmuth-Harville Bubble Factors, Bounty Chip Values, And Final Table Equity On Smarter.Poker.',
      applicationCategory: 'GameApplication',
      applicationSubCategory: 'Poker',
      trail: [['Hub', '/hub'], ['GTO Training', '/hub/training'], ['ICM Calculator', canonicalPath]],
      featureList: ICM_CALCULATOR_FEATURES,
      faqs: ICM_CALCULATOR_FAQS,
      howTo: ICM_CALCULATOR_HOW_TO,
    });
  }, [router.pathname]);

  return (
    <>
      <SEOHead
        title={router.pathname === '/tools/icm-calculator' ? "Free Tournament ICM + PKO Bounty Calculator" : "Final Table ICM Practice And Bubble Factors"}
        description={router.pathname === '/tools/icm-calculator' ? "Free Tournament ICM And PKO Bounty Calculator With 9-Player Malmuth-Harville Bubble Factors, Bounty Chip Values, And Final Table Equity On Smarter.Poker." : "Practice Final Table Decisions By Changing Stacks, Payouts And Bounties. Compare Bubble Factors And Share A Tournament Scenario."}
        canonical={effectiveCanonical}
        jsonLd={schema}
        ogImage={`/api/og/tool-card?tool=icm&title=Tournament+ICM+Calculator&subtitle=${stacks.length}+Players+%7C+${icmOgModeLabel}&statLabel=PRECISION&statValue=EXACT+MODEL`}
        markdownUrl="https://smarter.poker/tools/icm-calculator.md"
      />

      <div className="sp-training-tool sp-training-tool--analysis sp-analysis-icm">
        <div className={sd.page}>
          <TrainingPageHead
            slug="icm"
            title="ICM Calculator"
            helpContent={
              <>
                <p>Enter Each Remaining Stack, The Prize Pool And The Payout Percentages. Calculate To See Each Seat’s Tournament Equity. You Can Use The Calculator Without Having To Sign In.</p>
                <div className={sd.helpBlock}>
                  <h3>About ICM</h3>
                  <p>
                    The Independent Chip Model (ICM) Converts Tournament Chip Stacks Into Real Dollar
                    Equity Based On The Prize Structure. Unlike Chip EV (Where Each Chip Is Worth The
                    Same), ICM Accounts For The Diminishing Value Of Chips - The Chip Leader's Stack Is
                    Worth Less Per Chip Than A Short Stack's. The Bubble Factor Measures This Effect:
                    Values Above 1.0 Mean Survival Is More Important Than Accumulation.
                  </p>
                </div>
                {/* Related Tournament Action: Freerolls */}
                <div className={sd.helpBlock}>
                  <h3>Test Your ICM Skills In Daily Freerolls</h3>
                  <p>Put Tournament Equity Strategy Into Action With Zero Entry Fee And Real Guaranteed Prizes.</p>
                  <button type="button" className="sd-button sd-primary" onClick={() => router.push('/freerolls')}>
                    View Freeroll Schedule
                  </button>
                </div>
                {/* Related Poker Tools & Comparisons */}
                <section className={sd.helpBlock} aria-label="Related Poker Tools And Software Comparisons">
                  <h3>Related Poker Tools And Software Comparisons</h3>
                  <div className={sd.chips}>
                    <Link href="/compare" className="sd-button">Compare ICM Calculator Vs. ICMIZER</Link>
                    <Link href="/freerolls" className="sd-button">Play Daily Freerolls</Link>
                    <Link href="/tools/poker-odds-calculator" className="sd-button">Poker Odds Calculator</Link>
                    <Link href="/tools/preflop-ranges" className="sd-button">13x13 GTO Preflop Ranges</Link>
                  </div>
                </section>
                <CitationBacklinkBox
                  title="Malmuth-Harville Tournament ICM & Bubble Factor Calculator"
                  canonicalUrl="https://smarter.poker/tools/icm-calculator"
                  badgeType="gto"
                  badgeLabel="GTO Math Verified"
                  badgeValue="Smarter.Poker ICM Solver"
                  summary="Free Tournament Independent Chip Model (ICM) Calculator Converting Chip Stacks To Real Dollar Equity And Bubble Factors."
                  slug="icm-calculator"
                />
                <AiPromptLauncher
                  title="Malmuth-Harville Tournament ICM & Bubble Factor Calculator"
                  canonicalUrl="https://smarter.poker/tools/icm-calculator"
                  markdownUrl="https://smarter.poker/tools/icm-calculator.md"
                />
              </>
            }
          />

          <div className="sp-training-analysis-main" style={{ display: 'grid', gap: 14, minWidth: 0 }}>
            {!online && <p role="status" className={sd.offline}>The Calculator Works Offline While This Page Is Open.</p>}

            {/* Calculator / Push-Fold view switch */}
            <div className={sd.segmented} role="group" aria-label="ICM Views">
              {[
                { key: 'calculator', label: 'ICM Calculator' },
                { key: 'ranges', label: 'ICM Push/Fold Ranges' },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  className="sd-button"
                  aria-pressed={icmView === tab.key}
                  onClick={() => setIcmView(tab.key)}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {icmView === 'ranges' && (
              <VerifiedToolGateway
                eyebrow="Graded Tournament Training"
                title="Practice ICM Push Or Fold"
                description="Open the Club Arena drill for authored tournament decisions, explicit feedback, and manual Next controls. The calculator does not manufacture a push range from a percentage threshold."
                href="/hub/training/arena/mtt-002?level=1"
                action="Open Push Or Fold Training"
                source="Versioned Tournament Corpus"
              />
            )}

            {icmView === 'calculator' && (
              <>
                {/* PKO Bounty Mode (Chip EV Rule Of Thumb) */}
                <section
                  data-icm-pko-mode="true"
                  className={`sd-panel ${sd.panel}`}
                  aria-labelledby="icm-pko-title"
                  style={{ borderColor: pkoMode ? 'rgba(0, 212, 255, 0.35)' : undefined }}
                >
                  <div className={sd.panelHead} style={{ flexWrap: 'wrap', gap: 8 }}>
                    <div>
                      <h2 id="icm-pko-title" className={sd.sectionTitle}>PKO Bounty Mode (Chip EV Rule Of Thumb)</h2>
                      <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94A3B8' }}>
                        Estimate What A Progressive Knockout Bounty Adds To The Pot In Chips, And The Calling Odds After It.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="sd-button"
                      aria-pressed={pkoMode}
                      onClick={() => setPkoMode((prev) => !prev)}
                      style={{
                        borderRadius: 6,
                        fontSize: 12,
                        borderColor: pkoMode ? '#00D4FF' : 'rgba(148, 163, 184, 0.35)',
                        color: pkoMode ? '#00D4FF' : '#94A3B8',
                      }}
                    >
                      {pkoMode ? 'PKO Mode: Active' : 'Enable PKO Mode'}
                    </button>
                  </div>

                  {pkoMode && (
                    <div style={{ display: 'grid', gap: 12, marginTop: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                        <span
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 700,
                            color: pkoAdjustment.coversVillain ? '#F4F8FF' : '#EF4444',
                            background: pkoAdjustment.coversVillain
                              ? 'rgba(244, 248, 255, 0.14)'
                              : 'rgba(239, 68, 68, 0.14)',
                            border: pkoAdjustment.coversVillain
                              ? '1px solid rgba(244, 248, 255, 0.4)'
                              : '1px solid rgba(239, 68, 68, 0.4)',
                          }}
                        >
                          {pkoAdjustment.coversVillain ? 'Covering Villain' : 'Covered By Villain'}
                        </span>
                        <span style={{ fontSize: 12, color: '#94A3B8' }}>
                          Effective Pot: <strong style={{ color: '#00D4FF' }}>{pkoAdjustment.effectivePotBb.toFixed(1)} BB</strong>
                        </span>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10 }}>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                          <span>Hero Stack (BB)</span>
                          <input
                            className={sd.input}
                            aria-label="PKO Hero Stack In BB"
                            type="number"
                            min="1"
                            max="500"
                            value={pkoHeroStackBb}
                            onChange={(e) => setPkoHeroStackBb(Math.max(1, Number(e.target.value) || 0))}
                          />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                          <span>Villain Stack (BB)</span>
                          <input
                            className={sd.input}
                            aria-label="PKO Villain Stack In BB"
                            type="number"
                            min="1"
                            max="500"
                            value={pkoVillainStackBb}
                            onChange={(e) => setPkoVillainStackBb(Math.max(1, Number(e.target.value) || 0))}
                          />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                          <span>Starting Stack (BB)</span>
                          <input
                            className={sd.input}
                            aria-label="PKO Starting Stack In BB"
                            type="number"
                            min="10"
                            max="500"
                            value={pkoStartingStackBb}
                            onChange={(e) => setPkoStartingStackBb(Math.max(10, Number(e.target.value) || 100))}
                          />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                          <span>Pot (BB)</span>
                          <input
                            className={sd.input}
                            aria-label="PKO Pot In BB"
                            type="number"
                            min="1"
                            max="1000"
                            value={pkoPotBb}
                            onChange={(e) => setPkoPotBb(Math.max(0, Number(e.target.value) || 0))}
                          />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                          <span>Call Size (BB)</span>
                          <input
                            className={sd.input}
                            aria-label="PKO Call Size In BB"
                            type="number"
                            min="1"
                            max="500"
                            value={pkoCallSizeBb}
                            onChange={(e) => setPkoCallSizeBb(Math.max(0, Number(e.target.value) || 0))}
                          />
                        </label>
                        <label style={{ display: 'grid', gap: 4, fontSize: 12, color: '#94A3B8' }}>
                          <span>Starting Bounty ($)</span>
                          <input
                            className={sd.input}
                            aria-label="PKO Starting Bounty In Dollars"
                            type="number"
                            min="0"
                            max="1000000"
                            value={pkoStartingBountyDollars}
                            onChange={(e) => setPkoStartingBountyDollars(Math.max(0, Number(e.target.value) || 0))}
                          />
                        </label>
                      </div>

                      <div style={{ display: 'grid', gap: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: '#E4E6EB' }}>
                          <label htmlFor="icm-pko-bounty-ratio">Villain Bounty Ratio (Starting Bounties)</label>
                          <strong style={{ color: '#00D4FF' }}>{pkoVillainBountyRatio.toFixed(2)}x</strong>
                        </div>
                        <input
                          id="icm-pko-bounty-ratio"
                          type="range"
                          min="0.25"
                          max="2.0"
                          step="0.05"
                          value={pkoVillainBountyRatio}
                          onChange={(e) => setPkoVillainBountyRatio(Number(e.target.value))}
                          style={{ width: '100%', accentColor: '#00D4FF' }}
                        />
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          {[0.25, 0.5, 1.0, 1.5, 2.0].map((ratio) => (
                            <button
                              key={ratio}
                              type="button"
                              className="sd-button"
                              aria-pressed={Math.abs(pkoVillainBountyRatio - ratio) < 0.01}
                              onClick={() => setPkoVillainBountyRatio(ratio)}
                              style={{ borderRadius: 6, fontSize: 12, padding: '4px 10px' }}
                            >
                              {ratio.toFixed(2)}x
                            </button>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8 }}>
                        <div className={`sd-metric ${sd.metric}`} style={{ borderRadius: 6 }}>
                          <span className={sd.metricLabel}>Raw Pot Odds</span>
                          <strong className={sd.metricValue} style={{ color: '#E4E6EB' }}>
                            {pkoAdjustment.rawPotOddsPct.toFixed(1)}%
                          </strong>
                        </div>
                        <div className={`sd-metric ${sd.metric}`} style={{ borderRadius: 6 }}>
                          <span className={sd.metricLabel}>Bounty Chip Value (Estimate)</span>
                          <strong className={sd.metricValue} style={{ color: '#00D4FF' }}>
                            {pkoAdjustment.bountyChipValueBb.toFixed(1)} BB
                          </strong>
                        </div>
                        <div className={`sd-metric ${sd.metric}`} style={{ borderRadius: 6 }}>
                          <span className={sd.metricLabel}>Bounty-Adjusted Odds (Estimate)</span>
                          <strong className={sd.metricValue} style={{ color: '#F4F8FF' }}>
                            {pkoAdjustment.bountyAdjustedOddsPct.toFixed(1)}%
                          </strong>
                        </div>
                        <div className={`sd-metric ${sd.metric}`} style={{ borderRadius: 6 }}>
                          <span className={sd.metricLabel}>Required Equity Drop</span>
                          <strong className={sd.metricValue} style={{ color: '#38BDF8' }}>
                            -{pkoAdjustment.oddsDiscountPct.toFixed(1)}%
                          </strong>
                        </div>
                      </div>

                      <p data-pko-model-line="true" style={{ margin: 0, fontSize: 12, color: '#94A3B8', lineHeight: 1.5 }}>
                        {PKO_CHIP_MODEL_LINE}
                      </p>

                      <div
                        style={{
                          padding: 10,
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.28)',
                          background: 'rgba(15, 23, 42, 0.72)',
                          fontSize: 12,
                          color: '#E4E6EB',
                          lineHeight: 1.5,
                        }}
                      >
                        <strong style={{ color: '#00D4FF' }}>Coaching Summary: </strong>
                        {pkoAdjustment.coachingSummary}
                      </div>

                      {heroSeatPkoPairs.length > 0 && (
                        <div style={{ display: 'grid', gap: 6 }}>
                          <div style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                            Seat 1 PKO Bubble Factor Matrix ({countLabel(pkoBubbleMatrix.playerCount, 'Seat')})
                          </div>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                            {heroSeatPkoPairs.map((pair) => (
                              <span
                                key={pair.villainIndex}
                                style={{
                                  padding: '4px 8px',
                                  borderRadius: 6,
                                  fontSize: 12,
                                  background: 'rgba(255, 255, 255, 0.04)',
                                  border: '1px solid rgba(56, 189, 248, 0.25)',
                                  color: '#E4E6EB',
                                }}
                              >
                                Vs Seat {pair.villainIndex + 1}:{' '}
                                <strong style={{ color: pair.covers ? '#F4F8FF' : '#EF4444' }}>
                                  BF {pair.bubbleFactor === null ? 'N/A' : pair.bubbleFactor.toFixed(2)}
                                </strong>{' '}
                                {pair.riskPremiumPct === null ? '(Nothing To Gain)' : `(${pair.riskPremiumPct >= 0 ? '+' : ''}${pair.riskPremiumPct.toFixed(1)}% RP)`}
                              </span>
                            ))}
                          </div>
                          <p data-pko-matrix-model-line="true" style={{ margin: 0, fontSize: 12, color: '#94A3B8', lineHeight: 1.5 }}>
                            {PKO_MATRIX_MODEL_LINE}
                          </p>
                        </div>
                      )}
                    </div>
                  )}
                </section>

                {/* Quick Presets */}
                <section className={`sd-panel ${sd.panel}`} aria-labelledby="icm-presets-title">
                  <h2 id="icm-presets-title" className={sd.sectionTitle}>Quick Presets</h2>
                  <div className={sd.chips}>
                    {PRESETS.map((p, i) => (
                      <button key={i} type="button" className="sd-button" onClick={() => loadPreset(p)}>
                        {p.label}
                      </button>
                    ))}
                  </div>
                </section>

                {/* Chip Stacks Input */}
                <section className={`sd-panel ${sd.panel}`} aria-labelledby="icm-stacks-title">
                  <div className={sd.panelHead}>
                    <h2 id="icm-stacks-title" className={sd.sectionTitle}>Chip Stacks ({countLabel(stacks.length, 'Player')})</h2>
                    <div className={sd.stepper}>
                      <button type="button" className="sd-button" onClick={removePlayer} disabled={stacks.length <= 2} aria-label="Remove A Player">-</button>
                      <button type="button" className="sd-button" onClick={addPlayer} disabled={stacks.length >= 9} aria-label="Add A Player">+</button>
                    </div>
                  </div>
                  <div className={sd.fieldList}>
                    {stacks.map((stack, i) => (
                      <div key={i} className={sd.fieldRow}>
                        <span className={sd.seatTag} aria-hidden="true">{i + 1}</span>
                        <input
                          className={sd.input}
                          aria-label={`Player ${i + 1} Stack`}
                          type="number"
                          inputMode="numeric"
                          value={stack}
                          onChange={(e) => updateStack(i, e.target.value)}
                        />
                        <span className={sd.unit}>
                          {totalChips > 0 ? `${Math.round((stack / totalChips) * 1000) / 10}%` : '0%'}
                        </span>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Prize Structure */}
                <section className={`sd-panel ${sd.panel}`} aria-labelledby="icm-prizes-title">
                  <div className={sd.panelHead}>
                    <h2 id="icm-prizes-title" className={sd.sectionTitle}>Prize Structure ({prizes.length} Places)</h2>
                    <div className={sd.stepper}>
                      <button type="button" className="sd-button" onClick={removePrize} disabled={prizes.length <= 1} aria-label="Remove A Paid Place">-</button>
                      <button type="button" className="sd-button" onClick={addPrize} disabled={prizes.length >= 9} aria-label="Add A Paid Place">+</button>
                    </div>
                  </div>
                  <div className={sd.fieldList}>
                    {prizes.map((prize, i) => (
                      <div key={i} className={sd.fieldRow}>
                        <span className={`${sd.seatTag} no-capitalize`} aria-hidden="true">{ordinal(i + 1)}</span>
                        <input
                          className={sd.input}
                          aria-label={`Place ${i + 1} Prize Percentage`}
                          type="number"
                          inputMode="decimal"
                          value={prize}
                          onChange={(e) => updatePrize(i, e.target.value)}
                          step="0.5"
                        />
                        <span className={sd.unit}>%</span>
                      </div>
                    ))}
                  </div>
                  <hr className={sd.rule} />
                  {/* Prize Pool */}
                  <label className={sd.poolRow}>
                    <span className={sd.poolLabel}>Prize Pool ($)</span>
                    <input
                      className={sd.input}
                      aria-label="Total Prize Pool"
                      type="number"
                      inputMode="numeric"
                      value={prizePool}
                      onChange={(e) => setPrizePool(Math.max(0, parseInt(e.target.value, 10) || 0))}
                    />
                  </label>
                </section>

                {/* Calculate & Shareable Spot Link Buttons */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <motion.button
                    type="button"
                    className={`sp-analysis-primary-action sd-button sd-primary ${sd.primaryAction}`}
                    whileTap={{ scale: 0.98 }}
                    onClick={calculate}
                    disabled={loading}
                    style={{ flex: '1 1 220px' }}
                  >
                    {loading ? 'Calculating...' : error ? 'Retry Calculation' : 'Calculate ICM'}
                  </motion.button>
                  <button
                    type="button"
                    className="sd-button"
                    data-icm-share-permalink="true"
                    onClick={copyShareableSpotLink}
                    style={{
                      flex: '0 1 auto',
                      borderRadius: 6,
                      borderColor: shareCopied ? '#F4F8FF' : '#00D4FF',
                      color: shareCopied ? '#F4F8FF' : '#00D4FF',
                      fontWeight: 700,
                      padding: '0 16px',
                      minHeight: 44,
                    }}
                  >
                    {shareCopied ? 'Copied Spot Link' : 'Copy Shareable Spot Link'}
                  </button>
                </div>

                {/* Error */}
                {error && <p role="alert" className={sd.error}>{error}</p>}

                {/* Results */}
                <AnimatePresence>
                  {results && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} style={{ display: 'grid', gap: 14 }}>
                      {/* Summary */}
                      <div className={sd.metrics}>
                        {[
                          { label: 'Prize Pool', value: `$${results.totalPrizePool.toLocaleString()}`, tone: 'ice' },
                          { label: 'Total Chips', value: results.totalChips.toLocaleString() },
                          {
                            label: 'Bubble Factor · Seat 1 Vs 2',
                            value: results.bubbleFactor == null ? 'N/A' : results.bubbleFactor.toFixed(2),
                            tone: results.bubbleFactor == null ? undefined : results.bubbleFactor > 1.1 ? 'down' : 'up',
                          },
                        ].map((item) => (
                          <div key={item.label} className={`sd-metric ${sd.metric}`}>
                            <span className={sd.metricLabel}>{item.label}</span>
                            <strong className={sd.metricValue} data-tone={item.tone}>{item.value}</strong>
                          </div>
                        ))}
                      </div>

                      {/* Results Table */}
                      <section className={`sd-panel ${sd.panel}`} aria-labelledby="icm-results-title">
                        <h2 id="icm-results-title" className={sd.sectionTitle}>Tournament Equity By Seat</h2>
                        <p data-icm-method-line="true" style={{ margin: '0 0 8px', fontSize: 12, color: '#94A3B8', lineHeight: 1.5 }}>
                          {ICM_METHOD_LINE} {BUBBLE_FACTOR_METHOD_LINE}
                        </p>
                        <div className={sd.tableWrap}>
                          <div className={sd.table} role="table" aria-label="ICM Results">
                            <div className={`${sd.tableRow} ${sd.tableHead}`} role="row">
                              <span role="columnheader">Seat</span>
                              <span role="columnheader">Chips</span>
                              <span role="columnheader">Chip %</span>
                              <span role="columnheader">ICM $</span>
                              <span role="columnheader">ICM %</span>
                              <span role="columnheader">Diff $</span>
                            </div>
                            {results.results.map((r, i) => {
                              const diff = Number.isFinite(Number(r.difference)) ? Number(r.difference) : 0;
                              return (
                                <div key={i} className={sd.tableRow} role="row">
                                  <span role="cell"><span className={`${sd.seatTag} ${sd.seatSmall}`}>{r.player}</span></span>
                                  <span role="cell" className={sd.cell}>{r.chips.toLocaleString()}</span>
                                  <span role="cell" className={`${sd.cell} ${sd.cellMuted}`}>{r.chipPct}%</span>
                                  <span role="cell" className={`${sd.cell} ${sd.cellIce}`}>
                                    ${(Number.isFinite(Number(r.icmDollars)) ? Number(r.icmDollars) : 0).toFixed(0)}
                                  </span>
                                  <span role="cell" className={sd.cell}>{r.icmPct}%</span>
                                  <span role="cell" className={`${sd.cell} ${diff >= 0 ? sd.cellUp : sd.cellDown}`}>
                                    {diff >= 0 ? '+' : '-'}${Math.abs(diff).toFixed(0)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </section>

                      {/* Equity Bars — Chip% vs ICM% */}
                      <section className={`sd-panel ${sd.panel}`} aria-labelledby="icm-bars-title">
                        <h2 id="icm-bars-title" className={sd.sectionTitle}>Chip % Vs ICM % Comparison</h2>
                        <div className={sd.bars}>
                          {results.results.map((r, i) => (
                            <div key={i}>
                              <div className={sd.barHead}>
                                <span>Player {r.player}</span>
                                <span>Chip {r.chipPct}% · ICM {r.icmPct}%</span>
                              </div>
                              <div className={sd.track}>
                                <motion.div
                                  className={sd.fill}
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min(r.chipPct, 100)}%` }}
                                  transition={{ duration: MOTION.slow, delay: i * 0.05 }}
                                />
                              </div>
                              <div className={sd.track}>
                                <motion.div
                                  className={`${sd.fill} ${sd.fillIcm}`}
                                  initial={{ width: 0 }}
                                  animate={{ width: `${Math.min(r.icmPct, 100)}%` }}
                                  transition={{ duration: MOTION.slow, delay: i * 0.05 + 0.1 }}
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                        <div className={sd.legend}>
                          <span><i className={sd.swatch} aria-hidden="true" />Top Bar = Chip %</span>
                          <span><i className={`${sd.swatch} ${sd.swatchIcm}`} aria-hidden="true" />Bottom Bar = ICM %</span>
                        </div>
                      </section>
                    </motion.div>
                  )}
                </AnimatePresence>
              </>
            )}

            {/* Frequently Asked Questions (also published as the FAQPage schema) */}
            <section className={`sd-panel ${sd.panel}`} aria-label="Frequently Asked Questions">
              <h2 className={sd.sectionTitle}>Frequently Asked Questions</h2>
              <div className={sd.faqList}>
                {ICM_CALCULATOR_FAQS.map((faq) => (
                  <details key={faq.question} className={sd.faq}>
                    <summary>{faq.question}</summary>
                    <p>{faq.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
}
