import { academyNavigationTitle, academyAssessmentTitle } from '../../../../src/content/academy/es/navigation.mjs';
import { academyCourseOrder } from '../../../../src/lib/academy/courseOrder.mjs';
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

import { CHAPTER_NAMES as PHASE_NAMES, courseContinuation, lastPractice } from '../../../../src/lib/academy/courseContinuation.mjs';
import FirstTablePath from '../../../../src/components/training/academy/FirstTablePath';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/router';
import {
  ArrowRight,
  BookOpen,
  CalendarPlus,
  CheckCircle2,
  Download,
  Gamepad2,
  Gem,
  Lock,
  Play,
  Printer,
  Sparkles,
  Target,
  Trophy,
  WifiOff,
  Zap,
} from 'lucide-react';
import SEOHead from '../../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../../src/components/ui/UniversalHeader';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import PageTransition from '../../../../src/components/transitions/PageTransition';
import AvatarContext from '../../../../src/contexts/AvatarContext';
import { getAuthUser, getAccessToken, authedFetch } from '../../../../src/lib/authUtils';
import { countLabel } from '../../../../src/lib/format/countLabel.mjs';
import {
  clearAcademyProgressCache,
  cachePhaseVideos,
  flushOfflineCompletionQueue,
  getCachedPhaseVideosCount,
  listVerifiedOfflinePhases,
  loadAcademyProgressCache,
  saveAcademyProgressCache,
  savePhasePackOffline,
} from '../../../../src/lib/academy/offlineCache';
import { buildAcademyVideoListSchema } from '../../../../src/content/academy/videoSchema';
import { loadPhaseLessons } from '../../../../src/content/academy/phases/loadPhaseLessons';
import { recordAcademyFunnelEvent } from '../../../../src/lib/academy/academyTelemetry';
import {
  buildCoachingDossierMarkdown,
  downloadStudyScheduleIcs,
  downloadTextFile,
  hasGuestCourseToTransfer,
  hasGuestProgress,
  loadGuestProgress,
  safeGetItem,
  syncGuestProgressToAccount,
  useAcademyPrefs,
  resolveCourseLang,
} from '../../../../src/lib/academy/academyPrefs';
import {
  ACADEMY_BOOKMARKS_KEY,
  prepareAcademyStudyOwner,
  loadLastVisitedForReader,
  ACADEMY_LESSON_NOTES_KEY,
  hydrateAcademyStudyNotes,
  syncAcademyExtendedState,
} from '../../../../src/lib/academy/studyNotesSync';
import {
  ACADEMY_PHASES,
  ALL_COURSES,
  ALL_LESSONS,
  ACADEMY_PROVENANCE,
  CAPSTONE_EXAM,
  FIVE_PILLARS,
  GOAL_TRACKS,
  getLessonsForDay,
} from '../../../../src/content/academy/curriculum';
import AcademyShellHeader from '../../../../src/components/training/academy/AcademyShellHeader';
import AcademyCourseDesk from '../../../../src/components/training/academy/AcademyCourseDesk';
import desk from '../../../../src/components/training/academy/AcademyCourseDesk.module.css';
import AcademyFirstHand from '../../../../src/components/training/academy/AcademyFirstHand';
import styles from '../../../../src/components/training/academy/AcademyCourse.module.css';
import AcademyWidgetErrorBoundary from '../../../../src/components/training/academy/AcademyWidgetErrorBoundary';
import AcademyDiamondRewardsCard from '../../../../src/components/training/academy/AcademyDiamondRewardsCard';
import AcademySeoGeoAeoSection from '../../../../src/components/training/academy/AcademySeoGeoAeoSection';
import { cardAccessibleName } from '../../../../src/components/training/academy/cardAccessibleName.mjs';
import { academyScrollBehavior } from '../../../../src/components/training/academy/reducedMotion.mjs';

const AcademyHeroInstantHook = dynamic(
  () => import('../../../../src/components/training/academy/AcademyHeroInstantHook'),
  { ssr: false }
);
const AcademyGraduateBadge = dynamic(
  () => import('../../../../src/components/training/academy/AcademyGraduateBadge'),
  { ssr: false }
);
const AcademySpotReport = dynamic(
  () => import('../../../../src/components/training/academy/AcademySpotReport'),
  { ssr: false }
);
const AcademyVideoLibrarySection = dynamic(
  () => import('../../../../src/components/training/academy/AcademyVideoLibrarySection'),
  { ssr: false }
);
const AcademyInlineVideoButton = dynamic(
  () => import('../../../../src/components/training/academy/AcademyInlineVideoButton'),
  { ssr: false }
);

const PHASE_KICKOFF_VIDEO_SLUGS = Object.freeze({
  1: 'phase-1-intro-absolute-basics',
  2: 'phase-2-intro-lingo-and-live-etiquette',
  3: 'phase-3-intro-preflop-and-math',
  4: 'phase-4-intro-postflop-mastery',
  5: 'phase-5-intro-exploits-tournaments-mindset',
});

const GOAL_TRACK_GAME_NAMES = Object.freeze({
  'cash-001': 'Preflop Blueprint',
  'cash-002': 'C-Bet Academy',
  'cash-003': 'Defense Matrix',
  'cash-004': 'Value Extractor',
  'cash-006': 'Position Power',
  'cash-007': '3-Bet Pots',
  'cash-016': 'Multi-way Pots',
  'cash-020': 'Table Selection',
  'cash-024': 'Pot Control',
  'psy-001': 'Tilt Control',
  'psy-014': 'Bankroll Mind',
  'mtt-001': 'Push/Fold Mastery',
  'mtt-002': 'ICM Fundamentals',
  'mtt-003': 'Bubble Pressure',
  'mtt-007': 'Deep Stack MTT',
  'mtt-008': 'Short Stack Ninja',
});

function getGameById(gid) {
  const name = GOAL_TRACK_GAME_NAMES[gid];
  return name ? { id: gid, name } : null;
}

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
  { ssr: false }
);
const PostGraduationRoadmapCard = dynamic(
  () => import('../../../../src/components/training/academy/PostGraduationRoadmapCard'),
  { ssr: false }
);
const Course2EntryCard = dynamic(
  () => import('../../../../src/components/training/academy/Course2EntryCard'),
  { ssr: false }
);
const AcademyLabArcadeCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyLabArcadeCard'),
  { ssr: false }
);
const AcademyCurriculumSearch = dynamic(
  () => import('../../../../src/components/training/academy/AcademyCurriculumSearch'),
  { ssr: false }
);
const AcademyAttemptHistoryCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyAttemptHistoryCard'),
  { ssr: false }
);
const AcademyDailyHandCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyDailyHandCard'),
  { ssr: false }
);
const FirstNightCasinoWalkthrough = dynamic(
  () => import('../../../../src/components/training/academy/FirstNightCasinoWalkthrough'),
  { ssr: false }
);
const AcademyPreSessionRitual = dynamic(
  () => import('../../../../src/components/training/academy/AcademyPreSessionRitual'),
  { ssr: false }
);
const AcademyMasteryRadarCard = dynamic(
  () => import('../../../../src/components/training/academy/AcademyMasteryRadarCard'),
  { ssr: false }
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
  { ssr: false }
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

const MTT_GRADUATE_BRIDGE_DRILLS = Object.freeze([
  {
    id: 'bridge-mtt-open',
    label: 'Complete 20 Hands In Tournament Stack-Depth Opening Ranges',
    href: '/hub/training?autoLaunch=mtt-001',
    area: 'MTT Preflop Ranges',
  },
  {
    id: 'bridge-mtt-pushfold',
    label: 'Score 80%+ In Short-Stack 15bb-25bb Push / Fold & Reshove Spots',
    href: '/hub/training?autoLaunch=mtt-002',
    area: 'Short-Stack Shoves',
  },
  {
    id: 'bridge-mtt-bb-ante',
    label: 'Run 15 Big Blind Ante Defense & Low-SPR Flop C-Bet Nodes',
    href: '/hub/training?autoLaunch=mtt-003',
    area: 'BB Ante Defense',
  },
  {
    id: 'bridge-mtt-bubble',
    label: 'Drill 15 Money-Bubble & Pay-Jump ICM Pressure Scenarios',
    href: '/hub/training?autoLaunch=mtt-007',
    area: 'Bubble & ICM',
  },
  {
    id: 'bridge-mtt-ft',
    label: 'Complete 15 Final-Table Ladder & Short-Stack Survival Decisions',
    href: '/hub/training?autoLaunch=mtt-008',
    area: 'Final Table',
  },
  {
    id: 'bridge-felt-tier5',
    label: 'Clear Felt Lab Tier 5 (Training Wheels Off) Or Enter MTT Category',
    href: '/hub/training?category=MTT',
    area: 'MTT Arena Launch',
  },
]);

const ALL_BRIDGE_DRILL_IDS = new Set([
  ...GRADUATE_BRIDGE_DRILLS.map((d) => d.id),
  ...MTT_GRADUATE_BRIDGE_DRILLS.map((d) => d.id),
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

const PHASE_OUTCOMES = [
  'Learn the deck, compare hands, and follow the action around the table.',
  'Understand table talk and know what to do when it is your turn.',
  'Choose starting hands and compare the price of a call with your chance of improving.',
  'Use the shared cards to decide when to check, bet, call, or fold.',
  'Read your opponents, manage your budget and play your first real session.',
];

const PREVIEW_LESSON_COUNT = ALL_LESSONS.filter(lesson => lesson.previewFree).length;
const LESSON_PAGES = new Map(ALL_LESSONS.map((lesson, index) => [lesson.id, index + 1]));

const ANCHOR_TABS = {
  'academy-aeo-summary': 'home',
  'academy-syllabus-directory-heading': 'home',
  'academy-faq-section': 'home',
  'video-library': 'videos',
  'academy-course-map': 'chapters',
  'academy-chapter': 'chapters',
  'roadmap-h': 'chapters',
  'first-table': 'chapters',
  'academy-sample-hand': 'practice',
  'daily-hand-of-the-day': 'practice',
  'mistake-vault': 'study',
  'pillars-h': 'study',
  'first-night-walkthrough': 'study',
  'grad-bridge-tracker-h': 'study',
};

function ChapterEntry({ href, className, children }) {
  return href ? <Link href={href} prefetch={false} className={className}>{children}</Link>
    : <span aria-disabled="true" className={className}>{children}</span>;
}

function academyTab(query, anchor) {
  if (Object.hasOwn(ANCHOR_TABS, anchor)) return ANCHOR_TABS[anchor];
  if (['home', 'chapters', 'videos', 'practice', 'study'].includes(query.tab)) return query.tab;
  if (query.duel || query.challenge) return 'practice';
  if (query.tool === 'cheat-sheet' || query.walkthrough === '1') return 'study';
  if (query.section === 'roadmap') return 'chapters';
  return 'home';
}

function StudySection({ title, children, anchors = '', reveal = false }) {
  const [open, setOpen] = useState(false);
  const [visited, setVisited] = useState(false);

  useEffect(() => {
    if (reveal) {
      setOpen(true);
      setVisited(true);
    }
  }, [reveal]);

  useEffect(() => {
    const anchorList = anchors.split(' ').filter(Boolean);
    function openTargetAnchor(explicitId) {
      const target = explicitId || window.location.hash.slice(1);
      if (target && anchorList.includes(target)) {
        setOpen(true);
        setVisited(true);
        requestAnimationFrame(() => {
          document.getElementById(target)?.scrollIntoView?.({ behavior: academyScrollBehavior(), block: 'start' });
        });
      }
    }
    function handleHashChange() {
      openTargetAnchor('');
    }
    function handleCustomOpen(event) {
      if (typeof event?.detail === 'string' && event.detail) {
        openTargetAnchor(event.detail);
      }
    }
    openTargetAnchor('');
    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('sp-academy-open-anchor', handleCustomOpen);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('sp-academy-open-anchor', handleCustomOpen);
    };
  }, [anchors]);

  return (
    <details className={`sd-panel ${styles.disclosure}`} open={open}
      onToggle={(event) => {
        const expanded = event.currentTarget.open;
        setOpen(expanded);
        if (expanded) setVisited(true);
      }}>
      <summary>{title}</summary>
      {visited && <div>{children}</div>}
    </details>
  );
}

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

function currentAcademySession() {
  return JSON.stringify([getAuthUser()?.id || null, Boolean(getAccessToken())]);
}

export default function PokerAcademyCommandCenter(props) {
  const avatarUserId = useContext(AvatarContext)?.user?.id;
  const session = useRef(null);
  const [generation, setGeneration] = useState(0);

  useEffect(() => {
    function refreshSession() {
      const next = currentAcademySession();
      if (session.current !== null && next !== session.current) setGeneration(value => value + 1);
      session.current = next;
    }
    refreshSession();
    window.addEventListener('storage', refreshSession);
    window.addEventListener('focus', refreshSession);
    window.addEventListener('pageshow', refreshSession);
    return () => {
      window.removeEventListener('storage', refreshSession);
      window.removeEventListener('focus', refreshSession);
      window.removeEventListener('pageshow', refreshSession);
    };
  }, [avatarUserId]);

  return <AcademyForReader key={generation} {...props} />;
}

function AcademyForReader({
  ssrDuelQuery = '',
  seoTitle = 'Free Poker Academy: 100-Lesson Course & Lab',
  seoDescription = "Learn Texas Hold'em Free At Smarter.Poker Academy: 5 Phases, 20 Courses, 100 Interactive Lessons, 10 Labs, Playable 6-Max Coaching Table & Certificate.",
  seoOgImage = '/cards/poker-academy.webp',
  academyJsonLd = [],
  seoSectionData = null,
}) {
  const router = useRouter();
  const progressRequest = useRef(0);
  const [anchor, setAnchor] = useState('');
  const activeTab = academyTab(router.query, anchor);
  useEffect(() => {
    const syncAnchor = () => setAnchor(window.location.hash.slice(1));
    syncAnchor();
    window.addEventListener('hashchange', syncAnchor);
    router.events.on('hashChangeComplete', syncAnchor);
    return () => {
      window.removeEventListener('hashchange', syncAnchor);
      router.events.off('hashChangeComplete', syncAnchor);
    };
  }, [router.asPath, router.events]);

  useEffect(() => {
    if (!anchor || !Object.hasOwn(ANCHOR_TABS, anchor)) return;
    // Deep links also work on a cold visit, after the tab or lazy module mounts.
    const scrollToAnchor = () => {
      const target = document.getElementById(anchor);
      if (!target) return false;
      window.dispatchEvent(new CustomEvent('sp-academy-open-anchor', { detail: anchor }));
      const dialog = target.closest('dialog');
      if (dialog) {
        if (!dialog.open) dialog.showModal();
        // Fragment targets must land below the dialog's sticky title bar.
        dialog.style.scrollPaddingBlockStart = `${dialog.firstElementChild.offsetHeight + 8}px`;
        for (let disclosure = target.closest('details'); disclosure; disclosure = disclosure.parentElement?.closest('details')) {
          disclosure.open = true;
        }
      }
      target.scrollIntoView({ block: 'start' });
      return true;
    };
    if (scrollToAnchor()) return;
    const observer = new MutationObserver(() => { if (scrollToAnchor()) observer.disconnect(); });
    const content = document.getElementById('main');
    if (content) observer.observe(content, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [activeTab, anchor]);

  function selectTab(tab) {
    const query = tab === 'home' ? {} : { tab };
    return router.push({ pathname: router.pathname, query }, undefined, { shallow: true, scroll: true });
  }

  const [authUser, setAuthUser] = useState(null);
  const [progress, setProgress] = useState(null);
  const [confirmedFirstTable, setConfirmedFirstTable] = useState(null);
  const [certificate, setCertificate] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activePhaseId, setActivePhaseId] = useState('phase-1');
  const [cheatSheetOpen, setCheatSheetOpen] = useState(false);
  const [lingoOpen, setLingoOpen] = useState(false);
  const [initialLingoQuery, setInitialLingoQuery] = useState('');
  const [placementOpen, setPlacementOpen] = useState(false);
  const [studyDataOpen, setStudyDataOpen] = useState(false);
  const [savingTrack, setSavingTrack] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [isOffline, setIsOffline] = useState(false);
  const [syncNotice, setSyncNotice] = useState('');
  const [duelOpen, setDuelOpen] = useState(false);
  const [dailyPaceId, setDailyPaceId] = useState('15m');
  const [prefs, updatePrefs] = useAcademyPrefs();
  const courseLang = resolveCourseLang(router.query.lang, prefs);
  const [guestProgress, setGuestProgress] = useState(null);
  const [lastVisited, setLastVisited] = useState(null);
  const [readingPlacePending, setReadingPlacePending] = useState(false);
  const [courseTransferPending, setCourseTransferPending] = useState(false);
  const [smartSessionOpen, setSmartSessionOpen] = useState(false);
  const [weakestWarmupOpen, setWeakestWarmupOpen] = useState(false);
  const [walkthroughOpen, setWalkthroughOpen] = useState(false);
  const [icsHour, setIcsHour] = useState(20);
  const [cachedPhases, setCachedPhases] = useState([]);
  const [savingOfflinePhaseId, setSavingOfflinePhaseId] = useState(null);
  const [gradBridgeCompleted, setGradBridgeCompleted] = useState([]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    prepareAcademyStudyOwner(getAuthUser()?.id);
    try {
      const saved = window.localStorage.getItem(DAILY_PACE_STORAGE_KEY);
      if (saved && DAILY_PACE_OPTIONS.some((opt) => opt.id === saved)) {
        setDailyPaceId(saved);
      }
      const savedBridge = window.localStorage.getItem(GRAD_BRIDGE_STORAGE_KEY);
      if (savedBridge) {
        const parsed = JSON.parse(savedBridge);
        if (Array.isArray(parsed)) {
          setGradBridgeCompleted(parsed.filter((id) => ALL_BRIDGE_DRILL_IDS.has(id)));
        }
      }
    } catch {
      // Ignore storage read restrictions
    }
    void listVerifiedOfflinePhases().then(setCachedPhases);
    const g = loadGuestProgress();
    if (hasGuestProgress(g)) setGuestProgress(g);
    setLastVisited(loadLastVisitedForReader(getAuthUser()?.id));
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
    setSyncNotice('');
    setSavingOfflinePhaseId(phaseId);
    try {
      const lessonsMap = await loadPhaseLessons(phaseId);
      const saved = await savePhasePackOffline(phaseId, lessonsMap);
      if (saved) {
        void listVerifiedOfflinePhases().then(setCachedPhases);
        const phaseVideoSlug = PHASE_KICKOFF_VIDEO_SLUGS[phaseNumber];
        let cachedVideos = 0;
        if (phaseVideoSlug) {
          await cachePhaseVideos(phaseNumber, [phaseVideoSlug]).catch(() => null);
          cachedVideos = await getCachedPhaseVideosCount(phaseNumber, [phaseVideoSlug]).catch(() => 0);
        }
        recordAcademyFunnelEvent({ eventType: 'offline_pack_save', phaseId });
        setSyncNotice(
          `Saved Phase ${phaseNumber} Offline (${countLabel(saved.lessonCount, 'Lesson')}${cachedVideos > 0 ? ' And Kickoff Video' : ''} Ready For Commute / Flight Mode).`
        );
      }
    } catch (error) {
      setSyncNotice((error?.message || 'The Chapter Download Was Interrupted') + '. Reconnect And Retry To Finish Missing Files.');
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
      : router.isReady ? '' : String(ssrDuelQuery || '').trim();
  const dynamicDuelOgImage = useMemo(
    () => (queryDuel ? buildDuelOgImageUrl(queryDuel) : null),
    [queryDuel]
  );

  useEffect(() => {
    if (router.isReady && (queryChallenge || queryDuel)) {
      setDuelOpen(true);
    }
    if (router.isReady && router.query.tool === 'cheat-sheet') {
      setCheatSheetOpen(true);
    }
  }, [router.isReady, queryChallenge, queryDuel, router.query.tool]);

  useEffect(() => {
    if (!router.isReady || router.query.walkthrough !== '1') return undefined;
    setWalkthroughOpen(true);
    const timer = window.setTimeout(() => {
      const el = document.getElementById('first-night-walkthrough');
      el?.scrollIntoView?.({ behavior: academyScrollBehavior(), block: 'start' });
    }, 180);
    return () => window.clearTimeout(timer);
  }, [router.isReady, router.query.walkthrough]);

  const handleCloseDuel = useCallback(() => {
    setDuelOpen(false);
    if (queryChallenge || queryDuel || querySeed) {
      router.replace({ pathname: router.pathname, query: { tab: 'practice' } }, undefined, { shallow: true });
    }
  }, [queryChallenge, queryDuel, querySeed, router]);

  const loadProgress = useCallback(async (user) => {
    const request = ++progressRequest.current;
    const current = () => request === progressRequest.current && user?.id === getAuthUser()?.id && Boolean(getAccessToken());
    if (!user?.id || !current()) {
      setLoading(false);
      return;
    }
    setCourseTransferPending(hasGuestCourseToTransfer(user.id));
    try {
      const res = await authedFetch('/api/training/academy/progress');
      let data = await res.json();
      if (!current()) return;
      if (res.ok && data?.success && data.userId === user.id) {
        const synced = await syncGuestProgressToAccount({
          userId: user.id,
          authedFetchFn: authedFetch,
          completedLessons: data.completedLessonIds || [],
        });
        if (!current()) return;
        if (synced.hadGuestData) {
          const remaining = loadGuestProgress();
          setGuestProgress(hasGuestProgress(remaining) ? remaining : null);
        }
        if (synced.courseTransferPending) {
          setCourseTransferPending(true);
          throw new Error('Guest course transfer needs a retry');
        }
        if (synced.syncedLessons > 0 || synced.syncedReaderPage > 0) {
          const refreshed = await authedFetch('/api/training/academy/progress');
          data = refreshed.ok ? await refreshed.json() : null;
          if (!current()) return;
          if (!data?.success || data.userId !== user.id) throw new Error('No transferred progress receipt');
          setSyncNotice(synced.syncedLessons > 0 ?
            `Synced ${countLabel(synced.syncedLessons, 'Guest Preview Lesson')} Into Your Academy Account!` : 'Your Reading Place Was Saved.');
        }
        setCourseTransferPending(false);
        setProgress(data);
        saveAcademyProgressCache(data, user.id);
        if (data.enrollment?.currentPhase) {
          setActivePhaseId(`phase-${data.enrollment.currentPhase}`);
        }
        if (data.userId === user.id) setConfirmedFirstTable(data);
        // Hydrate cross-device study notes, prefs, gradBridge, and exact resume target
        setReadingPlacePending(true);
        hydrateAcademyStudyNotes(user.id, {
          authedFetchFn: authedFetch,
          getAccessTokenFn: getAccessToken,
        }).then((hydrated) => {
          if (!current()) return;
          setLastVisited(loadLastVisitedForReader(user.id));
          if (Array.isArray(hydrated?.gradBridge)) {
            setGradBridgeCompleted(hydrated.gradBridge.filter((id) => ALL_BRIDGE_DRILL_IDS.has(id)));
          }
        }).catch(() => {}).finally(() => { if (current()) setReadingPlacePending(false); });
        if (data.enrollment?.graduatedAt) {
          const certRes = await authedFetch('/api/training/academy/certificate');
          const certData = await certRes.json();
          if (current() && certRes.ok && certData?.success && certData.certificate) {
            setCertificate(certData.certificate);
          }
        }
      }
    } catch {
      // Honest degraded state: use user-scoped cached snapshot if present, or browse Phase 1 preview
      const cached = loadAcademyProgressCache(user.id);
      if (cached && current()) {
        setProgress((prev) => prev || cached);
      }
    } finally {
      if (current()) setLoading(false);
    }
  }, []);

  useEffect(() => () => { progressRequest.current++; }, []);

  useEffect(() => {
    let active = true;
    const user = getAuthUser();
    setAuthUser(user);
    setCourseTransferPending(hasGuestCourseToTransfer(user?.id));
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
          const flushed = await flushOfflineCompletionQueue(authedFetch, user.id, () => getAuthUser()?.id);
          if (active && user.id === getAuthUser()?.id && flushed.flushedCount > 0 && flushed.lastProgress?.userId === user.id) {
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
      if (active && getAuthUser()?.id === user.id) {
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
        const flushed = await flushOfflineCompletionQueue(authedFetch, user.id, () => getAuthUser()?.id);
        if (getAuthUser()?.id !== user.id) return;
        if (flushed.flushedCount > 0 && flushed.lastProgress?.userId === user.id) {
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
    if (!authUser?.id) {
      setTrackError('Sign In Free To Save Your Goal Track Preference.');
      return;
    }
    if (savingTrack) return;
    setSavingTrack(true);
    setTrackError('');
    try {
      const res = await authedFetch('/api/training/academy/progress', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ goalTrack: trackId }),
      });
      const data = await res.json();
      if (getAuthUser()?.id !== authUser.id) return;
      if (res.ok && data?.success && data.userId === authUser.id) {
        setProgress(data);
        saveAcademyProgressCache(data, authUser.id);
      } else {
        setTrackError(data?.error || 'Could Not Save Goal Track Right Now. Please Try Again.');
      }
    } catch {
      setTrackError('Network Error Saving Goal Track. Please Check Your Connection And Retry.');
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
  const goalTrackId = progress?.enrollment?.goalTrack || 'live_cash';
  const overallPct = progress?.summary?.overallCompletionPct || 0;
  const completedCount = progress?.summary?.completedLessonsCount || 0;
  const dueWarmupCount = progress?.summary?.dueWarmupCount || 0;
  const pillars = progress?.pillars || FIVE_PILLARS.map((p) => ({ ...p, scorePct: 0, lessonsCompleted: 0, lessonsTotal: 20 }));

  const nextLesson = progress?.nextLesson || ALL_LESSONS[0];
  const selectedPhase = ACADEMY_PHASES.find(phase => phase.id === router.query.chapter)
    || ACADEMY_PHASES.find(phase => phase.id === activePhaseId) || ACADEMY_PHASES[0];
  const selectedTrack = GOAL_TRACKS.find((t) => t.id === goalTrackId) || GOAL_TRACKS[0];
  const activeBridgeDrills =
    goalTrackId === 'mtt' ? MTT_GRADUATE_BRIDGE_DRILLS : GRADUATE_BRIDGE_DRILLS;
  const activeBridgeCompletedCount = useMemo(
    () => activeBridgeDrills.filter((d) => gradBridgeCompleted.includes(d.id)).length,
    [activeBridgeDrills, gradBridgeCompleted]
  );
  const totalLessonsCount = progress?.summary?.totalLessonsCount || ALL_LESSONS.length;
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

  const visibleCredits = useMemo(() => authUser?.id ? completedSet : new Set(
    ALL_LESSONS.filter(lesson => lesson.previewFree && guestProgress?.previewedLessons?.includes(lesson.id)).map(lesson => lesson.id)
  ), [authUser?.id, completedSet, guestProgress]);
  function openChapter(phaseId) {
    router.push({ pathname: router.pathname, query: { tab: 'chapters', chapter: phaseId } }, undefined, { shallow: true, scroll: false })
      .then(changed => {
        if (changed) requestAnimationFrame(() => {
          const chapter = document.getElementById('academy-chapter-heading');
          chapter?.focus({ preventScroll: true });
          chapter?.scrollIntoView({ block: 'nearest' });
        });
      });
  }

  const courseOrder = academyCourseOrder(visibleCredits, bestScores);
  const practiceVisit = lastPractice(lastVisited);
  const continuation = courseContinuation({ signedIn: Boolean(authUser?.id), progress, guestProgress, lastVisited });

  const handleToggleFourColorDeck = useCallback(() => {
    const nextPrefs = updatePrefs({ fourColorDeck: !prefs.fourColorDeck, colorBlindDeck: false });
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
        summary: { overallCompletionPct: overallPct },
        assessedMastery: progress?.assessedMastery,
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
        title={seoTitle}
        description={seoDescription}
        canonical="/hub/poker-academy"
        ogImage={dynamicDuelOgImage || seoOgImage}
        jsonLd={[...(Array.isArray(academyJsonLd) ? academyJsonLd : []), buildAcademyVideoListSchema()]}
      />

      <HubPageShell className="training" maxWidth={1180} header={<UniversalHeader />}>
        <style dangerouslySetInnerHTML={{ __html: ACADEMY_COMMAND_CSS }} />
        <main id="main" className={`smarterdesign sp-academy-main ${styles.home} ${desk.landing}`} data-training-authority={ACADEMY_PROVENANCE.authority}>
          <AcademyShellHeader activeTab={activeTab} onTabChange={selectTab}
            counts={{ chapters: ACADEMY_PHASES.length, courses: ALL_COURSES.length, lessons: ALL_LESSONS.length }}
            helpContent={<><p>Start Your First Lesson Or Continue From Your Saved Place. Browse Chapters, Watch Narrated Guides In Videos, Or Open Practice And My Study.</p><AcademySpotReport label="Course Home" href="/hub/poker-academy" />{activeTab === 'home' && <AcademySeoGeoAeoSection data={seoSectionData} />}</>} />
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

          {activeTab === 'study' && !authUser?.id && guestProgress && (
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
                href="/auth/login?redirect=/hub/poker-academy"
                rel="nofollow"
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  background: '#00D4FF',
                  color: '#06101F',
                  fontSize: 12.5,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                }}
              >
                Sign In Free To Sync &amp; Claim Diamonds
              </Link>
            </div>
          )}

          {activeTab === 'home' && (
            <>
              <AcademyCourseDesk lang={courseLang} continuation={continuation} signedIn={Boolean(authUser?.id)}
                hasProgress={Boolean(progress)} loading={loading} readingPlacePending={readingPlacePending} courseTransferPending={courseTransferPending} onRetry={() => { setLoading(true); loadProgress(authUser); }}
                highestUnlockedPhase={highestUnlockedPhase} onChooseChapter={openChapter} courseOrder={courseOrder} />
              <section className={`sd-panel ${desk.sample}`} aria-labelledby="academy-home-sample">
                <div className={desk.sampleCards}>
                  <img src="/cards/hearts_a.png" alt={cardAccessibleName('Ah')} width="50" height="70" />
                  <img src="/cards/diamonds_q.png" alt={cardAccessibleName('Qd')} width="50" height="70" />
                </div>
                <div className={desk.sampleAction}>
                  <h2 id="academy-home-sample">Play Through A Hand</h2>
                  <Link className="sd-button" prefetch={false} href={`${router.pathname}?tab=practice#academy-sample-hand`} shallow>
                    Try A Sample Hand
                  </Link>
                </div>
              </section>
            </>
          )}

          {activeTab === 'chapters' && <>
          <div id="academy-course-map" className={`sd-panel ${desk.directory}`}>
            <section className={styles.plan} aria-labelledby="roadmap-h">
            <div className={styles.planHead}>
              <h2 id="roadmap-h">Your Lesson Map</h2>
              <span className={styles.eyebrow}>5 Chapters · {totalLessonsCount} Lessons</span>
            </div>
            <div className={styles.phaseList} role="group" aria-label="Choose A Chapter">
              {ACADEMY_PHASES.map((phase, i) => (
                <button key={phase.id} type="button" className="sd-button"
                  aria-pressed={phase.id === selectedPhase.id} aria-controls="academy-chapter"
                  onClick={() => openChapter(phase.id)}>
                  <small>Chapter {phase.number}</small>
                  {academyNavigationTitle(courseLang, phase.id, PHASE_NAMES[i])}
                </button>
              ))}
            </div>
            <div className={styles.phaseBody} id="academy-chapter">
              <div>
                <h3 id="academy-chapter-heading" tabIndex={-1}>{academyNavigationTitle(courseLang, selectedPhase.id, PHASE_NAMES[selectedPhase.number - 1])}</h3>
                <p>{selectedPhase.number > highestUnlockedPhase
                  ? 'Preview this chapter now. Pass the previous chapter’s quiz to unlock all its activities.'
                  : PHASE_OUTCOMES[selectedPhase.number - 1]}</p>
                {PHASE_KICKOFF_VIDEO_SLUGS[selectedPhase.number] && (
                  <div style={{ marginTop: 10 }}>
                    <AcademyInlineVideoButton
                      slug={PHASE_KICKOFF_VIDEO_SLUGS[selectedPhase.number]}
                      label={`Watch Chapter ${selectedPhase.number} Kickoff Video`}
                    />
                  </div>
                )}
              </div>
              <ol className={styles.courseList}>
                {selectedPhase.courses.map((course) => {
                  const done = course.lessons.filter(lesson => visibleCredits.has(lesson.id)).length;
                  const href = `/hub/training/academy/${selectedPhase.id}/${course.id}`;
                  const firstOpenLesson = course.lessons.find(lesson => courseOrder.canReadLesson(lesson.id));
                  const courseStart = courseOrder.next.lesson?.courseId === course.id ? courseOrder.next.lesson : firstOpenLesson;
                  return (
                    <li key={course.id}>
                      <ChapterEntry href={courseStart ? `${href}?lesson=${courseStart.id}` : null} className={styles.courseRow}>
                        <BookOpen size={21} aria-hidden="true" />
                        <span><strong>{academyNavigationTitle(courseLang, course.id, course.title)}</strong><small>
                          {done > 0 ? `${done} Of ${course.lessons.length} Lessons Complete` : countLabel(course.lessons.length, 'Lesson')}
                          {completedLabSet.has(course.id) ? ' · Practice Complete' : ''}
                          {bestScores[course.id] ? ` · Quiz ${bestScores[course.id].scorePct}%` : ''}
                        </small></span>
                        {!courseStart ? <Lock size={17} aria-label="Locked" /> : <ArrowRight size={17} aria-hidden="true" />}
                      </ChapterEntry>
                      <details className={desk.courseLessons}>
                        <summary>View {course.lessons.length} Lessons</summary>
                        <ol>{course.lessons.map(lesson => (
                          <li key={lesson.id}>
                            <ChapterEntry href={courseOrder.canReadLesson(lesson.id) ? `${href}?lesson=${lesson.id}` : null}>
                              <small>Page {LESSON_PAGES.get(lesson.id)}</small>
                              <span>{academyNavigationTitle(courseLang, lesson.id, lesson.title)}</span>
                              {visibleCredits.has(lesson.id) && <CheckCircle2 size={16} aria-label="Completed" />}
                            {!courseOrder.canReadLesson(lesson.id) && <Lock size={14} aria-label="Locked" />}
                            </ChapterEntry>
                          </li>
                        ))}</ol>
                      </details>
                    </li>
                  );
                })}
              </ol>
              <div className={styles.toolRow}>
                <ChapterEntry href={courseOrder.canTakeAssessment(selectedPhase.examId) ? `/hub/training/academy/exam/${selectedPhase.examId}` : null} className="sd-button">
                  {bestScores[selectedPhase.examId]?.passed ? 'Review' : 'Take'} Chapter {selectedPhase.number} Quiz
                </ChapterEntry>
                <button type="button" className="sd-button" disabled={Boolean(savingOfflinePhaseId)}
                  onClick={() => handleSavePhaseOffline(selectedPhase.id, selectedPhase.number)}>
                  <Download size={16} aria-hidden="true" />
                  {savingOfflinePhaseId === selectedPhase.id ? 'Saving...' : cachedPhaseMap[selectedPhase.id]
                    ? `Offline Ready (${countLabel(cachedPhaseMap[selectedPhase.id].lessonCount, 'Lesson')})`
                    : `Save Phase ${selectedPhase.number} Offline`}
                </button>
              </div>
            </div>
            </section>
          </div>
          <FirstTablePath courseOrder={courseOrder} signedIn={Boolean(authUser?.id)} confirmedLessons={authUser?.id && confirmedFirstTable?.userId === authUser.id ? confirmedFirstTable.completedLessonIds : null} />
          </>}

          {activeTab === 'practice' && <>
            <section id="academy-sample-hand" className={`sd-panel ${desk.practice}`} aria-labelledby="academy-sample-title">
              <div>
                <h2 id="academy-sample-title">Play Through A Hand</h2>
                <p>Deal Each Street And See How Your Two Cards Play With The Board.</p>
              </div>
              <AcademyFirstHand fourColorDeck={prefs.fourColorDeck} colorBlindDeck={prefs.colorBlindDeck} />
            </section>
          <nav aria-label="More Practice" className={`sd-panel ${desk.tabLinks}`}>
            {practiceVisit && <Link href={practiceVisit.href} className="sd-button">Resume Practice · {practiceVisit.title}</Link>}
            <Link href="/hub/training/academy/felt-lab" className="sd-button">Practice Table</Link>
            <Link href="/hub/training" className="sd-button">Training Games</Link>
          </nav>
          <StudySection title="Practice Hands & Games" anchors="daily-hand-of-the-day" reveal>
            <div className={styles.toolRow}>
              <button type="button" className="sd-button" aria-expanded={duelOpen} onClick={() => setDuelOpen(!duelOpen)}>5-Hand Friend Duel</button>
            </div>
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
                    minHeight: 44,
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

          </StudySection>
          </>}
          {activeTab === 'study' && <>
          <section className={`sd-panel ${desk.studyProgress}`} aria-label="My Study Progress">
            <label htmlFor="academy-course-progress">{authUser?.id ? 'Lessons Completed' : 'Preview Lessons Completed'}</label>
            {authUser?.id && !progress
              ? <span role="status">{loading ? 'Loading…' : 'Progress Unavailable'}</span>
              : <><strong>{visibleCredits.size} / {authUser?.id ? ALL_LESSONS.length : PREVIEW_LESSON_COUNT}</strong>
                <progress id="academy-course-progress" value={visibleCredits.size} max={authUser?.id ? ALL_LESSONS.length : PREVIEW_LESSON_COUNT} /></>}
          </section>
          {/* Verified Graduate Certificate Banner (when graduated) */}
          {certificate && (
            <AcademyWidgetErrorBoundary label="Graduation Certificate">
              <GraduationCertificateCard certificate={certificate} />
            </AcademyWidgetErrorBoundary>
          )}


          {(progress?.enrollment?.graduatedAt || progress?.summary?.capstonePassed) && (
            <AcademyGraduateBadge graduatedAt={progress?.enrollment?.graduatedAt} capstonePassed={progress?.summary?.capstonePassed}
              certificateCode={certificate?.code || progress?.enrollment?.certificateCode || ''} />
          )}
          <StudySection title="Review & Warm Up" anchors="mistake-vault pillars-h first-night-walkthrough" reveal={router.query.walkthrough === '1'}>
            <div className={styles.toolRow}>
              <button type="button" className="sd-button" aria-expanded={weakestWarmupOpen} onClick={() => setWeakestWarmupOpen(!weakestWarmupOpen)}>3-Min Weakest-Spot Warmup</button>
              <button type="button" className="sd-button" aria-expanded={smartSessionOpen} onClick={() => setSmartSessionOpen(!smartSessionOpen)}>Start 5-Min Smart Session</button>
              <button type="button" className="sd-button" onClick={() => {
                if (authUser?.id) setPlacementOpen(true);
                else router.push('/auth/login?redirect=/hub/poker-academy');
              }}>Study Diagnostic</button>
            </div>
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
                        minHeight: 44,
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
                        minHeight: 44,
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
                      minHeight: 44,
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

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}>
                <a
                  href={authUser?.id && dueWarmupCount > 0 ? '#mistake-vault' : `${router.pathname}?tab=practice#daily-hand-of-the-day`}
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
                  <strong style={{ fontSize: 13.5 }}>{academyNavigationTitle(courseLang, weakestSpotPlan.reviewLesson.id, weakestSpotPlan.reviewLesson.title)}</strong>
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
                    minHeight: 44,
                    minWidth: 44,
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
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}>
                <a
                  href={authUser?.id && dueWarmupCount > 0 ? '#mistake-vault' : `${router.pathname}?tab=practice#daily-hand-of-the-day`}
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
                  <strong style={{ fontSize: 13.5 }}>{academyNavigationTitle(courseLang, nextLesson.id, nextLesson.title)}</strong>
                  <span style={{ fontSize: 12, color: '#94A3B8' }}>Advance Your 30-Day Journey Streak</span>
                </Link>
              </div>
            </section>
          )}

          {/* Adaptive Spaced-Repetition Mistake Vault 2-Min Warm-Up */}
          {authUser?.id && (
            <div id="mistake-vault" style={{ scrollMarginTop: 80 }}>
              <AcademyWidgetErrorBoundary label="Mistake Vault Warm-Up">
                <MistakeVaultWarmup
                  key={courseLang} lang={courseLang}
                  dueCount={progress?.summary?.dueWarmupCount}
                  dueReviews={progress?.dueReviews || []}
                  recentStudy={progress?.recentStudy}
                  onCompleted={(fresh) => {
                    if (authUser?.id && fresh?.userId === authUser.id && getAuthUser()?.id === authUser.id) {
                      setProgress(fresh);
                      if (authUser?.id) saveAcademyProgressCache(fresh, authUser.id);
                    }
                  }}
                />
              </AcademyWidgetErrorBoundary>
            </div>
          )}

          {/* Today's Adaptive 15-Minute Focus Mission */}
          <AcademyWidgetErrorBoundary label="Daily Focus Mission">
            <AcademyDailyMissionBar courseOrder={courseOrder}
              pillars={pillars}
              nextLesson={nextLesson}
              dueWarmupCount={dueWarmupCount}
              highestUnlockedPhase={highestUnlockedPhase}
              labSummary={progress?.labSummary}
              completedLessonsCount={progress?.summary?.completedLessonsCount || 0}
              isSignedIn={Boolean(authUser?.id)}
              enrollment={progress?.enrollment}
            />
          </AcademyWidgetErrorBoundary>

          {/* 5-Axis SVG Mastery Pentagon Radar, Freshness, Leak Pattern Diagnosis & Club Arena Handoff */}
          <AcademyWidgetErrorBoundary label="Mastery Freshness & Decay Radar">
            <AcademyMasteryRadarCard progress={progress} />
          </AcademyWidgetErrorBoundary>

          {/* Beginner Leak Radar (Top 3 Focus Areas) */}
          <AcademyWidgetErrorBoundary label="Beginner Leak Radar">
            <BeginnerLeakRadarCard courseOrder={courseOrder} leaks={progress?.beginnerLeakRadar || []} />
          </AcademyWidgetErrorBoundary>

          {/* Live Table Readiness Score & Session Bankroll Planner */}
          <AcademyWidgetErrorBoundary label="Live Table Readiness">
            <AcademyLiveReadinessCard courseOrder={courseOrder}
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
            <AcademyAttemptHistoryCard courseOrder={courseOrder}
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

          </StudySection>
          <StudySection title="Glossary & Study Tools">
            <div className={styles.toolRow}>
              <button type="button" className="sd-button" onClick={() => setLingoOpen(true)}>Poker Glossary</button>
              <button type="button" className="sd-button" onClick={() => setCheatSheetOpen(true)}>Pocket Cheat Sheet</button>
              <button type="button" className="sd-button" aria-pressed={prefs.fourColorDeck} onClick={handleToggleFourColorDeck}>4-Color Deck</button>
              <button type="button" className="sd-button" onClick={handleDownloadCoachingDossier}>Download Coaching Dossier</button>
              <button type="button" className="sd-button" onClick={() => setStudyDataOpen(true)}>Study Data &amp; Language</button>
            </div>
            <div className={styles.toolRow} role="group" aria-label="Daily Study Pace">
              <strong>Study Pace</strong>
              {DAILY_PACE_OPTIONS.map(pace => <button key={pace.id} type="button" className="sd-button"
                aria-pressed={pace.id === selectedPace.id} onClick={() => handleSelectDailyPace(pace.id)}>{pace.label}</button>)}
            </div>
            <p>At This Pace, Allow About {countLabel(estimatedDaysToGraduation, 'Day')} For Your Remaining Lessons.</p>
          {/* Instant Curriculum & Lingo Search */}
          <AcademyWidgetErrorBoundary label="Curriculum & Lingo Search">
            <AcademyCurriculumSearch courseOrder={courseOrder}
              onOpenLingoTerm={(item) => {
                setInitialLingoQuery(item?.term || '');
                setLingoOpen(true);
              }}
            />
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
                      minHeight: 44,
                      padding: '0 8px',
                      borderRadius: 6,
                      background: '#0B1220',
                      border: '1px solid rgba(148,163,184,0.32)',
                      color: '#E2E8F0',
                      fontSize: 16,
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
                    minHeight: 44,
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
              <ThirtyDayCalendarStrip courseOrder={courseOrder}
                currentDay={currentDay}
                completedLessonIds={visibleCredits}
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

          </StudySection>
          <StudySection title="Graduation & Next Steps" anchors="grad-bridge-tracker-h">
          {/* Day 30 Graduation Capstone & Goal Track Selector */}
          <section
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))',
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
                      aria-pressed={selected}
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
              {trackError && (
                <div
                  role="alert"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    background: 'rgba(248, 113, 113, 0.14)',
                    border: '1px solid rgba(248, 113, 113, 0.4)',
                    color: '#FCA5A5',
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  {trackError}
                </div>
              )}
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
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(148,163,184,0.2)',
                        color: '#00D4FF',
                        fontSize: 12,
                        fontWeight: 700,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <span>{game ? game.name : gid}</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </Link>
                  );
                })}
                {selectedTrack.primaryRoute && (
                  selectedTrack.primaryRoute.startsWith('/hub/club-arena') ? (
                    <a
                      href={selectedTrack.primaryRoute}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        background: 'rgba(0, 212, 255, 0.14)',
                        border: '1px solid rgba(0, 212, 255, 0.38)',
                        color: '#E0F2FE',
                        fontSize: 12,
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <span>Open {selectedTrack.shortName} Hub</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </a>
                  ) : (
                    <Link
                      href={selectedTrack.primaryRoute}
                      style={{
                        minHeight: 44,
                        padding: '0 12px',
                        borderRadius: 6,
                        background: 'rgba(0, 212, 255, 0.14)',
                        border: '1px solid rgba(0, 212, 255, 0.38)',
                        color: '#E0F2FE',
                        fontSize: 12,
                        fontWeight: 800,
                        textDecoration: 'none',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                      }}
                    >
                      <span>Open {selectedTrack.shortName} Hub</span>
                      <ArrowRight size={12} aria-hidden="true" />
                    </Link>
                  )
                )}
              </div>
            </div>

            {/* Every Academy Diamond reward, in course order, with the learner's earned total */}
            <AcademyWidgetErrorBoundary label="Academy Diamond Rewards">
              <AcademyDiamondRewardsCard milestones={progress?.milestones || []} signedIn={Boolean(authUser?.id)} />
            </AcademyWidgetErrorBoundary>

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
                <h2 style={{ margin: '6px 0 6px', fontSize: 18, fontWeight: 800 }}>{academyAssessmentTitle(courseLang, 'capstone', 'capstone', CAPSTONE_EXAM.title)}</h2>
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
            <AcademyWidgetErrorBoundary label="Course 2 Entry">
              <Course2EntryCard
                graduated={Boolean(progress?.course2?.graduated)}
                summary={progress?.course2 || null}
              />
            </AcademyWidgetErrorBoundary>
            <AcademyWidgetErrorBoundary label="Days 31-60 Post-Graduation Roadmap">
              <PostGraduationRoadmapCard
                roadmap={progress?.days31To60Roadmap}
                goalTrack={goalTrackId}
                isGraduated={Boolean(progress?.enrollment?.graduatedAt)}
                course2={progress?.course2 || null}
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
                    Days 31-60 {goalTrackId === 'mtt' ? 'Tournament / MTT' : 'GTO Arena'} Graduate Bridge Tracker
                  </h3>
                  <p style={{ margin: '3px 0 0', fontSize: 12.5, color: '#94A3B8' }}>
                    Check Off Each {selectedTrack.name} Transition Drill As You Move From Zero-To-Hero Fundamentals Into The 107-Game GTO Arena.
                  </p>
                </div>
                <span
                  style={{
                    padding: '6px 12px',
                    borderRadius: 6,
                    background: activeBridgeCompletedCount === activeBridgeDrills.length
                      ? 'rgba(74, 222, 128, 0.16)'
                      : 'rgba(0, 212, 255, 0.12)',
                    border: activeBridgeCompletedCount === activeBridgeDrills.length
                      ? '1px solid rgba(74, 222, 128, 0.45)'
                      : '1px solid rgba(0, 212, 255, 0.35)',
                    color: activeBridgeCompletedCount === activeBridgeDrills.length ? '#86EFAC' : '#BAE6FD',
                    fontSize: 12.5,
                    fontWeight: 800,
                  }}
                >
                  {activeBridgeCompletedCount}/{activeBridgeDrills.length} Graduate Bridge Drills Completed
                </span>
              </div>

              <div
                role="progressbar"
                aria-label="Graduate Bridge Drills Completion"
                aria-valuenow={Math.round((activeBridgeCompletedCount / activeBridgeDrills.length) * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
                style={{ height: 6, borderRadius: 4, background: 'rgba(148, 163, 184, 0.2)', overflow: 'hidden' }}
              >
                <div
                  style={{
                    height: '100%',
                    width: `${Math.round((activeBridgeCompletedCount / activeBridgeDrills.length) * 100)}%`,
                    background: 'linear-gradient(90deg, #00D4FF 0%, #4ADE80 100%)',
                    transition: 'width 0.2s ease',
                  }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: 10 }}>
                {activeBridgeDrills.map((drill) => {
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
                          minHeight: 44,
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

          </StudySection>
          <nav aria-label="Study Resources" className={`sd-panel ${desk.tabLinks}`}>
            <Link href="/learn/roadmaps" className="sd-button">Roadmaps</Link>
          </nav>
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
          </>}
          {activeTab === 'videos' && (
          <AcademyWidgetErrorBoundary label="Club Arena Video Library">
            <AcademyVideoLibrarySection courseOrder={courseOrder} />
          </AcademyWidgetErrorBoundary>
          )}
        </main>
      </HubPageShell>

      {cheatSheetOpen && (
        <CheatSheetDrawer isOpen={cheatSheetOpen} onClose={() => setCheatSheetOpen(false)} progress={progress} />
      )}
      {studyDataOpen && (
        <AcademyStudyDataDrawer
          isOpen={studyDataOpen}
          onClose={() => setStudyDataOpen(false)}
          progress={progress}
          onPacksChanged={() => { void listVerifiedOfflinePhases().then(setCachedPhases); }}
        />
      )}
      {lingoOpen && (
        <LingoEncyclopediaModal
          isOpen={lingoOpen}
          initialQuery={initialLingoQuery}
          onClose={() => {
            setLingoOpen(false);
            setInitialLingoQuery('');
          }}
        />
      )}
      {placementOpen && (
        <PlacementQuizModal key={authUser?.id || 'guest'} userId={authUser?.id} courseOrder={courseOrder}
          lang={courseLang} isOpen={placementOpen}
          onClose={() => setPlacementOpen(false)}
          onCompleted={(data) => {
            if (authUser?.id && data?.progress?.userId === authUser.id && getAuthUser()?.id === authUser.id) {
              setProgress(data.progress);
              if (authUser?.id) saveAcademyProgressCache(data.progress, authUser.id);
            }
          }}
        />
      )}
    </PageTransition>
  );
}

export async function getServerSideProps({ query, res }) {
  if (res && typeof res.setHeader === 'function') {
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=600, stale-while-revalidate=86400');
    res.setHeader('Vary', 'Accept');
  }
  const {
    POKER_ACADEMY_COMPARISON_ROWS,
    POKER_ACADEMY_FAQS,
    POKER_ACADEMY_OG_IMAGE,
    POKER_ACADEMY_REGIONAL_GEO_BRIDGES,
    POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS,
    POKER_ACADEMY_SEO_DESCRIPTION,
    POKER_ACADEMY_SEO_TITLE,
    buildPokerAcademyJsonLd,
  } = await import('../../../../src/lib/seo/pokerAcademySeo.mjs');
  const ssrDuelQuery = typeof query?.duel === 'string' ? query.duel.trim().slice(0, 512) : '';
  const academyJsonLd = buildPokerAcademyJsonLd();
  const ACADEMY_FAQ_SCHEMA = academyJsonLd.find((node) => node['@type'] === 'FAQPage') || null;
  const academyCourseItemList = academyJsonLd.find((node) => node['@type'] === 'ItemList') || null;
  return {
    props: {
      ssrDuelQuery,
      seoTitle: POKER_ACADEMY_SEO_TITLE,
      seoDescription: POKER_ACADEMY_SEO_DESCRIPTION,
      seoOgImage: POKER_ACADEMY_OG_IMAGE,
      academyJsonLd,
      seoSectionData: {
        comparisonRows: POKER_ACADEMY_COMPARISON_ROWS,
        regionalLinks: POKER_ACADEMY_REGIONAL_GEO_BRIDGES,
        faqEntries: POKER_ACADEMY_FAQS,
        sampleProblems: POKER_ACADEMY_SAMPLE_QUIZ_PROBLEMS,
      },
      hasFaqSchema: Boolean(ACADEMY_FAQ_SCHEMA && academyCourseItemList),
    },
  };
}
