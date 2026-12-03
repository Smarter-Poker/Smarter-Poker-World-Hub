/**
 * ZERO-TO-HERO POKER ACADEMY - COMMAND CENTER
 * ═══════════════════════════════════════════════════════════════════════════
 * Route: /hub/training/academy
 *
 * The flagship beginner-to-winning-player 30-day poker academy inside
 * Smarter.Poker Training Games:
 *   - 5 Phases · 20 Courses · 100 Micro-Lessons · 10 Interactive Labs
 *   - The Felt Lab Playable 6-Max Training-Wheels Table
 *   - 5-Pillar Readiness Meter + Streak Shield
 *   - 60-Second Diagnostic Placement Check + 4 Goal Tracks
 *   - 2-Minute Adaptive Spaced-Repetition Mistake Vault Warm-Up
 *   - Server-Graded Boss Exams & Verifiable Graduation Certificate
 *   - Zero XP - Diamonds-only server milestones via award_diamonds_v2
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookMarked,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Compass,
  Download,
  Flame,
  Gamepad2,
  Gem,
  GraduationCap,
  Lock,
  Play,
  Printer,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Swords,
  Target,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../src/components/transitions/PageTransition';
import { getAuthUser, getAccessToken, authedFetch } from '../../../../src/lib/authUtils';
import { countLabel } from '../../../../src/lib/format/countLabel.mjs';
import {
  clearAcademyProgressCache,
  flushOfflineCompletionQueue,
  listOfflineCachedPhases,
  loadAcademyProgressCache,
  saveAcademyProgressCache,
  savePhasePackOffline,
} from '../../../../src/lib/academy/offlineCache';
import { loadPhaseLessons } from '../../../../src/content/academy/phases/loadPhaseLessons';
import { recordAcademyFunnelEvent } from '../../../../src/lib/academy/academyTelemetry';
import {
  buildCoachingDossierMarkdown,
  downloadStudyScheduleIcs,
  downloadTextFile,
  hasGuestProgress,
  loadGuestProgress,
  loadLastVisited,
  safeGetItem,
  syncGuestProgressToAccount,
  useAcademyPrefs,
} from '../../../../src/lib/academy/academyPrefs';
import {
  ACADEMY_BOOKMARKS_KEY,
  ACADEMY_LESSON_NOTES_KEY,
  hydrateAcademyStudyNotes,
  syncAcademyExtendedState,
} from '../../../../src/lib/academy/studyNotesSync';
import {
  ACADEMY_PHASES,
  ACADEMY_PROVENANCE,
  CAPSTONE_EXAM,
  FIVE_PILLARS,
  GOAL_TRACKS,
  getLessonsForDay,
} from '../../../../src/content/academy/curriculum';
import { getGameById } from '../../../../src/data/TRAINING_LIBRARY';
import AcademyHeroInstantHook from '../../../../src/components/training/academy/AcademyHeroInstantHook';
import AcademyGraduateBadge from '../../../../src/components/training/academy/AcademyGraduateBadge';
import AcademyWidgetErrorBoundary from '../../../../src/components/training/academy/AcademyWidgetErrorBoundary';

const ThirtyDayCalendarStrip = dynamic(
  () => import('../../../../src/components/training/academy/ThirtyDayCalendarStrip'),
  { ssr: false }
);
const AcademyDailyMissionBar = dynamic(
  () => import('../../../../src/components/training/academy/AcademyDailyMissionBar'),
  { ssr: false }
);
const MistakeVaultWarmup = dynamic(
  () => import('../../../../src/components/training/academy/MistakeVaultWarmup'),
  { ssr: false }
);
const GraduationCertificateCard = dynamic(
  () => import('../../../../src/components/training/academy/GraduationCertificateCard'),
  { ssr: false }
);
const BeginnerLeakRadarCard = dynamic(
  () => import('../../../../src/components/training/academy/BeginnerLeakRadarCard'),
  { ssr: false }
);
const AcademyLiveReadinessCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyLiveReadinessCard'),
  { ssr: true }
);
const PostGraduationRoadmapCard = dynamic(
  () => import('../../../../src/components/training/academy/PostGraduationRoadmapCard'),
  { ssr: false }
);
const AcademyLabArcadeCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyLabArcadeCard'),
  { ssr: true }
);
const AcademyCurriculumSearch = dynamic(
  () => import('../../../../src/components/training/academy/AcademyCurriculumSearch'),
  { ssr: true }
);
const AcademyAttemptHistoryCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyAttemptHistoryCard'),
  { ssr: false }
);
const AcademyDailyHandCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyDailyHandCard'),
  { ssr: true }
);
const FirstNightCasinoWalkthrough = dynamic(
  () => import('../../../../src/components/training/academy/FirstNightCasinoWalkthrough'),
  { ssr: false }
);
const AcademyPreSessionRitual = dynamic(
  () => import('../../../../src/components/training/academy/AcademyPreSessionRitual'),
  { ssr: true }
);
const AcademyMasteryRadarCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyMasteryRadarCard'),
  { ssr: true }
);
const AcademyStudyDataDrawer = dynamic(
  () => import('../../../../src/components/training/academy/AcademyStudyDataDrawer'),
  { ssr: false }
);

const CheatSheetDrawer = dynamic(
  () => import('../../../../src/components/training/academy/CheatSheetDrawer'),
  { ssr: false }
);
const LingoEncyclopediaModal = dynamic(
  () => import('../../../../src/components/training/academy/LingoEncyclopediaModal'),
  { ssr: false }
);
const PlacementQuizModal = dynamic(
  () => import('../../../../src/components/training/academy/PlacementQuizModal'),
  { ssr: false }
);
const ChallengeFriendDuelCard = dynamic(
  () => import('../../../../src/components/training/academy/ChallengeFriendDuelCard'),
  { ssr: true }
);

const DAILY_PACE_STORAGE_KEY = 'sp_academy_daily_pace_v1';
const GRAD_BRIDGE_STORAGE_KEY = 'sp_academy_grad_bridge_v1';
const DAILY_PACE_OPTIONS = Object.freeze([
  { id: '10m', label: '10 Min / Day', lessonsPerDay: 2 },
  { id: '15m', label: '15 Min / Day', lessonsPerDay: 3 },
  { id: '30m', label: '30 Min / Day', lessonsPerDay: 6 },
]);

const GRADUATE_BRIDGE_DRILLS = Object.freeze([
  {
    id: 'bridge-preflop-open',
    label: 'Complete 20 Hands In Preflop Opening Ranges (100bb Cash)',
    href: '/hub/training?autoLaunch=cash-001',
    area: 'Preflop Discipline',
  },
  {
    id: 'bridge-bb-defense',
    label: 'Score 80%+ In Big Blind Defense Vs Button Raises',
    href: '/hub/training?autoLaunch=cash-003',
    area: 'Blind Defense',
  },
  {
    id: 'bridge-flop-cbet',
    label: 'Run 15 Flop Continuation-Bet Spots Across Dry & Wet Boards',
    href: '/hub/training?autoLaunch=cash-002',
    area: 'Flop C-Betting',
  },
  {
    id: 'bridge-turn-barrel',
    label: 'Drill 15 Turn Barrel & Check-Back Decision Nodes',
    href: '/hub/training?autoLaunch=cash-024',
    area: 'Turn Play',
  },
  {
    id: 'bridge-river-value',
    label: 'Complete 15 Thin River Value & Bluff-Catching Spots',
    href: '/hub/training?autoLaunch=cash-012',
    area: 'River Decisions',
  },
  {
    id: 'bridge-felt-tier5',
    label: 'Clear Felt Lab Tier 5 (Training Wheels Off) Or Log Session #1',
    href: '/hub/training/academy/felt-lab?tier=5',
    area: 'Live Transition',
  },
]);

const LAB_ROUTE_BY_ID = Object.freeze({
  'showdown-judge': {
    phaseNumber: 1,
    href: '/hub/training/academy/phase-1/course-1-2?tab=lab',
    label: 'Showdown Judge Lab',
  },
  'table-flow': {
    phaseNumber: 1,
    href: '/hub/training/academy/phase-1/course-1-3?tab=lab',
    label: 'Table Flow Simulator Lab',
  },
  'position-radar': {
    phaseNumber: 1,
    href: '/hub/training/academy/phase-1/course-1-4?tab=lab',
    label: 'Position Radar Lab',
  },
  'lingo-decoder': {
    phaseNumber: 2,
    href: '/hub/training/academy/phase-2/course-2-1?tab=lab',
    label: 'Lingo Decoder Lab',
  },
  'floor-ruling': {
    phaseNumber: 2,
    href: '/hub/training/academy/phase-2/course-2-2?tab=lab',
    label: 'TDA Floor Ruling Lab',
  },
  'chip-stack-speed': {
    phaseNumber: 2,
    href: '/hub/training/academy/phase-2/course-2-3?tab=lab',
    label: 'Chip Stack Speed Lab',
  },
  'hand-matrix': {
    phaseNumber: 3,
    href: '/hub/training/academy/phase-3/course-3-1?tab=lab',
    label: 'Hand Matrix Tier Lab',
  },
  'pot-odds-outs': {
    phaseNumber: 3,
    href: '/hub/training/academy/phase-3/course-3-4?tab=lab',
    label: 'Outs & Pot Odds Speed Lab',
  },
  'board-texture': {
    phaseNumber: 4,
    href: '/hub/training/academy/phase-4/course-4-1?tab=lab',
    label: 'Board Texture Action Lab',
  },
  'villain-story': {
    phaseNumber: 4,
    href: '/hub/training/academy/phase-4/course-4-3?tab=lab&lab=villain-story',
    label: '3-Street Villain Story Lab',
  },
  'felt-lab': {
    phaseNumber: 1,
    href: '/hub/training/academy/felt-lab',
    label: 'The Felt Lab 6-Max Table',
  },
});

function buildDuelOgImageUrl(rawDuel) {
  const raw = String(rawDuel || '').trim();
  if (!raw || raw.length > 512) return null;
  try {
    const normalized = raw.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (normalized.length % 4)) % 4;
    const padded = normalized + '='.repeat(padLen);
    let jsonStr = '';
    if (typeof window !== 'undefined' && typeof window.atob === 'function') {
      const binary = window.atob(padded);
      const pctEncoded = Array.from(binary)
        .map((ch) => `%${ch.charCodeAt(0).toString(16).padStart(2, '0')}`)
        .join('');
      jsonStr = decodeURIComponent(pctEncoded);
    } else if (typeof Buffer !== 'undefined') {
      jsonStr = Buffer.from(padded, 'base64').toString('utf8');
    }
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || Number(parsed.v) !== 1) return null;
    const total = Math.min(10, Math.max(1, Math.round(Number(parsed.total) || 5)));
    const score = Math.min(total, Math.max(0, Math.round(Number(parsed.score) || 0)));
    const name = String(parsed.name || 'Academy Challenger').trim().slice(0, 32) || 'Academy Challenger';
    const seed = String(parsed.seed || '').trim().slice(0, 18);
    const mode = parsed.mode === 'floor' ? 'floor' : 'showdown';
    const params = new URLSearchParams({
      duel: '1',
      name,
      score: String(score),
      total: String(total),
      mode,
    });
    if (seed) params.set('seed', seed);
    return `/api/og/academy-certificate?${params.toString()}`;
  } catch {
    return '/api/og/academy-certificate?duel=1';
  }
}

const ACADEMY_COURSE_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'Course',
  name: 'Smarter.Poker Zero-To-Hero Poker Academy',
  description:
    'A Free 30-Day Interactive Poker Course Taking Complete Beginners Through Hand Rankings, Mechanics, 120+ Lingo Terms, Live Casino Etiquette, Poker Math, Preflop And Postflop Strategy, Exploits, And Mental Game. Play-Credit Only, No Real-Money Gambling.',
  url: 'https://smarter.poker/hub/training/academy',
  provider: {
    '@type': 'Organization',
    name: 'Smarter.Poker',
    url: 'https://smarter.poker',
  },
  educationalLevel: 'Beginner',
  isAccessibleForFree: true,
  numberOfCredits: 0,
  hasCourseInstance: {
    '@type': 'CourseInstance',
    courseMode: 'online',
    courseWorkload: 'PT15H',
  },
  hasPart: ACADEMY_PHASES.flatMap((phase) =>
    phase.courses.map((course) => ({
      '@type': 'Course',
      name: `Course ${course.number}: ${course.title}`,
      description: `${phase.title} (${phase.daysLabel}) - ${course.labTitle}`,
      url: `https://smarter.poker/hub/training/academy/${phase.id}/${course.id}`,
    }))
  ),
};

const ACADEMY_CURRICULUM_ITEMLIST_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  name: 'Zero-To-Hero Poker Academy 5 Phases & 20 Courses',
  numberOfItems: ACADEMY_PHASES.reduce((acc, p) => acc + p.courses.length, 0),
  itemListElement: ACADEMY_PHASES.flatMap((phase) => phase.courses).map((course, idx) => ({
    '@type': 'ListItem',
    position: idx + 1,
    name: `Course ${course.number}: ${course.title}`,
    url: `https://smarter.poker/hub/training/academy/${course.phaseId}/${course.id}`,
  })),
};

const ACADEMY_FAQ_SCHEMA = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: [
    {
      '@type': 'Question',
      name: 'Is The Smarter.Poker Zero-To-Hero Poker Academy Free For Beginners?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes. All 5 Phases, 20 Courses, 100 Interactive Lessons, 10 Practice Labs, And The Felt Lab Training Table Are Accessible For Free Inside Smarter.Poker Training Games. Smarter.Poker Is Play-Credit Only With No Real-Money Gambling.',
      },
    },
    {
      '@type': 'Question',
      name: 'Do I Need Any Prior Poker Experience To Start Day 1?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'No Prior Experience Is Required. Phase 1 Begins With The 52-Card Deck, Equal Suit Value, Hand Rankings, Kicker Tie-Breakers, Betting Rounds, And Seat Positions Before Advancing To Live Etiquette, Pot Odds, And Strategy.',
      },
    },
    {
      '@type': 'Question',
      name: 'How Long Does The 30-Day Poker Academy Take Each Day?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'At The Standard 15-Minute Daily Pace (3 Short Micro-Lessons Plus An Interactive Lab Drill), Most Beginners Complete All 100 Lessons And The Day 30 Capstone Certification In 30 Days.',
      },
    },
    {
      '@type': 'Question',
      name: 'What Are The 10 Interactive Labs And The Felt Lab Table?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Each Course Pairs Short Lessons With Hands-On Drills Including Showdown Judge, Chip Stack Speed, Position Radar, Floor Ruling TDA Scenarios, Pot Odds Math, Board Texture Action, And The Felt Lab 6-Max Playable Training Table.',
      },
    },
    {
      '@type': 'Question',
      name: 'How Do Phase Boss Exams And The Graduation Certificate Work?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Passing Each Server-Graded Phase Boss Exam At 85% Or Higher Unlocks The Next Phase And Awards Lifetime Smarter.Poker Diamonds. Passing The 25-Question Day 30 Capstone Grants A Publicly Verifiable Graduate Certificate.',
      },
    },
    {
      '@type': 'Question',
      name: 'Can Experienced Beginners Skip Ahead Without Repeating Basics?',
      acceptedAnswer: {
        '@type': 'Answer',
        text: 'Yes. You Can Take The 60-Second Placement Diagnostic Or Any 5-Question Rapid Course Test-Out (80% Pass Threshold) To Verify What You Already Know And Jump Straight To Your Next Skill Gap.',
      },
    },
  ],
};

const WALL_TRACKER_DAYS = Array.from({ length: 30 }, (_, idx) => idx + 1);
const WALL_TRACKER_EXAM_LABELS = Object.freeze({
  5: 'Phase 1 Boss Exam',
  10: 'Phase 2 Boss Exam',
  16: 'Phase 3 Boss Exam',
  23: 'Phase 4 Boss Exam',
  29: 'Phase 5 Boss Exam',
  30: 'Day 30 Capstone Exam',
});

const ACADEMY_COMMAND_CSS = `
.sp-academy-main a:focus-visible,
.sp-academy-main button:focus-visible,
.sp-academy-main input:focus-visible,
.sp-academy-main select:focus-visible,
.sp-academy-main [tabindex]:focus-visible {
  outline: 2px solid #00D4FF;
  outline-offset: 2px;
}
.sp-wall-tracker-print-only {
  display: none;
}
@media (prefers-reduced-motion: reduce) {
  .sp-academy-main,
  .sp-academy-main * {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
@media print {
  body.sp-print-wall-tracker * {
    visibility: hidden !important;
  }
  body.sp-print-wall-tracker .sp-wall-tracker-print-only,
  body.sp-print-wall-tracker .sp-wall-tracker-print-only * {
    visibility: visible !important;
  }
  body.sp-print-wall-tracker .sp-wall-tracker-print-only {
    display: block !important;
    position: absolute !important;
    inset: 16px !important;
    left: 16px !important;
    top: 16px !important;
    width: auto !important;
    height: auto !important;
    overflow: visible !important;
    pointer-events: auto !important;
    background: #FFFFFF !important;
    color: #0B1220 !important;
    border: 2px solid #0B1220 !important;
    padding: 20px !important;
    z-index: 99999 !important;
  }
  body.sp-print-wall-tracker .sp-wall-tracker-grid {
    display: grid !important;
    grid-template-columns: repeat(5, minmax(0, 1fr)) !important;
    gap: 8px !important;
  }
  body.sp-print-wall-tracker .sp-wall-tracker-cell {
    border: 1px solid #0B1220 !important;
    padding: 8px !important;
    background: #FFFFFF !important;
    color: #0B1220 !important;
    font-size: 12px !important;
    line-height: 1.3 !important;
  }
}
`;

export default function PokerAcademyCommandCenter({ ssrDuelQuery = '' }) {
  const router = useRouter();
  const [authUser, setAuthUser] = useState(null);
  const [progress, setProgress] = useState(null);
  const [certificate, setCertificate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activePhaseId, setActivePhaseId] = useState('phase-1');
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [lingoOpen, setLingoOpen] = useState(false);
  const [placementOpen, setPlacementOpen] = useState(false);
  const [studyDataOpen, setStudyDataOpen] = useState(false);
  const [savingTrack, setSavingTrack] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const [duelOpen, setDuelOpen] = useState(false);
  const [dailyPaceId, setDailyPaceId] = useState('15m');
  const [prefs, updatePrefs] = useAcademyPrefs();
  const [guestProgress, setGuestProgress] = useState(null);
  const [lastVisited, setLastVisited] = useState(null);
  const [smartSessionOpen, setSmartSessionOpen] = useState(false);
  const [weakestWarmupOpen, setWeakestWarmupOpen] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [icsHour, setIcsHour] = useState(20);
  const [cachedPhases, setCachedPhases] = useState([]);
  const [savingOfflinePhaseId, setSavingOfflinePhaseId] = useState(null);
  const [gradBridgeCompleted, setGradBridgeCompleted] = useState([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(DAILY_PACE_STORAGE_KEY);
      if (saved && DAILY_PACE_OPTIONS.some((opt) => opt.id === saved)) {
        setDailyPaceId(saved);
      }
      const savedBridge = window.localStorage.getItem(GRAD_BRIDGE_STORAGE_KEY);
      if (savedBridge) {
        const parsed = JSON.parse(savedBridge);
        if (Array.isArray(parsed)) {
          const validIds = new Set(GRADUATE_BRIDGE_DRILLS.map((d) => d.id));
          setGradBridgeCompleted(parsed.filter((id) => validIds.has(id)));
        }
      }
    } catch {
      // Ignore storage read restrictions
    }
    setCachedPhases(listOfflineCachedPhases());
    const g = loadGuestProgress();
    if (hasGuestProgress(g)) setGuestProgress(g);
    const visited = loadLastVisited();
    if (visited) setLastVisited(visited);
  }, []);

  const handleToggleGradBridgeDrill = useCallback((drillId) => {
    setGradBridgeCompleted((prev) => {
      const exists = prev.includes(drillId);
      const nextIds = exists ? prev.filter((id) => id !== drillId) : [...prev, drillId];
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(GRAD_BRIDGE_STORAGE_KEY, JSON.stringify(nextIds));
        } catch {
          // Ignore storage write restrictions
        }
      }
      syncAcademyExtendedState(
        { gradBridge: nextIds },
        { replace: true, authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }
      );
      return nextIds;
    });
  }, []);

  const handleSavePhaseOffline = useCallback(async (phaseId, phaseNumber) => {
    if (!phaseId || savingOfflinePhaseId) return;
    setSavingOfflinePhaseId(phaseId);
    try {
      const lessonsMap = await loadPhaseLessons(phaseId);
      const saved = savePhasePackOffline(phaseId, lessonsMap);
      if (saved) {
        setCachedPhases(listOfflineCachedPhases());
        recordAcademyFunnelEvent({ eventType: 'offline_pack_save', phaseId });
        setSyncNotice(
          `Saved Phase ${phaseNumber} Offline (${countLabel(saved.lessonCount, 'Lesson')} Ready For Commute / Flight Mode).`
        );
      }
    } catch {
      setSyncNotice('Could Not Save Phase Pack Offline Right Now. Please Retry While Connected.');
    } finally {
      setSavingOfflinePhaseId(null);
    }
  }, [savingOfflinePhaseId]);

  function handleSelectDailyPace(paceId) {
    if (!DAILY_PACE_OPTIONS.some((opt) => opt.id === paceId)) return;
    setDailyPaceId(paceId);
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(DAILY_PACE_STORAGE_KEY, paceId);
      } catch {
        // Ignore storage write restrictions
      }
    }
  }

  const queryChallenge =
    typeof router.query.challenge === 'string' &&
    (router.query.challenge === 'showdown' || router.query.challenge === 'floor')
      ? router.query.challenge
      : '';
  const querySeed = typeof router.query.seed === 'string' ? router.query.seed.trim() : '';
  const queryDuel =
    typeof router.query.duel === 'string' && router.query.duel.trim()
      ? router.query.duel.trim()
      : String(ssrDuelQuery || '').trim();
  const dynamicDuelOgImage = useMemo(
    () => (queryDuel ? buildDuelOgImageUrl(queryDuel) : null),
    [queryDuel]
  );

  useEffect(() => {
    if (router.isReady && (queryChallenge || queryDuel)) {
      setDuelOpen(true);
    }
  }, [router.isReady, queryChallenge, queryDuel]);

  useEffect(() => {
    if (!router.isReady || router.query.walkthrough !== '1') return undefined;
    setWalkthroughOpen(true);
    const timer = window.setTimeout(() => {
      const el = document.getElementById('first-night-walkthrough');
      el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [router.isReady, router.query.walkthrough]);

  const handleCloseDuel = useCallback(() => {
    setDuelOpen(false);
    if (queryChallenge || queryDuel || querySeed) {
      router.replace('/hub/training/academy', undefined, { shallow: true });
    }
  }, [queryChallenge, queryDuel, querySeed, router]);

  const loadProgress = useCallback(async (user) => {
    if (!user?.id || !getAccessToken()) {
      setLoading(false);
      return;
    }
    try {
      const res = await authedFetch('/api/training/academy/progress');
      const data = await res.json();
      if (data?.success) {
        setProgress(data);
        saveAcademyProgressCache(data, user.id);
        if (data.enrollment?.currentPhase) {
          setActivePhaseId(`phase-${data.enrollment.currentPhase}`);
        }
        // Hydrate cross-device study notes, prefs, gradBridge, and exact resume target
        hydrateAcademyStudyNotes({
          authedFetchFn: authedFetch,
          getAccessTokenFn: getAccessToken,
        }).then((hydrated) => {
          if (hydrated?.lastVisited) setLastVisited(hydrated.lastVisited);
          if (Array.isArray(hydrated?.gradBridge)) {
            const validIds = new Set(GRADUATE_BRIDGE_DRILLS.map((d) => d.id));
            setGradBridgeCompleted(hydrated.gradBridge.filter((id) => validIds.has(id)));
          }
        }).catch(() => {});
        // Sync any signed-out guest preview progress into the newly logged-in account
        syncGuestProgressToAccount({
          authedFetchFn: authedFetch,
          completedLessons: data.completedLessonIds || [],
        }).then(async (synced) => {
          if (synced?.hadGuestData) {
            setGuestProgress(null);
            if (synced.syncedLessons > 0) {
              setSyncNotice(
                `Synced ${countLabel(synced.syncedLessons, 'Guest Preview Lesson')} Into Your Academy Account!`
              );
              try {
                const refreshed = await authedFetch('/api/training/academy/progress');
                const refreshedJson = await refreshed.json();
                if (refreshedJson?.success) {
                  setProgress(refreshedJson);
                  saveAcademyProgressCache(refreshedJson, user.id);
                }
              } catch {
                // Keep existing progress snapshot
              }
            }
          }
        }).catch(() => {});
        if (data.enrollment?.graduatedAt) {
          const certRes = await authedFetch('/api/training/academy/certificate');
          const certData = await certRes.json();
          if (certData?.success && certData.certificate) {
            setCertificate(certData.certificate);
          }
        }
      }
    } catch {
      // Honest degraded state: use user-scoped cached snapshot if present, or browse Phase 1 preview
      const cached = loadAcademyProgressCache(user.id);
      if (cached) {
        setProgress((prev) => prev || cached);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    const user = getAuthUser();
    setAuthUser(user);
    if (!user?.id) {
      setProgress(null);
      setCertificate(null);
      clearAcademyProgressCache();
      setLoading(false);
      return undefined;
    }

    const cached = loadAcademyProgressCache(user.id);
    if (cached) {
      setProgress(cached);
      if (cached.enrollment?.currentPhase) {
        setActivePhaseId(`phase-${cached.enrollment.currentPhase}`);
      }
    }
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setIsOffline(true);
      setLoading(false);
      return undefined;
    }

    (async () => {
      if (getAccessToken()) {
        try {
          const flushed = await flushOfflineCompletionQueue(authedFetch, user.id);
          if (active && flushed.flushedCount > 0 && flushed.lastProgress) {
            setProgress(flushed.lastProgress);
            saveAcademyProgressCache(flushed.lastProgress, user.id);
            setSyncNotice(
              `Synced ${countLabel(flushed.flushedCount, 'Offline Lesson')} To Your Academy Progress.`
            );
          }
        } catch {
          // Keep queue intact and proceed to fresh load
        }
      }
      if (active) {
        loadProgress(user);
      }
    })();

    return () => {
      active = false;
    };
  }, [loadProgress]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const handleOffline = () => setIsOffline(true);
    const handleOnline = async () => {
      setIsOffline(false);
      const user = getAuthUser();
      if (!user?.id || !getAccessToken()) return;
      try {
        const flushed = await flushOfflineCompletionQueue(authedFetch, user.id);
        if (flushed.flushedCount > 0 && flushed.lastProgress) {
          setProgress(flushed.lastProgress);
          saveAcademyProgressCache(flushed.lastProgress, user.id);
          setSyncNotice(
            `Synced ${countLabel(flushed.flushedCount, 'Offline Lesson')} To Your Academy Progress.`
          );
          return;
        }
      } catch {
        // Fallback to normal progress reload
      }
      loadProgress(user);
    };
    window.addEventListener('offline', handleOffline);
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('online', handleOnline);
    };
  }, [loadProgress]);

  async function handleSelectGoalTrack(trackId) {
    if (!authUser?.id || savingTrack) return;
    setSavingTrack(true);
    try {
      const res = await authedFetch('/api/training/academy/progress', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goalTrack: trackId }),
      });
      const data = await res.json();
      if (data?.success) {
        setProgress(data);
        saveAcademyProgressCache(data, authUser.id);
      }
    } finally {
      setSavingTrack(false);
    }
  }

  const completedSet = useMemo(
    () => new Set(progress?.completedLessonIds || []),
    [progress?.completedLessonIds]
  );
  const completedLabSet = useMemo(
    () => new Set(progress?.completedLabCourseIds || []),
    [progress?.completedLabCourseIds]
  );
  const bestScores = progress?.bestScoresByTarget || {};

  const handlePrintWallTracker = useCallback(() => {
    if (typeof window === 'undefined' || typeof window.print !== 'function') return;
    const cleanup = () => {
      document.body.classList.remove('sp-print-wall-tracker');
      window.removeEventListener('afterprint', cleanup);
    };
    document.body.classList.add('sp-print-wall-tracker');
    window.addEventListener('afterprint', cleanup);
    window.print();
    setTimeout(cleanup, 1500);
  }, []);
  const highestUnlockedPhase = progress?.enrollment?.highestUnlockedPhase || 1;
  const currentDay = progress?.enrollment?.currentDay || 1;
  const streakDays = progress?.enrollment?.streakDays || 0;
  const streakShields = progress?.enrollment?.streakShields ?? 1;
  const goalTrackId = progress?.enrollment?.goalTrack || 'live_cash';
  const overallPct = progress?.summary?.overallCompletionPct || 0;
  const completedCount = progress?.summary?.completedLessonsCount || 0;
  const dueWarmupCount = progress?.summary?.dueWarmupCount || 0;
  const pillars = progress?.pillars || FIVE_PILLARS.map((p) => ({ ...p, scorePct: 0, lessonsCompleted: 0, lessonsTotal: 20 }));

  const nextLesson = progress?.nextLesson || {
    phaseId: 'phase-1',
    courseId: 'course-1-1',
    id: 'lesson-1-1-1',
    title: 'The 52-Card Deck & Why All 4 Suits Are Equal',
  };

  const selectedPhase = ACADEMY_PHASES.find((p) => p.id === activePhaseId) || ACADEMY_PHASES[0];
  const selectedTrack = GOAL_TRACKS.find((t) => t.id === goalTrackId) || GOAL_TRACKS[0];
  const totalLessonsCount = progress?.summary?.totalLessonsCount || 100;
  const remainingLessons = Math.max(0, totalLessonsCount - completedCount);
  const selectedPace =
    DAILY_PACE_OPTIONS.find((opt) => opt.id === dailyPaceId) || DAILY_PACE_OPTIONS[1];
  const estimatedDaysToGraduation =
    remainingLessons === 0 ? 0 : Math.ceil(remainingLessons / selectedPace.lessonsPerDay);

  const weakestPillar = useMemo(() => {
    const labByPillar = {
      rules: {
        phaseNumber: 1,
        href: '/hub/training/academy/phase-1/course-1-2?tab=lab',
        label: 'Hand Rank Battle Lab',
      },
      etiquette: {
        phaseNumber: 2,
        href: '/hub/training/academy/phase-2/course-2-2?tab=lab',
        label: 'TDA Floor Rulings & Verbal Rehearsal Lab',
      },
      preflop_math: {
        phaseNumber: 3,
        href: '/hub/training/academy/phase-3/course-3-4?tab=lab',
        label: 'Outs & Pot Odds Speed Lab',
      },
      postflop: {
        phaseNumber: 4,
        href: '/hub/training/academy/phase-4/course-4-1?tab=lab',
        label: 'Postflop Board & Sizing Lab',
      },
      winning_mindset: {
        phaseNumber: 5,
        href: '/hub/training/academy/felt-lab',
        label: 'The Felt Lab 6-Max Practice Table',
      },
    };
    const unlockedPillars = pillars.filter((p) => {
      const key = String(p?.id || '').toLowerCase();
      const phaseNum = labByPillar[key]?.phaseNumber || 1;
      return phaseNum <= highestUnlockedPhase;
    });
    const candidates = unlockedPillars.length > 0 ? unlockedPillars : pillars;
    const sorted = [...candidates].sort((a, b) => Number(a.scorePct || 0) - Number(b.scorePct || 0));
    const pick = sorted[0] || pillars[0];
    const key = String(pick?.id || '').toLowerCase();
    const matched = labByPillar[key] || labByPillar.rules;
    const safeTarget =
      matched.phaseNumber <= highestUnlockedPhase
        ? matched
        : { href: '/hub/training/academy/felt-lab', label: 'The Felt Lab 6-Max Practice Table' };
    return {
      id: key || 'rules',
      phaseNumber: matched.phaseNumber || 1,
      name: pick?.name || 'Rules & Mechanics',
      scorePct: Number(pick?.scorePct || 0),
      href: safeTarget.href,
      label: safeTarget.label,
    };
  }, [pillars, highestUnlockedPhase]);

  const cachedPhaseMap = useMemo(() => {
    const map = {};
    for (const item of cachedPhases) {
      if (item?.phaseId) map[item.phaseId] = item;
    }
    return map;
  }, [cachedPhases]);

  const weakestSpotPlan = useMemo(() => {
    const dueReviews = Array.isArray(progress?.dueReviews) ? progress.dueReviews : [];
    const leakRadar = Array.isArray(progress?.beginnerLeakRadar) ? progress.beginnerLeakRadar : [];
    const activeVaultTags = [
      ...dueReviews.map((r) => r?.concept_tag || r?.conceptTag),
      ...leakRadar.map((l) => l?.conceptTag || l?.label),
    ]
      .filter(Boolean)
      .map((tag) =>
        String(tag)
          .replace(/[_-]+/g, ' ')
          .trim()
          .replace(/\b\w/g, (c) => c.toUpperCase())
      );
    const uniqueVaultTags = [...new Set(activeVaultTags)].slice(0, 3);

    // Find lowest-scoring unlocked lab from labSummary.bestByLab, else fall back to weakestPillar lab
    const bestByLab = progress?.labSummary?.bestByLab || {};
    let lowestLab = null;
    for (const [labId, stats] of Object.entries(bestByLab)) {
      const meta = LAB_ROUTE_BY_ID[labId];
      if (!meta || meta.phaseNumber > highestUnlockedPhase) continue;
      const acc = Number(stats?.bestAccuracyPct ?? stats?.lastAccuracyPct ?? 100);
      if (!Number.isFinite(acc)) continue;
      if (!lowestLab || acc < lowestLab.accuracyPct) {
        lowestLab = {
          labId,
          label: meta.label,
          href: meta.href,
          accuracyPct: Math.round(acc),
        };
      }
    }
    if (!lowestLab) {
      lowestLab = {
        labId: 'weakest-pillar-lab',
        label: weakestPillar.label,
        href: weakestPillar.href,
        accuracyPct: null,
      };
    }

    // Find highest-leverage review lesson in the weakest unlocked phase
    const targetPhase =
      ACADEMY_PHASES.find((p) => p.number === Math.min(weakestPillar.phaseNumber || 1, highestUnlockedPhase)) ||
      ACADEMY_PHASES[0];
    const phaseCourseLessons = targetPhase.courses.flatMap((c) =>
      c.lessons.map((l) => ({
        ...l,
        phaseId: targetPhase.id,
        courseId: c.id,
      }))
    );
    const reviewLesson =
      phaseCourseLessons.find((l) => !completedSet.has(l.id)) ||
      phaseCourseLessons[0] ||
      nextLesson;
    const reviewLessonHref = `/hub/training/academy/${reviewLesson.phaseId}/${reviewLesson.courseId}?lesson=${encodeURIComponent(reviewLesson.id)}`;

    const primaryLaunch =
      authUser?.id && dueWarmupCount > 0
        ? {
            href: '#mistake-vault',
            label: `Clear ${countLabel(dueWarmupCount, 'Mistake Vault Spot')} Now`,
            isAnchor: true,
          }
        : {
            href: lowestLab.href,
            label: `Launch ${lowestLab.label}`,
            isAnchor: false,
          };

    return {
      weakestPillar,
      uniqueVaultTags,
      lowestLab,
      reviewLesson,
      reviewLessonHref,
      primaryLaunch,
    };
  }, [
    progress?.dueReviews,
    progress?.beginnerLeakRadar,
    progress?.labSummary?.bestByLab,
    highestUnlockedPhase,
    weakestPillar,
    completedSet,
    nextLesson,
    authUser?.id,
    dueWarmupCount,
  ]);

  const resumeHref = lastVisited?.phaseId && lastVisited?.courseId
    ? `/hub/training/academy/${lastVisited.phaseId}/${lastVisited.courseId}${
        lastVisited.tab === 'lab'
          ? '?tab=lab'
          : lastVisited.lessonId
            ? `?lesson=${encodeURIComponent(lastVisited.lessonId)}`
            : ''
      }`
    : `/hub/training/academy/${nextLesson.phaseId}/${nextLesson.courseId}?lesson=${nextLesson.id}`;

  const resumeLabel = lastVisited?.lessonTitle
    ? `Resume: ${lastVisited.lessonTitle.slice(0, 32)}${lastVisited.lessonTitle.length > 32 ? '...' : ''}`
    : completedCount > 0
      ? `Resume Day ${currentDay}`
      : 'Start Phase 1 · Day 1';

  const handleToggleFourColorDeck = useCallback(() => {
    const nextPrefs = updatePrefs({ fourColorDeck: !prefs.fourColorDeck });
    syncAcademyExtendedState(
      { prefs: nextPrefs },
      { authedFetchFn: authedFetch, getAccessTokenFn: getAccessToken }
    );
  }, [prefs.fourColorDeck, updatePrefs]);

  const handleDownloadStudyCalendar = useCallback(() => {
    const ok = downloadStudyScheduleIcs({
      hour: icsHour,
      minute: 0,
      durationMinutes: selectedPace.id === '30m' ? 30 : selectedPace.id === '10m' ? 10 : 15,
      days: 30,
    });
    if (ok) {
      setSyncNotice('Downloaded 30-Day Study Calendar (.ics) - Open To Add Daily Reminders!');
    }
  }, [icsHour, selectedPace.id]);

  const handleDownloadCoachingDossier = useCallback(() => {
    let bookmarks = [];
    let notes = [];
    try {
      const bRaw = safeGetItem(ACADEMY_BOOKMARKS_KEY);
      const nRaw = safeGetItem(ACADEMY_LESSON_NOTES_KEY);
      bookmarks = bRaw ? JSON.parse(bRaw) : [];
      notes = nRaw ? JSON.parse(nRaw) : [];
    } catch {
      // Safe fallback
    }
    const pillarScores = {};
    for (const p of pillars) {
      pillarScores[p.id] = p.scorePct;
    }
    const recommendedDrills = (selectedTrack?.recommendedGames || [])
      .map((gid) => {
        const g = getGameById(gid);
        return g ? { id: gid, name: g.name } : { id: gid, name: gid };
      });
    const md = buildCoachingDossierMarkdown({
      progress: {
        overallMasteryPct: overallPct,
        completedLessons: progress?.completedLessonIds || [],
        streakDays,
        currentDay,
        pillarScores,
        leakRadar: progress?.beginnerLeakRadar || [],
      },
      bookmarks,
      notes,
      recommendedDrills,
    });
    const ok = downloadTextFile('smarter-poker-academy-coaching-dossier.md', md, 'text/markdown;charset=utf-8');
    if (ok) {
      setSyncNotice('Downloaded Your Personal Academy Coaching Dossier (.md)!');
    }
  }, [pillars, selectedTrack, overallPct, progress, streakDays, currentDay]);

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title="Zero-To-Hero Poker Academy"
        description="Free 30-Day Interactive Learn-To-Play Poker Course Inside Smarter.Poker Training Games: Hand Rankings, Mechanics, 120+ Lingo Terms, Live Casino Etiquette, Poker Math, Preflop & Postflop Strategy, And Guided Felt Lab Practice."
        canonical="/hub/training/academy"
        ogImage={dynamicDuelOgImage || undefined}
        jsonLd={ACADEMY_COURSE_SCHEMA}
      />
      <Head>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ACADEMY_CURRICULUM_ITEMLIST_SCHEMA) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(ACADEMY_FAQ_SCHEMA) }}
        />
      </Head>

      <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
        <style dangerouslySetInnerHTML={{ __html: ACADEMY_COMMAND_CSS }} />
        <main
          id="main"
          className="sp-academy-main"
          data-training-authority={ACADEMY_PROVENANCE.authority}
          style={{
            padding: '20px 16px 64px',
            color: '#F1F5F9',
            display: 'grid',
            gap: 22,
          }}
        >
          {/* Top Breadcrumb + Quick Tools */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Link
              href="/hub/training"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                color: '#94A3B8',
                fontSize: 13,
                fontWeight: 700,
                textDecoration: 'none',
                minHeight: 44,
              }}
            >
              <ArrowLeft size={16} aria-hidden="true" />
              <span>Back To Training Games</span>
            </Link>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                onClick={() => setLingoOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#BAE6FD',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <BookOpen size={15} color="#38BDF8" aria-hidden="true" />
                <span>Lingo Vault (120)</span>
              </button>

              <button
                type="button"
                onClick={() => setCheatSheetOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(0, 212, 255, 0.35)',
                  background: 'rgba(0, 212, 255, 0.1)',
                  color: '#E0F2FE',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <BookMarked size={15} color="#00D4FF" aria-hidden="true" />
                <span>Pocket Cheat Sheet</span>
              </button>

              <button
                type="button"
                onClick={() => setDuelOpen((prev) => !prev)}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: duelOpen
                    ? '1px solid #00D4FF'
                    : '1px solid rgba(56, 189, 248, 0.38)',
                  background: duelOpen
                    ? 'rgba(0, 212, 255, 0.2)'
                    : 'rgba(56, 189, 248, 0.1)',
                  color: '#BAE6FD',
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Swords size={15} color="#00D4FF" aria-hidden="true" />
                <span>5-Hand Friend Duel</span>
              </button>

              <button
                type="button"
                aria-pressed={prefs.fourColorDeck}
                onClick={handleToggleFourColorDeck}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 8,
                  border: prefs.fourColorDeck
                    ? '1px solid #38BDF8'
                    : '1px solid rgba(148, 163, 184, 0.32)',
                  background: prefs.fourColorDeck
                    ? 'rgba(56, 189, 248, 0.18)'
                    : 'rgba(255, 255, 255, 0.04)',
                  color: prefs.fourColorDeck ? '#E0F2FE' : '#CBD5E1',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span aria-hidden="true">
                  <span style={{ color: '#E2E8F0' }}>♠</span>
                  <span style={{ color: '#F87171' }}>♥</span>
                  <span style={{ color: prefs.fourColorDeck ? '#38BDF8' : '#F87171' }}>♦</span>
                  <span style={{ color: prefs.fourColorDeck ? '#4ADE80' : '#E2E8F0' }}>♣</span>
                </span>
                <span>{prefs.fourColorDeck ? '4-Color On' : '4-Color Deck'}</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadCoachingDossier}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(148, 163, 184, 0.32)',
                  background: 'rgba(255, 255, 255, 0.04)',
                  color: '#E2E8F0',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Download size={14} color="#00D4FF" aria-hidden="true" />
                <span>Coaching Dossier</span>
              </button>

              <button
                type="button"
                onClick={() => setStudyDataOpen(true)}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 8,
                  border: '1px solid rgba(56, 189, 248, 0.38)',
                  background: 'rgba(56, 189, 248, 0.1)',
                  color: '#BAE6FD',
                  fontWeight: 700,
                  fontSize: 12.5,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <SlidersHorizontal size={14} color="#00D4FF" aria-hidden="true" />
                <span>Study Data &amp; Accessibility</span>
              </button>

              <Link
                href="/hub/training/academy/felt-lab"
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 8,
                  border: '1px solid rgba(74, 222, 128, 0.38)',
                  background: 'rgba(74, 222, 128, 0.12)',
                  color: '#86EFAC',
                  fontWeight: 700,
                  fontSize: 13,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Gamepad2 size={15} aria-hidden="true" />
                <span>The Felt Lab Table</span>
              </Link>
            </div>
          </div>

          {isOffline && (
            <div
              role="status"
              style={{
                padding: '12px 16px',
                borderRadius: 8,
                background: 'rgba(56, 189, 248, 0.12)',
                border: '1px solid rgba(56, 189, 248, 0.36)',
                color: '#BAE6FD',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <WifiOff size={16} color="#38BDF8" aria-hidden="true" />
              <span>Offline Study Mode Active - Progress Will Sync Automatically</span>
            </div>
          )}

          {syncNotice && !isOffline && (
            <div
              role="status"
              style={{
                padding: '12px 16px',
                borderRadius: 8,
                background: 'rgba(74, 222, 128, 0.12)',
                border: '1px solid rgba(74, 222, 128, 0.36)',
                color: '#86EFAC',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <CheckCircle2 size={16} color="#4ADE80" aria-hidden="true" />
              <span>{syncNotice}</span>
            </div>
          )}

          {!authUser?.id && guestProgress && (
            <div
              role="status"
              style={{
                padding: '12px 16px',
                borderRadius: 8,
                background: 'rgba(0, 212, 255, 0.12)',
                border: '1px solid rgba(0, 212, 255, 0.36)',
                color: '#E0F2FE',
                fontSize: 13,
                fontWeight: 700,
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <span>
                Saved Guest Practice Ready To Sync (
                {[
                  guestProgress.previewedLessons?.length
                    ? countLabel(guestProgress.previewedLessons.length, 'Preview Lesson')
                    : null,
                  guestProgress.feltLabHandsPlayed
                    ? countLabel(guestProgress.feltLabHandsPlayed, 'Felt Lab Hand')
                    : null,
                  guestProgress.heroHookCompleted ? 'Instant Instinct Spot' : null,
                ]
                  .filter(Boolean)
                  .join(' · ')}
                ).
              </span>
              <Link
                href="/auth/login?redirect=/hub/training/academy"
                style={{
                  padding: '6px 12px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                }}
              >
                Sign In Free To Sync &amp; Claim Diamonds
              </Link>
            </div>
          )}

          {duelOpen && (
            <AcademyWidgetErrorBoundary label="5-Hand Friend Duel">
              <ChallengeFriendDuelCard
                initialMode={queryChallenge || 'showdown'}
                initialSeed={querySeed}
                inboundDuelCode={queryDuel}
                onClose={handleCloseDuel}
              />
            </AcademyWidgetErrorBoundary>
          )}

          {/* Hero Command Header */}
          <section
            style={{
              padding: '24px 24px',
              borderRadius: 8,
              background:
                'linear-gradient(135deg, rgba(0, 212, 255, 0.15) 0%, rgba(11, 18, 32, 0.96) 55%, rgba(96, 165, 250, 0.12) 100%)',
              border: '1px solid rgba(0, 212, 255, 0.3)',
              display: 'grid',
              gap: 18,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 18 }}>
              <div style={{ flex: '1 1 360px' }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.09em', color: '#00D4FF', marginBottom: 8 }}>
                  <GraduationCap size={15} aria-hidden="true" />
                  <span>{ACADEMY_PROVENANCE.label} · 30-Day Curriculum</span>
                </div>
                <h1 style={{ margin: '0 0 8px', fontSize: 'clamp(24px, 3.6vw, 34px)', fontWeight: 900, lineHeight: 1.15, color: '#F8FAFC' }}>
                  Zero-To-Hero Poker Academy
                </h1>
                <p style={{ margin: '0 0 14px', fontSize: 14.5, lineHeight: 1.6, color: '#CBD5E1', maxWidth: 660 }}>
                  Built For Players Who Have Never Played A Single Hand Of Poker. Master The Rules, Hand Rankings,
                  120+ Lingo Terms, Live Casino &amp; Home-Game Etiquette, Poker Math, Preflop &amp; Postflop Strategy,
                  And Exploitative Winning Play Across 5 Phases, 20 Courses, And 100 Interactive Lessons.
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                  <Link
                    href={resumeHref}
                    style={{
                      minHeight: 46,
                      padding: '0 20px',
                      borderRadius: 8,
                      background: '#00D4FF',
                      color: '#06101F',
                      fontWeight: 800,
                      fontSize: 14,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <Play size={16} aria-hidden="true" />
                    <span>{resumeLabel}</span>
                  </Link>

                  <button
                    type="button"
                    aria-expanded={weakestWarmupOpen}
                    onClick={() => setWeakestWarmupOpen((prev) => !prev)}
                    style={{
                      minHeight: 46,
                      padding: '0 16px',
                      borderRadius: 8,
                      border: weakestWarmupOpen
                        ? '1px solid #00D4FF'
                        : '1px solid rgba(0, 212, 255, 0.48)',
                      background: weakestWarmupOpen
                        ? 'rgba(0, 212, 255, 0.22)'
                        : 'rgba(0, 212, 255, 0.12)',
                      color: '#E0F2FE',
                      fontWeight: 800,
                      fontSize: 13.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    <Target size={16} color="#00D4FF" aria-hidden="true" />
                    <span>3-Min Weakest-Spot Warmup</span>
                  </button>

                  <button
                    type="button"
                    aria-expanded={smartSessionOpen}
                    onClick={() => setSmartSessionOpen((prev) => !prev)}
                    style={{
                      minHeight: 46,
                      padding: '0 16px',
                      borderRadius: 8,
                      border: smartSessionOpen
                        ? '1px solid #4ADE80'
                        : '1px solid rgba(74, 222, 128, 0.45)',
                      background: smartSessionOpen
                        ? 'rgba(74, 222, 128, 0.2)'
                        : 'rgba(74, 222, 128, 0.12)',
                      color: '#86EFAC',
                      fontWeight: 800,
                      fontSize: 13.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    <Zap size={16} color="#4ADE80" aria-hidden="true" />
                    <span>Start 5-Min Smart Session</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!authUser?.id) {
                        window.location.href = '/auth/login?redirect=/hub/training/academy';
                        return;
                      }
                      setPlacementOpen(true);
                    }}
                    style={{
                      minHeight: 46,
                      padding: '0 16px',
                      borderRadius: 8,
                      border: '1px solid rgba(148, 163, 184, 0.35)',
                      background: 'rgba(255, 255, 255, 0.05)',
                      color: '#F1F5F9',
                      fontWeight: 700,
                      fontSize: 13.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                    }}
                  >
                    <Compass size={16} color="#38BDF8" aria-hidden="true" />
                    <span>60-Sec Placement Check</span>
                  </button>
                </div>
              </div>

              {/* Live Stats Summary Box */}
              <div
                style={{
                  flex: '0 1 320px',
                  width: '100%',
                  padding: 16,
                  borderRadius: 8,
                  background: 'rgba(6, 12, 24, 0.8)',
                  border: '1px solid rgba(148, 163, 184, 0.18)',
                  display: 'grid',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>30-DAY JOURNEY</span>
                  <strong style={{ fontSize: 14, color: '#00D4FF' }}>Day {currentDay} / 30</strong>
                </div>

                {(progress?.enrollment?.graduatedAt || progress?.summary?.capstonePassed) && (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
                    <AcademyGraduateBadge
                      graduatedAt={progress?.enrollment?.graduatedAt}
                      capstonePassed={progress?.summary?.capstonePassed}
                      certificateCode={
                        progress?.enrollment?.certificateCode || certificate?.certificateCode || ''
                      }
                    />
                  </div>
                )}

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 5 }}>
                    <span>{completedCount} / 100 Lessons Complete</span>
                    <strong style={{ color: '#4ADE80' }}>{overallPct}%</strong>
                  </div>
                  <div
                    role="progressbar"
                    aria-label="Academy completion percentage"
                    aria-valuenow={overallPct}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    style={{ height: 8, borderRadius: 6, background: 'rgba(148,163,184,0.2)', overflow: 'hidden' }}
                  >
                    <div
                      style={{
                        width: `${overallPct}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)',
                      }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#94A3B8' }}>
                      <Flame size={13} color="#60A5FA" aria-hidden="true" /> STREAK
                    </div>
                    <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{countLabel(streakDays, 'Day')}</strong>
                  </div>
                  <div style={{ padding: 10, borderRadius: 8, background: 'rgba(255,255,255,0.04)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: '#94A3B8' }}>
                      <Shield size={13} color="#00D4FF" aria-hidden="true" /> STREAK SHIELDS
                    </div>
                    <strong style={{ fontSize: 16, color: '#F8FAFC' }}>{streakShields} Active</strong>
                  </div>
                </div>

                {!authUser?.id && !loading && (
                  <p style={{ margin: 0, fontSize: 12, color: '#94A3B8' }}>
                    Phase 1 Lessons 1-2 Are Open To Preview Right Now.{' '}
                    <Link href="/auth/login?redirect=/hub/training/academy" style={{ color: '#00D4FF', fontWeight: 700 }}>
                      Sign In
                    </Link>{' '}
                    To Save Progress, Take Graded Boss Exams, And Earn Up To 300 Diamonds.
                  </p>
                )}
              </div>
            </div>

            {/* Daily Study Pace Selector & Estimated Days To Graduation */}
            <div
              aria-label="Daily Study Pace Selector"
              style={{
                padding: '12px 14px',
                borderRadius: 8,
                background: 'rgba(6, 16, 31, 0.84)',
                border: '1px solid rgba(56, 189, 248, 0.24)',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 12.5,
                    fontWeight: 800,
                    color: '#BAE6FD',
                  }}
                >
                  <Clock size={14} color="#00D4FF" aria-hidden="true" />
                  <span>Daily Study Pace:</span>
                </span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Choose Daily Study Pace">
                  {DAILY_PACE_OPTIONS.map((pace) => {
                    const active = pace.id === selectedPace.id;
                    return (
                      <button
                        key={pace.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => handleSelectDailyPace(pace.id)}
                        style={{
                          minHeight: 34,
                          padding: '0 10px',
                          borderRadius: 6,
                          border: active
                            ? '1px solid #00D4FF'
                            : '1px solid rgba(148, 163, 184, 0.25)',
                          background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                          color: active ? '#00D4FF' : '#CBD5E1',
                          fontSize: 12,
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {pace.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 12.5,
                  color: '#E2E8F0',
                }}
              >
                {remainingLessons === 0 ? (
                  <strong style={{ color: '#4ADE80' }}>
                    All 100 Lessons Complete - Ready For Graduation Capstone
                  </strong>
                ) : (
                  <>
                    <span style={{ color: '#94A3B8' }}>Days To Graduation:</span>
                    <strong style={{ color: '#4ADE80', fontSize: 14 }}>
                      {countLabel(estimatedDaysToGraduation, 'Day')}
                    </strong>
                    <span style={{ color: '#94A3B8', fontSize: 12 }}>
                      ({countLabel(remainingLessons, 'Lesson')} Remaining At {countLabel(selectedPace.lessonsPerDay, 'Lesson')}/Day)
                    </span>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* Adaptive 3-Minute Weakest-Spot Warmup Diagnostic Panel */}
          {weakestWarmupOpen && (
            <section
              aria-label="3-Minute Weakest-Spot Warmup"
              style={{
                padding: 18,
                borderRadius: 8,
                background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.14) 0%, rgba(11, 18, 32, 0.96) 65%)',
                border: '1px solid rgba(0, 212, 255, 0.45)',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
                <div style={{ display: 'grid', gap: 3 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                    <Target size={16} color="#00D4FF" aria-hidden="true" />
                    <strong style={{ fontSize: 15.5, color: '#F8FAFC' }}>
                      3-Min Weakest-Spot Warmup Diagnostic
                    </strong>
                  </div>
                  <span style={{ fontSize: 12.5, color: '#CBD5E1' }}>
                    Weakest Pillar: <strong style={{ color: '#00D4FF' }}>{weakestSpotPlan.weakestPillar.name} ({weakestSpotPlan.weakestPillar.scorePct}%)</strong>
                    {weakestSpotPlan.uniqueVaultTags.length > 0
                      ? ` · Active Leak Tags: ${weakestSpotPlan.uniqueVaultTags.join(', ')}`
                      : ' · Zero Active Leak Tags Yet'}
                    {weakestSpotPlan.lowestLab.accuracyPct !== null
                      ? ` · Lowest Lab: ${weakestSpotPlan.lowestLab.label} (${weakestSpotPlan.lowestLab.accuracyPct}%)`
                      : ` · Target Lab: ${weakestSpotPlan.lowestLab.label}`}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {weakestSpotPlan.primaryLaunch.isAnchor ? (
                    <a
                      href={weakestSpotPlan.primaryLaunch.href}
                      style={{
                        minHeight: 38,
                        padding: '0 14px',
                        borderRadius: 6,
                        background: '#00D4FF',
                        color: '#06101F',
                        fontSize: 12.5,
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>{weakestSpotPlan.primaryLaunch.label}</span>
                    </a>
                  ) : (
                    <Link
                      href={weakestSpotPlan.primaryLaunch.href}
                      style={{
                        minHeight: 38,
                        padding: '0 14px',
                        borderRadius: 6,
                        background: '#00D4FF',
                        color: '#06101F',
                        fontSize: 12.5,
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Play size={14} aria-hidden="true" />
                      <span>{weakestSpotPlan.primaryLaunch.label}</span>
                    </Link>
                  )}

                  <button
                    type="button"
                    onClick={() => setWeakestWarmupOpen(false)}
                    style={{
                      minHeight: 38,
                      padding: '4px 10px',
                      borderRadius: 6,
                      border: '1px solid rgba(148,163,184,0.32)',
                      background: 'transparent',
                      color: '#94A3B8',
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Close
                  </button>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                <a
                  href={authUser?.id && dueWarmupCount > 0 ? '#mistake-vault' : '#daily-hand-of-the-day'}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 12, 24, 0.82)',
                    border: '1px solid rgba(56, 189, 248, 0.34)',
                    color: '#E0F2FE',
                    textDecoration: 'none',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>
                    MIN 1 · MISTAKE VAULT FOCUS
                  </span>
                  <strong style={{ fontSize: 13.5 }}>
                    {authUser?.id && dueWarmupCount > 0
                      ? `Drill ${countLabel(dueWarmupCount, 'Due Mistake Card')}`
                      : 'Warm Up On Daily Academy Hand'}
                  </strong>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>
                    {weakestSpotPlan.uniqueVaultTags.length > 0
                      ? `Priority Tags: ${weakestSpotPlan.uniqueVaultTags.join(' · ')}`
                      : 'Lock In Active Recall Before Drifting Into Autopilot'}
                  </span>
                </a>

                <Link
                  href={weakestSpotPlan.lowestLab.href}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 12, 24, 0.82)',
                    border: '1px solid rgba(0, 212, 255, 0.38)',
                    color: '#E0F2FE',
                    textDecoration: 'none',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF' }}>
                    MIN 2 · LOWEST-SCORING LAB
                    {weakestSpotPlan.lowestLab.accuracyPct !== null
                      ? ` (${weakestSpotPlan.lowestLab.accuracyPct}%)`
                      : ''}
                  </span>
                  <strong style={{ fontSize: 13.5 }}>{weakestSpotPlan.lowestLab.label}</strong>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>
                    Run 5 Fast Reps To Raise Your Weakest Unlocked Lab
                  </span>
                </Link>

                <Link
                  href={weakestSpotPlan.reviewLessonHref}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 12, 24, 0.82)',
                    border: '1px solid rgba(74, 222, 128, 0.36)',
                    color: '#DCFCE7',
                    textDecoration: 'none',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80' }}>
                    MIN 3 · WEAKEST PILLAR REVIEW ({weakestSpotPlan.weakestPillar.scorePct}%)
                  </span>
                  <strong style={{ fontSize: 13.5 }}>{weakestSpotPlan.reviewLesson.title}</strong>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>
                    Close Your Biggest Gap In {weakestSpotPlan.weakestPillar.name}
                  </span>
                </Link>
              </div>
            </section>
          )}

          {/* 3-Step Smart 5-Minute Autopilot Session Queue */}
          {smartSessionOpen && (
            <section
              aria-label="Today's 5-Minute Smart Study Session"
              style={{
                padding: 18,
                borderRadius: 8,
                background: 'linear-gradient(135deg, rgba(74, 222, 128, 0.12) 0%, rgba(11, 18, 32, 0.96) 65%)',
                border: '1px solid rgba(74, 222, 128, 0.42)',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <Zap size={16} color="#4ADE80" aria-hidden="true" />
                  <strong style={{ fontSize: 15, color: '#F8FAFC' }}>
                    Your Personalized 5-Minute Smart Session Queue
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => setSmartSessionOpen(false)}
                  style={{
                    padding: '4px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(148,163,184,0.3)',
                    background: 'transparent',
                    color: '#94A3B8',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  Close
                </button>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 10 }}>
                <a
                  href={authUser?.id && dueWarmupCount > 0 ? '#mistake-vault' : '#daily-hand-of-the-day'}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 12, 24, 0.78)',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    color: '#E0F2FE',
                    textDecoration: 'none',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>STEP 1 · 1 MIN WARM-UP</span>
                  <strong style={{ fontSize: 13.5 }}>
                    {authUser?.id && dueWarmupCount > 0
                      ? `Clear ${countLabel(dueWarmupCount, 'Due Mistake Vault Spot')}`
                      : 'Solve Today\'s Daily Hand Of The Day'}
                  </strong>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>Sharpen Active Recall Before New Material</span>
                </a>

                <Link
                  href={weakestPillar.href}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 12, 24, 0.78)',
                    border: '1px solid rgba(56, 189, 248, 0.36)',
                    color: '#E0F2FE',
                    textDecoration: 'none',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>
                    STEP 2 · 2 MIN WEAKEST PILLAR ({weakestPillar.scorePct}%)
                  </span>
                  <strong style={{ fontSize: 13.5 }}>{weakestPillar.label}</strong>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>
                    Targeted Drill For {weakestPillar.name}
                  </span>
                </Link>

                <Link
                  href={`/hub/training/academy/${nextLesson.phaseId}/${nextLesson.courseId}?lesson=${nextLesson.id}`}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 12, 24, 0.78)',
                    border: '1px solid rgba(74, 222, 128, 0.36)',
                    color: '#DCFCE7',
                    textDecoration: 'none',
                    display: 'grid',
                    gap: 4,
                  }}
                >
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#4ADE80' }}>STEP 3 · 2 MIN MICRO-LESSON</span>
                  <strong style={{ fontSize: 13.5 }}>{nextLesson.title}</strong>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>Advance Your 30-Day Journey Streak</span>
                </Link>
              </div>
            </section>
          )}

          {/* Zero-Login 3-Second Playable Instant Hand Hook (First-Time Visitors) */}
          {completedCount === 0 && (
            <AcademyWidgetErrorBoundary label="Instant Poker Instinct Hook">
              <AcademyHeroInstantHook />
            </AcademyWidgetErrorBoundary>
          )}

          {/* Shared Daily Academy Hand Of The Day (Deterministic 3-Street Puzzle) */}
          <div id="daily-hand-of-the-day" style={{ scrollMarginTop: 80 }}>
            <AcademyWidgetErrorBoundary label="Daily Academy Hand Of The Day">
              <AcademyDailyHandCard />
            </AcademyWidgetErrorBoundary>
          </div>

          {/* Verified Graduate Certificate Banner (when graduated) */}
          {certificate && (
            <AcademyWidgetErrorBoundary label="Graduation Certificate">
              <GraduationCertificateCard certificate={certificate} />
            </AcademyWidgetErrorBoundary>
          )}

          {/* Adaptive Spaced-Repetition Mistake Vault 2-Min Warm-Up */}
          {authUser?.id && (
            <div id="mistake-vault" style={{ scrollMarginTop: 80 }}>
              <AcademyWidgetErrorBoundary label="Mistake Vault Warm-Up">
                <MistakeVaultWarmup
                  dueCount={dueWarmupCount}
                  dueReviews={progress?.dueReviews || []}
                  onCompleted={(fresh) => {
                    if (fresh) {
                      setProgress(fresh);
                      if (authUser?.id) saveAcademyProgressCache(fresh, authUser.id);
                    }
                  }}
                />
              </AcademyWidgetErrorBoundary>
            </div>
          )}

          {/* Felt Lab Tier 1-5 Mastery Strip */}
          {(() => {
            const clearedTiers = new Set(progress?.labSummary?.feltLabTiersCleared || []);
            const isFeltLabChampion = Boolean(
              progress?.labSummary?.feltLabChampion || progress?.summary?.feltLabChampion
            );
            return (
              <section
                aria-label="Felt Lab Tier 1-5 Mastery Strip"
                style={{
                  padding: '14px 18px',
                  borderRadius: 8,
                  background: 'rgba(11, 18, 32, 0.86)',
                  border: isFeltLabChampion
                    ? '1px solid rgba(74, 222, 128, 0.42)'
                    : '1px solid rgba(56, 189, 248, 0.24)',
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, fontWeight: 800, color: '#F8FAFC' }}>
                    <Gamepad2 size={16} color="#4ADE80" aria-hidden="true" />
                    <span>Felt Lab Tier 1-5 Mastery</span>
                  </div>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {[1, 2, 3, 4, 5].map((tier) => {
                      const cleared = clearedTiers.has(tier);
                      return (
                        <span
                          key={tier}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            fontSize: 12,
                            fontWeight: 800,
                            background: cleared ? 'rgba(74, 222, 128, 0.16)' : '#06101F',
                            border: cleared
                              ? '1px solid rgba(74, 222, 128, 0.44)'
                              : '1px solid rgba(148, 163, 184, 0.24)',
                            color: cleared ? '#86EFAC' : '#94A3B8',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          {cleared && <CheckCircle2 size={12} aria-hidden="true" />}
                          <span>T{tier}</span>
                        </span>
                      );
                    })}
                  </div>

                  {isFeltLabChampion && (
                    <span
                      style={{
                        padding: '4px 10px',
                        borderRadius: 6,
                        background: 'rgba(0, 212, 255, 0.16)',
                        border: '1px solid rgba(0, 212, 255, 0.4)',
                        color: '#BAE6FD',
                        fontSize: 12,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <Trophy size={13} color="#00D4FF" aria-hidden="true" />
                      <span>Felt Lab Champion</span>
                    </span>
                  )}
                </div>

                <Link
                  href="/hub/training/academy/felt-lab"
                  style={{
                    minHeight: 40,
                    padding: '0 14px',
                    borderRadius: 6,
                    background: 'rgba(74, 222, 128, 0.14)',
                    border: '1px solid rgba(74, 222, 128, 0.38)',
                    color: '#86EFAC',
                    fontSize: 12.5,
                    fontWeight: 800,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <span>Play Felt Lab</span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </section>
            );
          })()}

          {/* Interactive Lab Arcade (All 10 Labs) */}
          <AcademyWidgetErrorBoundary label="Interactive Lab Arcade">
            <AcademyLabArcadeCard
              labSummary={progress?.labSummary}
              highestUnlockedPhase={highestUnlockedPhase}
            />
          </AcademyWidgetErrorBoundary>

          {/* 5-Pillar Winning Player Readiness Meter */}
          <section
            aria-labelledby="pillars-h"
            style={{
              padding: 20,
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.72)',
              border: '1px solid rgba(148, 163, 184, 0.16)',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <h2 id="pillars-h" style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                5-Pillar Winning Player Readiness Meter
              </h2>
              <span style={{ fontSize: 12, color: '#94A3B8' }}>
                Computed From Server-Verified Lessons, Quizzes &amp; Phase Boss Exams
              </span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))', gap: 12 }}>
              {pillars.map((p) => (
                <div
                  key={p.id}
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: 'rgba(6, 12, 24, 0.7)',
                    border: '1px solid rgba(148, 163, 184, 0.14)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 6 }}>
                    <strong style={{ color: '#F8FAFC' }}>{p.name}</strong>
                    <span style={{ color: p.color, fontWeight: 800 }}>{p.scorePct}%</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 6, background: 'rgba(148,163,184,0.2)', overflow: 'hidden', marginBottom: 6 }}>
                    <div style={{ width: `${p.scorePct}%`, height: '100%', background: p.color }} />
                  </div>
                  <div style={{ fontSize: 12, color: '#94A3B8' }}>
                    {p.lessonsCompleted}/{p.lessonsTotal} Lessons {p.examPassed ? '· Boss Exam Passed' : ''}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Mastery Freshness, Leak Pattern Diagnosis & Club Arena Handoff */}
          <AcademyWidgetErrorBoundary label="Mastery Freshness & Decay Radar">
            <AcademyMasteryRadarCard progress={progress} />
          </AcademyWidgetErrorBoundary>

          {/* Beginner Leak Radar (Top 3 Focus Areas) */}
          <AcademyWidgetErrorBoundary label="Beginner Leak Radar">
            <BeginnerLeakRadarCard leaks={progress?.beginnerLeakRadar || []} />
          </AcademyWidgetErrorBoundary>

          {/* Live Table Readiness Score & Session Bankroll Planner */}
          <AcademyWidgetErrorBoundary label="Live Table Readiness">
            <AcademyLiveReadinessCard
              pillars={pillars}
              labSummary={progress?.labSummary}
              summary={progress?.summary}
              enrollment={progress?.enrollment}
              highestUnlockedPhase={highestUnlockedPhase}
              onOpenCheatSheet={() => setCheatSheetOpen(true)}
              onOpenWalkthrough={() => setWalkthroughOpen((prev) => !prev)}
            />
          </AcademyWidgetErrorBoundary>

          {/* Interactive 6-Scene First Night At A Casino Walkthrough */}
          <div id="first-night-walkthrough" style={{ scrollMarginTop: 80 }}>
            {walkthroughOpen && (
              <AcademyWidgetErrorBoundary label="First Night Casino Walkthrough">
                <FirstNightCasinoWalkthrough onClose={() => setWalkthroughOpen(false)} />
              </AcademyWidgetErrorBoundary>
            )}
          </div>

          {/* 60-Second Pre-Session Mindset & Stop-Loss Ritual */}
          <AcademyWidgetErrorBoundary label="Pre-Session Ritual">
            <AcademyPreSessionRitual />
          </AcademyWidgetErrorBoundary>

          {/* Assessment Score History & Shareable Milestones */}
          <AcademyWidgetErrorBoundary label="Assessment Score History">
            <AcademyAttemptHistoryCard
              recentAttempts={progress?.recentAttempts || []}
              milestones={progress?.milestones || []}
              bestScoresByTarget={progress?.bestScoresByTarget}
              playerName={
                authUser?.user_metadata?.display_name ||
                authUser?.email?.split('@')[0] ||
                'Academy Player'
              }
            />
          </AcademyWidgetErrorBoundary>

          {/* Today's Adaptive 15-Minute Focus Mission */}
          <AcademyWidgetErrorBoundary label="Daily Focus Mission">
            <AcademyDailyMissionBar
              pillars={pillars}
              nextLesson={nextLesson}
              dueWarmupCount={dueWarmupCount}
              highestUnlockedPhase={highestUnlockedPhase}
              labSummary={progress?.labSummary}
              completedLessonsCount={progress?.summary?.completedLessonsCount || 0}
            />
          </AcademyWidgetErrorBoundary>

          {/* Instant Curriculum & Lingo Search */}
          <AcademyWidgetErrorBoundary label="Curriculum & Lingo Search">
            <AcademyCurriculumSearch />
          </AcademyWidgetErrorBoundary>

          {/* Interactive 30-Day Calendar + 1-Tap Printable 30-Day Wall Tracker + .ICS Study Reminder */}
          <div style={{ display: 'grid', gap: 10 }}>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'rgba(6, 16, 31, 0.86)',
                border: '1px solid rgba(56, 189, 248, 0.24)',
              }}
            >
              <span style={{ fontSize: 12.5, fontWeight: 700, color: '#CBD5E1' }}>
                Study Offline, Sync A 30-Day Calendar Reminder, Or Print Your Wall Tracker
              </span>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#94A3B8' }}>
                  <span>Daily Reminder:</span>
                  <select
                    aria-label="Daily Study Reminder Hour"
                    value={icsHour}
                    onChange={(e) => setIcsHour(Number(e.target.value))}
                    style={{
                      minHeight: 38,
                      padding: '0 8px',
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(148,163,184,0.32)',
                      color: '#E2E8F0',
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    <option value={8}>8:00 AM</option>
                    <option value={12}>12:00 PM</option>
                    <option value={19}>7:00 PM</option>
                    <option value={20}>8:00 PM</option>
                    <option value={21}>9:00 PM</option>
                  </select>
                </label>
                <button
                  type="button"
                  onClick={handleDownloadStudyCalendar}
                  style={{
                    minHeight: 38,
                    padding: '0 12px',
                    borderRadius: 6,
                    border: '1px solid rgba(74, 222, 128, 0.42)',
                    background: 'rgba(74, 222, 128, 0.14)',
                    color: '#86EFAC',
                    fontSize: 12.5,
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <CalendarPlus size={14} aria-hidden="true" />
                  <span>Add 30-Day Calendar Reminder (ICS)</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintWallTracker}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: '1px solid rgba(0, 212, 255, 0.42)',
                  background: 'rgba(0, 212, 255, 0.14)',
                  color: '#BAE6FD',
                  fontSize: 12.5,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Printer size={15} color="#00D4FF" aria-hidden="true" />
                <span>Print 30-Day Wall Tracker</span>
              </button>
              </div>
            </div>

            <AcademyWidgetErrorBoundary label="30-Day Interactive Calendar">
              <ThirtyDayCalendarStrip
                currentDay={currentDay}
                completedLessonIds={progress?.completedLessonIds || []}
                bestScores={bestScores}
                highestUnlockedPhase={highestUnlockedPhase}
              />
            </AcademyWidgetErrorBoundary>

            {/* Print-Ready 30-Day Checkbox Wall Grid (Hidden Off-Screen On Display, Visible Under @media print) */}
            <section
              className="sp-wall-tracker-print-only"
              aria-hidden="true"
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 18, fontWeight: 900 }}>
                    Smarter.Poker Zero-To-Hero Poker Academy - 30-Day Wall Tracker
                  </h2>
                  <p style={{ margin: '4px 0 0', fontSize: 12 }}>
                    Check Off Each Day After Finishing Your Micro-Lessons And Interactive Lab · Play-Credit Only
                  </p>
                </div>
                <strong style={{ fontSize: 13 }}>
                  Completed: {completedCount} / {totalLessonsCount} Lessons
                </strong>
              </div>
              <div className="sp-wall-tracker-grid">
                {WALL_TRACKER_DAYS.map((day) => {
                  const dayLessons = getLessonsForDay(day);
                  const examLabel = WALL_TRACKER_EXAM_LABELS[day] || '';
                  const dayComplete =
                    dayLessons.length > 0 && dayLessons.every((l) => completedSet.has(l.id));
                  return (
                    <div key={`wall-day-${day}`} className="sp-wall-tracker-cell">
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 800, marginBottom: 4 }}>
                        <span>Day {day}</span>
                        <span>{dayComplete ? '[X]' : '[ ]'}</span>
                      </div>
                      <div style={{ fontSize: 12 }}>
                        {examLabel ||
                          (dayLessons[0]
                            ? `Course ${dayLessons[0].courseNumber} (${countLabel(dayLessons.length, 'Lesson')})`
                            : 'Study & Review')}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* 5-Phase Interactive Stepper + Course Syllabus */}
          <section aria-labelledby="roadmap-h" style={{ display: 'grid', gap: 16 }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <h2 id="roadmap-h" style={{ margin: 0, fontSize: 20, fontWeight: 800 }}>
                5-Phase Roadmap (20 Courses · 100 Lessons)
              </h2>
              <span style={{ fontSize: 12.5, color: '#94A3B8' }}>
                Pass Each Phase Boss Exam (≥85%) To Unlock The Next Phase &amp; Earn Lifetime Diamonds
              </span>
            </div>

            {/* Phase Selector Tabs */}
            <div
              role="tablist"
              aria-label="Academy Phases"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))',
                gap: 10,
              }}
            >
              {ACADEMY_PHASES.map((phase) => {
                const isSelected = phase.id === selectedPhase.id;
                const unlocked = phase.number <= highestUnlockedPhase;
                const examPassed = Boolean(bestScores[phase.examId]?.passed);
                const phaseLessons = phase.courses.flatMap((c) => c.lessons);
                const doneInPhase = phaseLessons.filter((l) => completedSet.has(l.id)).length;
                return (
                  <button
                    key={phase.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => setActivePhaseId(phase.id)}
                    style={{
                      minHeight: 82,
                      padding: '12px 14px',
                      borderRadius: 8,
                      border: isSelected
                        ? `2px solid ${phase.color}`
                        : '1px solid rgba(148, 163, 184, 0.2)',
                      background: isSelected ? 'rgba(15, 23, 42, 0.95)' : 'rgba(15, 23, 42, 0.55)',
                      color: '#F8FAFC',
                      textAlign: 'left',
                      cursor: 'pointer',
                      display: 'grid',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, fontWeight: 800, color: phase.color }}>
                      <span>PHASE {phase.number} · {phase.daysLabel.toUpperCase()}</span>
                      {examPassed ? (
                        <CheckCircle2 size={14} color="#4ADE80" aria-hidden="true" />
                      ) : !unlocked ? (
                        <Lock size={14} color="#94A3B8" aria-hidden="true" />
                      ) : null}
                    </div>
                    <strong style={{ fontSize: 13.5, lineHeight: 1.25 }}>
                      {phase.title.replace(/^Phase \d+:\s*/, '')}
                    </strong>
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>
                      {doneInPhase}/{phaseLessons.length} Lessons · +{phase.rewardDiamonds} ◆
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Phase Detail Panel */}
            <div
              style={{
                padding: 20,
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.78)',
                border: `1px solid ${selectedPhase.color}55`,
                display: 'grid',
                gap: 16,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 800, color: selectedPhase.color, textTransform: 'uppercase' }}>
                    {selectedPhase.daysLabel} · Badge: {selectedPhase.badgeName} · Milestone: {selectedPhase.rewardDiamonds} Diamonds
                  </div>
                  <h3 style={{ margin: '4px 0 4px', fontSize: 20, fontWeight: 800 }}>{selectedPhase.title}</h3>
                  <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1' }}>{selectedPhase.subtitle}</p>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {(() => {
                    const cachedInfo = cachedPhaseMap[selectedPhase.id] || null;
                    const isSavingPack = savingOfflinePhaseId === selectedPhase.id;
                    return (
                      <button
                        type="button"
                        disabled={isSavingPack}
                        data-offline-cached={cachedInfo ? 'true' : 'false'}
                        onClick={() => handleSavePhaseOffline(selectedPhase.id, selectedPhase.number)}
                        style={{
                          minHeight: 44,
                          padding: '0 14px',
                          borderRadius: 8,
                          border: cachedInfo
                            ? '1px solid rgba(74, 222, 128, 0.45)'
                            : '1px solid rgba(56, 189, 248, 0.4)',
                          background: cachedInfo
                            ? 'rgba(74, 222, 128, 0.14)'
                            : 'rgba(56, 189, 248, 0.12)',
                          color: cachedInfo ? '#86EFAC' : '#BAE6FD',
                          fontWeight: 800,
                          fontSize: 12.5,
                          cursor: isSavingPack ? 'wait' : 'pointer',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                      >
                        {cachedInfo ? (
                          <CheckCircle2 size={15} color="#4ADE80" aria-hidden="true" />
                        ) : (
                          <Download size={15} color="#38BDF8" aria-hidden="true" />
                        )}
                        <span>
                          {isSavingPack
                            ? `Saving Phase ${selectedPhase.number}...`
                            : cachedInfo
                              ? `Offline Ready (${countLabel(cachedInfo.lessonCount || 20, 'Lesson')})`
                              : `Save Phase ${selectedPhase.number} Offline`}
                        </span>
                      </button>
                    );
                  })()}

                  <Link
                    href={`/hub/training/academy/felt-lab?tier=${selectedPhase.feltLabTier}`}
                    style={{
                      minHeight: 44,
                      padding: '0 14px',
                      borderRadius: 8,
                      border: '1px solid rgba(74, 222, 128, 0.35)',
                      background: 'rgba(74, 222, 128, 0.1)',
                      color: '#86EFAC',
                      fontWeight: 700,
                      fontSize: 12.5,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Gamepad2 size={15} aria-hidden="true" />
                    <span>Felt Lab Tier {selectedPhase.feltLabTier}</span>
                  </Link>

                  <Link
                    href={`/hub/training/academy/exam/${selectedPhase.examId}`}
                    style={{
                      minHeight: 44,
                      padding: '0 16px',
                      borderRadius: 8,
                      background: selectedPhase.color,
                      color: '#06101F',
                      fontWeight: 800,
                      fontSize: 13,
                      textDecoration: 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Award size={15} aria-hidden="true" />
                    <span>
                      {bestScores[selectedPhase.examId]?.passed
                        ? `Boss Exam Passed (${bestScores[selectedPhase.examId].scorePct}%)`
                        : `Take Phase ${selectedPhase.number} Boss Exam`}
                    </span>
                  </Link>
                </div>
              </div>

              {/* Courses Grid */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                {selectedPhase.courses.map((course) => {
                  const locked = selectedPhase.number > highestUnlockedPhase;
                  const courseDone = course.lessons.filter((l) => completedSet.has(l.id)).length;
                  const allLessonsComplete = courseDone === course.lessons.length && course.lessons.length > 0;
                  const quizBest = bestScores[course.id];
                  const labCleared = completedLabSet.has(course.id);
                  return (
                    <div
                      key={course.id}
                      style={{
                        padding: 16,
                        borderRadius: 8,
                        background: 'rgba(6, 12, 24, 0.78)',
                        border: allLessonsComplete && quizBest?.passed
                          ? '1px solid rgba(74, 222, 128, 0.36)'
                          : '1px solid rgba(148, 163, 184, 0.18)',
                        display: 'flex',
                        flexDirection: 'column',
                        justifyContent: 'space-between',
                        gap: 12,
                        opacity: locked ? 0.72 : 1,
                      }}
                    >
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: selectedPhase.color, fontWeight: 800, marginBottom: 4 }}>
                          <span>COURSE {course.number} · DAY {course.days.join('-')}</span>
                          <span>About {course.estMinutes} Min</span>
                        </div>
                        <h4 style={{ margin: '0 0 8px', fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
                          {course.title}
                        </h4>
                        <ul style={{ margin: 0, paddingLeft: 16, display: 'grid', gap: 4, fontSize: 12.5, color: '#94A3B8' }}>
                          {course.lessons.map((l) => (
                            <li
                              key={l.id}
                              style={{
                                color: completedSet.has(l.id) ? '#86EFAC' : '#CBD5E1',
                              }}
                            >
                              {l.title}
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div style={{ display: 'grid', gap: 8 }}>
                        {/* At-a-Glance Course Status Micro-Badges */}
                        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                          <span
                            style={{
                              padding: '3px 8px',
                              borderRadius: 4,
                              fontSize: 12,
                              fontWeight: 800,
                              background: allLessonsComplete
                                ? 'rgba(74, 222, 128, 0.14)'
                                : 'rgba(148, 163, 184, 0.12)',
                              border: allLessonsComplete
                                ? '1px solid rgba(74, 222, 128, 0.42)'
                                : '1px solid rgba(148, 163, 184, 0.24)',
                              color: allLessonsComplete ? '#86EFAC' : '#CBD5E1',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                            }}
                          >
                            {allLessonsComplete && <CheckCircle2 size={12} aria-hidden="true" />}
                            <span>{courseDone}/{course.lessons.length} Lessons</span>
                          </span>

                          <span
                            style={{
                              padding: '3px 8px',
                              borderRadius: 4,
                              fontSize: 12,
                              fontWeight: 800,
                              background: quizBest?.passed
                                ? 'rgba(74, 222, 128, 0.14)'
                                : quizBest
                                  ? 'rgba(56, 189, 248, 0.14)'
                                  : 'rgba(148, 163, 184, 0.1)',
                              border: quizBest?.passed
                                ? '1px solid rgba(74, 222, 128, 0.42)'
                                : quizBest
                                  ? '1px solid rgba(56, 189, 248, 0.36)'
                                  : '1px solid rgba(148, 163, 184, 0.22)',
                              color: quizBest?.passed
                                ? '#86EFAC'
                                : quizBest
                                  ? '#BAE6FD'
                                  : '#94A3B8',
                            }}
                          >
                            {quizBest ? `Quiz: ${quizBest.scorePct}%` : 'Quiz Ready'}
                          </span>

                          {labCleared && (
                            <span
                              style={{
                                padding: '3px 8px',
                                borderRadius: 4,
                                fontSize: 12,
                                fontWeight: 800,
                                background: 'rgba(74, 222, 128, 0.14)',
                                border: '1px solid rgba(74, 222, 128, 0.42)',
                                color: '#86EFAC',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                              }}
                            >
                              <CheckCircle2 size={12} aria-hidden="true" />
                              <span>Lab Cleared</span>
                            </span>
                          )}
                        </div>

                        <div style={{ fontSize: 12, color: '#94A3B8' }}>
                          Lab: {course.labTitle}
                        </div>

                        <div style={{ display: 'flex', gap: 8 }}>
                          <Link
                            href={`/hub/training/academy/${selectedPhase.id}/${course.id}`}
                            style={{
                              flex: 1,
                              minHeight: 44,
                              padding: '0 12px',
                              borderRadius: 8,
                              background: locked ? 'rgba(148,163,184,0.16)' : 'rgba(0, 212, 255, 0.14)',
                              border: locked ? '1px solid rgba(148,163,184,0.25)' : '1px solid rgba(0, 212, 255, 0.35)',
                              color: locked ? '#94A3B8' : '#E0F2FE',
                              fontWeight: 800,
                              fontSize: 13,
                              textDecoration: 'none',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                            }}
                          >
                            {locked ? <Lock size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
                            <span>{locked ? 'Preview Locked' : courseDone > 0 ? 'Continue Course' : 'Start Course'}</span>
                          </Link>

                          {!locked && (
                            <Link
                              href={`/hub/training/academy/exam/${course.id}`}
                              style={{
                                minHeight: 44,
                                padding: '0 12px',
                                borderRadius: 8,
                                border: '1px solid rgba(56, 189, 248, 0.35)',
                                background: 'rgba(56, 189, 248, 0.08)',
                                color: '#BAE6FD',
                                fontWeight: 700,
                                fontSize: 12.5,
                                textDecoration: 'none',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              Quiz
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Day 30 Graduation Capstone & Goal Track Selector */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
              gap: 16,
            }}
          >
            {/* Goal Track Selector */}
            <div
              style={{
                padding: 20,
                borderRadius: 8,
                background: 'rgba(15, 23, 42, 0.72)',
                border: '1px solid rgba(148, 163, 184, 0.16)',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Target size={18} color="#00D4FF" aria-hidden="true" />
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>Your Day 30 Graduation Goal Track</h2>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {GOAL_TRACKS.map((track) => {
                  const selected = track.id === goalTrackId;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      disabled={savingTrack}
                      onClick={() => handleSelectGoalTrack(track.id)}
                      style={{
                        minHeight: 48,
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: selected ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.2)',
                        background: selected ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.03)',
                        color: selected ? '#E0F2FE' : '#CBD5E1',
                        fontWeight: 700,
                        fontSize: 12.5,
                        cursor: 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      {track.name}
                    </button>
                  );
                })}
              </div>
              <p style={{ margin: 0, fontSize: 13, color: '#94A3B8', lineHeight: 1.5 }}>
                {selectedTrack.description}
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {selectedTrack.recommendedGames.slice(0, 3).map((gid) => {
                  const game = getGameById(gid);
                  return (
                    <Link
                      key={gid}
                      href={`/hub/training?autoLaunch=${gid}`}
                      style={{
                        padding: '6px 10px',
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(148,163,184,0.2)',
                        color: '#00D4FF',
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                      }}
                    >
                      {game ? game.name : gid} →
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Day 30 Capstone Card */}
            <div
              style={{
                padding: 20,
                borderRadius: 8,
                background:
                  'linear-gradient(135deg, rgba(56, 189, 248, 0.12) 0%, rgba(15, 23, 42, 0.9) 100%)',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: '#38BDF8', fontSize: 12, fontWeight: 800, textTransform: 'uppercase' }}>
                  <Trophy size={14} aria-hidden="true" />
                  <span>Day 30 Final Certification</span>
                </div>
                <h2 style={{ margin: '6px 0 6px', fontSize: 18, fontWeight: 800 }}>{CAPSTONE_EXAM.title}</h2>
                <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
                  Pass 25 Comprehensive Server-Graded Questions Spanning All 5 Phases (≥85%) To Earn Your
                  Verifiable Graduate Certificate, Permanent Badge, And <strong>{CAPSTONE_EXAM.rewardDiamonds} Diamonds</strong>.
                </p>
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                <Link
                  href="/hub/training/academy/exam/capstone"
                  style={{
                    minHeight: 46,
                    padding: '0 18px',
                    borderRadius: 8,
                    background: highestUnlockedPhase >= 5 ? '#38BDF8' : 'rgba(148,163,184,0.2)',
                    color: highestUnlockedPhase >= 5 ? '#06101F' : '#94A3B8',
                    fontWeight: 800,
                    fontSize: 13.5,
                    textDecoration: 'none',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  {highestUnlockedPhase >= 5 ? <Sparkles size={15} aria-hidden="true" /> : <Lock size={15} aria-hidden="true" />}
                  <span>
                    {highestUnlockedPhase >= 5
                      ? 'Launch Day 30 Capstone Exam'
                      : 'Unlock Phase 5 To Take Capstone'}
                  </span>
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
                <span style={{ fontSize: 12, color: '#BAE6FD', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <Gem size={13} aria-hidden="true" /> +100 Diamonds Milestone
                </span>
              </div>
            </div>
          </section>

          {/* Days 31-60 Post-Graduation Roadmap + Tracked Graduate Bridge Checklist */}
          <div style={{ display: 'grid', gap: 14 }}>
            <AcademyWidgetErrorBoundary label="Days 31-60 Post-Graduation Roadmap">
              <PostGraduationRoadmapCard
                roadmap={progress?.days31To60Roadmap}
                goalTrack={goalTrackId}
                isGraduated={Boolean(progress?.enrollment?.graduatedAt)}
              />
            </AcademyWidgetErrorBoundary>

            <section
              aria-labelledby="grad-bridge-tracker-h"
              style={{
                padding: 18,
                borderRadius: 8,
                background: 'rgba(11, 18, 32, 0.9)',
                border: '1px solid rgba(0, 212, 255, 0.28)',
                display: 'grid',
                gap: 12,
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <h3 id="grad-bridge-tracker-h" style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#F8FAFC' }}>
                    Days 31-60 GTO Arena Graduate Bridge Tracker
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#94A3B8' }}>
                    Check Off Each Transition Drill As You Move From Zero-To-Hero Fundamentals Into The 107-Game GTO Arena.
                  </p>
                </div>
                <span
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    background: gradBridgeCompleted.length === GRADUATE_BRIDGE_DRILLS.length
                      ? 'rgba(74, 222, 128, 0.16)'
                      : 'rgba(0, 212, 255, 0.12)',
                    border: gradBridgeCompleted.length === GRADUATE_BRIDGE_DRILLS.length
                      ? '1px solid rgba(74, 222, 128, 0.45)'
                      : '1px solid rgba(0, 212, 255, 0.35)',
                    color: gradBridgeCompleted.length === GRADUATE_BRIDGE_DRILLS.length ? '#86EFAC' : '#BAE6FD',
                    fontSize: 12.5,
                    fontWeight: 800,
                  }}
                >
                  {gradBridgeCompleted.length}/{GRADUATE_BRIDGE_DRILLS.length} Graduate Bridge Drills Completed
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Graduate Bridge Drills Completion"
                aria-valuenow={Math.round((gradBridgeCompleted.length / GRADUATE_BRIDGE_DRILLS.length) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{ height: 6, borderRadius: 4, background: 'rgba(148, 163, 184, 0.2)', overflow: 'hidden' }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.round((gradBridgeCompleted.length / GRADUATE_BRIDGE_DRILLS.length) * 100)}%`,
                    background: 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 10 }}>
                {GRADUATE_BRIDGE_DRILLS.map((drill) => {
                  const checked = gradBridgeCompleted.includes(drill.id);
                  return (
                    <div
                      key={drill.id}
                      style={{
                        padding: 12,
                        borderRadius: 6,
                        background: checked ? 'rgba(74, 222, 128, 0.08)' : '#06101F',
                        border: checked
                          ? '1px solid rgba(74, 222, 128, 0.38)'
                          : '1px solid rgba(148, 163, 184, 0.2)',
                        display: 'flex',
                        alignItems: 'flex-start',
                        justifyContent: 'space-between',
                        gap: 10,
                      }}
                    >
                      <label
                        style={{
                          display: 'flex',
                          alignItems: 'flex-start',
                          gap: 10,
                          cursor: 'pointer',
                          flex: 1,
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleGradBridgeDrill(drill.id)}
                          style={{
                            width: 18,
                            height: 18,
                            marginTop: 2,
                            accentColor: '#4ADE80',
                            cursor: 'pointer',
                            flexShrink: 0,
                          }}
                        />
                        <span style={{ display: 'grid', gap: 2 }}>
                          <span style={{ fontSize: 12, fontWeight: 800, color: checked ? '#86EFAC' : '#38BDF8', textTransform: 'uppercase' }}>
                            {drill.area}
                          </span>
                          <span
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: checked ? '#CBD5E1' : '#F1F5F9',
                              textDecoration: checked ? 'line-through' : 'none',
                              lineHeight: 1.4,
                            }}
                          >
                            {drill.label}
                          </span>
                        </span>
                      </label>
                      <Link
                        href={drill.href}
                        aria-label={`Open ${drill.area}`}
                        style={{
                          minHeight: 34,
                          padding: '0 10px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          background: 'rgba(56, 189, 248, 0.1)',
                          color: '#BAE6FD',
                          fontSize: 12,
                          fontWeight: 800,
                          textDecoration: 'none',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span>Open</span>
                        <ArrowRight size={12} aria-hidden="true" />
                      </Link>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>

          {/* Honest Provenance Footer */}
          <footer
            style={{
              padding: 14,
              borderRadius: 8,
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(148, 163, 184, 0.14)',
              fontSize: 12,
              color: '#94A3B8',
              lineHeight: 1.55,
            }}
          >
            <strong>Curriculum Provenance:</strong> {ACADEMY_PROVENANCE.notice}
          </footer>
        </main>
      </HubPageShell>

      {cheatSheetOpen && (
        <CheatSheetDrawer
          isOpen={cheatSheetOpen}
          onClose={() => setCheatSheetOpen(false)}
          progress={progress}
        />
      )}
      {studyDataOpen && (
        <AcademyStudyDataDrawer
          isOpen={studyDataOpen}
          onClose={() => setStudyDataOpen(false)}
          progress={progress}
          onPacksChanged={() => setCachedPhases(listOfflineCachedPhases())}
        />
      )}
      {lingoOpen && (
        <LingoEncyclopediaModal isOpen={lingoOpen} onClose={() => setLingoOpen(false)} />
      )}
      {placementOpen && (
        <PlacementQuizModal
          isOpen={placementOpen}
          onClose={() => setPlacementOpen(false)}
          onCompleted={(data) => {
            if (data?.progress) {
              setProgress(data.progress);
              if (authUser?.id) saveAcademyProgressCache(data.progress, authUser.id);
            }
          }}
        />
      )}
    </PageTransition>
  );
}

export async function getServerSideProps({ query }) {
  const ssrDuelQuery = typeof query?.duel === 'string' ? query.duel.trim().slice(0, 512) : '';
  return {
    props: {
      ssrDuelQuery,
    },
  };
}
