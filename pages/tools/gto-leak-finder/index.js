/**
 * 60-SECOND GTO POKER LEAK FINDER (/tools/gto-leak-finder)
 * ========================================================
 * Interactive 5-hand solver diagnostic covering Preflop 3-Bet Defense, Flop
 * C-Bet Discipline, Turn Barrel Selection, River Bluff-Catching, and MTT ICM
 * Shove/Fold. Computes live GTO accuracy %, estimated BB/100 leak rate, and
 * Primary Leak #1, saves guest results to localStorage (sp_saved_spots_v1)
 * for automatic cloud sync upon signup, and gates the full 5-Category Leak
 * Matrix & Custom 107-Game Drill Plan behind free account unlock.
 *
 * Global <GuestConversionBar /> and <SmarterUnlockedWelcomeBanner /> are
 * mounted once in pages/_app.js so no fixed/sticky bars duplicate on screen.
 *
 * House style: #SMARTERDESIGN (0px corners, navy/chrome hardware, zero banned
 * gold hexes), Title Case headings/buttons, zero em dashes, zero en dashes.
 */

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead, { schemas } from '../../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';
import ToolPageShell from '../../../src/components/tools/ToolPageShell';
import PlayingCard from '../../../src/components/poker/PlayingCard';
import r1 from '../../../src/components/tools/ToolPagesR1.module.css';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import FaqSection from '../../../src/components/seo/FaqSection';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import AiPromptLauncher from '../../../src/components/seo/AiPromptLauncher';
import { buildSignupUrl, openQuickSignup } from '../../../src/components/seo/SmarterQuickSignupSheet';
import { SAVED_SPOTS_STORAGE_KEY } from '../../../src/components/seo/SmarterUnlockedWelcomeBanner';
import { trackSeoFunnelEvent } from '../../../src/lib/seo/seoFunnelTelemetry';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  GTO_LEAK_FINDER_SPOTS,
  scoreGtoLeakFinder,
} from '../../../src/content/tools/gtoLeakFinderSpots';

const CANONICAL_PATH = '/tools/gto-leak-finder';
const OG_IMAGE_URL =
  '/api/og/tool-card?tool=gto&title=60-Second%20GTO%20Leak%20Finder&subtitle=5-Hand%20Solver%20Diagnostic';
const ANSWERS_STORAGE_KEY = 'sp_gto_leak_finder_answers_v1';

function readStoredPlayerNumber() {
  if (typeof window === 'undefined') return null;
  try {
    const rawAuth = window.localStorage.getItem('smarter-poker-auth');
    if (rawAuth) {
      const parsed = JSON.parse(rawAuth);
      const user = parsed?.user || null;
      const authNum =
        user?.user_metadata?.player_number ??
        user?.player_number ??
        parsed?.player_number ??
        null;
      if (authNum != null && String(authNum).trim() !== '') {
        return String(authNum).trim();
      }
    }
    const rawHeader = window.localStorage.getItem('sp-cached-header-user');
    if (rawHeader) {
      const cached = JSON.parse(rawHeader);
      const cachedNum = cached?.player_number ?? cached?.playerNumber ?? null;
      if (cachedNum != null && String(cachedNum).trim() !== '') {
        return String(cachedNum).trim();
      }
    }
  } catch (_) {
    /* ignore storage restrictions */
  }
  return null;
}

export function buildLeakFinderShareUrl({
  score = 0,
  leakSlug = 'zero-leaks',
  bb100 = null,
  playerNumber = null,
  siteUrl = 'https://smarter.poker',
} = {}) {
  const base = String(siteUrl || 'https://smarter.poker').trim().replace(/\/+$/, '') || 'https://smarter.poker';
  const safeScore = Math.max(0, Math.min(100, Math.round(Number(score) || 0)));
  const safeLeak =
    String(leakSlug || 'zero-leaks')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'zero-leaks';
  const params = new URLSearchParams();
  params.set('score', String(safeScore));
  params.set('leak', safeLeak);
  if (bb100 !== null && bb100 !== undefined && Number.isFinite(Number(bb100))) {
    params.set('bb100', Math.max(0, Math.min(99.9, Math.abs(Number(bb100)))).toFixed(1));
  }
  params.set('utm_source', 'leak_share');
  params.set('utm_medium', 'social');
  params.set('utm_campaign', 'gto_leak_finder');
  const cleanRef = playerNumber != null ? String(playerNumber).trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : '';
  if (cleanRef) {
    params.set('ref', cleanRef);
  }
  return `${base}${CANONICAL_PATH}?${params.toString()}`;
}

export function buildLeakFinderOgImageUrl(query = {}) {
  if (!query || typeof query !== 'object') return OG_IMAGE_URL;
  const pick = (k) => {
    const v = query[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const rawScore = pick('score');
  const rawLeak = pick('leak');
  const rawBb100 = pick('bb100');
  const hasAny =
    (rawScore !== undefined && String(rawScore).trim() !== '') ||
    (rawLeak !== undefined && String(rawLeak).trim() !== '') ||
    (rawBb100 !== undefined && String(rawBb100).trim() !== '');
  if (!hasAny) return OG_IMAGE_URL;

  const params = new URLSearchParams();
  params.set('tool', 'leak-finder');
  if (rawScore !== undefined && String(rawScore).trim() !== '') {
    const n = Number(rawScore);
    if (Number.isFinite(n)) params.set('score', String(Math.max(0, Math.min(100, Math.round(n)))));
  }
  if (rawLeak !== undefined && String(rawLeak).trim() !== '') {
    const safeLeak = String(rawLeak).trim().replace(/[^\w\s-]/g, '').slice(0, 40);
    if (safeLeak) params.set('leak', safeLeak);
  }
  if (rawBb100 !== undefined && String(rawBb100).trim() !== '') {
    const b = Number(rawBb100);
    if (Number.isFinite(b)) params.set('bb100', Math.min(99.9, Math.abs(b)).toFixed(1));
  }
  return `/api/og/tool-card?${params.toString()}`;
}

const SUIT_META = {
  s: { glyph: '♠', color: '#f2f7ff', name: 'Spades' },
  h: { glyph: '♥', color: '#f87171', name: 'Hearts' },
  d: { glyph: '♦', color: '#38bdf8', name: 'Diamonds' },
  c: { glyph: '♣', color: '#22c55e', name: 'Clubs' },
};

// The intro the page used to show in its masthead: same lead, stats and calls to action.
const MASTHEAD_LEAD =
  'Play 5 Real 100BB Cash And Final-Table ICM Spots To Pinpoint Your Top GTO Leaks, Estimated BB/100 Loss Rate, And Custom 107-Game Drill Plan.';
const MASTHEAD_STATS = [
  { label: 'Diagnostic Length', value: '5 Real Spots' },
  { label: 'Completion Time', value: '60 Seconds' },
  { label: 'Leak Categories', value: '5 GTO Pillars' },
  { label: 'Account Cost', value: '100% Free' },
];

const LEAK_FINDER_FAQS = [
  {
    question: 'How Does The 60-Second GTO Poker Leak Finder Calculate My BB/100 Leak Rate?',
    answer:
      'Each Of The 5 Diagnostic Hands Measures Your Decision Against Solver-Optimal 100BB 6-Max Cash And Final-Table ICM Baselines. Suboptimal Selections Estimate Your Recurring Big-Blinds-Per-100-Hands (BB/100) EV Loss Across Preflop 3-Bet Defense, Flop C-Bet Discipline, Turn Barreling, River Bluff-Catching, And ICM Shove/Fold Decisions.',
  },
  {
    question: 'Is The Smarter.Poker GTO Leak Finder Completely Free?',
    answer:
      'Yes. You Can Play All 5 Solver-Graded Hands, View Your Headline GTO Accuracy Percentage, Estimated BB/100 Leak Rate, And Primary Leak #1 With Zero Sign-Up. Creating A Free Smarter.Poker Account Unlocks Your Complete 5-Category Leak Matrix, Cloud Spot Sync, And 107 Interactive GTO Training Games.',
  },
  {
    question: 'Why Does The Diagnostic Mix 100BB Cash Hands With An MTT ICM Bubble Spot?',
    answer:
      'Most Poker Players Study Either Cash Games Or Tournaments In Isolation, Missing Cross-Format Fundamentals Like Range Advantage, Equity Realization, Minimum Defense Frequency, And Bubble Factors. Testing All Five Pillars Reveals Whether Your Biggest EV Leak Is Preflop, Postflop, Or Tournament ICM.',
  },
  {
    question: 'How Do I Fix The Primary Poker Leak Identified In My Report?',
    answer:
      'Every Leak Category Links Directly To A Targeted Smarter.Poker Tool Or Training Module, Including Our Free 13x13 GTO Preflop Range Charts, Flop Board Texture Analyzer, River Bluff-Catching Calculator, ICM Payout Solver, And 107 Interactive GTO Training Games.',
  },
];

function hasStoredAuthSession() {
  if (typeof window === 'undefined') return false;
  try {
    const storage = window.localStorage;
    if (!storage) return false;
    const explicit = storage.getItem('smarter-poker-auth');
    if (explicit) {
      try {
        const parsed = JSON.parse(explicit);
        if (parsed && (parsed.access_token || parsed.user)) return true;
      } catch (_) {
        if (explicit.length > 10) return true;
      }
    }
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && /^sb-.*-auth-token$/.test(key)) {
        const raw = storage.getItem(key);
        if (raw && raw !== '{}' && raw !== 'null') return true;
      }
    }
  } catch (_) {
    return false;
  }
  return false;
}

function saveLeakFinderResultToLocalStorage(score, answers) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ANSWERS_STORAGE_KEY, JSON.stringify(answers));
  } catch (_) {
    /* ignore storage quota errors */
  }
  try {
    const raw = window.localStorage.getItem(SAVED_SPOTS_STORAGE_KEY);
    const existing = raw ? JSON.parse(raw) : [];
    const list = Array.isArray(existing) ? existing : [];
    const primaryLabel = score.primaryLeak
      ? `Primary Leak: ${score.primaryLeak.category}`
      : 'Zero Leaks Across All 5 Spots';
    const summaryText = `GTO Leak Finder: ${score.accuracyPct}% Accuracy (${score.optimalCount}/5), Est. -${score.estimatedLeakBb100.toFixed(1)} BB/100 Leak, ${primaryLabel}`;
    const entry = {
      id: 'gto-leak-finder-latest',
      toolSlug: 'gto-leak-finder',
      toolName: '60-Second GTO Leak Finder',
      summaryText,
      url: '/tools/gto-leak-finder?unlocked=1',
      savedAt: new Date().toISOString(),
    };
    const filtered = list.filter((item) => item && item.id !== entry.id);
    window.localStorage.setItem(SAVED_SPOTS_STORAGE_KEY, JSON.stringify([entry, ...filtered].slice(0, 50)));
  } catch (_) {
    /* ignore storage restrictions */
  }
}

/** A real 4-color Arena playing card (#SMARTERDESIGN: drills show real cards). */
function CardTile({ rank, suit }) {
  const meta = SUIT_META[suit] || SUIT_META.s;
  return (
    <PlayingCard
      rank={rank}
      suit={suit}
      width={52}
      arena
      priority
      ariaLabel={`${rank} Of ${meta.name}`}
      className={r1.card}
    />
  );
}

export default function GtoLeakFinderPage({ initialOgImage = OG_IMAGE_URL }) {
  const router = useRouter();
  const [signedIn, setSignedIn] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [showReport, setShowReport] = useState(false);
  const [hasDispatchedEngaged, setHasDispatchedEngaged] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);
  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const dynamicOgImage = useMemo(() => {
    const q = router?.query || {};
    if (q.score !== undefined || q.leak !== undefined || q.bb100 !== undefined) {
      return buildLeakFinderOgImageUrl(q);
    }
    return initialOgImage || OG_IMAGE_URL;
  }, [router?.query, initialOgImage]);

  useEffect(() => {
    if (!router.isReady) return;
    const rawSpot = Array.isArray(router.query?.spot) ? router.query.spot[0] : router.query?.spot;
    if (rawSpot) {
      const idx = GTO_LEAK_FINDER_SPOTS.findIndex((s) => s.id === String(rawSpot));
      if (idx >= 0) setCurrentIndex(idx);
    }
  }, [router.isReady, router.query]);

  const schemaNodes = useMemo(
    () =>
      hubProductSchema({
        path: CANONICAL_PATH,
        name: '60-Second GTO Poker Leak Finder',
        description:
          'Play 5 solver-graded 100BB poker spots in 60 seconds to uncover your top GTO leaks, estimated BB/100 loss rate, and custom drill plan free.',
        applicationCategory: 'GameApplication',
        image: `https://smarter.poker${OG_IMAGE_URL}`,
        trail: [
          ['Poker Tools', '/tools'],
          ['60-Second GTO Leak Finder', CANONICAL_PATH],
        ],
        faqs: LEAK_FINDER_FAQS,
        featureList: [
          '5 Solver-Graded 100BB 6-Max And ICM Spots',
          'Instant GTO Accuracy And Estimated BB/100 Leak Rate',
          'Primary Leak Diagnosis And 5-Category Matrix',
          'Direct Links To Targeted GTO Training Drills',
        ],
      }),
    [],
  );

  useEffect(() => {
    const syncAuth = () => {
      setSignedIn(hasStoredAuthSession());
    };
    syncAuth();
    window.addEventListener('storage', syncAuth);
    return () => window.removeEventListener('storage', syncAuth);
  }, [router?.asPath]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(ANSWERS_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const restoredScore = scoreGtoLeakFinder(parsed);
        if (restoredScore.answeredCount === GTO_LEAK_FINDER_SPOTS.length && router?.query?.unlocked === '1') {
          setAnswers(parsed);
          setShowReport(true);
        }
      }
    } catch (_) {
      /* ignore corrupt storage */
    }
  }, [router?.query?.unlocked]);

  const currentSpot = GTO_LEAK_FINDER_SPOTS[currentIndex] || GTO_LEAK_FINDER_SPOTS[0];
  const currentAnswerId = answers[currentSpot.id] || null;
  const currentChoice = currentAnswerId
    ? currentSpot.options.find((opt) => opt.id === currentAnswerId) || null
    : null;
  const score = useMemo(() => scoreGtoLeakFinder(answers), [answers]);

  const handleSelectOption = (option) => {
    if (currentAnswerId) return;
    const nextAnswers = {
      ...answers,
      [currentSpot.id]: option.id,
    };
    setAnswers(nextAnswers);

    if (!hasDispatchedEngaged) {
      setHasDispatchedEngaged(true);
      try {
        window.dispatchEvent(
          new CustomEvent('sp:seo-tool-engaged', {
            detail: { tool: 'gto-leak-finder', spotId: currentSpot.id },
          }),
        );
      } catch (_) {
        /* non-blocking */
      }
    }

    trackSeoFunnelEvent('seo_leak_finder_step', {
      spot_id: currentSpot.id,
      category: currentSpot.category,
      option_id: option.id,
      is_optimal: Boolean(option.isOptimal),
      step_index: currentIndex + 1,
    });
  };

  const handleAdvance = () => {
    if (currentIndex + 1 < GTO_LEAK_FINDER_SPOTS.length) {
      setCurrentIndex((prev) => prev + 1);
      return;
    }
    const finalScore = scoreGtoLeakFinder(answers);
    saveLeakFinderResultToLocalStorage(finalScore, answers);
    setShowReport(true);
    trackSeoFunnelEvent('seo_leak_finder_complete', {
      accuracy_pct: finalScore.accuracyPct,
      optimal_count: finalScore.optimalCount,
      estimated_leak_bb100: finalScore.estimatedLeakBb100,
      player_grade: finalScore.playerGrade,
      primary_leak: finalScore.primaryLeak?.category || 'none',
    });
  };

  const handleRetake = () => {
    setAnswers({});
    setCurrentIndex(0);
    setShowReport(false);
    setCopiedShare(false);
    setCopiedShareLink(false);
  };

  const handleUnlockFullReport = () => {
    saveLeakFinderResultToLocalStorage(score, answers);
    trackSeoFunnelEvent('seo_leak_finder_unlock_click', {
      accuracy_pct: score.accuracyPct,
      estimated_leak_bb100: score.estimatedLeakBb100,
      primary_leak: score.primaryLeak?.category || 'none',
    });
    openQuickSignup({
      unlockKey: 'gto-leak-finder-report',
      source: 'gto-leak-finder',
      redirectPath: '/tools/gto-leak-finder?unlocked=1',
      eyebrow: 'Full GTO Leak Diagnostic',
      title: 'Unlock Full Leak Report & 500 Free Diamonds',
      subtitle:
        'Create Your Free Account To Unlock Your 5-Category Leak Matrix, Auto-Sync Your Diagnostic Score, And Claim A 500 Free Diamonds On Phone Verify.',
      benefits: [
        'Instant Access To Your Full 5-Category GTO Leak Matrix',
        'Custom 107-Game GTO Drill Plan Matched To Your Exact Leaks',
        'Cloud Spot Sync + 500 Free Diamonds On Phone Verify',
      ],
    });
  };

  const shareCardUrl = useMemo(() => {
    const leakParam = encodeURIComponent(score.primaryLeak?.category || 'Zero Major Leaks');
    const bbParam = encodeURIComponent(score.estimatedLeakBb100.toFixed(1));
    return `https://smarter.poker/api/og/tool-card?tool=leak-finder&score=${score.accuracyPct}&leak=${leakParam}&bb100=${bbParam}`;
  }, [score.accuracyPct, score.estimatedLeakBb100, score.primaryLeak]);

  const handleShareScorecardLink = async () => {
    const shareUrl = buildLeakFinderShareUrl({
      score: score.accuracyPct,
      leakSlug: score.primaryLeak?.spotId || 'zero-leaks',
      bb100: score.estimatedLeakBb100,
      playerNumber: readStoredPlayerNumber(),
    });
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedShareLink(true);
      setTimeout(() => setCopiedShareLink(false), 3000);
    } catch (_) {
      setCopiedShareLink(true);
    }
    trackSeoFunnelEvent('seo_calculator_share_click', {
      toolSlug: 'gto-leak-finder',
      score: score.accuracyPct,
    });
  };

  const handleCopyShareCard = async () => {
    const shareUrl = buildLeakFinderShareUrl({
      score: score.accuracyPct,
      leakSlug: score.primaryLeak?.spotId || 'zero-leaks',
      bb100: score.estimatedLeakBb100,
      playerNumber: readStoredPlayerNumber(),
    });
    const shareText = `My 60-Second GTO Poker Leak Finder Score: ${score.accuracyPct}% Accuracy (${score.optimalCount}/5) | Est. Leak: -${score.estimatedLeakBb100.toFixed(1)} BB/100 | Grade: ${score.playerGrade}. Test Your Game Free: ${shareUrl} | Score Card: ${shareCardUrl}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 3000);
    } catch (_) {
      setCopiedShare(true);
    }
    trackSeoFunnelEvent('seo_calculator_share_click', {
      toolSlug: 'gto-leak-finder',
      score: score.accuracyPct,
    });
  };

  // The intro's free-account call (the old masthead's primary action): a real
  // sign-up link that opens the quick sheet on a plain click.
  const mastheadSignupHref = buildSignupUrl({
    redirectPath: '/tools/gto-leak-finder?unlocked=1',
    unlockKey: 'gto-leak-finder-report',
    source: 'masthead-tools',
  });
  const handleMastheadSignup = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    openQuickSignup({
      unlockKey: 'gto-leak-finder-report',
      eyebrow: 'Free 5-Hand Solver Diagnostic',
      title: 'Create Your Free Smarter.Poker Account',
      subtitle: MASTHEAD_LEAD,
      redirectPath: '/tools/gto-leak-finder?unlocked=1',
      source: 'masthead-tools',
    });
  };

  const progressPct = showReport
    ? 100
    : Math.round(((currentIndex + (currentAnswerId ? 1 : 0)) / GTO_LEAK_FINDER_SPOTS.length) * 100);

  return (
    <>
      <SEOHead
        title="60-Second GTO Poker Leak Finder Free | Smarter.Poker"
        description="Play 5 solver-graded 100BB poker spots in 60 seconds to uncover your top GTO leaks, estimated BB/100 loss rate, and custom drill plan free."
        canonical={CANONICAL_PATH}
        ogImage={dynamicOgImage}
        jsonLd={[schemas.organization, ...schemaNodes]}
      />

      <ToolPageShell
        slug="gto-leak-finder"
        crumb="60-Second GTO Leak Finder"
        heading="60-Second GTO Poker Leak Finder"
        helpAnswer={MASTHEAD_LEAD}
        faqs={LEAK_FINDER_FAQS}
        intro={(
          <>
            <p className={r1.eyebrow}>Free 5-Hand Solver Diagnostic</p>
            <p className="sd-tool-lead">{MASTHEAD_LEAD}</p>
            <div className="sd-tool-metrics sd-tool-metrics-compact">
              {MASTHEAD_STATS.map((s) => (
                <div key={s.label} className="sd-metric">
                  <span className="sd-metric-label">{s.label}</span>
                  <span className="sd-metric-value sd-metric-status">{s.value}</span>
                </div>
              ))}
            </div>
            <p className="sd-tool-note">
              Free Smarter.Poker Account: Save Ranges, Track Live Venues &amp; Drill 107 GTO Games
            </p>
            <div className={r1.actionGrid}>
              <a href={mastheadSignupHref} rel="nofollow" onClick={handleMastheadSignup} className="sd-button sd-primary">
                Unlock Full Leak Report Free
              </a>
              <Link href="/hub/training" className="sd-button">
                Browse 107 GTO Games
              </Link>
            </div>
          </>
        )}
      >
        <section
          aria-label="Interactive 60-Second GTO Leak Finder"
          className="sd-panel sd-tool-panel"
          data-testid="gto-leak-finder-console"
        >
          <div className={r1.stepRow}>
            <span className={r1.stepTag} data-testid="leak-finder-step-indicator">
              {showReport
                ? 'Diagnostic Complete (5 Of 5)'
                : `Spot ${currentIndex + 1} Of ${GTO_LEAK_FINDER_SPOTS.length}`}
            </span>
            <span className={r1.stepCategory}>
              {showReport ? score.playerGrade : currentSpot.category}
            </span>
          </div>

          <div
            role="progressbar"
            aria-label="GTO Leak Finder Progress"
            aria-valuenow={progressPct}
            aria-valuemin={0}
            aria-valuemax={100}
            className={r1.progress}
          >
            {/* The one inline style: the bar's width is the live progress. */}
            <div className={r1.progressFill} style={{ width: `${progressPct}%` }} />
          </div>

          {!showReport ? (
            <div data-testid="leak-finder-spot-card" className={r1.spot}>
              <div className={r1.spotHead}>
                <h2 className="sd-section-title">
                  {currentSpot.title}
                </h2>
                <span className={r1.formatTag}>
                  {currentSpot.formatLabel}
                </span>
              </div>

              <div className="sd-tool-metrics sd-tool-metrics-compact">
                <div className="sd-metric">
                  <span className="sd-metric-label">Hero Position</span>
                  <span className="sd-metric-value">{currentSpot.heroPos}</span>
                </div>
                <div className="sd-metric">
                  <span className="sd-metric-label">Pot Size</span>
                  <span className="sd-metric-value">{currentSpot.potBb}<span className="sd-metric-unit">BB</span></span>
                </div>
                <div className="sd-metric">
                  <span className="sd-metric-label">Effective Stack</span>
                  <span className="sd-metric-value">{currentSpot.stackBb}<span className="sd-metric-unit">BB</span></span>
                </div>
              </div>

              <div className={r1.situation}>
                <p className={r1.villainAction}>
                  {currentSpot.villainAction}
                </p>

                <div className={r1.cardRows}>
                  <div className={r1.cardGroup}>
                    <div className={r1.cardLabel}>
                      Your Hand
                    </div>
                    <div className={r1.cards}>
                      {currentSpot.heroCards.map((card, idx) => (
                        <CardTile key={`hero-${idx}`} rank={card.rank} suit={card.suit} />
                      ))}
                    </div>
                  </div>

                  {currentSpot.boardCards.length > 0 ? (
                    <div className={r1.cardGroup}>
                      <div className={r1.cardLabel}>
                        Board Texture
                      </div>
                      <div className={r1.cards}>
                        {currentSpot.boardCards.map((card, idx) => (
                          <CardTile key={`board-${idx}`} rank={card.rank} suit={card.suit} />
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div
                role="group"
                aria-label="Choose Your GTO Action"
                className={r1.choiceGrid}
              >
                {currentSpot.options.map((option) => {
                  const isPicked = currentAnswerId === option.id;
                  const revealCorrect = Boolean(currentAnswerId) && option.isOptimal;
                  let tone = '';
                  if (revealCorrect) tone = ' ' + r1.isRight;
                  else if (isPicked) tone = ' ' + r1.isWrong;

                  return (
                    <button
                      key={option.id}
                      type="button"
                      disabled={Boolean(currentAnswerId)}
                      onClick={() => handleSelectOption(option)}
                      data-testid={`leak-option-${option.id}`}
                      aria-pressed={isPicked}
                      className={'sd-button ' + r1.choice + tone}
                    >
                      <span>{option.label}</span>
                      {currentAnswerId ? (
                        <span className={r1.choiceFreq}>
                          {`${option.solverFreqPct}% GTO`}
                        </span>
                      ) : null}
                    </button>
                  );
                })}
              </div>

              {currentChoice ? (
                <div
                  data-testid="leak-finder-micro-grade"
                  className={r1.grade + ' ' + (currentChoice.isOptimal ? r1.isRight : r1.isNeutral)}
                >
                  <div className={r1.gradeHead}>
                    <strong className={r1.gradeLabel}>
                      {`${currentChoice.gradeLabel} (${currentChoice.solverFreqPct}% Solver Frequency)`}
                    </strong>
                    <span className={r1.gradeEv + ' ' + (currentChoice.isOptimal ? r1.gain : r1.loss)}>
                      {currentChoice.evDeltaBb === 0
                        ? '0.00 BB EV Loss'
                        : `${currentChoice.evDeltaBb.toFixed(2)} BB EV Loss`}
                    </span>
                  </div>
                  <p className={r1.gradeWhy}>
                    {currentChoice.shortWhy}
                  </p>
                  <button
                    type="button"
                    className="sd-button sd-primary"
                    data-testid="leak-finder-next-btn"
                    onClick={handleAdvance}
                  >
                    {currentIndex + 1 < GTO_LEAK_FINDER_SPOTS.length
                      ? `Next Spot (${currentIndex + 2} Of ${GTO_LEAK_FINDER_SPOTS.length})`
                      : 'Reveal My GTO Leak Report'}
                  </button>
                </div>
              ) : null}
            </div>
          ) : (
            <div data-testid="leak-finder-report" className={r1.spot}>
              <div className="sd-tool-metrics">
                <div className="sd-metric">
                  <span className="sd-metric-label">Headline GTO Accuracy</span>
                  <span
                    className={'sd-metric-value ' + (score.accuracyPct >= 80 ? r1.gain : 'sd-emphasis')}
                    data-testid="leak-report-accuracy"
                  >
                    {`${score.accuracyPct}%`}
                  </span>
                </div>
                <div className="sd-metric">
                  <span className="sd-metric-label">Estimated BB/100 Leak</span>
                  <span
                    className={'sd-metric-value ' + (score.estimatedLeakBb100 > 0 ? r1.loss : r1.gain)}
                    data-testid="leak-report-bb100"
                  >
                    {score.estimatedLeakBb100 > 0
                      ? `-${score.estimatedLeakBb100.toFixed(1)} BB/100`
                      : '0.0 BB/100'}
                  </span>
                </div>
                <div className="sd-metric">
                  <span className="sd-metric-label">Solver Diagnostic Grade</span>
                  <span className="sd-metric-value sd-metric-status" data-testid="leak-report-grade">
                    {score.playerGrade}
                  </span>
                </div>
              </div>

              <div
                data-testid="leak-report-primary-leak"
                className={r1.primaryLeak}
              >
                <span className={r1.stepTag}>Primary Leak #1</span>
                {score.primaryLeak ? (
                  <>
                    <h2 className="sd-section-title">
                      {`${score.primaryLeak.category}: ${score.primaryLeak.leakTitle}`}
                    </h2>
                    <p className={r1.gradeWhy}>
                      {score.primaryLeak.shortWhy}
                    </p>
                    <div className={r1.leakCost}>
                      {`Estimated Recurring Cost: -${score.primaryLeak.bb100Impact.toFixed(1)} BB/100`}
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className={'sd-section-title ' + r1.gain}>
                      Zero Major Leaks Detected Across All 5 Spots
                    </h2>
                    <p className={r1.gradeWhy}>
                      You Matched The Solver Optimal Line On Every Spot. Push Further Inside 107 Interactive GTO Training Games.
                    </p>
                  </>
                )}
              </div>

              <div className={r1.actionGrid}>
                <button
                  type="button"
                  className="sd-button sd-primary"
                  data-testid="leak-finder-share-card-btn"
                  onClick={handleShareScorecardLink}
                >
                  {copiedShareLink ? 'Copied Share Link!' : 'Share My Leak Scorecard'}
                </button>
                <button
                  type="button"
                  className="sd-button"
                  data-testid="leak-finder-copy-share"
                  onClick={handleCopyShareCard}
                >
                  {copiedShare ? 'Shareable Score Card Copied' : 'Copy Shareable Score Card'}
                </button>
                <button
                  type="button"
                  className="sd-button"
                  data-testid="leak-finder-retake"
                  onClick={handleRetake}
                >
                  Retake 5-Hand Diagnostic
                </button>
              </div>

              {signedIn ? (
                <div data-testid="leak-finder-unlocked-matrix" className={r1.matrix}>
                  <h3 className="sd-section-title">
                    Unlocked 5-Category Leak Matrix &amp; Custom 107-Game Drill Plan
                  </h3>
                  <div className={r1.matrixList}>
                    {score.categoryBreakdown.map((item) => (
                      <div
                        key={item.spotId}
                        className={r1.matrixRow + ' ' + (item.isOptimal ? r1.isRight : r1.isNeutral)}
                      >
                        <div className={r1.matrixCopy}>
                          <div className={r1.matrixTitle}>
                            <strong>{item.category}</strong>
                            <span className={r1.matrixBadge + ' ' + (item.isOptimal ? r1.gain : r1.loss)}>
                              {item.isOptimal ? 'Optimal (0.0 BB/100)' : `-${item.leakBb100.toFixed(1)} BB/100 Leak`}
                            </span>
                          </div>
                          <div className={r1.matrixLine}>
                            {`Optimal Solver Line: ${item.optimalLabel}`}
                          </div>
                          <p className={r1.gradeWhy}>
                            {item.shortWhy}
                          </p>
                        </div>
                        <Link href={item.leakFixDrill} className="sd-button sd-primary">
                          {item.leakFixLabel}
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  data-testid="leak-finder-locked-matrix"
                  className={r1.locked}
                >
                  <div aria-hidden="true" className={r1.lockedBlur}>
                    {score.categoryBreakdown.map((item) => (
                      <div key={item.spotId} className={r1.lockedRow}>
                        <span>{`${item.category} Solver Breakdown`}</span>
                        <span>{item.leakFixLabel}</span>
                      </div>
                    ))}
                  </div>

                  <div className={r1.lockedOverlay}>
                    <span className={r1.stepTag}>Full 5-Category Leak Matrix Ready</span>
                    <h3 className="sd-section-title">
                      Unlock Your 5-Category Leak Matrix &amp; Custom 107-Game Drill Plan
                    </h3>
                    <p className={r1.gradeWhy}>
                      Your 5-Hand Diagnostic Score Is Saved Locally And Syncs Automatically To Your Free Account. Includes A 500 Free Diamonds On Phone Verify.
                    </p>
                    <button
                      type="button"
                      className="sd-button sd-primary"
                      data-testid="leak-finder-unlock-cta"
                      onClick={handleUnlockFullReport}
                    >
                      <span>Unlock Full Leak Report &amp; 500 Free Diamonds</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>

        <SmarterScheduleAlertBar
          variant="tool"
          label="GTO Leak Finder"
          redirectPath="/tools/gto-leak-finder"
        />
        <SmarterAccountUnlockGate
          variant="training-gto"
          context="gto-leak-finder-report"
          redirectPath="/tools/gto-leak-finder?unlocked=1"
        />

        <FaqSection faqs={LEAK_FINDER_FAQS} title="60-Second GTO Leak Finder FAQ" />

        <CitationBacklinkBox
          title="60-Second GTO Poker Leak Finder Diagnostic"
          canonicalUrl={`https://smarter.poker${CANONICAL_PATH}`}
          badgeType="gto"
          badgeLabel="GTO Leak Diagnostic"
          badgeValue="5-Hand Solver Assessment"
          summary="Interactive 5-Hand 100BB Cash And Final-Table ICM Solver Diagnostic Measuring GTO Accuracy, Estimated BB/100 Leak Rate, And Primary Strategy Leaks."
          slug="gto-leak-finder"
        />

        <AiPromptLauncher
          title="60-Second GTO Poker Leak Finder Diagnostic"
          canonicalUrl={`https://smarter.poker${CANONICAL_PATH}`}
          markdownUrl={`https://smarter.poker${CANONICAL_PATH}.md`}
        />
      </ToolPageShell>
    </>
  );
}

export async function getServerSideProps({ res, query }) {
  setPublicSeoHtmlCache(res);
  return {
    props: {
      initialOgImage: buildLeakFinderOgImageUrl(query),
    },
  };
}
