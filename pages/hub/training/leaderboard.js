/**
 * Training Leaderboard Page
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Global and friend leaderboards for training performance
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CATCH-FIX-1 — replaced silent catch blocks with console.warn-backed handlers
// TRAIN-CSS-TOKENS-BATCH5-27 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-TOKENS-BATCH6-10 — hex sweep batch 6: extended palette literals routed
import SEOHead from '../../../src/components/seo/SEOHead';
import { Fragment, useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import useSWR from 'swr';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import { getAuthUser, authedFetch } from '../../../src/lib/authUtils';
import SkeletonLoader from '../../../src/components/ui/SkeletonLoader';
import { usePersistedFilters } from '../../../src/hooks/usePersistedFilters';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../../src/lib/resolveAvatarDisplay';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import ErrorBanner from '../../../src/components/training/ErrorBanner';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import TrainerEmptyState from '../../../src/components/training/TrainerEmptyState';
// TRAIN-WIRE-EMPTY-4a — adoption: shared empty-state primitive
import { useSWRConfig } from 'swr';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import {
  LEADERBOARD_MIN_QUESTIONS,
  THIN_BOARD_THRESHOLD,
  normalizeLeaderboardSort,
  qualificationProgressPercent,
} from '../../../src/lib/training/leaderboardQualification.mjs';
import sd from '../../../src/styles/training/training-smarterdesign.module.css';
import {
  TRAINING_LEADERBOARD_DEFAULT_KEY,
  fetchPublicTrainingLeaderboardSeed,
  requestOrigin,
} from '../../../src/lib/training/publicLeaderboardSeed.mjs';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';


// A Googlebot crawl measured this page at 130 words because the rankings
// loaded only in the browser. The server now reads the same anonymous API a
// signed-out visitor's browser reads, keeps only the public fields, and the
// page renders the default board from it. The browser still owns refresh,
// timeframes and categories.
export async function getServerSideProps({ req, res }) {
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  const seed = await fetchPublicTrainingLeaderboardSeed(requestOrigin(req));
  return { props: { seed } };
}

const TIMEFRAMES = [
  { id: 'daily', label: 'Daily', aria: 'Show daily rankings' },
  { id: 'weekly', label: 'Weekly', aria: 'Show weekly rankings' },
  { id: 'all-time', label: 'All Time', aria: 'Show all-time rankings' },
];

const CATEGORIES = [
  { id: 'global', label: 'All Games' },
  { id: 'mtt', label: 'MTT' },
  { id: 'cash', label: 'Cash' },
  { id: 'spins', label: 'Spins' },
  { id: 'psychology', label: 'Mental Game' },
  { id: 'advanced', label: 'Poker Strategy' },
];

const SORT_MODES = [
  { id: 'accuracy', label: 'By Accuracy', aria: 'Rank players by accuracy' },
  { id: 'correct', label: 'Most Correct', aria: 'Rank players by most correct answers' },
];

const TIMEFRAME_WINDOW_LABELS = {
  daily: 'Today',
  weekly: 'This Week',
  'all-time': 'All Time',
};

function formatCount(n, singular, plural) {
  const num = Math.max(0, Number(n) || 0);
  const unit = num === 1 ? singular : (plural || `${singular}s`);
  return `${num.toLocaleString()} ${unit}`;
}

const LEADERBOARD_HELP = (
  <>
    <p>Rankings Come From Verified Training Answers. Choose Daily, Weekly Or All Time, Switch Between By Accuracy And Most Correct, Then Pick A Game Category To Narrow The Board.</p>
    <p>By Accuracy Requires A Minimum Number Of Verified Answers For Each Timeframe; Players Still Building Their Sample Appear Under Provisional With A Progress Bar. Most Correct Ranks Every Active Player By Total Verified Correct Answers.</p>
  </>
);

export default function TrainingLeaderboard({ seed = null }) {
  const router = useRouter();
  useTrainingBus('training-leaderboard');
  const [user, setUser] = useState(null);
  const [isOnline, setIsOnline] = useState(true);
  const { filters, setFilter } = usePersistedFilters('training-leaderboard', {
    timeframe: 'all-time',
    view: 'global',
    sort: 'accuracy',
  });
  const timeframe = filters.timeframe;
  const view = filters.view;
  const sortMode = normalizeLeaderboardSort(filters.sort);
  const setTimeframe = (val) => setFilter('timeframe', val);
  const setView = (val) => setFilter('view', val);
  const setSortMode = (val) => setFilter('sort', normalizeLeaderboardSort(val));

  // Load auth user once
  useEffect(() => {
    const u = getAuthUser();
    if (u) setUser(u);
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


  // Bus listener: auto-refresh leaderboard when a training session completes
  const { mutate } = useSWRConfig();
  useEffect(() => {
    const unsub = eventBus.on(EventType?.SESSION_END || 'session:end', () => {
      mutate((key) => typeof key === 'string' && key.startsWith('/api/training/leaderboard'));
    });
    return unsub;
  }, [mutate]);

  // Map timeframe to API period format
  const periodMap = { daily: 'daily', weekly: 'weekly', 'all-time': 'alltime' };
  const period = periodMap[timeframe] || 'alltime';

  // SWR-backed leaderboard fetch — cached 60s, instant on timeframe/category/sort switch
  const categoryParam = view && view !== 'global' ? `&category=${view}` : '';
  const sortParam = sortMode === 'correct' ? '&sort=correct' : '';
  const swrKey = `/api/training/leaderboard?period=${period}&limit=100${categoryParam}${sortParam}`;
  const { data: swrData, isLoading: loading, error: swrError, mutate: mutateLeaderboard } = useSWR(swrKey, (url) =>
    authedFetch(url)
      .then((r) => r.json())
      .then((data) => {
        if (!data.success) throw new Error(data.error || 'Failed to load leaderboard');
        return {
          leaderboard: data.leaderboard,
          minQuestions: data.minQuestions ?? null,
          sort: normalizeLeaderboardSort(data.sort),
          myRank: data.myRank,
          myEntry: data.myEntry,
        };
      }),
    // Handed straight to the hook, and only for the key the server fetched.
    swrKey === TRAINING_LEADERBOARD_DEFAULT_KEY && seed ? { fallbackData: seed } : undefined
  );
  const leaderboard = swrData?.leaderboard || [];
  const userRank = user ? swrData?.myRank ?? null : null;
  // Accuracy is ranked only over a minimum sample; below it a player is
  // provisional (src/lib/training/leaderboardQualification.mjs).
  // Most Correct ranks all active players directly by verified correct answers.
  const isVolumeSort = sortMode === 'correct';
  const minQuestions = swrData?.minQuestions ?? LEADERBOARD_MIN_QUESTIONS[period] ?? null;
  const rankedCount = isVolumeSort
    ? leaderboard.length
    : leaderboard.filter((entry) => entry.qualified !== false).length;
  const firstProvisional = isVolumeSort
    ? -1
    : leaderboard.findIndex((entry) => entry.qualified === false);
  const myEntry = user ? swrData?.myEntry ?? null : null;
  const myProvisional = Boolean(!isVolumeSort && myEntry && myEntry.qualified === false);
  const myAnswered = Math.max(0, Number(myEntry?.questionsAnswered) || 0);
  const myMinQuestions = myEntry?.minQuestions || minQuestions || 100;
  const myQualPercent = qualificationProgressPercent(myAnswered, myMinQuestions);
  const showThinBoardCta = leaderboard.length > 0 && rankedCount < THIN_BOARD_THRESHOLD;
  const windowLabel = TIMEFRAME_WINDOW_LABELS[timeframe] || 'All Time';
  const openSpots = Math.max(1, THIN_BOARD_THRESHOLD - rankedCount);
  const thinBoardHeading = isVolumeSort
    ? `Climb The Most Correct Board ${windowLabel}`
    : rankedCount === 0
      ? `Be The First Ranked ${windowLabel}`
      : `${formatCount(openSpots, 'Open Top-5 Spot')} ${windowLabel}`;
  const thinBoardCopy = isVolumeSort
    ? `Only ${formatCount(leaderboard.length, 'Player')} ${leaderboard.length === 1 ? 'Is' : 'Are'} On This Board So Far. Start A Drill To Stack Verified Answers.`
    : rankedCount === 0
      ? `Answer ${formatCount(minQuestions || 100, 'Verified Question')} To Claim The #1 Spot On This Board.`
      : `Only ${formatCount(rankedCount, 'Player')} ${rankedCount === 1 ? 'Has' : 'Have'} Qualified With ${minQuestions}+ Verified Answers. Start A Drill To Climb The Board.`;
  const goToTraining = () => {
    router.push('/hub/training');
  };

  return (
    <PageTransition disableInitialAnimation>
      <SEOHead
        title="Training Leaderboard - Top Students"
        description="The GTO Training Leaderboard On Smarter.Poker, Ranked On Decision Accuracy Against The Solver Baseline Rather Than On Volume, With The Sample Each Score Was Measured Over. Free To Appear On."
        canonical="/hub/training/leaderboard"
      />

      <div className={sd.shell}>
        <UniversalHeader pageDepth={2} />

        <div className={sd.page}>
          <TrainingPageHead
            slug="training-leaderboard"
            title="Training Leaderboard"
            helpContent={LEADERBOARD_HELP}
          />

          {!isOnline && (
            <p role="status" data-offline-banner="true" className={sd.offline}>
              Offline Mode Detected: Local Horse Brain Spot Evaluation Remains Active While Verified Leaderboard Sync Waits For Reconnection.
            </p>
          )}

          {/* Filters */}
          <section className={`sd-panel ${sd.panel}`} aria-label="Leaderboard Filters">
            <div className={sd.segmented} role="group" aria-label="Timeframe">
              {TIMEFRAMES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className="sd-button"
                  onClick={() => setTimeframe(t.id)}
                  aria-label={t.aria}
                  aria-pressed={timeframe === t.id}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <hr className={sd.rule} />
            {/* Sort mode: By Accuracy vs Most Correct */}
            <div className={sd.segmented} role="group" aria-label="Ranking Mode" data-leaderboard-sort-group="true">
              {SORT_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  className="sd-button"
                  data-leaderboard-sort={mode.id}
                  onClick={() => setSortMode(mode.id)}
                  aria-label={mode.aria}
                  aria-pressed={sortMode === mode.id}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            <hr className={sd.rule} />
            {/* Category filter */}
            <div className={sd.chips} role="group" aria-label="Game Category">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className="sd-button"
                  onClick={() => setView(cat.id)}
                  aria-label={`Show ${cat.label} category`}
                  aria-pressed={view === cat.id}
                >
                  {cat.label}
                </button>
              ))}
            </div>
          </section>

          <ErrorBanner
            message={swrError ? 'Unable to load leaderboard data.' : null}
            onRetry={() => mutateLeaderboard()}
          />

          {/* User Rank */}
          {user && userRank && (
            <div className={sd.panel}>
              <div className={sd.metrics} style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
                <div className={`sd-metric ${sd.metric}`}>
                  <span className={sd.metricLabel}>{myProvisional ? 'Your Place (Provisional)' : 'Your Rank'}</span>
                  <strong className={sd.metricValue} data-tone="ice">#{userRank}</strong>
                </div>
                <div className={`sd-metric ${sd.metric}`}>
                  <span className={sd.metricLabel}>
                    {myProvisional ? 'Answers To Rank' : isVolumeSort ? 'Players On Board' : 'Players Ranked'}
                  </span>
                  <strong className={sd.metricValue}>{myProvisional ? myEntry.questionsToQualify : rankedCount}</strong>
                </div>
              </div>
              {myProvisional && Number(myEntry?.questionsToQualify) > 0 && (
                <div className={`sd-panel ${sd.qualProgress}`} data-viewer-qualification-progress="true">
                  <div className={sd.barHead}>
                    <span>Progress To Ranked</span>
                    <span>{myAnswered.toLocaleString()} / {myMinQuestions.toLocaleString()} Verified ({myQualPercent}%)</span>
                  </div>
                  <div
                    className={sd.track}
                    role="progressbar"
                    aria-label="Progress Toward Ranked Leaderboard Qualification"
                    aria-valuenow={myAnswered}
                    aria-valuemin={0}
                    aria-valuemax={myMinQuestions}
                  >
                    <div className={`${sd.fill} ${sd.fillIcm}`} style={{ width: `${myQualPercent}%` }} />
                  </div>
                  <div className={sd.qualProgressFoot}>
                    <span className={sd.sub}>
                      {formatCount(myEntry.questionsToQualify, 'More Answer')} Needed To Rank By Accuracy
                    </span>
                    <button
                      type="button"
                      className="sd-button sd-primary"
                      onClick={goToTraining}
                    >
                      Continue Training
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Leaderboard */}
          {loading && !swrData ? (
            <SkeletonLoader variant="leaderboard" rows={8} style={{ padding: '0 8px' }} />
          ) : leaderboard.length === 0 ? (
            // A failed load says so in the banner above; it is not an empty board.
            swrError ? null : (
              <TrainerEmptyState
                variant="no-data"
                title="No Data Yet For This Timeframe"
                message="Be The First To Put Up A Score In This Window."
                cta={{ label: 'Start Training', onClick: () => { try { window.location.href = '/hub/training'; } catch (_) { if (typeof console !== "undefined" && console.warn) console.warn(`[leaderboard] swallowed:`, _); /* TRAIN-CATCH-FIX-1 */ } } }}
              />
            )
          ) : (
            <>
              <section className={`sd-panel ${sd.panel}`} aria-labelledby="training-board-title">
                <div className={sd.panelHead}>
                  <h2 id="training-board-title" className={sd.sectionTitle}>
                    {(TIMEFRAMES.find((t) => t.id === timeframe) || TIMEFRAMES[2]).label} · {(CATEGORIES.find((c) => c.id === view) || CATEGORIES[0]).label}
                  </h2>
                  <span className={sd.metricLabel}>
                    {isVolumeSort
                      ? 'Ranked By Most Correct'
                      : minQuestions
                        ? `Ranked By Accuracy · ${minQuestions}+ Answers`
                        : 'Ranked By Accuracy'}
                  </span>
                </div>
                <div className={sd.board}>
                  {leaderboard.map((entry, index) => (
                    <Fragment key={entry.userId || `rank-${entry.rank}`}>
                      {!isVolumeSort && index === firstProvisional && (
                        <div className={sd.boardDivider} role="separator" data-provisional-divider="true">
                          Provisional · Fewer Than {countLabel(entry.minQuestions || minQuestions, 'Answer')}, Ordered By Correct Answers
                        </div>
                      )}
                      <LeaderboardEntry
                        rank={entry.rank}
                        {...entry}
                        minQuestions={entry.minQuestions || minQuestions}
                        isVolumeSort={isVolumeSort}
                        isCurrentUser={Boolean(user?.id) && user.id === entry.userId}
                      />
                    </Fragment>
                  ))}
                </div>
              </section>
              {showThinBoardCta && (
                <section className={`sd-panel ${sd.thinBoardCta}`} data-thin-board-cta="true" aria-label="Climb The Leaderboard">
                  <div className={sd.thinBoardCopy}>
                    <h3 className={sd.sectionTitle}>{thinBoardHeading}</h3>
                    <p className={sd.copy}>{thinBoardCopy}</p>
                  </div>
                  <button
                    type="button"
                    className={`sd-button sd-primary ${sd.thinBoardAction}`}
                    onClick={goToTraining}
                  >
                    Start A Training Drill
                  </button>
                </section>
              )}
            </>
          )}
        </div>
      </div>
      <ConnectionToast />
      {/* Server rendered: measured on production this page returned
          only chrome to a crawler (AEO phase 3, 2026-09-17). */}
      <HubPageSummary page="training-leaderboard" />
    </PageTransition>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// COMPONENTS
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function LeaderboardEntry({
  rank,
  username,
  avatarUrl,
  questionsAnswered,
  questionsCorrect,
  accuracy,
  qualified,
  questionsToQualify,
  minQuestions,
  isVolumeSort,
  isCurrentUser,
}) {
  const provisional = !isVolumeSort && qualified === false;
  const answered = Math.max(0, Number(questionsAnswered || 0));
  const targetQuestions = Math.max(1, Number(minQuestions) || 100);
  const progressPct = provisional ? qualificationProgressPercent(answered, targetQuestions) : 100;
  // TRAIN-LEADERBOARD-A11Y-1: ranks 1-3 once rendered empty strings where the
  // stripped medal emoji had been. Every rank, podium included, now shows its
  // number in a labelled steel badge (podium ranks get the cobalt rim), and the
  // page title is the plain "Training Leaderboard" in the image header.
  const podium = !provisional && rank >= 1 && rank <= 3 ? String(rank) : undefined;
  return (
    <div className={`${sd.boardRow} ${isCurrentUser ? sd.boardRowYou : ''}`} data-provisional={provisional ? 'true' : undefined}>
      <span className={sd.rankBadge} data-podium={podium} aria-label={provisional ? `Provisional place ${rank}` : `Rank ${rank}`}>{rank}</span>
      <img
        src={resolveAvatarDisplay(avatarUrl, username)}
        alt=""
        className={sd.avatar}
        loading="lazy"
        onError={handleAvatarImageError}
      />
      <div className={sd.who}>
        <div className={`${sd.name} no-capitalize`}>
          {username}
          {isCurrentUser && <span className={sd.you}>You</span>}
        </div>
        <div className={sd.sub}>
          {formatCount(answered, 'Question')} · {accuracy}% Accuracy
          {provisional && Number(questionsToQualify) > 0 && (
            <span className={sd.provisionalNote}> · {Number(questionsToQualify).toLocaleString()} More To Rank</span>
          )}
        </div>
        {provisional && Number(questionsToQualify) > 0 && (
          <div className={sd.rowProgress} data-provisional-progress="true">
            <div
              className={sd.rowProgressTrack}
              role="progressbar"
              aria-label={`${username} qualification progress`}
              aria-valuenow={answered}
              aria-valuemin={0}
              aria-valuemax={targetQuestions}
            >
              <div className={sd.rowProgressFill} style={{ width: `${progressPct}%` }} />
            </div>
            <span className={sd.rowProgressText}>{answered.toLocaleString()}/{targetQuestions.toLocaleString()}</span>
          </div>
        )}
      </div>
      <div className={sd.score}>
        <div className={sd.scoreValue}>{Number(questionsCorrect || 0).toLocaleString()}</div>
        <div className={sd.scoreLabel}>Correct</div>
      </div>
    </div>
  );
}
