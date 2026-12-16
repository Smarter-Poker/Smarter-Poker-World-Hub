/**
 * Training Achievements Page - #SmarterCasinoRealism Vault
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * View all achievements and progress
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH5-1 - hex sweep batch 5: literals routed to --sp-* tokens
import SEOHead from '../../../src/components/seo/SEOHead';
import { TrainingConsoleSkeleton } from '../../../src/components/training/console/TrainingConsoleStates';
import Link from 'next/link';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import useSWR, { useSWRConfig } from 'swr';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import { getAuthUser, getAccessToken, authedFetch } from '../../../src/lib/authUtils';
import { ACADEMY_PHASES, CAPSTONE_EXAM } from '../../../src/content/academy/curriculum';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import ErrorBanner from '../../../src/components/training/ErrorBanner';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import TrainerEmptyState from '../../../src/components/training/TrainerEmptyState';
import sd from '../../../src/styles/training/training-journey-sd.module.css';
import TrainingPageHead, { TrainingDailyNav } from '../../../src/components/training/TrainingPageHead';
import AcademyGraduateBadge from '../../../src/components/training/academy/AcademyGraduateBadge';
// TRAIN-WIRE-EMPTY-2c - adoption: shared empty-state primitive



// Rarity is a label, not a colour: ice for every tier, muted for common.
const RARITY_TONE = {
  common: 'muted',
  uncommon: 'ice',
  rare: 'ice',
  epic: 'ice',
  legendary: 'ice',
};

// BUG FIX (TRAIN-ACHIEVEMENTS-A11Y-1): replaced emoji map with SVG icon
// components - emojis are not announced consistently by screen readers
// and don't theme via currentColor. Same surface-specific a11y pattern
// as PR #320 (skill-tree), #322 (progress), #324 (leaderboard), #327
// (daily-challenge). Categories remain: accuracy / streak / volume / mastery.
const ICON_PROPS = {
  width: 14,
  height: 14,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};

function CategoryIcon({ kind, size = 14 }) {
  const props = { ...ICON_PROPS, width: size, height: size };
  if (kind === 'accuracy') {
    // target rings (replaces ◆)
    return (
      <svg {...props}>
        <circle cx="12" cy="12" r="10" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="2" />
      </svg>
    );
  }
  if (kind === 'streak') {
    // flame (replaces ▲)
    return (
      <svg {...props}>
        <path d="M8.5 14.5A2.5 2.5 0 0 0 11 17a2.5 2.5 0 0 0 2.5-2.5c0-1.5-.5-2.5-2-3.5l-2 2c-.5-.5-1-1-1-2 0-1 1.5-2 1.5-2s-3 1-4 3.5C5 14 6 17 8.5 19c1.5 1.5 4 2 5.5 1.5C17 19.5 19 17 19 13c0-3-1-5-2.5-7C15 4 12 2 12 2s1 4-1 7c-.7 1-1.5 1.5-2.5 2.5z" />
      </svg>
    );
  }
  if (kind === 'volume') {
    // book (replaces □)
    return (
      <svg {...props}>
        <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
        <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
      </svg>
    );
  }
  if (kind === 'mastery') {
    // crown (replaces ★)
    return (
      <svg {...props}>
        <path d="M2 7l5 5 5-9 5 9 5-5-2 12H4L2 7z" />
        <path d="M4 19h16" />
      </svg>
    );
  }
  return null;
}


function TrophyIcon({ size = 32 }) {
  // ach card fallback icon (replaces ★)
  const props = { ...ICON_PROPS, width: size, height: size };
  return (
    <svg {...props}>
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2z" />
    </svg>
  );
}

function CheckIcon({ size = 18 }) {
  // unlocked checkmark (replaces inline '✓' text)
  const props = { ...ICON_PROPS, width: size, height: size };
  return (
    <svg {...props}>
      <polyline points="20 6 9 17 4 12" />
    </svg>
  );
}

export default function TrainingAchievements() {
  const router = useRouter();
  useTrainingBus('achievements');

  const { mutate } = useSWRConfig();
  const [user, setUser] = useState(null);
  const [academyProgress, setAcademyProgress] = useState(null);
  const [activeCategory, setActiveCategory] = useState('all');
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    if (typeof navigator !== 'undefined') setIsOnline(navigator.onLine !== false);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);



  // Load auth user once
  useEffect(() => {
    try {
      setUser(getAuthUser());
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
  }, []);

  // Load Zero-To-Hero Poker Academy milestones only when a verified access token exists
  useEffect(() => {
    let active = true;
    const token = getAccessToken();
    if (!token) {
      setAcademyProgress(null);
      return undefined;
    }
    (async () => {
      try {
        const res = await authedFetch('/api/training/academy/progress');
        if (!res.ok) return;
        const data = await res.json();
        if (active && data?.success) {
          setAcademyProgress(data);
        }
      } catch (err) {
        if (typeof console !== 'undefined' && console.warn) {
          console.warn('[achievements] academy progress read skipped:', err?.message || err);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.id]);

  // SWR-backed achievements fetch - only fires when user is known
  const swrKey = user ? `/api/training/achievements?userId=${user.id}` : null;
  const { data: swrData, isLoading: loading, error: swrError, mutate: mutateAchievements } = useSWR(swrKey, (url) =>
    authedFetch(url)
      .then(async (response) => {
        const body = await response.json().catch(() => null);
        if (!response.ok || body?.success !== true || !Array.isArray(body.achievements)) {
          throw new Error(body?.error || 'Unable to load achievements');
        }
        return body.achievements;
      })
  );
  const achievements = swrData || [];

  // Auto-refresh achievements when a training session completes
  useEffect(() => {
    const unsub = eventBus.on(EventType?.SESSION_END || 'session:end', () => {
      mutate((key) => typeof key === 'string' && key.startsWith('/api/training/achievements'));
    });
    return unsub;
  }, [mutate]);

  const categories = ['all', 'accuracy', 'streak', 'volume', 'mastery'];

  const filteredAchievements =
    activeCategory === 'all'
      ? achievements
      : achievements.filter((a) => a.category === activeCategory);

  const historicalUnlockedCount = achievements.filter((a) => a.historicallyUnlocked).length;

  const unlockedMilestoneSlugs = new Set(
    (academyProgress?.milestones || []).map((m) => m.badge_slug).filter(Boolean)
  );
  const unlockedMilestoneKeys = new Set(
    (academyProgress?.milestones || []).map((m) => m.milestone_key).filter(Boolean)
  );
  const isFeltLabChampion = Boolean(
    unlockedMilestoneSlugs.has('felt-lab-champion') ||
      unlockedMilestoneKeys.has('academy_felt_lab_champion') ||
      academyProgress?.labSummary?.feltLabChampion ||
      academyProgress?.summary?.feltLabChampion
  );

  const academyBadges = [
    ...ACADEMY_PHASES.map((phase) => ({
      id: phase.badgeSlug,
      milestoneKey: phase.rewardActionKey,
      name: phase.badgeName,
      subtitle: `Phase ${phase.number} Boss Exam (${phase.daysLabel})`,
      detail: phase.examTitle,
      unlocked:
        unlockedMilestoneSlugs.has(phase.badgeSlug) ||
        unlockedMilestoneKeys.has(phase.rewardActionKey),
    })),
    {
      id: CAPSTONE_EXAM.badgeSlug,
      milestoneKey: CAPSTONE_EXAM.rewardActionKey,
      name: CAPSTONE_EXAM.badgeName,
      subtitle: 'Day 30 Final Certification',
      detail: CAPSTONE_EXAM.subtitle,
      unlocked:
        unlockedMilestoneSlugs.has(CAPSTONE_EXAM.badgeSlug) ||
        unlockedMilestoneKeys.has(CAPSTONE_EXAM.rewardActionKey),
    },
    {
      id: 'felt-lab-champion',
      milestoneKey: 'academy_felt_lab_champion',
      name: 'Felt Lab Champion',
      subtitle: 'The Felt Lab Tiers 1-5',
      detail: 'Clear All 5 Guided Training-Wheels Tiers At 80%+ Accuracy',
      unlocked: isFeltLabChampion,
    },
  ];
  const unlockedAcademyBadgeCount = academyBadges.filter((b) => b.unlocked).length;

  return (
    <PageTransition>
      <SEOHead
        title="Training Achievements - Milestones Unlocked"
        description="Track Your GTO Training Achievements And Milestones On Smarter.Poker."
        canonical="/hub/training/achievements"
      />

      <div className={`sp-training-journey sp-training-journey--achievements ${sd.root}`}>
        <UniversalHeader pageDepth={2} />

        <TrainingPageHead slug="training-achievements" nav={<TrainingDailyNav current="/hub/training/achievements" />} />

        <div className={`sp-journey-main ${sd.main}`}>
          {!isOnline && (
            <div role="status" data-offline-banner="true" className={sd.notice}>
              Offline. Achievement Ledger Sync Will Resume After Reconnection.
            </div>
          )}

          {/* Zero-To-Hero Poker Academy Lifetime Mastery Badges */}
          <section
            aria-labelledby="academy-badges-heading"
            style={{
              padding: 18,
              borderRadius: 8,
              background: '#0B1220',
              border: '1px solid rgba(0, 212, 255, 0.3)',
              display: 'grid',
              gap: 14,
              marginBottom: 20,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ display: 'grid', gap: 4 }}>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 800,
                    color: '#00D4FF',
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                  }}
                >
                  Active Lifetime Mastery Badges
                </span>
                <h2
                  id="academy-badges-heading"
                  style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#F8FAFC' }}
                >
                  Zero-To-Hero Poker Academy Badges
                </h2>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                <AcademyGraduateBadge
                  graduatedAt={academyProgress?.enrollment?.graduatedAt}
                  capstonePassed={academyProgress?.summary?.capstonePassed}
                  certificateCode={academyProgress?.enrollment?.certificateCode}
                />

                <span
                  style={{
                    padding: '5px 10px',
                    borderRadius: 6,
                    background:
                      unlockedAcademyBadgeCount > 0
                        ? 'rgba(74, 222, 128, 0.14)'
                        : '#06101F',
                    border:
                      unlockedAcademyBadgeCount > 0
                        ? '1px solid rgba(74, 222, 128, 0.4)'
                        : '1px solid rgba(56, 189, 248, 0.28)',
                    color: unlockedAcademyBadgeCount > 0 ? '#86EFAC' : '#BAE6FD',
                    fontSize: 12,
                    fontWeight: 800,
                  }}
                >
                  {countLabel(unlockedAcademyBadgeCount, 'Badge')} Of 7 Unlocked
                </span>

                <Link
                  href="/hub/training/academy"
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
                    justifyContent: 'center',
                  }}
                >
                  Open Poker Academy
                </Link>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                gap: 10,
              }}
            >
              {academyBadges.map((badge) => (
                <Link
                  key={badge.id}
                  href="/hub/training/academy"
                  style={{
                    padding: 12,
                    borderRadius: 8,
                    background: badge.unlocked
                      ? 'rgba(74, 222, 128, 0.12)'
                      : '#06101F',
                    border: badge.unlocked
                      ? '1px solid rgba(74, 222, 128, 0.44)'
                      : '1px solid rgba(148, 163, 184, 0.2)',
                    textDecoration: 'none',
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        color: badge.unlocked ? '#4ADE80' : '#38BDF8',
                      }}
                    >
                      {badge.subtitle}
                    </span>
                    <span
                      style={{
                        padding: '2px 7px',
                        borderRadius: 4,
                        background: badge.unlocked
                          ? 'rgba(74, 222, 128, 0.2)'
                          : 'rgba(148, 163, 184, 0.14)',
                        color: badge.unlocked ? '#86EFAC' : '#94A3B8',
                        fontSize: 12,
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      {badge.unlocked && <CheckIcon size={12} />}
                      <span>{badge.unlocked ? 'Unlocked' : 'Locked'}</span>
                    </span>
                  </div>

                  <strong style={{ fontSize: 14, color: '#F8FAFC' }}>{badge.name}</strong>
                  <span style={{ fontSize: 12, color: '#CBD5E1', lineHeight: 1.45 }}>
                    {badge.detail}
                  </span>
                </Link>
              ))}
            </div>
          </section>

          {/* Stats Overview */}
          <div className={`sp-journey-stat-grid sp-journey-stat-grid--compact ${sd.metrics}`}>
            <div className={`sp-journey-stat-card ${sd.metric}`}>
              {/* TRAIN-ACHIEVEMENTS-A11Y-1: role=status so screen readers
                  announce unlock-count updates after SESSION_END refetch. */}
              <div className={sd.metricValue} role="status" aria-label={`${historicalUnlockedCount} historical achievement snapshots`}>
                {historicalUnlockedCount}/{achievements.length}
              </div>
              <div className={sd.metricLabel}>Historical Snapshots</div>
            </div>
            <div className={`sp-journey-stat-card ${sd.metric}`}>
              <div className={`${sd.metricValue} ${sd.ice}`} role="status">Paused</div>
              <div className={sd.metricLabel}>New Achievement Awards</div>
            </div>
          </div>

          {/* Category Filter */}
          <div className={`sp-journey-filter-rail ${sd.chips}`} role="group" aria-label="Filter Achievements By Category">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                className={sd.chip}
                onClick={() => setActiveCategory(cat)}
                aria-label={`Filter by ${cat === 'all' ? 'all categories' : cat}`}
                aria-pressed={activeCategory === cat}
              >
                {/* TRAIN-ACHIEVEMENTS-A11Y-1: SVG CategoryIcon replaces emoji
                    map. Label remains the title-case category name. */}
                {cat === 'all' ? 'All' : (
                  <>
                    <CategoryIcon kind={cat} size={14} />
                    {cat.charAt(0).toUpperCase() + cat.slice(1)}
                  </>
                )}
              </button>
            ))}
          </div>

          <ErrorBanner
            message={swrError ? 'Unable to load achievements.' : null}
            onRetry={() => mutateAchievements()}
          />

          {/* Achievement List */}
          {loading ? (
            <TrainingConsoleSkeleton label="Loading Achievements" panels={3} rows={2} />
          ) : (
            <div className={`sp-journey-achievement-grid ${sd.list}`}>
              {filteredAchievements.map((ach) => (
                <div
                  key={ach.id}
                  className={`sp-journey-achievement-card ${sd.card} ${sd.achievement}`}
                  data-tone={ach.historicallyUnlocked ? 'good' : 'muted'}
                >
                  {/* TRAIN-ACHIEVEMENTS-A11Y-1: ach.icon may be an emoji string
                      from the DB. We render it inside an aria-hidden wrapper
                      so the screen reader announces the name instead, and
                      fall back to the TrophyIcon SVG when no icon is set. */}
                  <div className={sd.achievementIcon} aria-hidden>
                    {ach.icon ? ach.icon : <TrophyIcon size={30} />}
                  </div>
                  <div className={sd.achievementInfo}>
                    <div className={sd.title}>{ach.name}</div>
                    <div className={sd.copy}>{ach.description}</div>
                    {ach.rarity && (
                      <div className={`${sd.eyebrow} ${RARITY_TONE[ach.rarity] === 'muted' ? sd.muted : ''}`}>
                        {ach.rarity.charAt(0).toUpperCase() + ach.rarity.slice(1)}
                      </div>
                    )}
                  </div>
                  <div className={sd.achievementState}>
                    {ach.historicallyUnlocked ? (
                      <>
                        {/* TRAIN-ACHIEVEMENTS-A11Y-1: SVG CheckIcon + aria-label
                            replaces bare check text. */}
                        <span className={sd.good} role="img" aria-label="Historical achievement snapshot">
                          <CheckIcon size={18} />
                        </span>
                        <span>Historical Snapshot</span>
                      </>
                    ) : (
                      <span>Earning Paused</span>
                    )}
                  </div>
                </div>
              ))}

              {!swrError && filteredAchievements.length === 0 && (
                <TrainerEmptyState
                  variant={user ? 'no-data' : 'locked'}
                  title={user ? 'No Achievements Yet' : 'Sign In Required'}
                  message={user ? 'No Historical Achievement Definitions Are Available In This Category.' : 'Sign In To View Historical Achievement Snapshots.'}
                  ctaLabel={user ? undefined : 'Sign In'}
                  ctaHref={user ? undefined : '/auth/login?redirect=/hub/training/achievements'}
                  compact
                />
              )}
            </div>
          )}
        </div>
      </div>
      <ConnectionToast />
    </PageTransition>
  );
}

