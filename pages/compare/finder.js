/**
 * FREE POKER TOOL FINDER (/compare/finder)
 * ============================================================================
 * Interactive 4-question setup recommender that computes a tailored free
 * Smarter.Poker 3-tool stack + honest comparison link + shareable URL query
 * state (?fmt=...&goal=...&lvl=...&dev=...).
 * Pure client-hydrated SSR page. Strict Title Case, zero em/en dashes,
 * #SMARTERDESIGN palette, plain <a> for /hub/club-arena.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../src/components/seo/AiPromptLauncher';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import { VENUE_COUNT_LABEL } from '../../src/lib/venueCount.mjs';

const PAGE_PATH = '/compare/finder';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;

const FORMAT_OPTIONS = [
  { id: 'nlh-cash', label: "No-Limit Hold'em Cash" },
  { id: 'mtt-pko', label: 'MTT & PKO Tournaments' },
  { id: 'plo', label: 'Pot-Limit Omaha (PLO4-PLO8)' },
  { id: 'live-rooms', label: 'Live Casino Rooms' },
  { id: 'private-clubs', label: 'Private Clubs With Friends' },
];

const GOAL_OPTIONS = [
  { id: 'gto-drills', label: 'GTO Solver Drills' },
  { id: 'leak-finder', label: 'Find My Biggest Leaks' },
  { id: 'preflop-ranges', label: 'Preflop Charts & Ranges' },
  { id: 'equity-icm', label: 'Equity & ICM Math' },
  { id: 'rooms-series', label: 'Find Local Rooms & Series' },
];

const LEVEL_OPTIONS = [
  { id: 'beginner', label: 'Beginner (Zero-To-Hero)' },
  { id: 'intermediate', label: 'Intermediate Grinder' },
  { id: 'advanced', label: 'Advanced Solver Regular' },
];

const DEVICE_OPTIONS = [
  { id: 'desktop', label: 'Desktop Browser' },
  { id: 'mobile', label: 'Mobile Phone' },
  { id: 'both', label: 'Both Desktop & Mobile' },
];

const VALID_FMT = new Set(FORMAT_OPTIONS.map((o) => o.id));
const VALID_GOAL = new Set(GOAL_OPTIONS.map((o) => o.id));
const VALID_LVL = new Set(LEVEL_OPTIONS.map((o) => o.id));
const VALID_DEV = new Set(DEVICE_OPTIONS.map((o) => o.id));

const TOOL_CATALOG = {
  trainingHub: {
    key: 'trainingHub',
    name: '107 GTO Training Games',
    badge: 'PioSOLVER 3.8.0 V31',
    href: '/hub/training?src=compare-finder',
    summary: 'Drill 107 Interactive Cash, MTT, Spins, Mental Game, And Solver Games With Instant Frequency And EV Grading.',
    cta: 'Launch GTO Training Hub',
  },
  spotLab: {
    key: 'spotLab',
    name: 'Pro Spot Lab 52-Card Runout Matrix',
    badge: 'Postflop Solver Explorer',
    href: '/hub/training/spot-lab?src=compare-finder',
    summary: 'Inspect How Every Turn And River Card Shifts Solver Bet Sizing, Check Frequencies, And Range Equity.',
    cta: 'Open Pro Spot Lab',
  },
  leakFinder: {
    key: 'leakFinder',
    name: 'Personal Assistant Leak Finder',
    badge: 'Diagnostic Engine',
    href: '/hub/training/diagnostic?src=compare-finder',
    summary: 'Pinpoint Your Highest-Cost Positional And Street Leaks And Launch Targeted Remediation Drills Immediately.',
    cta: 'Run Free Leak Diagnostic',
  },
  preflopCharts: {
    key: 'preflopCharts',
    name: 'Preflop Charts & Range Diff Viewer',
    badge: '6-Max + 9-Max + MTT',
    href: '/hub/training/preflop-charts?src=compare-finder',
    summary: 'Study Verified RFI, 3-Bet, 4-Bet, And Blind Defense Matrices With Interactive Range Comparison Overlays.',
    cta: 'Open Preflop Range Charts',
  },
  ploEquity: {
    key: 'ploEquity',
    name: 'PLO4 / PLO5 / PLO6 / PLO8 Equity & Wrap Engine',
    badge: 'Exact 2-Hole + 3-Board Math',
    href: '/hub/training/equity-calculator?src=compare-finder',
    summary: 'Run Multiway 2-To-6 Player Omaha Simulations, Exact Wrap Out Enumeration, And Suit Connectivity Classification.',
    cta: 'Open PLO Equity Calculator',
  },
  ploDrills: {
    key: 'ploDrills',
    name: 'PLO Cash Decisions GTO Drill',
    badge: 'Omaha Interactive Drill',
    href: '/hub/training/drills/cash-005?src=compare-finder',
    summary: 'Practice Pot-Limit Sizing, Straight Wrap Realization, And Nut-Blocker Decisions In Live Omaha Spots.',
    cta: 'Open PLO Drill Briefing',
  },
  pkoIcm: {
    key: 'pkoIcm',
    name: 'PKO Bounty & 9-Player ICM Bubble Engine',
    badge: 'Malmuth-Harville ICM',
    href: '/hub/training/icm-calculator?src=compare-finder',
    summary: 'Compute Exact PKO Bounty Chip Values, Calling-Equity Discounts, And 9-Player Final Table Bubble Factor Matrices.',
    cta: 'Open PKO ICM Calculator',
  },
  bountyCalc: {
    key: 'bountyCalc',
    name: 'Free PKO & Mystery Bounty Calculator',
    badge: 'Zero-Login Utility',
    href: '/tools/bounty-calculator?src=compare-finder',
    summary: 'Convert Progressive Knockout Bounties Into Big Blinds And Track Mystery Bounty Envelope EV In Seconds.',
    cta: 'Launch Bounty Calculator',
  },
  tournamentPrep: {
    key: 'tournamentPrep',
    name: 'Tournament Prep & Push/Fold Blueprint',
    badge: 'MTT Endgame Suite',
    href: '/hub/training/tournament-prep?src=compare-finder',
    summary: 'Adjust Stack Depths, Payout Ladders, And Bounty Ratios Before Your Next Multi-Table Session.',
    cta: 'Open Tournament Prep',
  },
  pokerNearMe: {
    key: 'pokerNearMe',
    name: 'Poker Near Me Live Room Directory',
    badge: `${VENUE_COUNT_LABEL} Listed Poker Rooms`,
    href: '/hub/poker-near-me/lobby?src=compare-finder',
    summary: `Search ${VENUE_COUNT_LABEL} Listed Casino Cardrooms, Daily Tournaments, Travel Series Schedules, And Room Details.`,
    cta: 'Explore Poker Near Me',
  },
  bankroll: {
    key: 'bankroll',
    name: 'Live Session Bankroll & Variance Calculator',
    badge: 'Session Analytics',
    href: '/tools/bankroll-calculator?src=compare-finder',
    summary: 'Calculate Exact Risk Of Ruin, Downswing Confidence Intervals, And Optimal Buy-In Cushion For Live Or Online Grinds.',
    cta: 'Open Bankroll Calculator',
  },
  clubArena: {
    key: 'clubArena',
    name: 'Club Arena Private Social Poker Clubs',
    badge: 'Free To Create And Join',
    href: '/hub/club-arena?src=compare-finder',
    isClubArena: true,
    summary: 'Host Private Hold’em And Omaha Tables With Friends Using Free Social Play Credits. No Real-Money Gambling And No Cash Value.',
    cta: 'Launch Club Arena',
  },
  homeGameKit: {
    key: 'homeGameKit',
    name: 'Home Game Blind Structure & Kit Planner',
    badge: 'Host Toolkit',
    href: '/tools/home-game-kit?src=compare-finder',
    summary: 'Generate Balanced Chip Denominations, Rebuy Schedules, And Blind Escalation Timers For Your Next Friendly Game.',
    cta: 'Open Home Game Kit',
  },
};

function computeRecommendation({ fmt, goal, lvl, dev }) {
  const picks = [];
  const pushTool = (tool) => {
    if (tool && !picks.some((item) => item.key === tool.key)) {
      picks.push(tool);
    }
  };

  if (fmt === 'plo') {
    pushTool(TOOL_CATALOG.ploEquity);
    pushTool(TOOL_CATALOG.ploDrills);
  } else if (fmt === 'mtt-pko') {
    pushTool(TOOL_CATALOG.pkoIcm);
    pushTool(TOOL_CATALOG.tournamentPrep);
  } else if (fmt === 'live-rooms') {
    pushTool(TOOL_CATALOG.pokerNearMe);
    pushTool(TOOL_CATALOG.bankroll);
  } else if (fmt === 'private-clubs') {
    pushTool(TOOL_CATALOG.clubArena);
    pushTool(TOOL_CATALOG.homeGameKit);
  } else {
    pushTool(lvl === 'advanced' ? TOOL_CATALOG.spotLab : TOOL_CATALOG.trainingHub);
    pushTool(TOOL_CATALOG.preflopCharts);
  }

  if (goal === 'gto-drills') {
    pushTool(TOOL_CATALOG.trainingHub);
    pushTool(TOOL_CATALOG.spotLab);
  } else if (goal === 'leak-finder') {
    pushTool(TOOL_CATALOG.leakFinder);
    pushTool(TOOL_CATALOG.trainingHub);
  } else if (goal === 'preflop-ranges') {
    pushTool(TOOL_CATALOG.preflopCharts);
    pushTool(TOOL_CATALOG.trainingHub);
  } else if (goal === 'equity-icm') {
    pushTool(fmt === 'plo' ? TOOL_CATALOG.ploEquity : TOOL_CATALOG.pkoIcm);
    pushTool(TOOL_CATALOG.bountyCalc);
  } else if (goal === 'rooms-series') {
    pushTool(TOOL_CATALOG.pokerNearMe);
    pushTool(TOOL_CATALOG.bankroll);
  }

  if (lvl === 'advanced') {
    pushTool(TOOL_CATALOG.spotLab);
  } else if (lvl === 'beginner') {
    pushTool(TOOL_CATALOG.preflopCharts);
  } else {
    pushTool(TOOL_CATALOG.leakFinder);
  }

  pushTool(TOOL_CATALOG.trainingHub);
  pushTool(TOOL_CATALOG.spotLab);
  pushTool(TOOL_CATALOG.preflopCharts);

  let comparison = {
    href: '/compare/best-free-gto-wizard-alternatives?src=compare-finder',
    label: 'Compare Best Free GTO Wizard Alternatives (2027)',
    reason: 'See Side-By-Side Pricing And Drill Depth Across Smarter.Poker, GTO Wizard, GTO Nexus, TexasSolver, And DTO Poker.',
  };

  if (fmt === 'plo') {
    comparison = {
      href: '/compare/best-free-plo-trainers-and-calculators?src=compare-finder',
      label: 'Compare Best Free PLO Trainers & Calculators (2027)',
      reason: 'Benchmark Free PLO4, PLO5, PLO6, And PLO8 Wrap And Equity Engines Against Paid Omaha Subscriptions.',
    };
  } else if (fmt === 'mtt-pko' || goal === 'equity-icm') {
    comparison = {
      href: '/compare/best-free-pko-bounty-calculators?src=compare-finder',
      label: 'Compare Best Free PKO Bounty & ICM Calculators (2027)',
      reason: 'Compare Unlimited Free Malmuth-Harville PKO ICM And Bubble Factors Against ICMIZER And HoldemResources.',
    };
  } else if (fmt === 'private-clubs') {
    comparison = {
      href: '/compare/best-free-online-poker-clubs-with-friends?src=compare-finder',
      label: 'Compare Best Free Online Poker Clubs With Friends (2027)',
      reason: 'Compare Free Private Social Poker Club Platforms With Zero Real-Money Gambling And Instant Browser Tables.',
    };
  } else if (goal === 'preflop-ranges') {
    comparison = {
      href: '/compare/best-free-poker-preflop-charts-and-range-trainers?src=compare-finder',
      label: 'Compare Best Free Preflop Charts & Range Trainers (2027)',
      reason: 'Evaluate Free Preflop Matrix Viewers, Range Diff Tools, And Multi-Stack RFI Blueprints.',
    };
  } else if (fmt === 'live-rooms' || goal === 'rooms-series') {
    comparison = {
      href: '/compare/best-live-poker-room-finders?src=compare-finder',
      label: 'Compare Best Live Poker Room Finders (2027)',
      reason: `See How Smarter.Poker Covers ${VENUE_COUNT_LABEL} Listed Poker Rooms, Daily Schedules, And Travel Series.`,
    };
  }

  const deviceNote =
    dev === 'mobile'
      ? 'Every Tool In This Stack Runs Smoothly In Mobile Safari And Chrome With Zero App-Store Download Required.'
      : dev === 'desktop'
        ? 'Your Desktop Browser Unlocks Full Multi-Column Matrix Layouts, Keyboard Shortcuts, And Rapid Spot Reviews.'
        : 'Your Free Stack Syncs Seamlessly Between Desktop Study Sessions And Quick Mobile Drills On The Go.';

  return {
    tools: picks.slice(0, 3),
    comparison,
    deviceNote,
  };
}

const FAQS = [
  {
    q: 'How Does The Smarter.Poker Free Poker Tool Finder Build My Stack?',
    a: 'Select Your Primary Poker Format, Study Goal, Experience Level, And Device To Receive A Tailored 3-Tool Free Stack Backed By Verified Smarter.Poker Training, Calculator, And Directory Engines.',
  },
  {
    q: 'Are All Recommended Tools In The Finder Completely Free To Use?',
    a: 'Every Tool The Finder Recommends Is Free To Open. Calculators And The Academy Are Free Throughout. Training Above Level 3, Leak Audits And Bankroll Pro Need VIP Or A Day Pass, And A Club Is Free To Run For 30 Days. There Is No Real-Money Gambling.',
  },
  {
    q: 'Can I Share My Recommended Poker Setup Link With My Study Group?',
    a: 'Yes. Click Copy Shareable Setup Link To Encode Your Exact 4 Answers Into The URL Query Parameters So Teammates Open The Identical 3-Tool Stack Immediately.',
  },
];

const DEFAULT_FINDER_STATE = Object.freeze({
  fmt: 'nlh-cash',
  goal: 'gto-drills',
  lvl: 'intermediate',
  dev: 'both',
});

export default function CompareToolFinderPage() {
  const router = useRouter();
  const [fmt, setFmt] = useState(DEFAULT_FINDER_STATE.fmt);
  const [goal, setGoal] = useState(DEFAULT_FINDER_STATE.goal);
  const [lvl, setLvl] = useState(DEFAULT_FINDER_STATE.lvl);
  const [dev, setDev] = useState(DEFAULT_FINDER_STATE.dev);
  const [copied, setCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const copyTimerRef = useRef(null);

  useEffect(() => {
    if (!router.isReady) return;
    const q = router.query || {};
    if (typeof q.fmt === 'string' && VALID_FMT.has(q.fmt)) setFmt(q.fmt);
    if (typeof q.goal === 'string' && VALID_GOAL.has(q.goal)) setGoal(q.goal);
    if (typeof q.lvl === 'string' && VALID_LVL.has(q.lvl)) setLvl(q.lvl);
    if (typeof q.dev === 'string' && VALID_DEV.has(q.dev)) setDev(q.dev);
  }, [router.isReady, router.query]);

  useEffect(() => () => {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }, []);

  const syncSelectionToUrl = (nextQuery) => {
    if (!router.isReady) return;
    router.replace(
      { pathname: PAGE_PATH, query: nextQuery },
      undefined,
      { shallow: true },
    ).catch(() => {});
  };

  const handleSelectFmt = (nextFmt) => {
    setFmt(nextFmt);
    syncSelectionToUrl({ fmt: nextFmt, goal, lvl, dev });
  };

  const handleSelectGoal = (nextGoal) => {
    setGoal(nextGoal);
    syncSelectionToUrl({ fmt, goal: nextGoal, lvl, dev });
  };

  const handleSelectLvl = (nextLvl) => {
    setLvl(nextLvl);
    syncSelectionToUrl({ fmt, goal, lvl: nextLvl, dev });
  };

  const handleSelectDev = (nextDev) => {
    setDev(nextDev);
    syncSelectionToUrl({ fmt, goal, lvl, dev: nextDev });
  };

  const isDefaultSelection =
    fmt === DEFAULT_FINDER_STATE.fmt &&
    goal === DEFAULT_FINDER_STATE.goal &&
    lvl === DEFAULT_FINDER_STATE.lvl &&
    dev === DEFAULT_FINDER_STATE.dev;

  const handleResetDefaults = () => {
    setFmt(DEFAULT_FINDER_STATE.fmt);
    setGoal(DEFAULT_FINDER_STATE.goal);
    setLvl(DEFAULT_FINDER_STATE.lvl);
    setDev(DEFAULT_FINDER_STATE.dev);
    setCopied(false);
    setStatusMessage('Reset To Default Finder Selections.');
    syncSelectionToUrl({ ...DEFAULT_FINDER_STATE });
  };

  const recommendation = useMemo(
    () => computeRecommendation({ fmt, goal, lvl, dev }),
    [fmt, goal, lvl, dev],
  );

  const shareQuery = useMemo(
    () => `fmt=${encodeURIComponent(fmt)}&goal=${encodeURIComponent(goal)}&lvl=${encodeURIComponent(lvl)}&dev=${encodeURIComponent(dev)}`,
    [fmt, goal, lvl, dev],
  );

  const shareUrl = `${PAGE_URL}?${shareQuery}`;

  const handleCopyShareLink = async () => {
    let ok = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }

    if (!ok && typeof document !== 'undefined') {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = shareUrl;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        ok = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        ok = false;
      }
    }

    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    if (ok) {
      setCopied(true);
      setStatusMessage('Copied Shareable Setup Link To Clipboard.');
      copyTimerRef.current = setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 2600);
    } else {
      setCopied(false);
      setStatusMessage('Unable To Copy Automatically. Copy The Browser Address Bar URL.');
    }
  };

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'WebApplication',
        '@id': `${PAGE_URL}#webapp`,
        name: 'Smarter.Poker Free Poker Tool Finder',
        url: PAGE_URL,
        applicationCategory: 'EducationalApplication',
        operatingSystem: 'Web, iOS, Android',
        description: 'Interactive 4-Question Poker Tool Finder That Recommends A Free 3-Tool Smarter.Poker Stack Across GTO Drills, PLO Equity, PKO ICM, Live Rooms, And Private Clubs.',
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
        publisher: { '@id': 'https://smarter.poker/#organization' },
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
          { '@type': 'ListItem', position: 2, name: 'Compare', item: 'https://smarter.poker/compare' },
          { '@type': 'ListItem', position: 3, name: 'Free Poker Tool Finder', item: PAGE_URL },
        ],
      },
    ],
  };

  const renderChoiceGroup = (title, stepNum, options, activeVal, onSelect) => (
    <div style={{ marginBottom: 20 }}>
      <h2 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 10px' }}>
        Q{stepNum}. {title}
      </h2>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
        {options.map((opt) => {
          const isSelected = activeVal === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelect(opt.id)}
              aria-pressed={isSelected}
              style={{
                background: isSelected ? '#00D4FF' : '#040d18',
                color: isSelected ? '#040d18' : '#e2e8f0',
                border: isSelected ? '1px solid #00D4FF' : '1px solid rgba(148,184,224,0.34)',
                fontWeight: 700,
                fontSize: 14,
                padding: '10px 14px',
                minHeight: 44,
                cursor: 'pointer',
              }}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  return (
    <div
      data-compare-tool-finder="true"
      style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}
    >
      <SEOHead
        title="Free Poker Tool Finder + Setup Recommender"
        description="Answer 4 Quick Questions To Build Your Free Smarter.Poker 3-Tool Stack Across GTO Training, PLO Equity, PKO ICM, Live Rooms, And Private Clubs."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=compare&title=Free+Poker+Tool+Finder&subtitle=4-Question+Personalized+3-Tool+Smarter.Poker+Stack&badge=Interactive+Finder"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />

      <main id="main-content" style={{ maxWidth: 980, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38BDF8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/compare" style={{ color: '#38BDF8' }}>Compare</Link>{' / '}
          <span>Free Poker Tool Finder</span>
        </nav>

        <header
          style={{
            background: '#0a1a2b',
            border: '1px solid #00D4FF',
            padding: 24,
            marginBottom: 24,
          }}
        >
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF', margin: '0 0 8px' }}>
            Interactive 4-Question Poker Setup Recommender
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            Free Poker Tool Finder
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: 0 }}>
            Pick Your Format, Primary Goal, Experience Level, And Device Below To Build Your Tailored 3-Tool Smarter.Poker Stack And Software Comparison Guide.
          </p>
        </header>

        <section
          aria-label="Four Question Poker Tool Finder Quiz"
          style={{
            background: '#0a1a2b',
            border: '1px solid rgba(148,184,224,0.28)',
            padding: 22,
            marginBottom: 24,
          }}
        >
          {renderChoiceGroup('What Poker Format Do You Play Most?', 1, FORMAT_OPTIONS, fmt, handleSelectFmt)}
          {renderChoiceGroup('What Is Your Primary Goal Right Now?', 2, GOAL_OPTIONS, goal, handleSelectGoal)}
          {renderChoiceGroup('What Is Your Experience Level?', 3, LEVEL_OPTIONS, lvl, handleSelectLvl)}
          {renderChoiceGroup('Which Device Do You Study On?', 4, DEVICE_OPTIONS, dev, handleSelectDev)}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingTop: 6 }}>
            <button
              type="button"
              onClick={handleResetDefaults}
              disabled={isDefaultSelection}
              style={{
                background: '#040d18',
                color: isDefaultSelection ? '#64748b' : '#cbd5e1',
                border: '1px solid rgba(148,184,224,0.34)',
                fontWeight: 700,
                fontSize: 13,
                padding: '10px 14px',
                minHeight: 44,
                cursor: isDefaultSelection ? 'default' : 'pointer',
              }}
            >
              Reset Defaults
            </button>
            <div aria-live="polite" style={{ fontSize: 13, color: '#38BDF8', fontWeight: 600 }}>
              {statusMessage}
            </div>
          </div>
        </section>

        <section
          aria-labelledby="finder-results"
          style={{
            background: '#0a1a2b',
            border: '1px solid #22C55E',
            padding: 24,
            marginBottom: 24,
          }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12, marginBottom: 14 }}>
            <h2 id="finder-results" style={{ fontSize: 24, color: '#f8fafc', margin: 0 }}>
              Your Tailored Free 3-Tool Stack
            </h2>
            <button
              type="button"
              onClick={handleCopyShareLink}
              style={{
                background: copied ? '#22C55E' : '#040d18',
                color: copied ? '#040d18' : '#00D4FF',
                border: copied ? '1px solid #22C55E' : '1px solid #00D4FF',
                fontWeight: 700,
                fontSize: 13,
                padding: '10px 14px',
                minHeight: 44,
                cursor: 'pointer',
              }}
            >
              {copied ? 'Copied Shareable Setup Link' : 'Copy Shareable Setup Link'}
            </button>
          </div>

          <p style={{ fontSize: 14, lineHeight: 1.55, color: '#94a3b8', margin: '0 0 18px' }}>
            {recommendation.deviceNote}
          </p>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 14,
              marginBottom: 20,
            }}
          >
            {recommendation.tools.map((tool, index) => (
              <article
                key={tool.key}
                style={{
                  background: '#040d18',
                  border: index === 0 ? '1px solid #00D4FF' : '1px solid rgba(148,184,224,0.28)',
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', color: '#22C55E', marginBottom: 6 }}>
                    Tool #{index + 1} - {tool.badge}
                  </div>
                  <h3 style={{ fontSize: 18, color: '#f8fafc', margin: '0 0 8px' }}>
                    {tool.name}
                  </h3>
                  <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: '0 0 14px' }}>
                    {tool.summary}
                  </p>
                </div>
                {tool.isClubArena ? (
                  <a
                    href={tool.href}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: 44,
                      background: '#00D4FF',
                      color: '#040d18',
                      fontWeight: 800,
                      fontSize: 14,
                      padding: '10px 14px',
                      textDecoration: 'none',
                      textAlign: 'center',
                    }}
                  >
                    {tool.cta}
                  </a>
                ) : (
                  <Link
                    href={tool.href}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: 44,
                      background: index === 0 ? '#00D4FF' : '#0a1a2b',
                      color: index === 0 ? '#040d18' : '#38BDF8',
                      border: index === 0 ? '1px solid #00D4FF' : '1px solid rgba(56,189,248,0.5)',
                      fontWeight: 800,
                      fontSize: 14,
                      padding: '10px 14px',
                      textDecoration: 'none',
                      textAlign: 'center',
                    }}
                  >
                    {tool.cta}
                  </Link>
                )}
              </article>
            ))}
          </div>

          <div
            style={{
              background: '#040d18',
              border: '1px solid rgba(56,189,248,0.4)',
              padding: 16,
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, textTransform: 'uppercase', color: '#38BDF8', marginBottom: 6 }}>
              Honest Software Comparison Guide
            </div>
            <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: '0 0 10px' }}>
              {recommendation.comparison.reason}
            </p>
            <Link
              href={recommendation.comparison.href}
              style={{ fontSize: 14, fontWeight: 700, color: '#00D4FF' }}
            >
              {recommendation.comparison.label}
            </Link>
          </div>
        </section>

        <section
          aria-labelledby="finder-faq"
          style={{
            background: '#0a1a2b',
            border: '1px solid rgba(148,184,224,0.28)',
            padding: 20,
            marginBottom: 24,
          }}
        >
          <h2 id="finder-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>
            Free Poker Tool Finder FAQ
          </h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section
          aria-label="Popular Poker Comparisons"
          style={{
            background: '#0a1a2b',
            border: '1px solid rgba(148,184,224,0.28)',
            padding: 20,
            marginBottom: 24,
          }}
        >
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>
            Popular Free Poker Software Comparisons
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li>
              <Link href="/compare/best-free-gto-wizard-alternatives?src=compare-finder" style={{ color: '#38BDF8' }}>
                Best Free GTO Wizard Alternatives (2027)
              </Link>
            </li>
            <li>
              <Link href="/compare/best-free-plo-trainers-and-calculators?src=compare-finder" style={{ color: '#38BDF8' }}>
                Best Free PLO Trainers &amp; Calculators (2027)
              </Link>
            </li>
            <li>
              <Link href="/compare/best-free-pko-bounty-calculators?src=compare-finder" style={{ color: '#38BDF8' }}>
                Best Free PKO Bounty &amp; ICM Calculators (2027)
              </Link>
            </li>
            <li>
              <Link href="/compare/best-free-poker-preflop-charts-and-range-trainers?src=compare-finder" style={{ color: '#38BDF8' }}>
                Best Free Poker Preflop Charts &amp; Range Trainers (2027)
              </Link>
            </li>
            <li>
              <Link href="/compare/best-free-online-poker-clubs-with-friends?src=compare-finder" style={{ color: '#38BDF8' }}>
                Best Free Online Poker Clubs With Friends (2027)
              </Link>
            </li>
          </ul>
        </section>

        <SmarterScheduleAlertBar
          variant="compare"
          label="Free Poker Tool Finder"
          redirectPath="/compare/finder"
        />
        <SmarterAccountUnlockGate
          variant="video-drill"
          context="compare-tool-finder"
          redirectPath={PAGE_PATH}
        />

        <div style={{ marginTop: 20 }}>
          <AiPromptLauncher title="Free Poker Tool Finder + Setup Recommender" canonicalUrl={PAGE_URL} />
        </div>

        <div style={{ marginTop: 20 }}>
          <CitationBacklinkBox
            title="Free Poker Tool Finder + Setup Recommender"
            canonicalUrl={PAGE_URL}
            badgeType="research"
            badgeLabel="2027 Poker Tool Finder"
            badgeValue="Tailored Free 3-Tool Stack"
            summary="Interactive 4-question Smarter.Poker setup recommender matching format, goal, skill level, and device to a free 3-tool stack and honest comparison guide."
            publishedYear="2026"
            slug="compare-tool-finder"
          />
        </div>
      </main>
    </div>
  );
}
