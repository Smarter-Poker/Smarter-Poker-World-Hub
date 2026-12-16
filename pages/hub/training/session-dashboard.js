/**
 * SESSION HISTORY DASHBOARD — Training Progress Tracker
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Aggregates all training sessions from Supabase and visualizes progress
 * over time with SVG charts, streak tracking, and per-game breakdowns.
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH4-6 — hex sweep batch 4: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-42 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import Head from 'next/head';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import { getAuthUser, getAccessToken, authedFetch, useAuthUser } from '../../../src/lib/authUtils';
import ErrorBanner from '../../../src/components/training/ErrorBanner';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import { normalizeScoreToPercent } from '../../../src/engines/GTOScoreEngine';
import TrainerEmptyState from '../../../src/components/training/TrainerEmptyState';
import TrainingSignInPrompt from '../../../src/components/training/TrainingSignInPrompt';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import sc from '../../../src/styles/training/sessions-coaching.module.css';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import {
  HAND_NOTE_TAGS,
  buildAnkiStudyDeckTsv,
  buildCategorySkillRatings,
  buildCoachShareReportCsv,
  buildPersonalHandNotesAnkiTsv,
  buildPersonalHandNotesExportCsv,
  buildPersonalHandNotesMarkdown,
  buildPositionStreetLeakHeatmap,
  buildSpoilerFreeSpotCardUrl,
  buildStreakAndLeakNotificationPayload,
  buildWeeklyProgressJsonSnapshot,
  deletePersonalHandNote,
  evaluateDailyStudyGoal,
  evaluateDifficultyPromotionPrompt,
  matchClubArenaHandToTrainingGame,
  mergePersonalHandNotes,
  readPersonalHandNotes,
} from '../../../src/lib/training/wave16Core.mjs';
// TRAIN-WIRE-EMPTY-1a — adoption: shared empty-state primitive


function nullableNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function sessionAccuracyPercent(session) {
  const accuracy = nullableNumber(session?.accuracy);
  if (accuracy !== null) return accuracy;
  if (Number(session?.score_scale) !== 2) return null;
  const signed = nullableNumber(session?.gtow_score_signed ?? session?.gtow_score ?? session?.gtowScore);
  return signed === null ? null : normalizeScoreToPercent(signed, 2);
}

function measuredSessionEvLoss(session) {
  if ((Number(session?.measured_ev_decisions) || 0) <= 0) return null;
  return nullableNumber(session?.total_ev_loss ?? session?.totalEVLoss);
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// SVG LINE CHART COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function LineChart({ data, width = 600, height = 200, color = 'var(--sp-accent-cyan)', label = '' }) {
  const measuredData = (Array.isArray(data) ? data : []).filter((entry) => nullableNumber(entry?.value) !== null);
  if (measuredData.length < 2) {
    return (
      <div className={sc.copy} style={{ height, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13 }}>
        {measuredData.length === 1 ? 'Need More Measured Sessions For Chart' : 'No Measured Data Yet'}
      </div>
    );
  }

  const values = measuredData.map((d) => Number(d.value));
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padding = { top: 20, bottom: 30, left: 40, right: 20 };
  const chartW = width - padding.left - padding.right;
  const chartH = height - padding.top - padding.bottom;

  const points = values.map((v, i) => ({
    x: padding.left + (i / (values.length - 1)) * chartW,
    y: padding.top + chartH - ((v - min) / range) * chartH,
  }));

  const pathD = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaD = `${pathD} L ${points[points.length - 1].x} ${padding.top + chartH} L ${points[0].x} ${padding.top + chartH} Z`;

  const gradientId = `sd-chart-gradient-${String(label || 'trend').replace(/[^a-z0-9]+/gi, '-')}`;

  // Grid lines
  const gridLines = 4;
  const gridY = Array.from({ length: gridLines + 1 }, (_, i) => ({
    y: padding.top + (i / gridLines) * chartH,
    label: (max - (i / gridLines) * range).toFixed(range < 5 ? 2 : 0),
  }));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" style={{ display: 'block', maxWidth: '100%', height: 'auto', overflow: 'visible' }} role="img" aria-label={label || 'Trend Chart'}>
      {/* Grid */}
      {gridY.map((g, i) => (
        <g key={i}>
          <line x1={padding.left} y1={g.y} x2={width - padding.right} y2={g.y} stroke="rgba(124,158,187,0.22)" strokeDasharray="4" />
          <text x={padding.left - 6} y={g.y + 3} textAnchor="end" fill="#bdd0e2" fontSize={12}>{g.label}</text>
        </g>
      ))}

      {/* Area fill */}
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.2} />
          <stop offset="100%" stopColor={color} stopOpacity={0} />
        </linearGradient>
      </defs>
      <path d={areaD} fill={`url(#${gradientId})`} />

      {/* Line */}
      <path d={pathD} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />

      {/* Points */}
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={p.x} cy={p.y} r={3} fill={color} stroke="rgba(0,0,0,0.5)" strokeWidth={1} />
          {/* Label (only show every few) */}
          {(i === 0 || i === points.length - 1 || i % Math.ceil(points.length / 6) === 0) && measuredData[i]?.label && (
            <text x={p.x} y={padding.top + chartH + 16} textAnchor="middle" fill="#bdd0e2" fontSize={12}>
              {measuredData[i].label}
            </text>
          )}
        </g>
      ))}

      {/* Label */}
      {label && (
        <text x={padding.left} y={12} fill="#f2f7ff" fontSize={13} fontWeight={700}>
          {label}
        </text>
      )}
    </svg>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// STAT TILE
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function StatTile({ label, value, tone, subtitle }) {
  return (
    <div className={`sd-metric ${sc.metric}`}>
      <strong className={sc.metricValue} data-tone={tone}>{value}</strong>
      <span className={sc.metricLabel}>{label}</span>
      {subtitle && <span className={sc.metricLabel} style={{ opacity: 0.85 }}>{subtitle}</span>}
    </div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// GAME TYPE PERFORMANCE TABLE
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function PerformanceTable({ sessions }) {
  const gameStats = useMemo(() => {
    const stats = {};
    sessions.forEach((s) => {
      const game = s.game_id || s.gameId || 'unknown';
      if (!stats[game]) stats[game] = { sessions: 0, totalAccuracy: 0, accuracyCount: 0, totalHands: 0, totalEV: 0, measuredEVCount: 0 };
      stats[game].sessions++;
      const accuracy = sessionAccuracyPercent(s);
      if (accuracy !== null) {
        stats[game].totalAccuracy += accuracy;
        stats[game].accuracyCount += 1;
      }
      stats[game].totalHands += Number(s.hands_played || s.handsPlayed) || 0;
      const evLoss = measuredSessionEvLoss(s);
      if (evLoss !== null) {
        stats[game].totalEV += evLoss;
        stats[game].measuredEVCount += Number(s.measured_ev_decisions) || 0;
      }
    });
    return Object.entries(stats || {})
      .map(([game, s]) => ({
        game: game.replace(/_/g, ' '),
        sessions: s.sessions,
        avgAccuracy: s.accuracyCount > 0 ? Math.round(s.totalAccuracy / s.accuracyCount) : null,
        totalHands: s.totalHands,
        avgEV: s.measuredEVCount > 0 ? s.totalEV / s.measuredEVCount : null,
        measuredEVCount: s.measuredEVCount,
      }))
      .sort((a, b) => b.sessions - a.sessions);
  }, [sessions]);

  if (gameStats.length === 0) return null;

  return (
    <section className={`sd-panel ${sc.panel}`} aria-labelledby="per-game-performance-title">
      <h2 id="per-game-performance-title" className={sc.sectionTitle}>Per-Game Performance</h2>
      <div className={sc.tableWrap}>
        <table className={sc.table}>
          <thead>
            <tr>
              {['Game', 'Sessions', 'Hands', 'Avg Accuracy', 'Avg Measured EV Loss'].map((h) => (
                <th key={h} scope="col">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {gameStats.slice(0, 12).map((g) => (
              <tr key={g.game}>
                <td style={{ textTransform: 'capitalize', overflowWrap: 'anywhere' }}>{g.game}</td>
                <td>{g.sessions}</td>
                <td>{g.totalHands}</td>
                <td className={g.avgAccuracy === null ? '' : g.avgAccuracy >= 75 ? sc.up : g.avgAccuracy >= 50 ? sc.ice : sc.down}>
                  {g.avgAccuracy === null ? '-' : `${g.avgAccuracy}%`}
                </td>
                <td className={sc.ice}>
                  {g.avgEV === null ? '-' : `${g.avgEV.toFixed(3)} BB`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// STREAK TRACKER
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function StreakTracker({ sessions }) {
  const streaks = useMemo(() => {
    if (!sessions || sessions.length === 0) return { current: 0, best: 0, days: [] };

    // Sort by date
    const sorted = [...sessions].sort((a, b) => new Date(a.created_at || a.timestamp) - new Date(b.created_at || b.timestamp));

    // Extract unique days
    const daySet = new Set();
    sorted.forEach((s) => {
      const date = new Date(s.created_at || s.timestamp);
      if (!isNaN(date.getTime())) {
        daySet.add(date.toISOString().split('T')[0]);
      }
    });

    const days = [...daySet].sort();
    if (days.length === 0) return { current: 0, best: 0, days: [] };

    // Calculate streaks
    let currentStreak = 1;
    let bestStreak = 1;
    let tempStreak = 1;

    for (let i = 1; i < days.length; i++) {
      const prev = new Date(days[i - 1]);
      const curr = new Date(days[i]);
      const diffDays = (curr - prev) / (1000 * 60 * 60 * 24);

      if (diffDays === 1) {
        tempStreak++;
        bestStreak = Math.max(bestStreak, tempStreak);
      } else {
        tempStreak = 1;
      }
    }

    // Check if current streak is active (played today or yesterday)
    const today = new Date().toISOString().split('T')[0];
    const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
    const lastDay = days[days.length - 1];

    if (lastDay === today || lastDay === yesterday) {
      currentStreak = tempStreak;
    } else {
      currentStreak = 0;
    }

    return { current: currentStreak, best: bestStreak, days: days.slice(-14) };
  }, [sessions]);

  const today = new Date();
  const last14 = Array.from({ length: 14 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (13 - i));
    return d.toISOString().split('T')[0];
  });

  const todayKey = today.toISOString().split('T')[0];
  return (
    <section className={`sd-panel ${sc.panel}`} aria-labelledby="training-streak-title">
      <h2 id="training-streak-title" className={sc.sectionTitle}>Training Streak</h2>
      <div className={sc.metrics2}>
        <div className={`sd-metric ${sc.metric}`}>
          <strong className={sc.metricValue} data-tone={streaks.current > 0 ? 'ice' : undefined}>{streaks.current}</strong>
          <span className={sc.metricLabel}>Current</span>
        </div>
        <div className={`sd-metric ${sc.metric}`}>
          <strong className={sc.metricValue} data-tone="ice">{streaks.best}</strong>
          <span className={sc.metricLabel}>Best</span>
        </div>
      </div>

      {/* Activity heatmap (last 14 days) */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(14, minmax(0, 1fr))', gap: 3 }} role="list" aria-label="Activity, Last 14 Days">
        {last14.map((day) => {
          const isActive = streaks.days.includes(day);
          const isToday = day === todayKey;
          return (
            <div
              key={day}
              role="listitem"
              title={day}
              aria-label={`${day}: ${isActive ? 'Trained' : 'No Training'}${isToday ? ' (Today)' : ''}`}
              style={{
                aspectRatio: '1',
                background: isActive ? 'linear-gradient(180deg, #7fe7ff, #1d8fe0)' : '#06111c',
                boxShadow: isToday ? '0 0 0 2px #f2f7ff' : 'inset 0 0 0 1px rgba(124, 158, 187, 0.3)',
              }}
            />
          );
        })}
      </div>
      <p className={sc.metricLabel} style={{ margin: 0 }}>Last 14 Days (Today Outlined In White)</p>
    </section>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// LOADING SKELETON
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function DashboardSkeleton() {
  const shimmer = {
    background: 'linear-gradient(90deg, rgba(255,255,255,0.03) 25%, rgba(255,255,255,0.06) 50%, rgba(255,255,255,0.03) 75%)',
    backgroundSize: '200% 100%',
    animation: 'shimmer 1.5s ease-in-out infinite',
    border: '3px solid transparent',
    borderImage: "url('/images/smarterdesign/chrome-stat.webp') 11 / 4px stretch",
  };
  return (
    <>
      <style>{`@keyframes shimmer { 0% { background-position: 200% 0; } 100% { background-position: -200% 0; } }`}</style>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 10, marginBottom: 16 }}>
        {[1,2,3,4,5].map(i => <div key={i} style={{ ...shimmer, height: 90 }} />)}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14, marginBottom: 16 }}>
        <div style={{ ...shimmer, height: 200 }} />
        <div style={{ ...shimmer, height: 200 }} />
      </div>
      <div style={{ ...shimmer, height: 160 }} />
    </>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// COACH'S NOTES — AI COACHING CARD
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function CoachingCard({ session }) {
  const [coaching, setCoaching] = React.useState(null);
  const [loadingCoach, setLoadingCoach] = React.useState(false);
  const [expanded, setExpanded] = React.useState(false);
  const [error, setError] = React.useState(false);

  React.useEffect(() => {
    if (!session) return;
    const cacheKey = `coaching-${session.id || session.game_id || 'latest'}`;
    const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes
    try {
      const raw = sessionStorage.getItem(cacheKey);
      if (raw) {
        const { data, ts } = JSON.parse(raw);
        if (data && ts && (Date.now() - ts < CACHE_TTL_MS)) {
          setCoaching(data);
          return;
        }
      }
    } catch (e) { console.warn('[App] Handled exception:', e); }

    setLoadingCoach(true);
    authedFetch('/api/training/coaching-summary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: session.id,
      }),
    })
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (data?.success && data.coaching) {
          setCoaching(data.coaching);
          try { sessionStorage.setItem(cacheKey, JSON.stringify({ data: data.coaching, ts: Date.now() })); } catch (e) { console.warn('[App] Handled exception:', e); }
        } else { setError(true); }
      })
      .catch(() => setError(true))
      .finally(() => setLoadingCoach(false));
  }, [session]);

  if (error || (!coaching && !loadingCoach)) return null;

  const gradeTone = { A: sc.up, B: sc.ice, C: sc.ice, D: sc.down }[coaching?.overallGrade] || sc.white;

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={`sd-panel ${sc.panel}`}
      aria-label="Coach's Notes"
    >
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded(!expanded)}
        className={`sd-button ${sc.button} ${sc.full}`}
        style={{ justifyContent: 'space-between' }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          Coach's Notes
          {coaching?.overallGrade && (
            <span className={`${sc.tag} ${gradeTone}`}>Grade {coaching.overallGrade}</span>
          )}
        </span>
        <span aria-hidden className={sc.ice} style={{ transform: expanded ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
          ▾
        </span>
      </button>

      <AnimatePresence>
        {expanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            style={{ overflow: 'hidden' }}
          >
            {loadingCoach ? (
              <p className={sc.copy}>Loading Coach's Analysis...</p>
            ) : coaching ? (
              <div style={{ display: 'grid', gap: 10 }}>
                {coaching.headline && <h3 className={sc.subTitle}>{coaching.headline}</h3>}
                {coaching.detailedFeedback && <p className={sc.copy}>{coaching.detailedFeedback}</p>}

                <div className={sc.cardGrid}>
                  {coaching.strengths?.length > 0 && (
                    <div className={`sd-metric ${sc.card}`}>
                      <span className={`${sc.eyebrow} ${sc.up}`}>Strengths</span>
                      {coaching.strengths.map((item, i) => (
                        <span key={i} className={sc.copy}>+ {item}</span>
                      ))}
                    </div>
                  )}
                  {coaching.areasToImprove?.length > 0 && (
                    <div className={`sd-metric ${sc.card}`}>
                      <span className={sc.eyebrow}>Work On</span>
                      {coaching.areasToImprove.map((item, i) => (
                        <span key={i} className={sc.copy}>- {item}</span>
                      ))}
                    </div>
                  )}
                </div>

                {coaching.recommendedDrill && (
                  <p className={sc.note}>
                    <strong className={sc.ice}>Next Drill:</strong> <span className={sc.white}>{coaching.recommendedDrill.name}</span>
                  </p>
                )}

                {coaching.motivationalQuote && (
                  <p className={sc.copy} style={{ fontStyle: 'italic', textAlign: 'center' }}>
                    {coaching.motivationalQuote}
                  </p>
                )}
              </div>
            ) : null}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.section>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// MAIN PAGE
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export const SESSION_DASHBOARD_HELPERS = Object.freeze({
  LineChart,
  StatTile,
  PerformanceTable,
  StreakTracker,
  DashboardSkeleton,
  CoachingCard,
});

export default function SessionDashboard() {
  const router = useRouter();
  useTrainingBus('session-dashboard');

  const [sessions, setSessions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [timeRange, setTimeRange] = useState('all'); // 'week' | 'month' | 'all'
  const { user: opsUser, loading: opsAuthLoading } = useAuthUser();
  const opsOwnerId = opsUser?.id || null;
  const [opsResult, setOpsResult] = useState(null);
  const [opsFunnelLoading, setOpsFunnelLoading] = useState(false);
  const opsSequence = useRef(0);
  const opsFunnel = !opsAuthLoading && opsOwnerId && opsResult?.ownerId === opsOwnerId
    && getAuthUser()?.id === opsOwnerId ? opsResult.data : null;
  const [adminCoverageState, setAdminCoverageState] = useState(null);
  const [adminCoverageLoading, setAdminCoverageLoading] = useState(false);
  const [adminSearchQuery, setAdminSearchQuery] = useState('');
  const [adminSourceKind, setAdminSourceKind] = useState('all');
  const [adminSearchState, setAdminSearchState] = useState(null);
  const [adminSearchLoading, setAdminSearchLoading] = useState(false);
  const [adminReportsState, setAdminReportsState] = useState(null);
  const [adminConfusionState, setAdminConfusionState] = useState(null);
  const [weeklyDigestState, setWeeklyDigestState] = useState(null);
  const [adminHealthCheck, setAdminHealthCheck] = useState(null);
  const [adminHealthError, setAdminHealthError] = useState(null);
  const [adminHealthBusy, setAdminHealthBusy] = useState(false);
  const [handMatchFormat, setHandMatchFormat] = useState('cash');
  const [handMatchStreet, setHandMatchStreet] = useState('flop');
  const [handMatchPotType, setHandMatchPotType] = useState('srp');
  const [handMatchStackBb, setHandMatchStackBb] = useState(100);
  const [studyGoalTier, setStudyGoalTier] = useState('standard');
  const [adminTriageBusyId, setAdminTriageBusyId] = useState(null);
  const [adminExportBusy, setAdminExportBusy] = useState(false);
  const adminSequence = useRef(0);
  const adminCoverage = opsFunnel?.scope === 'global' && adminCoverageState?.ownerId === opsOwnerId
    && getAuthUser()?.id === opsOwnerId ? adminCoverageState.data : null;
  const adminSearch = opsFunnel?.scope === 'global' && adminSearchState?.ownerId === opsOwnerId
    && getAuthUser()?.id === opsOwnerId ? adminSearchState.data : null;
  const adminReports = opsFunnel?.scope === 'global' && adminReportsState?.ownerId === opsOwnerId
    && getAuthUser()?.id === opsOwnerId ? adminReportsState.data : null;
  const adminConfusion = opsFunnel?.scope === 'global' && adminConfusionState?.ownerId === opsOwnerId
    && getAuthUser()?.id === opsOwnerId ? adminConfusionState.data : null;
  const weeklyDigest = !opsAuthLoading && opsOwnerId && weeklyDigestState?.ownerId === opsOwnerId
    && getAuthUser()?.id === opsOwnerId ? weeklyDigestState.data : null;

  const fetchAdminCoverage = useCallback(async () => {
    const sequence = ++adminSequence.current;
    const isCurrent = () => sequence === adminSequence.current && getAuthUser()?.id === opsOwnerId;
    if (opsAuthLoading || !opsOwnerId || opsFunnel?.scope !== 'global' || !isCurrent()) return;
    try {
      setAdminCoverageLoading(true);
      const [covRes, repRes, confRes] = await Promise.all([
        authedFetch('/api/training/admin-inventory?view=coverage'),
        authedFetch('/api/training/admin-inventory?view=reports&status=open&limit=25'),
        authedFetch('/api/training/admin-inventory?view=confusion&limit=15'),
      ]);
      const covJson = await covRes.json().catch(() => null);
      const repJson = await repRes.json().catch(() => null);
      const confJson = await confRes.json().catch(() => null);
      if (isCurrent() && covRes.ok && covJson?.success) {
        setAdminCoverageState({ ownerId: opsOwnerId, data: covJson });
      }
      if (isCurrent() && repRes.ok && repJson?.success) {
        setAdminReportsState({ ownerId: opsOwnerId, data: repJson });
      }
      if (isCurrent() && confRes.ok && confJson?.success) {
        setAdminConfusionState({ ownerId: opsOwnerId, data: confJson });
      }
    } catch {
      /* non-blocking admin inventory */
    } finally {
      if (isCurrent()) setAdminCoverageLoading(false);
    }
  }, [opsAuthLoading, opsOwnerId, opsFunnel?.scope]);

  const handleAdminExport = useCallback(async (format) => {
    if (opsAuthLoading || !opsOwnerId || opsFunnel?.scope !== 'global') return;
    try {
      setAdminExportBusy(true);
      const res = await authedFetch(`/api/training/admin-inventory?view=export&format=${format}`);
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = format === 'csv' ? 'training-coverage-107.csv' : 'training-coverage-107.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      /* non-blocking export */
    } finally {
      setAdminExportBusy(false);
    }
  }, [opsAuthLoading, opsOwnerId, opsFunnel?.scope]);

  const handleAdminReportTriage = useCallback(async (reportId, action) => {
    if (opsAuthLoading || !opsOwnerId || opsFunnel?.scope !== 'global' || !reportId) return;
    try {
      setAdminTriageBusyId(reportId);
      const res = await authedFetch('/api/training/admin-inventory', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reportId, action }),
      });
      if (res.ok) {
        await fetchAdminCoverage();
      }
    } catch {
      /* non-blocking triage */
    } finally {
      setAdminTriageBusyId(null);
    }
  }, [opsAuthLoading, opsOwnerId, opsFunnel?.scope, fetchAdminCoverage]);

  const runAdminInventorySearch = useCallback(async (event) => {
    if (event?.preventDefault) event.preventDefault();
    const sequence = ++adminSequence.current;
    const isCurrent = () => sequence === adminSequence.current && getAuthUser()?.id === opsOwnerId;
    if (opsAuthLoading || !opsOwnerId || opsFunnel?.scope !== 'global' || !isCurrent()) return;
    try {
      setAdminSearchLoading(true);
      const params = new URLSearchParams({ view: 'search', limit: '25' });
      if (adminSearchQuery.trim()) params.set('q', adminSearchQuery.trim());
      if (adminSourceKind !== 'all') params.set('sourceKind', adminSourceKind);
      const res = await authedFetch(`/api/training/admin-inventory?${params.toString()}`);
      const json = await res.json().catch(() => null);
      if (isCurrent() && res.ok && json?.success) {
        setAdminSearchState({ ownerId: opsOwnerId, data: json });
      }
    } catch {
      /* non-blocking admin search */
    } finally {
      if (isCurrent()) setAdminSearchLoading(false);
    }
  }, [opsAuthLoading, opsOwnerId, opsFunnel?.scope, adminSearchQuery, adminSourceKind]);

  useEffect(() => {
    if (opsFunnel?.scope === 'global') {
      fetchAdminCoverage();
    } else {
      setAdminCoverageState(null);
      setAdminSearchState(null);
      setAdminReportsState(null);
      setAdminConfusionState(null);
    }
  }, [opsFunnel?.scope, fetchAdminCoverage]);

  useEffect(() => {
    let active = true;
    if (opsAuthLoading || !opsOwnerId) {
      setWeeklyDigestState(null);
      return () => { active = false; };
    }
    authedFetch('/api/training/smart-practice')
      .then((res) => (res.ok ? res.json().catch(() => null) : null))
      .then((json) => {
        if (active && json?.success && json?.weeklyDigest && getAuthUser()?.id === opsOwnerId) {
          setWeeklyDigestState({ ownerId: opsOwnerId, data: json.weeklyDigest });
        }
      })
      .catch(() => { /* non-blocking weekly digest */ });
    return () => { active = false; };
  }, [opsAuthLoading, opsOwnerId]);

  const handleAdminHealthCheck = useCallback(async () => {
    setAdminHealthBusy(true);
    setAdminHealthError(null);
    try {
      const res = await authedFetch('/api/training/admin-inventory?view=health');
      const data = await res.json().catch(() => null);
      if (res.ok && data?.success) {
        setAdminHealthCheck(data);
      } else {
        setAdminHealthError(data?.error || `Integrity Check Failed (HTTP ${res.status})`);
      }
    } catch (err) {
      setAdminHealthError(err?.message || 'Unable To Reach Admin Integrity Endpoint');
    } finally {
      setAdminHealthBusy(false);
    }
  }, []);

  const handleExportAnkiTsv = useCallback(() => {
    if (!weeklyDigest || typeof document === 'undefined') return;
    const spots = (Array.isArray(weeklyDigest.topLeaks) ? weeklyDigest.topLeaks : []).map((leak) => ({
      gameId: leak.gameId,
      position: leak.position,
      street: leak.street,
      evLossBb: leak.avgEvLossBb,
      correctConcept: `${leak.gameId} (${leak.position} ${leak.street})`,
      explanation: `Recurring leak from 7-day study window (${countLabel(leak.missCount, 'Miss', 'Misses')}).`,
    }));
    const tsv = buildAnkiStudyDeckTsv(spots);
    const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smarter-poker-training-anki-deck.tsv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [weeklyDigest]);

  const handMatchResult = useMemo(
    () => matchClubArenaHandToTrainingGame({
      gameType: handMatchFormat,
      street: handMatchStreet,
      potType: handMatchPotType,
      effectiveStackBb: handMatchStackBb,
    }),
    [handMatchFormat, handMatchStreet, handMatchPotType, handMatchStackBb],
  );

  const handleExportCoachCsv = useCallback(() => {
    if (!weeklyDigest) return;
    try {
      const csv = buildCoachShareReportCsv(weeklyDigest);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'smarter-poker-weekly-study-report.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch {
      /* non-blocking export */
    }
  }, [weeklyDigest]);

  const dailyStudyGoal = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const handsToday = sessions
      .filter((s) => String(s?.created_at || '').startsWith(todayPrefix))
      .reduce((sum, s) => sum + (Number(s?.hands_played) || 0), 0);
    const activeDays = new Set(
      sessions.map((s) => String(s?.created_at || '').slice(0, 10)).filter((d) => d.length === 10),
    ).size;
    return evaluateDailyStudyGoal({
      handsToday,
      goalTier: studyGoalTier,
      currentStreak: activeDays,
      streakFreezeAvailable: activeDays >= 7,
    });
  }, [sessions, studyGoalTier]);

  const leakHeatmap = useMemo(
    () => buildPositionStreetLeakHeatmap(weeklyDigest?.topLeaks || []),
    [weeklyDigest],
  );

  const categorySkillRatings = useMemo(
    () => buildCategorySkillRatings({ sessions: sessions || [] }),
    [sessions],
  );

  const [personalHandNotes, setPersonalHandNotes] = useState([]);
  const [selectedNoteTag, setSelectedNoteTag] = useState('all');
  const [handNoteSearch, setHandNoteSearch] = useState('');
  useEffect(() => {
    const ownerId = opsUser?.id || null;
    if (!ownerId) {
      setPersonalHandNotes([]);
      return;
    }
    const localNotes = readPersonalHandNotes(ownerId);
    setPersonalHandNotes(localNotes);
    if (!getAccessToken()) return;
    let cancelled = false;
    authedFetch('/api/training/tool-records?toolId=personal-hand-notes&limit=100')
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (cancelled || !json?.success || !Array.isArray(json.records)) return;
        const remoteNotes = json.records
          .map((row) => row?.data)
          .filter((item) => item && typeof item === 'object' && typeof item.id === 'string');
        setPersonalHandNotes((prev) => mergePersonalHandNotes(prev, remoteNotes));
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [opsUser?.id]);

  const filteredHandNotes = useMemo(() => {
    const q = handNoteSearch.trim().toLowerCase();
    return personalHandNotes.filter((n) => {
      if (selectedNoteTag !== 'all' && n.tag !== selectedNoteTag) return false;
      if (!q) return true;
      return `${n.gameId || ''} ${n.tag || ''} ${n.note || ''}`.toLowerCase().includes(q);
    });
  }, [personalHandNotes, selectedNoteTag, handNoteSearch]);

  const handleExportPersonalNotesCsv = useCallback(() => {
    if (filteredHandNotes.length === 0 || typeof window === 'undefined') return;
    const csv = buildPersonalHandNotesExportCsv(filteredHandNotes);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarter-poker-hand-notes-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [filteredHandNotes]);

  const handleExportPersonalNotesAnki = useCallback(() => {
    if (filteredHandNotes.length === 0 || typeof window === 'undefined') return;
    const tsv = buildPersonalHandNotesAnkiTsv(filteredHandNotes);
    const blob = new Blob([tsv], { type: 'text/tab-separated-values;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarter-poker-hand-notes-anki-${new Date().toISOString().slice(0, 10)}.tsv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [filteredHandNotes]);

  const handleExportPersonalNotesMarkdown = useCallback(() => {
    if (filteredHandNotes.length === 0 || typeof window === 'undefined') return;
    const md = buildPersonalHandNotesMarkdown(filteredHandNotes);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smarter-poker-hand-notes-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [filteredHandNotes]);

  const handleDeletePersonalNote = useCallback((noteId) => {
    if (!opsUser?.id) return;
    setPersonalHandNotes(deletePersonalHandNote(opsUser.id, noteId));
    authedFetch('/api/training/tool-records', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tool_id: 'personal-hand-notes', record_key: noteId }),
    }).catch(() => {});
  }, [opsUser?.id]);

  const difficultyPromo = useMemo(
    () => evaluateDifficultyPromotionPrompt({
      recentSessions: sessions,
      currentDifficulty: sessions?.[0]?.difficulty || 'simple',
    }),
    [sessions],
  );

  const streakReminder = useMemo(
    () => buildStreakAndLeakNotificationPayload({
      dailyStudyGoal,
      sm2DueTotal: weeklyDigest?.sm2DueTotal ?? 0,
      pushPrefs: { streakAtRisk: true },
    }),
    [dailyStudyGoal, weeklyDigest],
  );

  const handleExportJsonSnapshot = useCallback(() => {
    if (!weeklyDigest || typeof document === 'undefined') return;
    const jsonText = buildWeeklyProgressJsonSnapshot({
      weeklyDigest,
      dailyStudyGoal,
      heatmap: leakHeatmap,
    });
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'smarter-poker-training-progress-snapshot.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, [weeklyDigest, dailyStudyGoal, leakHeatmap]);

  useEffect(() => () => { adminSequence.current += 1; }, [opsOwnerId]);

  const fetchOpsFunnel = useCallback(async () => {
    const sequence = ++opsSequence.current;
    const isCurrent = () => sequence === opsSequence.current && getAuthUser()?.id === opsOwnerId;
    setOpsResult(null);
    setOpsFunnelLoading(false);
    if (opsAuthLoading || !opsOwnerId || !isCurrent()) return;
    try {
      const token = await getAccessToken();
      if (!token || !isCurrent()) return;
      setOpsFunnelLoading(true);
      const res = await authedFetch('/api/training/ops-funnel');
      const json = await res.json().catch(() => null);
      if (isCurrent() && res.ok && json?.success) {
        setOpsResult({ ownerId: opsOwnerId, data: json });
      }
    } catch {
      /* non-blocking ops telemetry */
    } finally {
      if (isCurrent()) setOpsFunnelLoading(false);
    }
  }, [opsAuthLoading, opsOwnerId]);

  useEffect(() => () => { opsSequence.current += 1; }, [opsOwnerId]);

  // Shared fetch function — used by initial load, retry button, and EventBus
  const fetchSessions = useCallback(async ({ silent = false } = {}) => {
    try {
      if (!silent) setFetchError(null);
      const token = await getAccessToken();
      if (!token) {
        setNeedsSignIn(true);
        if (!silent) setLoading(false);
        return;
      }
      setNeedsSignIn(false);

      const res = await authedFetch('/api/training/get-sessions?limit=100');

      if (res.status === 401) {
        setNeedsSignIn(true);
        if (!silent) setLoading(false);
        return;
      }

      if (res.ok) {
        const data = await res.json();
        const allSessions = Array.isArray(data.sessions) ? data.sessions : Array.isArray(data) ? data : [];
        setSessions(allSessions.filter((s) => (s.game_id || s.gameId) !== 'nodelocking_profile'));
        if (!silent) setFetchError(null);
      } else if (!silent) {
        setFetchError(`Unable to load session data (${res.status}). Please try again.`);
      }
    } catch (e) {
      console.warn('[Dashboard] Fetch failed:', e.message);
      if (!silent) {
        setFetchError('Unable to load session data. Please check your connection.');
      }
    }
    if (!silent) setLoading(false);
  }, []);

  // Initial fetch on mount
  useEffect(() => {
    fetchSessions();
    fetchOpsFunnel();
  }, [fetchSessions, fetchOpsFunnel]);

  // Listen for new sessions via EventBus — silent refetch (no loading/error UI)
  useEffect(() => {
    const handler = () => fetchSessions({ silent: true });

    if (eventBus?.on) {
      eventBus.on(EventType?.SESSION_END || 'session:end', handler);
      eventBus.on('training:session-complete', handler);
      return () => {
        eventBus.off?.(EventType?.SESSION_END || 'session:end', handler);
        eventBus.off?.('training:session-complete', handler);
      };
    }
  }, [fetchSessions]);

  // Filter by time range
  const filteredSessions = useMemo(() => {
    if (timeRange === 'all') return sessions;

    const now = new Date();
    const cutoff = new Date();
    if (timeRange === 'week') cutoff.setDate(now.getDate() - 7);
    else if (timeRange === 'month') cutoff.setDate(now.getDate() - 30);

    return sessions.filter((s) => {
      const d = new Date(s.created_at || s.timestamp);
      return d >= cutoff;
    });
  }, [sessions, timeRange]);

  // Latest session for coaching card — memoized to prevent re-renders
  const latestSession = useMemo(() => {
    if (filteredSessions.length === 0) return null;
    return [...filteredSessions].sort((a, b) =>
      new Date(b.created_at || b.timestamp) - new Date(a.created_at || a.timestamp)
    )[0];
  }, [filteredSessions]);

  // Chart data
  const accuracyChartData = useMemo(() => {
    const sorted = [...filteredSessions]
      .sort((a, b) => new Date(a.created_at || a.timestamp) - new Date(b.created_at || b.timestamp))
      .slice(-30);

    return sorted.map((s) => ({
      value: sessionAccuracyPercent(s),
      label: new Date(s.created_at || s.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    }));
  }, [filteredSessions]);

  const evLossChartData = useMemo(() => {
    const sorted = [...filteredSessions]
      .sort((a, b) => new Date(a.created_at || a.timestamp) - new Date(b.created_at || b.timestamp))
      .slice(-30);

    return sorted.map((s) => ({
      value: measuredSessionEvLoss(s),
      label: new Date(s.created_at || s.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    }));
  }, [filteredSessions]);

  // Aggregate stats
  const stats = useMemo(() => {
    if (filteredSessions.length === 0) return null;
    const totalHands = filteredSessions.reduce((s, ses) => s + (Number(ses.hands_played || ses.handsPlayed) || 0), 0);
    const measuredAccuracies = filteredSessions
      .map(sessionAccuracyPercent)
      .filter((value) => value !== null);
    const avgAccuracy = measuredAccuracies.length > 0
      ? Math.round(measuredAccuracies.reduce((sum, value) => sum + value, 0) / measuredAccuracies.length)
      : null;
    const measuredEvSessions = filteredSessions
      .map(measuredSessionEvLoss)
      .filter((value) => value !== null);
    const totalEV = measuredEvSessions.length > 0
      ? measuredEvSessions.reduce((sum, value) => sum + value, 0)
      : null;
    const measuredEVDecisions = filteredSessions.reduce(
      (sum, session) => sum + (measuredSessionEvLoss(session) === null ? 0 : (Number(session.measured_ev_decisions) || 0)),
      0,
    );
    const wins = measuredAccuracies.filter((accuracy) => accuracy >= 60).length;

    return { totalHands, avgAccuracy, totalEV, measuredEVDecisions, sessions: filteredSessions.length, accuracySessions: measuredAccuracies.length, wins };
  }, [filteredSessions]);

  return (
    <>
      <Head>
        <title>Session Dashboard | Smarter.Poker Training</title>
        <meta name="description" content="Track sealed poker Training results, verified accuracy, measured solver EV, streaks, and per-game performance." />
              <meta name="robots" content="noindex, nofollow" />
      </Head>

      <div
        className="sp-training-session-dashboard"
        style={{
          minHeight: '100dvh', width: '100%', maxWidth: '100vw', overflowX: 'clip', boxSizing: 'border-box',
          background: '#040d18',
          color: '#f2f7ff',
        }}
      >
        <TrainingPageHead slug="training-session-dashboard" note="Track Your Training Progress, Identify Trends, And Maintain Your Streak." />

        <div className={sc.page}>
          {/* Time Range Selector + 3-Minute Post-Session Cooldown Ritual CTA */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className={sc.chips} role="group" aria-label="Time Range">
              {[
                { key: 'week', label: 'Last 7 Days' },
                { key: 'month', label: 'Last 30 Days' },
                { key: 'all', label: 'All Time' },
              ].map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={`sd-button ${sc.button}`}
                  onClick={() => setTimeRange(t.key)}
                  aria-label={`Filter by ${t.label}`}
                  aria-pressed={timeRange === t.key}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Link
              href="/hub/training/arena/cash-002?level=1&ritual=cooldown&hands=5"
              className="sd-button sd-primary"
              data-post-session-cooldown-cta="true"
              style={{ textDecoration: 'none' }}
            >
              3-Minute Post-Session Cooldown Ritual →
            </Link>
          </div>

          {/* Error State */}
          <ErrorBanner message={fetchError} onRetry={() => { setLoading(true); fetchSessions(); }} />

          {loading ? (
            <div role="status" aria-label="Loading Sessions">
              <DashboardSkeleton />
            </div>
          ) : (
            <>
              {/* Coach's Notes — AI Coaching Card */}
              {latestSession && <CoachingCard session={latestSession} />}

              {/* Progress Report — per-game accuracy breakdown */}
              {filteredSessions.length >= 3 && (() => {
                const gameMap = {};
                filteredSessions.forEach(s => {
                  const gId = s.game_id || s.gameId || 'unknown';
                  const label = gId.replace(/-/g, ' ').replace(/\b\w/g, l => l.toUpperCase());
                  if (!gameMap[label]) gameMap[label] = { hands: 0, correct: 0 };
                  const q = Number(s.total_questions || s.hands_played || 0);
                  const c = Number(s.correct_count || s.correct_answers || 0);
                  if (q > 0) { gameMap[label].hands += q; gameMap[label].correct += c; }
                });
                const entries = Object.entries(gameMap || {})
                  .filter(([, v]) => v.hands >= 3)
                  .map(([name, v]) => ({ name, acc: Math.round((v.correct / v.hands) * 100), hands: v.hands }))
                  .sort((a, b) => b.acc - a.acc);
                if (entries.length < 2) return null;
                return (
                  <motion.section
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className={`sd-panel ${sc.panel}`}
                    aria-labelledby="progress-report-title"
                  >
                    <h2 id="progress-report-title" className={sc.sectionTitle}>Progress Report</h2>
                    <ul className={sc.list}>
                      {(() => {
                        const displayEntries = entries.slice(0, 5);
                        return displayEntries.map((e, i) => (
                        <li key={e.name} className={sc.row}>
                          <span className={sc.rowLabel}>
                            {i === 0 && <span className={sc.up} style={{ marginRight: 6 }}>Strongest ·</span>}
                            {i === displayEntries.length - 1 && displayEntries.length > 1 && <span className={sc.down} style={{ marginRight: 6 }}>Weakest ·</span>}
                            {e.name}
                          </span>
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                            <span className={sc.rowValue}>{countLabel(e.hands, 'Hand')}</span>
                            <strong className={e.acc >= 80 ? sc.up : e.acc >= 60 ? sc.ice : sc.down}>
                              {e.acc}%
                            </strong>
                          </span>
                        </li>
                      ));
                      })()}
                    </ul>
                  </motion.section>
                );
              })()}

              {/* Stat Tiles */}
              {stats && (
                <section className={sc.metrics} aria-label="Session Summary">
                  <StatTile label="Sessions" value={stats.sessions} />
                  <StatTile label="Hands Played" value={stats.totalHands} />
                  <StatTile label="Avg Accuracy" value={stats.avgAccuracy === null ? '-' : `${stats.avgAccuracy}%`} tone={stats.avgAccuracy !== null && stats.avgAccuracy >= 70 ? 'up' : 'ice'} />
                  <StatTile label="Measured EV Loss" value={stats.totalEV === null ? '-' : stats.totalEV.toFixed(3)} tone={stats.totalEV === null ? undefined : 'down'} subtitle={stats.totalEV === null ? 'No Solver-Measured Decisions' : `${stats.measuredEVDecisions} Measured Decisions`} />
                  <StatTile label="Pass Rate" value={stats.accuracySessions > 0 ? `${Math.round((stats.wins / stats.accuracySessions) * 100)}%` : '-'} tone="ice" subtitle={`${stats.wins}/${stats.accuracySessions} Scored Sessions`} />
                  {streakReminder.shouldNotify && (
                    <div
                      data-training-streak-alert="true"
                      style={{
                        marginBottom: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(134, 218, 255, 0.35)',
                        background: 'rgba(12, 34, 58, 0.65)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 13,
                      }}
                    >
                      <span><strong>{streakReminder.title}:</strong> {streakReminder.body}</span>
                      <Link href={streakReminder.deepLinkHref} className="sd-button">
                        Start Due Drill
                      </Link>
                    </div>
                  )}
                  {difficultyPromo.shouldPrompt && (
                    <div
                      data-training-difficulty-promo="true"
                      style={{
                        marginBottom: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(75, 232, 154, 0.45)',
                        background: 'rgba(16, 185, 129, 0.14)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 13,
                      }}
                    >
                      <span><strong>{difficultyPromo.headline}</strong> {difficultyPromo.detail}</span>
                      <Link
                        href={`/hub/training/arena/cash-002?difficulty=${encodeURIComponent(difficultyPromo.nextDifficulty)}`}
                        className="sd-button sd-primary"
                      >
                        Try {difficultyPromo.nextDifficulty === 'exact' ? 'Exact' : 'Grouped'} Mode
                      </Link>
                    </div>
                  )}
                  <div data-training-pos-street-heatmap="true" style={{ marginBottom: 12 }}>
                    <h3 className={sc.sectionTitle} style={{ fontSize: 15, marginBottom: 6 }}>
                      Position × Street Leak Heatmap (7-Day Window)
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '56px repeat(4, minmax(0, 1fr))', gap: 4, fontSize: 12 }}>
                      <div />
                      {leakHeatmap.streets.map((stName) => (
                        <div key={stName} style={{ textAlign: 'center', fontWeight: 700, color: '#86daff', textTransform: 'uppercase' }}>
                          {stName}
                        </div>
                      ))}
                      {leakHeatmap.positions.map((posName) => (
                        <React.Fragment key={posName}>
                          <div style={{ fontWeight: 800, color: '#dbeaf7', display: 'flex', alignItems: 'center' }}>{posName}</div>
                          {leakHeatmap.streets.map((stName) => {
                            const cell = leakHeatmap.cells.find((c) => c.position === posName && c.street === stName);
                            const bg = cell?.severity === 'hot'
                              ? 'rgba(239, 68, 68, 0.28)'
                              : cell?.severity === 'warm'
                                ? 'rgba(56, 189, 248, 0.2)'
                                : 'rgba(255, 255, 255, 0.04)';
                            return (
                              <Link
                                key={`${posName}-${stName}`}
                                href={cell?.drillHref || '/hub/training/arena/cash-002'}
                                style={{
                                  padding: '6px 4px',
                                  borderRadius: 6,
                                  textAlign: 'center',
                                  textDecoration: 'none',
                                  background: bg,
                                  border: '1px solid rgba(134, 218, 255, 0.16)',
                                  color: cell?.severity === 'hot' ? '#fecaca' : '#dbeaf7',
                                  fontWeight: 700,
                                }}
                              >
                                {cell?.missCount ? countLabel(cell.missCount, 'Miss', 'Misses') : 'Clear'}
                              </Link>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(124, 158, 187, 0.2)' }} data-training-club-arena-matcher="true">
                    <h3 className={sc.sectionTitle} style={{ fontSize: 15, marginBottom: 6 }}>
                      Match A Completed Club Arena Hand To A Reviewed Drill
                    </h3>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                      <select aria-label="Hand Format" value={handMatchFormat} onChange={(e) => setHandMatchFormat(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="cash">Cash Game</option>
                        <option value="mtt">MTT Tournament</option>
                        <option value="spins">Spins / 3-Max</option>
                      </select>
                      <select aria-label="Hand Street" value={handMatchStreet} onChange={(e) => setHandMatchStreet(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="preflop">Preflop</option>
                        <option value="flop">Flop</option>
                        <option value="turn">Turn</option>
                        <option value="river">River</option>
                      </select>
                      <select aria-label="Pot Type" value={handMatchPotType} onChange={(e) => setHandMatchPotType(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="srp">Single-Raised Pot</option>
                        <option value="3bp">3-Bet Pot</option>
                        <option value="4bp">4-Bet Pot</option>
                      </select>
                      <select aria-label="Effective Stack" value={handMatchStackBb} onChange={(e) => setHandMatchStackBb(Number(e.target.value))} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value={20}>20 BB Short</option>
                        <option value={40}>40 BB Mid</option>
                        <option value={100}>100 BB Deep</option>
                      </select>
                      <Link href={handMatchResult.arenaHref} className="sd-button sd-primary">
                        Launch {handMatchResult.gameTitle}
                      </Link>
                    </div>
                    <p className={sc.copy} style={{ margin: 0, fontSize: 12 }}>
                      {handMatchResult.caveat}
                    </p>
                  </div>
                </section>
              )}

              {needsSignIn ? (
                <TrainingSignInPrompt
                  returnPath={router.asPath || '/hub/training/session-dashboard'}
                  message="Sign In To View Your Sealed Training Sessions, Accuracy Trends, And EV-Loss History."
                />
              ) : filteredSessions.length === 0 ? (
                <TrainerEmptyState
                  variant="no-data"
                  title="No Sessions Yet"
                  message="Start Training To See Your Progress Here."
                />
              ) : (
              <>
              {/* Charts */}
              <div className={sc.cardGrid} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14 }}>
                <section className={`sd-panel ${sc.panel}`} aria-label="Accuracy Trend">
                  <LineChart data={accuracyChartData} width={400} height={180} color="#22c55e" label="Accuracy Trend" />
                </section>
                <section className={`sd-panel ${sc.panel}`} aria-label="Measured EV Loss Per Session">
                  <LineChart data={evLossChartData} width={400} height={180} color="#ef4444" label="Measured EV Loss Per Session" />
                </section>
              </div>

              {/* Streak + Performance */}
              <div className={sc.cardGrid} style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 14 }}>
                <StreakTracker sessions={filteredSessions} />
                <PerformanceTable sessions={filteredSessions} />
              </div>

              {/* Recent Sessions */}
              <section className={`sd-panel ${sc.panel}`} aria-labelledby="recent-sessions-title">
                <h2 id="recent-sessions-title" className={sc.sectionTitle}>Recent Sessions ({filteredSessions.length})</h2>
                <div style={{ maxHeight: 340, overflowY: 'auto' }}>
                    <ul className={sc.list}>
                      {[...filteredSessions]
                        .sort((a, b) => new Date(b.created_at || b.timestamp) - new Date(a.created_at || a.timestamp))
                        .slice(0, 20)
                        .map((s, i) => {
                          const acc = sessionAccuracyPercent(s);
                          const game = (s.game_name || s.gameName || s.game_id || s.gameId || 'Training').replace(/_/g, ' ');
                          const d = new Date(s.created_at || s.timestamp);
                          const dateStr = !isNaN(d.getTime()) ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';

                          return (
                            <li key={i} className={sc.row}>
                              <span className={sc.rowLabel} style={{ textTransform: 'capitalize' }}>{game}</span>
                              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                                <strong className={acc === null ? sc.rowValue : acc >= 70 ? sc.up : acc >= 50 ? sc.ice : sc.down}>
                                  {acc === null ? '-' : `${Math.round(acc)}%`}
                                </strong>
                                <span className={sc.rowValue}>{dateStr}</span>
                              </span>
                            </li>
                          );
                        })}
                    </ul>
                </div>
              </section>
              </>
              )}
              {/* Training Ops Funnel & Latency Telemetry */}
              {weeklyDigest && (
                <section
                  className={`sd-panel ${sc.panel}`}
                  data-training-weekly-digest="true"
                  aria-labelledby="training-weekly-digest-title"
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
                    <div>
                      <h2 id="training-weekly-digest-title" className={sc.sectionTitle} style={{ marginBottom: 4 }}>
                        Weekly Leak &amp; Calibration Digest
                      </h2>
                      <p className={sc.copy} style={{ margin: 0 }}>
                        {dailyStudyGoal.tierLabel}: {dailyStudyGoal.handsToday} / {countLabel(dailyStudyGoal.targetHands, 'Hand')} Today ({dailyStudyGoal.progressPct}%)
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {['light', 'standard', 'grinder'].map((tier) => (
                        <button
                          key={tier}
                          type="button"
                          className="sd-button"
                          aria-pressed={studyGoalTier === tier}
                          onClick={() => setStudyGoalTier(tier)}
                        >
                          {tier === 'light' ? 'Light 10' : tier === 'standard' ? 'Standard 25' : 'Grinder 50'}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="sd-button"
                        onClick={handleExportCoachCsv}
                      >
                        Export Coach CSV
                      </button>
                      <button
                        type="button"
                        className="sd-button"
                        data-training-export-anki="true"
                        disabled={!Array.isArray(weeklyDigest?.topLeaks) || weeklyDigest.topLeaks.length === 0}
                        title={
                          Array.isArray(weeklyDigest?.topLeaks) && weeklyDigest.topLeaks.length > 0
                            ? 'Export Your Top Missed Spots As An Anki TSV Study Deck'
                            : 'Complete Training Hands With Missed Spots To Export An Anki Deck'
                        }
                        onClick={handleExportAnkiTsv}
                      >
                        Export Anki TSV
                      </button>
                      <button
                        type="button"
                        className="sd-button"
                        data-training-export-json="true"
                        onClick={handleExportJsonSnapshot}
                      >
                        Export JSON Backup
                      </button>
                      <a
                        href={buildSpoilerFreeSpotCardUrl({
                          gameId: weeklyDigest?.topLeaks?.[0]?.gameId || 'cash-002',
                          street: weeklyDigest?.topLeaks?.[0]?.street || 'flop',
                          heroPosition: weeklyDigest?.topLeaks?.[0]?.position || 'BTN',
                        })}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="sd-button"
                        data-training-spoiler-free-card="true"
                      >
                        Share Study Card
                      </a>
                    </div>
                  </div>
                  <div className={sc.metrics} style={{ marginBottom: 10 }}>
                    <div className={`sd-metric ${sc.metric}`}>
                      <span className={sc.metricLabel}>7-Day Decisions</span>
                      <strong className={sc.metricValue}>{weeklyDigest.decisionsInWindow}</strong>
                    </div>
                    <div className={`sd-metric ${sc.metric}`}>
                      <span className={sc.metricLabel}>7-Day Accuracy</span>
                      <strong className={sc.metricValue}>{weeklyDigest.accuracyPct !== null ? `${weeklyDigest.accuracyPct}%` : 'N/A'}</strong>
                    </div>
                    <div className={`sd-metric ${sc.metric}`}>
                      <span className={sc.metricLabel}>SM-2 Reviews Due</span>
                      <strong className={sc.metricValue}>{weeklyDigest.sm2DueTotal}</strong>
                    </div>
                    <div className={`sd-metric ${sc.metric}`}>
                      <span className={sc.metricLabel}>Brier Calibration</span>
                      <strong className={sc.metricValue}>
                        {weeklyDigest.calibration?.avgBrierScore !== null && weeklyDigest.calibration?.avgBrierScore !== undefined
                          ? weeklyDigest.calibration.avgBrierScore
                          : 'N/A'}
                      </strong>
                    </div>
                  </div>
                  {/* Wave Y: Category Skill-Rating Index (Cash / MTT / Spins / Mental) */}
                  <div
                    data-training-category-ratings="true"
                    style={{
                      marginTop: 12,
                      marginBottom: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid rgba(56, 189, 248, 0.28)',
                      background: 'rgba(15, 23, 42, 0.72)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13, color: '#38bdf8' }}>
                        Category Skill Index (Overall {categorySkillRatings.overallIndex})
                      </strong>
                      <span style={{ fontSize: 12, color: '#94a3b8' }}>
                        Derived From Verified Scored Sessions
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 8 }}>
                      {categorySkillRatings.categories.map((cat) => (
                        <div
                          key={cat.id}
                          style={{
                            padding: '8px 10px',
                            borderRadius: 6,
                            background: 'rgba(2, 6, 23, 0.55)',
                            border: '1px solid rgba(148, 163, 184, 0.22)',
                            display: 'grid',
                            gap: 2,
                          }}
                        >
                          <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>{cat.label}</span>
                          <strong style={{ fontSize: 16, color: '#f8fafc' }}>{cat.trainingIndex}</strong>
                          <span style={{ fontSize: 12, color: cat.trend === 'Improving' ? '#6ee7b7' : (cat.trend === 'Needs Focus' ? '#f87171' : '#38bdf8') }}>
                            {cat.accuracyPct !== null ? `${cat.accuracyPct}% · ${cat.trend}` : cat.trend}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  {/* Wave AA: Personal Hand Notes Vault (Account-Isolated) */}
                  <div
                    data-training-hand-notes-vault="true"
                    style={{
                      marginTop: 10,
                      marginBottom: 10,
                      padding: '10px 12px',
                      borderRadius: 8,
                      border: '1px solid rgba(56, 189, 248, 0.24)',
                      background: 'rgba(15, 23, 42, 0.72)',
                      display: 'grid',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                      <strong style={{ fontSize: 13, color: '#38bdf8' }}>
                        Personal Hand Notes ({countLabel(filteredHandNotes.length, 'Note', 'Notes')})
                      </strong>
                      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          type="search"
                          aria-label="Search Personal Hand Notes"
                          value={handNoteSearch}
                          onChange={(e) => setHandNoteSearch(e.target.value)}
                          placeholder="Search Notes..."
                          style={{
                            minHeight: 30,
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: '1px solid rgba(148, 163, 184, 0.3)',
                            background: '#091322',
                            color: '#f8fafc',
                            fontSize: 12,
                            width: 140,
                          }}
                        />
                        <button
                          type="button"
                          data-training-hand-notes-export="true"
                          disabled={filteredHandNotes.length === 0}
                          onClick={handleExportPersonalNotesCsv}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            background: 'rgba(12, 39, 68, 0.7)',
                            color: '#f8fafc',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: filteredHandNotes.length === 0 ? 'not-allowed' : 'pointer',
                            opacity: filteredHandNotes.length === 0 ? 0.5 : 1,
                          }}
                        >
                          Export Notes
                        </button>
                        <button
                          type="button"
                          data-training-hand-notes-export-anki="true"
                          disabled={filteredHandNotes.length === 0}
                          onClick={handleExportPersonalNotesAnki}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            background: 'rgba(12, 39, 68, 0.7)',
                            color: '#f8fafc',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: filteredHandNotes.length === 0 ? 'not-allowed' : 'pointer',
                            opacity: filteredHandNotes.length === 0 ? 0.5 : 1,
                          }}
                        >
                          Export Anki
                        </button>
                        <button
                          type="button"
                          data-training-hand-notes-export-md="true"
                          disabled={filteredHandNotes.length === 0}
                          onClick={handleExportPersonalNotesMarkdown}
                          style={{
                            padding: '4px 10px',
                            borderRadius: 6,
                            border: '1px solid rgba(56, 189, 248, 0.4)',
                            background: 'rgba(12, 39, 68, 0.7)',
                            color: '#f8fafc',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: filteredHandNotes.length === 0 ? 'not-allowed' : 'pointer',
                            opacity: filteredHandNotes.length === 0 ? 0.5 : 1,
                          }}
                        >
                          Export MD
                        </button>
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {['all', ...HAND_NOTE_TAGS].map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => setSelectedNoteTag(tag)}
                          style={{
                            padding: '3px 8px',
                            borderRadius: 6,
                            border: selectedNoteTag === tag ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.25)',
                            background: selectedNoteTag === tag ? 'rgba(56, 189, 248, 0.18)' : 'rgba(2, 6, 23, 0.5)',
                            color: selectedNoteTag === tag ? '#f8fafc' : '#94a3b8',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          {tag === 'all' ? 'All Tags' : tag}
                        </button>
                      ))}
                    </div>
                    <span
                      data-training-dashboard-announcer="true"
                      role="status"
                      aria-live="polite"
                      style={{
                        position: 'absolute',
                        width: 1,
                        height: 1,
                        padding: 0,
                        margin: -1,
                        overflow: 'hidden',
                        clip: 'rect(0, 0, 0, 0)',
                        whiteSpace: 'nowrap',
                        border: 0,
                      }}
                    >
                      {`Showing ${countLabel(filteredHandNotes.length, 'Personal Hand Note', 'Personal Hand Notes')}`}
                    </span>
                    {filteredHandNotes.length === 0 ? (
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                        <span style={{ fontSize: 12, color: '#94a3b8' }}>
                          {handNoteSearch.trim() || selectedNoteTag !== 'all'
                            ? 'No Personal Hand Notes Match The Current Search Or Tag Filter.'
                            : 'Save Tagged Study Notes After Any Arena Hand To Build Your Personal Review Vault.'}
                        </span>
                        {(handNoteSearch.trim() || selectedNoteTag !== 'all') && (
                          <button
                            type="button"
                            data-training-hand-notes-reset="true"
                            className="sd-button"
                            onClick={() => {
                              setHandNoteSearch('');
                              setSelectedNoteTag('all');
                            }}
                          >
                            Reset Filters
                          </button>
                        )}
                      </div>
                    ) : (
                      <ul className={sc.list}>
                        {filteredHandNotes.slice(0, 8).map((item) => (
                          <li key={item.id} className={sc.row}>
                            <span className={sc.rowLabel}>
                              <strong style={{ color: '#38bdf8' }}>{item.tag}</strong> · {item.gameId} · {item.note}
                            </span>
                            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                              <Link href={`/hub/training/arena/${encodeURIComponent(item.gameId)}`} className="sd-button">
                                Drill Spot
                              </Link>
                              <button
                                type="button"
                                className="sd-button"
                                onClick={() => handleDeletePersonalNote(item.id)}
                              >
                                Remove
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  {Array.isArray(weeklyDigest.topLeaks) && weeklyDigest.topLeaks.length > 0 && (
                    <ul className={sc.list}>
                      {weeklyDigest.topLeaks.map((leak) => (
                        <li key={`${leak.gameId}-${leak.position}-${leak.street}`} className={sc.row}>
                          <span className={sc.rowLabel}>
                            {leak.gameId} · {leak.position} · {leak.street} ({countLabel(leak.missCount, 'Miss', 'Misses')})
                          </span>
                          <Link href={leak.drillHref} className="sd-button">
                            Drill Spot
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                  {streakReminder.shouldNotify && (
                    <div
                      data-training-streak-alert="true"
                      style={{
                        marginBottom: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(134, 218, 255, 0.35)',
                        background: 'rgba(12, 34, 58, 0.65)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 13,
                      }}
                    >
                      <span><strong>{streakReminder.title}:</strong> {streakReminder.body}</span>
                      <Link href={streakReminder.deepLinkHref} className="sd-button">
                        Start Due Drill
                      </Link>
                    </div>
                  )}
                  {difficultyPromo.shouldPrompt && (
                    <div
                      data-training-difficulty-promo="true"
                      style={{
                        marginBottom: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(75, 232, 154, 0.45)',
                        background: 'rgba(16, 185, 129, 0.14)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 13,
                      }}
                    >
                      <span><strong>{difficultyPromo.headline}</strong> {difficultyPromo.detail}</span>
                      <Link
                        href={`/hub/training/arena/cash-002?difficulty=${encodeURIComponent(difficultyPromo.nextDifficulty)}`}
                        className="sd-button sd-primary"
                      >
                        Try {difficultyPromo.nextDifficulty === 'exact' ? 'Exact' : 'Grouped'} Mode
                      </Link>
                    </div>
                  )}
                  <div data-training-pos-street-heatmap="true" style={{ marginBottom: 12 }}>
                    <h3 className={sc.sectionTitle} style={{ fontSize: 15, marginBottom: 6 }}>
                      Position × Street Leak Heatmap (7-Day Window)
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '56px repeat(4, minmax(0, 1fr))', gap: 4, fontSize: 12 }}>
                      <div />
                      {leakHeatmap.streets.map((stName) => (
                        <div key={stName} style={{ textAlign: 'center', fontWeight: 700, color: '#86daff', textTransform: 'uppercase' }}>
                          {stName}
                        </div>
                      ))}
                      {leakHeatmap.positions.map((posName) => (
                        <React.Fragment key={posName}>
                          <div style={{ fontWeight: 800, color: '#dbeaf7', display: 'flex', alignItems: 'center' }}>{posName}</div>
                          {leakHeatmap.streets.map((stName) => {
                            const cell = leakHeatmap.cells.find((c) => c.position === posName && c.street === stName);
                            const bg = cell?.severity === 'hot'
                              ? 'rgba(239, 68, 68, 0.28)'
                              : cell?.severity === 'warm'
                                ? 'rgba(56, 189, 248, 0.2)'
                                : 'rgba(255, 255, 255, 0.04)';
                            return (
                              <Link
                                key={`${posName}-${stName}`}
                                href={cell?.drillHref || '/hub/training/arena/cash-002'}
                                style={{
                                  padding: '6px 4px',
                                  borderRadius: 6,
                                  textAlign: 'center',
                                  textDecoration: 'none',
                                  background: bg,
                                  border: '1px solid rgba(134, 218, 255, 0.16)',
                                  color: cell?.severity === 'hot' ? '#fecaca' : '#dbeaf7',
                                  fontWeight: 700,
                                }}
                              >
                                {cell?.missCount ? countLabel(cell.missCount, 'Miss', 'Misses') : 'Clear'}
                              </Link>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(124, 158, 187, 0.2)' }} data-training-club-arena-matcher="true">
                    <h3 className={sc.sectionTitle} style={{ fontSize: 15, marginBottom: 6 }}>
                      Match A Completed Club Arena Hand To A Reviewed Drill
                    </h3>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                      <select aria-label="Hand Format" value={handMatchFormat} onChange={(e) => setHandMatchFormat(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="cash">Cash Game</option>
                        <option value="mtt">MTT Tournament</option>
                        <option value="spins">Spins / 3-Max</option>
                      </select>
                      <select aria-label="Hand Street" value={handMatchStreet} onChange={(e) => setHandMatchStreet(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="preflop">Preflop</option>
                        <option value="flop">Flop</option>
                        <option value="turn">Turn</option>
                        <option value="river">River</option>
                      </select>
                      <select aria-label="Pot Type" value={handMatchPotType} onChange={(e) => setHandMatchPotType(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="srp">Single-Raised Pot</option>
                        <option value="3bp">3-Bet Pot</option>
                        <option value="4bp">4-Bet Pot</option>
                      </select>
                      <select aria-label="Effective Stack" value={handMatchStackBb} onChange={(e) => setHandMatchStackBb(Number(e.target.value))} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value={20}>20 BB Short</option>
                        <option value={40}>40 BB Mid</option>
                        <option value={100}>100 BB Deep</option>
                      </select>
                      <Link href={handMatchResult.arenaHref} className="sd-button sd-primary">
                        Launch {handMatchResult.gameTitle}
                      </Link>
                    </div>
                    <p className={sc.copy} style={{ margin: 0, fontSize: 12 }}>
                      {handMatchResult.caveat}
                    </p>
                  </div>
                </section>
              )}

              <section
                className={`sd-panel ${sc.panel}`}
                data-training-ops-funnel="true"
                aria-labelledby="training-ops-funnel-title"
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <div>
                    <h2 id="training-ops-funnel-title" className={sc.sectionTitle} style={{ marginBottom: 4 }}>
                      Training Ops Funnel &amp; Latency Telemetry
                    </h2>
                    <p className={sc.copy} style={{ margin: 0 }}>
                      Server-Verified Session Completion Funnel, P50/P95 Load Latency, And Top-Reported Training Spots.
                    </p>
                  </div>
                  {!needsSignIn && (
                    <button type="button" className="sd-button" onClick={fetchOpsFunnel}>
                      Refresh Telemetry
                    </button>
                  )}
                </div>
                {needsSignIn ? (
                  <p className={sc.copy} style={{ marginTop: 8 }}>
                    Sign In To Inspect Verified Ops Funnel Telemetry And P50/P95 Load Latencies.
                  </p>
                ) : opsFunnelLoading && !opsFunnel ? (
                  <p className={sc.copy} style={{ marginTop: 8 }}>Loading Training Ops Telemetry...</p>
                ) : opsFunnel ? (() => {
                  const lat = opsFunnel.latency || opsFunnel.latencyMs || {};
                  const p50 = lat.p50Ms ?? lat.p50 ?? opsFunnel.p50Ms ?? null;
                  const p95 = lat.p95Ms ?? lat.p95 ?? opsFunnel.p95Ms ?? null;
                  const topGames = Array.isArray(opsFunnel.topGames) ? opsFunnel.topGames : [];
                  const funnel = opsFunnel.funnel || opsFunnel.completionFunnel || {};
                  const started = Number(
                    funnel.started
                    ?? funnel.attemptsStarted
                    ?? topGames.reduce((sum, g) => sum + (Number(g.launches) || 0), 0),
                  );
                  const completed = Number(
                    funnel.completed
                    ?? funnel.attemptsCompleted
                    ?? topGames.reduce((sum, g) => sum + (Number(g.completions) || 0), 0),
                  );
                  const failureCount = Number(opsFunnel.launchFailures?.total ?? 0);
                  const completionRatePct = funnel.completionRatePct ?? (started > 0 ? Math.min(100, Math.round((completed / started) * 100)) : null);
                  const reportedSpots = Array.isArray(opsFunnel.topReportedSpots)
                    ? opsFunnel.topReportedSpots
                    : Array.isArray(opsFunnel.reportedSpots)
                      ? opsFunnel.reportedSpots
                      : [];
                  return (
                    <div style={{ display: 'grid', gap: 10, marginTop: 10 }}>
                      <div className={sc.metrics}>
                        <StatTile label="P50 Load Latency" value={p50 !== null ? `${Math.round(Number(p50))}ms` : '-'} tone="ice" />
                        <StatTile label="P95 Load Latency" value={p95 !== null ? `${Math.round(Number(p95))}ms` : '-'} tone={p95 !== null && Number(p95) > 1200 ? 'down' : 'up'} />
                        <StatTile label="Arena Launches" value={started} />
                        <StatTile label="Stage Completions" value={completed} tone="up" subtitle={failureCount > 0 ? `${failureCount} Launch Failures` : undefined} />
                        <StatTile label="Completion Funnel" value={completionRatePct !== null ? `${completionRatePct}%` : '-'} tone="ice" />
                      </div>
                      {opsFunnel.reportCoverage?.available === false ? (
                        <p className={sc.copy} role="status">Question Reports Are Temporarily Unavailable. Refresh Telemetry To Retry.</p>
                      ) : opsFunnel.reportCoverage?.available === true && reportedSpots.length === 0 ? (
                        <p className={sc.copy}>No Question Reports In The Recent Sample.</p>
                      ) : reportedSpots.length > 0 && (
                        <div style={{ display: 'grid', gap: 6 }}>
                          <strong style={{ fontSize: 13, color: '#E4E6EB' }}>Top Reported Spots</strong>
                          {opsFunnel.reportCoverage?.available === true && (
                            <p className={sc.copy} style={{ margin: 0 }}>
                              {opsFunnel.reportCoverage.scope === 'global' ? 'Global Question Reports' : 'Your Question Reports'} · Latest {opsFunnel.reportCoverage.sampleCount} Of Up To {opsFunnel.reportCoverage.limit} Reports
                            </p>
                          )}
                          <ul className={sc.list}>
                            {reportedSpots.slice(0, 5).map((spot, idx) => (
                              <li key={spot.questionId || spot.id || `rep-${idx}`} className={sc.row}>
                                <span className={sc.rowLabel}>
                                  {spot.gameId || spot.game_id || 'Training'} · {spot.questionId || spot.spot || 'Reported Spot'}
                                  {spot.topReason ? ` (${spot.topReason})` : ''}
                                </span>
                                <strong className={sc.ice}>{countLabel(spot.reportCount ?? spot.reports ?? spot.count ?? 1, 'Report')}</strong>
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  );
                })() : (
                  <p className={sc.copy} style={{ marginTop: 8 }}>
                    Ops Funnel Telemetry Will Populate Once Authenticated Training Events Are Recorded.
                  </p>
                )}
              </section>
              {opsFunnel?.scope === 'global' && (
                <section
                  className={`sd-panel ${sc.panel}`}
                  data-training-admin-inventory="true"
                  aria-labelledby="training-admin-inventory-title"
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <div>
                      <h2 id="training-admin-inventory-title" className={sc.sectionTitle} style={{ marginBottom: 4 }}>
                        Admin Question-Bank Coverage &amp; Reviewed Inventory
                      </h2>
                      <p className={sc.copy} style={{ margin: 0 }}>
                        Server-Authoritative Review Ledger Audit Across All 107 Games With Artifact Checksum Lookup.
                      </p>
                    </div>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                      <button type="button" className="sd-button" onClick={fetchAdminCoverage}>
                        Refresh Inventory
                      </button>
                      <button type="button" className="sd-button" data-admin-health-check="true" disabled={adminHealthBusy} onClick={handleAdminHealthCheck}>
                        {adminHealthBusy ? 'Checking...' : 'Run Integrity Check'}
                      </button>
                      <button type="button" className="sd-button" disabled={adminExportBusy} onClick={() => handleAdminExport('csv')}>
                        Export CSV
                      </button>
                      <button type="button" className="sd-button" disabled={adminExportBusy} onClick={() => handleAdminExport('json')}>
                        Export JSON
                      </button>
                    </div>
                  </div>
                  {adminHealthError && (
                    <div
                      role="alert"
                      data-admin-health-error="true"
                      style={{
                        marginTop: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(255, 102, 116, 0.45)',
                        background: 'rgba(239, 68, 68, 0.12)',
                        color: '#fecaca',
                        fontSize: 13,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                      }}
                    >
                      <span>{adminHealthError}</span>
                      <button type="button" className="sd-button" onClick={handleAdminHealthCheck}>
                        Retry
                      </button>
                    </div>
                  )}
                  {adminHealthCheck && (
                    <div
                      data-admin-health-result="true"
                      style={{
                        marginTop: 10,
                        padding: '10px 12px',
                        borderRadius: 8,
                        border: adminHealthCheck.healthy ? '1px solid rgba(75, 232, 154, 0.45)' : '1px solid rgba(255, 102, 116, 0.45)',
                        background: adminHealthCheck.healthy ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                        fontSize: 13,
                      }}
                    >
                      <strong>{adminHealthCheck.healthy ? 'Catalog Integrity Verified' : 'Integrity Attention Needed'}:</strong>{' '}
                      {`${adminHealthCheck.playableGames}/${adminHealthCheck.totalGames} Playable Games | ${adminHealthCheck.totalApproved} Approved | ${adminHealthCheck.projectionMismatchCount} Projection Mismatches | ${adminHealthCheck.duplicateActiveApprovals} Duplicate Approvals | ${adminHealthCheck.cacheBelowFloorCount ?? 'N/A'} Cache Below Floor`}
                      {Array.isArray(adminHealthCheck.solverLiveness) && adminHealthCheck.solverLiveness.length > 0 && (
                        <div
                          data-admin-solver-liveness="true"
                          style={{
                            marginTop: 8,
                            paddingTop: 8,
                            borderTop: '1px solid rgba(148, 163, 184, 0.25)',
                            display: 'flex',
                            gap: 8,
                            flexWrap: 'wrap',
                            alignItems: 'center',
                          }}
                        >
                          <strong style={{ fontSize: 12, color: '#38bdf8' }}>Solver Fleet Liveness:</strong>
                          {adminHealthCheck.solverLiveness.map((worker) => (
                            <span
                              key={worker.machineId}
                              style={{
                                fontSize: 12,
                                padding: '2px 8px',
                                borderRadius: 6,
                                border: worker.isIdleOver24h ? '1px solid rgba(248, 113, 113, 0.45)' : '1px solid rgba(110, 231, 183, 0.45)',
                                background: 'rgba(15, 23, 42, 0.7)',
                                color: worker.isIdleOver24h ? '#fca5a5' : '#6ee7b7',
                              }}
                            >
                              {`${worker.machineId}: ${worker.workerState || 'Unknown'} (${worker.rowsDone ?? 0}/${worker.rowsPlanned ?? 0}, ${worker.invalidRows ?? 0} Invalid${worker.isIdleOver24h ? ', Idle Over 24h' : ''})`}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                  {adminCoverageLoading && !adminCoverage ? (
                    <p className={sc.copy} style={{ marginTop: 8 }}>Loading Reviewed Question Inventory...</p>
                  ) : adminCoverage?.totals ? (
                    <div style={{ display: 'grid', gap: 12, marginTop: 10 }}>
                      <div className={sc.metrics}>
                        <StatTile label="Playable Games" value={`${adminCoverage.totals.playableGames}/${adminCoverage.totals.totalGames}`} tone={adminCoverage.totals.gamesBelowMinimum === 0 ? 'up' : 'down'} />
                        <StatTile label="Reviewed Questions" value={adminCoverage.totals.totalApproved} tone="ice" subtitle={adminCoverage.totals.projectionMismatchCount === 0 ? 'Zero Ledger Mismatches' : `${adminCoverage.totals.projectionMismatchCount} Mismatches`} />
                        <StatTile label="Solver Decisions" value={adminCoverage.totals.sourceTotals?.solver_tree ?? 0} subtitle={`${adminCoverage.totals.solverBackedGames} Solver Games`} />
                        <StatTile label="Revoked Records" value={adminCoverage.totals.totalRevoked} />
                        <StatTile label="Target Gap" value={adminCoverage.totals.gapToTarget} subtitle={`Of ${adminCoverage.totals.targetQuestions} Target`} />
                      </div>
                      <form onSubmit={runAdminInventorySearch} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                        <input
                          type="search"
                          value={adminSearchQuery}
                          onChange={(e) => setAdminSearchQuery(e.target.value)}
                          placeholder="Search Question ID, Game ID, Reviewer, Or Artifact Checksum"
                          aria-label="Search Reviewed Question Inventory"
                          style={{
                            flex: '1 1 240px',
                            minHeight: 38,
                            padding: '8px 12px',
                            borderRadius: 8,
                            border: '1px solid rgba(124,158,187,0.35)',
                            background: 'rgba(6, 18, 32, 0.85)',
                            color: '#f2f7ff',
                            fontSize: 13,
                          }}
                        />
                        <select
                          value={adminSourceKind}
                          onChange={(e) => setAdminSourceKind(e.target.value)}
                          aria-label="Filter By Evidence Source Kind"
                          style={{
                            minHeight: 38,
                            padding: '8px 10px',
                            borderRadius: 8,
                            border: '1px solid rgba(124,158,187,0.35)',
                            background: 'rgba(6, 18, 32, 0.85)',
                            color: '#f2f7ff',
                            fontSize: 13,
                          }}
                        >
                          <option value="all">All Sources</option>
                          <option value="solver_tree">Solver Tree</option>
                          <option value="exact_arithmetic">Exact Arithmetic</option>
                          <option value="authored_concept">Authored Concept</option>
                        </select>
                        <button type="submit" className="sd-button sd-primary" disabled={adminSearchLoading}>
                          {adminSearchLoading ? 'Searching...' : 'Search Ledger'}
                        </button>
                      </form>
                      {adminSearch && (
                        <div style={{ display: 'grid', gap: 6 }}>
                          <p className={sc.copy} style={{ margin: 0 }}>
                            Showing {adminSearch.items?.length || 0} Of {adminSearch.totalMatches} Matching Review Records
                          </p>
                          {Array.isArray(adminSearch.items) && adminSearch.items.length > 0 && (
                            <ul className={sc.list}>
                              {adminSearch.items.map((item, idx) => (
                                <li key={`${item.reviewId || item.questionId}-${idx}`} className={sc.row}>
                                  <span className={sc.rowLabel}>
                                    {item.gameId} · {item.questionId} ({item.evidenceKind})
                                  </span>
                                  <strong className={item.status === 'approved' ? sc.up : sc.down}>
                                    {item.status === 'approved' ? 'Approved' : 'Revoked'}
                                  </strong>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                      {adminReports && Array.isArray(adminReports.items) && (
                        <div style={{ display: 'grid', gap: 6 }}>
                          <strong style={{ fontSize: 13, color: '#E4E6EB' }}>
                            Open Question Disputes ({adminReports.count})
                          </strong>
                          {adminReports.items.length === 0 ? (
                            <p className={sc.copy} style={{ margin: 0 }}>Zero Open Question Disputes.</p>
                          ) : (
                            <ul className={sc.list}>
                              {adminReports.items.slice(0, 10).map((rep) => (
                                <li key={rep.id} className={sc.row} style={{ flexWrap: 'wrap', gap: 8 }}>
                                  <span className={sc.rowLabel}>
                                    {rep.gameId} · {rep.questionId} ({rep.reason})
                                  </span>
                                  <span style={{ display: 'inline-flex', gap: 6 }}>
                                    <button
                                      type="button"
                                      className="sd-button"
                                      disabled={adminTriageBusyId === rep.id}
                                      onClick={() => handleAdminReportTriage(rep.id, 'resolve')}
                                    >
                                      Resolve
                                    </button>
                                    <button
                                      type="button"
                                      className="sd-button"
                                      disabled={adminTriageBusyId === rep.id}
                                      onClick={() => handleAdminReportTriage(rep.id, 'quarantine_recommended')}
                                    >
                                      Flag Quarantine
                                    </button>
                                    <button
                                      type="button"
                                      className="sd-button"
                                      disabled={adminTriageBusyId === rep.id}
                                      onClick={() => handleAdminReportTriage(rep.id, 'dismiss')}
                                    >
                                      Dismiss
                                    </button>
                                  </span>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                      {adminConfusion && Array.isArray(adminConfusion.items) && (
                        <div style={{ display: 'grid', gap: 6 }} data-training-admin-confusion="true">
                          <strong style={{ fontSize: 13, color: '#E4E6EB' }}>
                            Automated High-Miss Confusion Flags ({adminConfusion.flaggedCount})
                          </strong>
                          {adminConfusion.items.length === 0 ? (
                            <p className={sc.copy} style={{ margin: 0 }}>Zero High-Miss Confusion Flags In Recent Sample.</p>
                          ) : (
                            <ul className={sc.list}>
                              {adminConfusion.items.slice(0, 10).map((item) => (
                                <li key={`${item.gameId}-${item.questionId}`} className={sc.row}>
                                  <span className={sc.rowLabel}>
                                    {item.gameId} · {item.questionId} ({countLabel(item.attempts, 'Attempt')}, Top Wrong: {item.topWrongAnswerId})
                                  </span>
                                  <strong className={sc.rowStat}>{item.missRatePct}% Miss</strong>
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                    </div>
                  ) : null}
                  {streakReminder.shouldNotify && (
                    <div
                      data-training-streak-alert="true"
                      style={{
                        marginBottom: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(134, 218, 255, 0.35)',
                        background: 'rgba(12, 34, 58, 0.65)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 13,
                      }}
                    >
                      <span><strong>{streakReminder.title}:</strong> {streakReminder.body}</span>
                      <Link href={streakReminder.deepLinkHref} className="sd-button">
                        Start Due Drill
                      </Link>
                    </div>
                  )}
                  {difficultyPromo.shouldPrompt && (
                    <div
                      data-training-difficulty-promo="true"
                      style={{
                        marginBottom: 10,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid rgba(75, 232, 154, 0.45)',
                        background: 'rgba(16, 185, 129, 0.14)',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 13,
                      }}
                    >
                      <span><strong>{difficultyPromo.headline}</strong> {difficultyPromo.detail}</span>
                      <Link
                        href={`/hub/training/arena/cash-002?difficulty=${encodeURIComponent(difficultyPromo.nextDifficulty)}`}
                        className="sd-button sd-primary"
                      >
                        Try {difficultyPromo.nextDifficulty === 'exact' ? 'Exact' : 'Grouped'} Mode
                      </Link>
                    </div>
                  )}
                  <div data-training-pos-street-heatmap="true" style={{ marginBottom: 12 }}>
                    <h3 className={sc.sectionTitle} style={{ fontSize: 15, marginBottom: 6 }}>
                      Position × Street Leak Heatmap (7-Day Window)
                    </h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '56px repeat(4, minmax(0, 1fr))', gap: 4, fontSize: 12 }}>
                      <div />
                      {leakHeatmap.streets.map((stName) => (
                        <div key={stName} style={{ textAlign: 'center', fontWeight: 700, color: '#86daff', textTransform: 'uppercase' }}>
                          {stName}
                        </div>
                      ))}
                      {leakHeatmap.positions.map((posName) => (
                        <React.Fragment key={posName}>
                          <div style={{ fontWeight: 800, color: '#dbeaf7', display: 'flex', alignItems: 'center' }}>{posName}</div>
                          {leakHeatmap.streets.map((stName) => {
                            const cell = leakHeatmap.cells.find((c) => c.position === posName && c.street === stName);
                            const bg = cell?.severity === 'hot'
                              ? 'rgba(239, 68, 68, 0.28)'
                              : cell?.severity === 'warm'
                                ? 'rgba(56, 189, 248, 0.2)'
                                : 'rgba(255, 255, 255, 0.04)';
                            return (
                              <Link
                                key={`${posName}-${stName}`}
                                href={cell?.drillHref || '/hub/training/arena/cash-002'}
                                style={{
                                  padding: '6px 4px',
                                  borderRadius: 6,
                                  textAlign: 'center',
                                  textDecoration: 'none',
                                  background: bg,
                                  border: '1px solid rgba(134, 218, 255, 0.16)',
                                  color: cell?.severity === 'hot' ? '#fecaca' : '#dbeaf7',
                                  fontWeight: 700,
                                }}
                              >
                                {cell?.missCount ? countLabel(cell.missCount, 'Miss', 'Misses') : 'Clear'}
                              </Link>
                            );
                          })}
                        </React.Fragment>
                      ))}
                    </div>
                  </div>
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid rgba(124, 158, 187, 0.2)' }} data-training-club-arena-matcher="true">
                    <h3 className={sc.sectionTitle} style={{ fontSize: 15, marginBottom: 6 }}>
                      Match A Completed Club Arena Hand To A Reviewed Drill
                    </h3>
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 8 }}>
                      <select aria-label="Hand Format" value={handMatchFormat} onChange={(e) => setHandMatchFormat(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="cash">Cash Game</option>
                        <option value="mtt">MTT Tournament</option>
                        <option value="spins">Spins / 3-Max</option>
                      </select>
                      <select aria-label="Hand Street" value={handMatchStreet} onChange={(e) => setHandMatchStreet(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="preflop">Preflop</option>
                        <option value="flop">Flop</option>
                        <option value="turn">Turn</option>
                        <option value="river">River</option>
                      </select>
                      <select aria-label="Pot Type" value={handMatchPotType} onChange={(e) => setHandMatchPotType(e.target.value)} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value="srp">Single-Raised Pot</option>
                        <option value="3bp">3-Bet Pot</option>
                        <option value="4bp">4-Bet Pot</option>
                      </select>
                      <select aria-label="Effective Stack" value={handMatchStackBb} onChange={(e) => setHandMatchStackBb(Number(e.target.value))} style={{ minHeight: 34, padding: '4px 8px', borderRadius: 6, background: '#071525', color: '#f2f7ff', border: '1px solid rgba(124,158,187,0.35)' }}>
                        <option value={20}>20 BB Short</option>
                        <option value={40}>40 BB Mid</option>
                        <option value={100}>100 BB Deep</option>
                      </select>
                      <Link href={handMatchResult.arenaHref} className="sd-button sd-primary">
                        Launch {handMatchResult.gameTitle}
                      </Link>
                    </div>
                    <p className={sc.copy} style={{ margin: 0, fontSize: 12 }}>
                      {handMatchResult.caveat}
                    </p>
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
      <ConnectionToast />
    </>
  );
}

SessionDashboard.displayName = 'SessionDashboard';
