/**
 * WEAKNESS SCANNER — Auto-Leak Finder
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Analyzes session data to find statistical leaks by position and phase.
 *
 * Route: /hub/training/weakness-scanner
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CSS-TOKENS-BATCH5-63 — hex sweep batch 5: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-53 — gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { useRouter } from 'next/router';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { getFreshAccessToken, authedFetch } from '../../../src/lib/authUtils';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import ErrorBanner from '../../../src/components/training/ErrorBanner';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import TrainerEmptyState from '../../../src/components/training/TrainerEmptyState';
import { buildCustomTrainingArenaHref } from '../../../src/lib/training/customTrainingLaunchContract.mjs';
import { analyzeVerifiedTrainingWeaknesses } from '../../../src/lib/training/weaknessAnalysis.mjs';
import { EXPLOIT_ARCHETYPES } from '../../../src/lib/training/wave16Core.mjs';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import s from '../../../src/styles/training/sessions-coaching.module.css';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
// TRAIN-WIRE-EMPTY-6a — adoption: shared empty-state primitive

export const analyzeData = analyzeVerifiedTrainingWeaknesses;

// BUG FIX (TRAIN-WEAKNESS-A11Y-1): SVG icon components replacing the
// weakness-scanner emojis (■ empty state, ← back). Time-filter and CTA
// buttons gain type+aria. Same surface-specific a11y pattern as PR
// #320/#322/#324/#327-#346.
const _WK_ICON_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};
function WeaknessBackArrowIcon({ size=18 }) {
  return (
    <svg {..._WK_ICON_PROPS} width={size} height={size} viewBox="0 0 24 24">
      <line x1="19" y1="12" x2="5" y2="12"/>
      <polyline points="12 19 5 12 12 5"/>
    </svg>
  );
}


export const WEAKNESS_SCANNER_ICON_COMPONENT = WeaknessBackArrowIcon;

const WEAKNESS_SCANNER_FAQS = Object.freeze([
  {
    q: 'How Many Decisions Are Required Before Weakness Scanner Flags A Poker Leak?',
    a: 'Weakness Scanner Requires At Least Three Server-Verified Training Decisions Inside A Specific Position, Street, Or Scenario Category With Measured Accuracy At Or Below 85 Percent Before Flagging A Weakness. This Minimum Sample Guard Prevents Single-Hand Misclicks From Distorting Your Diagnostic Priorities.',
  },
  {
    q: 'How Does Exploit Archetype Matching Connect GTO Weaknesses To Live Poker Tables?',
    a: 'Each Flagged Leak Is Automatically Mapped To A Real Table Opponent Archetype Such As An Overfolding Nit, Live 1/2 Calling Station, Hyper-LAG 3-Bettor, Or Underbluffing River Regular. You Can Launch Either A Baseline PioSOLVER Adaptive Fix Or An Exploit Archetype Drill To Learn Exact Counter-Adjustments.',
  },
  {
    q: 'What Happens When I Click Assign As Coach Homework On A Flagged Weakness?',
    a: 'Assigning A Weakness As Coach Homework Creates A Server-Tracked 20-Hand Quota At An 85 Percent Target Accuracy Inside Coach Mode. As You Complete Verified Hands In The Training Arena, Your Progress Bar And Accuracy Readout Update Automatically Until The Quota Reaches Verified Complete.',
  },
]);

const WEAKNESS_SCANNER_FAQ_SCHEMA = Object.freeze({
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  '@id': 'https://smarter.poker/hub/training/weakness-scanner#faq',
  url: 'https://smarter.poker/hub/training/weakness-scanner',
  inLanguage: 'en-US',
  mainEntity: WEAKNESS_SCANNER_FAQS.map((item) => ({
    '@type': 'Question',
    name: item.q,
    acceptedAnswer: {
      '@type': 'Answer',
      text: item.a,
    },
  })),
});

function resolveLeakGameId(leak) {
  const candidate = String(leak?.gameId || leak?._engineLeak?.drill?.gameId || '').trim();
  if (/^[a-z0-9-]+$/i.test(candidate)) return candidate;
  return 'cash-002';
}

function buildAdaptiveLeakFixHref(leak) {
  const gameId = resolveLeakGameId(leak);
  const params = new URLSearchParams({
    level: '1',
    mode: 'adaptive',
    hands: '10',
    street: String(leak?.street || 'flop'),
    position: String(leak?.position || 'BB'),
  });
  return `/hub/training/arena/${encodeURIComponent(gameId)}?${params.toString()}`;
}

function matchExploitArchetypeForLeak(leak) {
  const haystack = `${leak?.area || ''} ${leak?.cat || ''} ${leak?.street || ''} ${leak?.tip || ''}`.toLowerCase();
  let targetId = 'live_1_2_station';
  if (leak?.street === 'river' || /river|bluff.?catch|showdown/.test(haystack)) {
    targetId = 'underbluffing_river_reg';
  } else if (/3-?bet|4-?bet|blind|squeeze|preflop|lag/.test(haystack)) {
    targetId = 'hyper_lag_3bettor';
  } else if (/c-?bet|fold|flop|turn|check-?raise|probe/.test(haystack)) {
    targetId = 'overfolding_nit';
  }
  const archetype = EXPLOIT_ARCHETYPES.find((a) => a.id === targetId) || EXPLOIT_ARCHETYPES[0];
  const gameId = resolveLeakGameId(leak);
  return {
    archetype,
    drillHref: `/hub/training/arena/${encodeURIComponent(gameId)}?level=1&exploitArchetype=${encodeURIComponent(archetype.id)}`,
  };
}

export default function WeaknessScannerPage() {
  const router = useRouter();
  useTrainingBus('weakness-scanner');
  const [loading, setLoading] = useState(true);
  const [rawSessions, setRawSessions] = useState(null);
  const [rawAnswers, setRawAnswers] = useState([]);
  const [fetchError, setFetchError] = useState(null);
  const [timeFilter, setTimeFilter] = useState('all');
  const [homeworkStatusByLeak, setHomeworkStatusByLeak] = useState({});

  const handleAssignHomework = useCallback(async (leak) => {
    const leakKey = String(leak?.id || leak?.area || 'top-leak');
    const token = await getFreshAccessToken();
    if (!token) {
      setHomeworkStatusByLeak((prev) => ({
        ...prev,
        [leakKey]: { state: 'auth', message: 'Sign In To Assign Coach Homework.' },
      }));
      return;
    }
    setHomeworkStatusByLeak((prev) => ({
      ...prev,
      [leakKey]: { state: 'saving', message: 'Assigning Homework Quota...' },
    }));
    try {
      const gameId = resolveLeakGameId(leak);
      const res = await authedFetch('/api/training/coach-assignments', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Leak Fix: ${leak?.area || 'Priority GTO Spot'}`,
          gameId,
          targetHands: 20,
          targetAccuracyPct: 85,
          notes: `Weakness Scanner Target (${leak?.cat || 'General'} | ${leak?.acc ?? 0}% Across ${countLabel(leak?.sample || 0, 'Hand')})`,
        }),
      });
      const payload = await res.json().catch(() => null);
      if (res.status === 401) {
        setHomeworkStatusByLeak((prev) => ({
          ...prev,
          [leakKey]: { state: 'auth', message: 'Sign In To Assign Coach Homework.' },
        }));
        return;
      }
      if (!res.ok || !payload?.success) {
        throw new Error(payload?.error || 'Could Not Create Coach Assignment.');
      }
      setHomeworkStatusByLeak((prev) => ({
        ...prev,
        [leakKey]: { state: 'saved', message: 'Assigned: 20-Hand Quota At 85% Target Accuracy.' },
      }));
    } catch (err) {
      setHomeworkStatusByLeak((prev) => ({
        ...prev,
        [leakKey]: { state: 'error', message: err?.message || 'Unable To Assign Homework Right Now.' },
      }));
    }
  }, []);

  const fetchData = useCallback(async () => {
    const token = await getFreshAccessToken();
    if (!token) {
      setLoading(false);
      return;
    }
    try {
      setFetchError(null);
      const res = await authedFetch('/api/training/get-sessions?limit=50&includeAnswers=1');
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const d = await res.json();
      if (d.success && Array.isArray(d.sessions)) setRawSessions(d.sessions);
      if (d.success && Array.isArray(d.recentAnswers)) setRawAnswers(d.recentAnswers);
    } catch (e) {
      console.warn('[Scanner]', e);
      setFetchError('Unable to load session data. Please check your connection.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);
  useEffect(() => {
    const h = () => fetchData();
    const unsub = eventBus.on(EventType?.SESSION_END || 'training:session-complete', h);
    return () => unsub();
  }, [fetchData]);

  // Time-filtered analysis (computed at render-time so filter changes don't re-fetch)
  const data = React.useMemo(() => {
    if (!rawSessions && (!rawAnswers || rawAnswers.length === 0)) return null;
    if (timeFilter === 'all') return analyzeData(rawSessions || [], rawAnswers || []);
    const now = Date.now();
    const cutoffMs = timeFilter === '7d' ? 7 * 86400000 : 30 * 86400000;
    const filtered = (rawSessions || []).filter(s => {
      const created = new Date(s.created_at || s.timestamp).getTime();
      return now - created < cutoffMs;
    });
    const filteredAnswers = (rawAnswers || []).filter(a => {
      const created = new Date(a.answered_at || a.created_at || Date.now()).getTime();
      return now - created < cutoffMs;
    });
    return analyzeData(filtered, filteredAnswers);
  }, [rawSessions, rawAnswers, timeFilter]);

  const topLeak = data?.topSpotLeak || data?.spotLeaks?.[0] || data?.leaks?.[0] || null;
  const hasVerifiedLeak = Boolean(topLeak && topLeak.sample >= 3);
  const topLeakHref = hasVerifiedLeak ? buildCustomTrainingArenaHref({
    gameId: topLeak.gameId || topLeak._engineLeak?.drill?.gameId,
    variant: topLeak.variant || 'nlh',
    street: topLeak.street || 'flop',
    position: topLeak.position || 'BB',
  }, 'weakness-scanner') : null;

  return (
    <>
      <SEOHead
        title="Position And Street Weakness Scanner"
        description="Scan Your Graded Poker Training History By Table Seat, Street, And Scenario Category To Pinpoint And Fix Expected Value Leaks On Smarter.Poker."
        canonical="/hub/training/weakness-scanner"
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(WEAKNESS_SCANNER_FAQ_SCHEMA).replace(/</g, '\\u003c'),
        }}
      />
      <div className={`sp-analysis-weakness ${s.shell}`}>
        <TrainingPageHead slug="training-weakness-scanner" note="Verified Session Analysis" />

        <div className={s.page}>
          {/* Time Filter */}
          <div className={s.chips} role="group" aria-label="Time Range">
            {[{ id: '7d', label: 'Last 7 Days' }, { id: '30d', label: 'Last 30 Days' }, { id: 'all', label: 'All Time' }].map(f => (
              <button
                key={f.id}
                type="button"
                className={`sd-button ${s.button}`}
                onClick={() => setTimeFilter(f.id)}
                aria-label={`Filter by ${f.label}`}
                aria-pressed={timeFilter === f.id}
              >
                {f.label}
              </button>
            ))}
          </div>

          {!loading && !fetchError && topLeakHref && (() => {
            const topMatch = matchExploitArchetypeForLeak(topLeak);
            const topAdaptiveHref = buildAdaptiveLeakFixHref(topLeak);
            const topLeakKey = String(topLeak.id || topLeak.area || 'top-leak');
            const topHw = homeworkStatusByLeak[topLeakKey];
            return (
              <section data-leak-brain-panel="true" data-leak-basis="verified-history" data-leak-sample-count={topLeak.sample}
                aria-labelledby="top-weakness" className={`sd-panel ${s.panel}`}>
                <h2 id="top-weakness" className={s.sectionTitle}>Top Weakness</h2>
                <p className={s.copy}>{topLeak.area || topLeak.name} Across {countLabel(topLeak.sample, 'Decision')}</p>
                <div
                  data-weakness-exploit-match="true"
                  style={{
                    padding: '8px 10px',
                    borderRadius: 6,
                    border: '1px solid rgba(0, 212, 255, 0.3)',
                    background: 'rgba(0, 212, 255, 0.08)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                    fontSize: 12,
                  }}
                >
                  <span style={{ color: '#E4E6EB' }}>
                    Exploit Match: <strong style={{ color: '#00D4FF' }}>{topMatch.archetype.label}</strong>
                  </span>
                  <Link href={topMatch.drillHref} style={{ color: '#38BDF8', fontWeight: 700, textDecoration: 'none' }}>
                    Launch Exploit Drill
                  </Link>
                </div>
                <div className={s.actions} style={{ flexWrap: 'wrap' }}>
                  <a href={topLeakHref} data-fix-top-leak-cta="true" className={`sd-button sd-primary ${s.button} ${s.primary}`}>Practice This Spot</a>
                  <Link href={topAdaptiveHref} className={`sd-button ${s.button}`} style={{ textDecoration: 'none', borderRadius: 6, fontSize: 12 }}>
                    Build 10-Hand Adaptive Leak Fix
                  </Link>
                  <button
                    type="button"
                    data-weakness-assign-homework="true"
                    disabled={topHw?.state === 'saving'}
                    onClick={() => handleAssignHomework(topLeak)}
                    className={`sd-button ${s.button}`}
                    style={{
                      borderRadius: 6,
                      fontSize: 12,
                      borderColor: topHw?.state === 'saved' ? '#22C55E' : 'rgba(56, 189, 248, 0.4)',
                      color: topHw?.state === 'saved' ? '#22C55E' : '#38BDF8',
                    }}
                  >
                    {topHw?.state === 'saving'
                      ? 'Assigning...'
                      : topHw?.state === 'saved'
                        ? 'Homework Assigned'
                        : 'Assign As Coach Homework'}
                  </button>
                </div>
                {topHw?.message && (
                  <p role="status" style={{ margin: '6px 0 0', fontSize: 12, color: topHw.state === 'saved' ? '#22C55E' : topHw.state === 'error' ? '#EF4444' : '#38BDF8' }}>
                    {topHw.message}
                  </p>
                )}
              </section>
            );
          })()}

          {/* Error State */}
          <ErrorBanner message={fetchError} onRetry={() => { setLoading(true); fetchData(); }} />

          {loading && (
            <section className={`sd-panel ${s.panel} ${s.state}`} role="status" aria-live="polite">
              <p className={s.copy}>Scanning Your Verified Sessions...</p>
            </section>
          )}

          {!loading && data && (
            <>
              {/* Summary Card */}
              <section className={`sd-panel ${s.panel}`} aria-labelledby="scan-summary-title">
                <div className={s.panelHead}>
                  <div>
                    <p className={s.eyebrow}>Scan Complete</p>
                    <h2 id="scan-summary-title" className={s.sectionTitle}>
                      {data.leaks.length} {data.leaks.length === 1 ? 'Weakness' : 'Weaknesses'} Identified
                    </h2>
                  </div>
                  <div className={`sd-metric ${s.metric}`}>
                    <strong className={s.metricValue} data-tone={data.overallAcc === null ? undefined : data.overallAcc >= 80 ? 'up' : 'ice'}>
                      {data.overallAcc === null ? '-' : `${Math.round(data.overallAcc)}%`}
                    </strong>
                    <span className={s.metricLabel}>Overall Accuracy</span>
                  </div>
                </div>
                <p className={s.copy}>
                  Based On {data.totalHands} Verified Decisions. Modules Appear Below Only When They
                  Have At Least Three Decisions And Measured Accuracy Of 85% Or Lower.
                </p>

                {/* Severity Distribution */}
                {data.leaks.length > 0 && (() => {
                  const highCount = data.leaks.filter((l) => l.sev === 'High').length;
                  const medCount = data.leaks.filter((l) => l.sev === 'Medium').length;
                  const lowCount = data.leaks.filter((l) => l.sev === 'Low').length;
                  return (
                    <div className={s.metrics3} aria-label="Severity Distribution">
                      <div className={`sd-metric ${s.metric}`}>
                        <strong className={s.metricValue} data-tone={highCount > 0 ? 'down' : undefined}>{highCount}</strong>
                        <span className={s.metricLabel}>High</span>
                      </div>
                      <div className={`sd-metric ${s.metric}`}>
                        <strong className={s.metricValue} data-tone="ice">{medCount}</strong>
                        <span className={s.metricLabel}>Medium</span>
                      </div>
                      <div className={`sd-metric ${s.metric}`}>
                        <strong className={s.metricValue}>{lowCount}</strong>
                        <span className={s.metricLabel}>Low</span>
                      </div>
                    </div>
                  );
                })()}

                {/* Drill Weakest CTA */}
                {data.leaks.length > 0 && data.leaks[0].sev !== 'Low' && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    className={`sd-button sd-primary ${s.button} ${s.primary} ${s.full}`}
                    onClick={() => {
                      const w = data.topSpotLeak || data.leaks[0];
                      router.push(buildCustomTrainingArenaHref({
                        gameId: w.gameId || w._engineLeak?.drill?.gameId,
                        variant: w.variant,
                        street: w.street,
                        position: w.position,
                      }, 'weakness-scanner'));
                    }}
                  >
                    Drill Weakest Spot: {(data.topSpotLeak || data.leaks[0]).area}
                  </motion.button>
                )}
              </section>

              {/* Leaks List */}
              {data.leaks.length > 0 && <h2 className={s.sectionTitle}>Identified Weaknesses</h2>}
              <AnimatePresence>
                {data.leaks.map((leak, i) => {
                  const exploitMatch = matchExploitArchetypeForLeak(leak);
                  const adaptiveHref = buildAdaptiveLeakFixHref(leak);
                  const leakKey = String(leak.id || leak.area || i);
                  const hwStatus = homeworkStatusByLeak[leakKey];
                  return (
                  <motion.article
                    key={leak.id}
                    initial={{ opacity: 0, x: -10 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: i * 0.1 }}
                    className={`sd-panel ${s.panel}`}
                  >
                    <div className={s.panelHead} style={{ alignItems: 'flex-start', flexWrap: 'nowrap' }}>
                      <div style={{ display: 'grid', gap: 6, minWidth: 0 }}>
                        <h3 className={s.subTitle}>{leak.area}</h3>
                        <span className={s.tag} style={leak.sev === 'High' ? { color: '#ff7a86' } : undefined}>{leak.sev} Severity</span>
                        <span className={s.metricLabel}>Category: {leak.cat} • {leak.sample} Hand Sample</span>
                      </div>
                      <div className={`sd-metric ${s.metric}`}>
                        <strong className={s.metricValue} data-tone={leak.acc >= 75 ? 'up' : leak.acc >= 60 ? 'ice' : 'down'}>{leak.acc}%</strong>
                        <span className={s.metricLabel}>Accuracy</span>
                      </div>
                    </div>

                    <div className={s.answerBlock}>
                      <p className={s.eyebrow}>Verified Training Recommendation</p>
                      <p className={s.copy} style={{ color: '#f2f7ff' }}>{leak.tip}</p>
                    </div>

                    {/* Exploit Archetype Match Badge */}
                    <div
                      data-weakness-exploit-match="true"
                      style={{
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: '1px solid rgba(0, 212, 255, 0.28)',
                        background: 'rgba(15, 23, 42, 0.65)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        fontSize: 12,
                      }}
                    >
                      <div style={{ display: 'grid', gap: 2 }}>
                        <span style={{ color: '#00D4FF', fontWeight: 700 }}>
                          Exploit Archetype Match: {exploitMatch.archetype.label}
                        </span>
                        <span style={{ color: '#94A3B8' }}>{exploitMatch.archetype.exploitBias}</span>
                      </div>
                      <Link
                        href={exploitMatch.drillHref}
                        className="sd-button"
                        style={{
                          borderRadius: 6,
                          fontSize: 12,
                          textDecoration: 'none',
                          color: '#38BDF8',
                          borderColor: 'rgba(56, 189, 248, 0.35)',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Open Archetype Drill
                      </Link>
                    </div>

                    <div className={s.actions} style={{ flexWrap: 'wrap' }}>
                      <Link
                        href={adaptiveHref}
                        className={`sd-button sd-primary ${s.button}`}
                        style={{ textDecoration: 'none', borderRadius: 6, fontSize: 12 }}
                      >
                        Build 10-Hand Adaptive Leak Fix
                      </Link>
                      <button
                        type="button"
                        data-weakness-assign-homework="true"
                        className={`sd-button ${s.button}`}
                        disabled={hwStatus?.state === 'saving'}
                        onClick={() => handleAssignHomework(leak)}
                        style={{
                          borderRadius: 6,
                          fontSize: 12,
                          borderColor: hwStatus?.state === 'saved' ? '#22C55E' : 'rgba(56, 189, 248, 0.4)',
                          color: hwStatus?.state === 'saved' ? '#22C55E' : '#38BDF8',
                        }}
                      >
                        {hwStatus?.state === 'saving'
                          ? 'Assigning...'
                          : hwStatus?.state === 'saved'
                            ? 'Assigned (20 Hands / 85%)'
                            : 'Assign As Coach Homework'}
                      </button>
                      <button
                        type="button"
                        className={`sd-button ${s.button}`}
                        aria-label={`Practice ${leak.area} leak in spot trainer`}
                        onClick={() => {
                          router.push(buildCustomTrainingArenaHref({
                            gameId: leak.gameId || leak._engineLeak?.drill?.gameId,
                            variant: leak.variant,
                            street: leak.street,
                            position: leak.position,
                          }, 'weakness-scanner'));
                        }}
                      >
                        Practice This Leak
                      </button>
                      <button
                        type="button"
                        className={`sd-button ${s.button}`}
                        aria-label={`Ask Jarvis about ${leak.area} leak`}
                        onClick={() => {
                          const q = new URLSearchParams({
                            context: 'weakness',
                            area: leak.area,
                            accuracy: String(leak.acc),
                            category: leak.cat,
                          });
                          window.location.href = `/hub/training/jarvis?${q.toString()}`;
                        }}
                      >
                        Get Coaching
                      </button>
                    </div>
                    {hwStatus?.message && (
                      <p
                        role="status"
                        style={{
                          margin: '6px 0 0',
                          fontSize: 12,
                          color:
                            hwStatus.state === 'saved'
                              ? '#22C55E'
                              : hwStatus.state === 'error'
                                ? '#EF4444'
                                : '#38BDF8',
                        }}
                      >
                        {hwStatus.message}
                      </p>
                    )}
                  </motion.article>
                  );
                })}
              </AnimatePresence>
              {data.totalHands > 0 && data.leaks.length === 0 && (
                <TrainerEmptyState
                  variant="no-data"
                  title="No Measured Weakness Yet"
                  message="No Module With At Least Three Verified Decisions Is Currently At 85% Accuracy Or Lower. Keep Training To Expand The Sample."
                  compact
                />
              )}
              {data.totalHands === 0 && (
                <TrainerEmptyState
                  variant="no-data"
                  title="No Scored Decisions Available"
                  message="Complete A Scored Training Session Before Running This Analysis."
                  compact
                />
              )}
            </>
          )}

          {!loading && !data && !fetchError && (
            rawSessions && rawSessions.length > 0 ? (
              <TrainerEmptyState
                variant="no-data"
                title="No Data In This Time Range"
                message="Try Selecting A Wider Time Range Above."
                compact
              />
            ) : (
              <TrainerEmptyState
                variant="no-data"
                title="No Data To Scan"
                message="Play Some Training Sessions First."
                compact
              />
            )
          )}

          {/* Server-Rendered Educational Methodology & FAQ Guide */}
          <section
            data-weakness-seo-guide="true"
            aria-labelledby="weakness-methodology-heading"
            style={{
              marginTop: 24,
              padding: '22px 20px',
              borderRadius: 8,
              background: '#0a1a2b',
              border: '1px solid rgba(56, 189, 248, 0.24)',
              color: '#E4E6EB',
              display: 'grid',
              gap: 18,
            }}
          >
            <header style={{ display: 'grid', gap: 6 }}>
              <p style={{ margin: 0, fontSize: 12, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#00D4FF' }}>
                Quantitative Poker Leak Diagnostics
              </p>
              <h2 id="weakness-methodology-heading" style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#E4E6EB', lineHeight: 1.3 }}>
                How The Position And Street Weakness Scanner Isolates High-Impact EV Leaks
              </h2>
              <p style={{ margin: 0, fontSize: 14, lineHeight: 1.65, color: '#94a3b8' }}>
                Generic Overall Accuracy Scores Hide Expensive Blind Spots Because Strong Preflop Habits Mask Costly Postflop Errors In Big Blind Defense, Turn Double-Barreling, And River Bluff-Catching. The Smarter.Poker Weakness Scanner Audits Your Server-Verified Training Decisions Across Every Seat, Street, And Pot Geometry So Your Next Study Session Targets The Exact Nodes Bleeding The Most Expected Value.
              </p>
            </header>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 14 }}>
              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  1. Verified Severity Tiering
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Every Training Module With Three Or More Graded Decisions Is Classified Into High, Medium, Or Low Severity Based On Measured Accuracy Below The 85 Percent Mastery Benchmark. Rolling 7-Day, 30-Day, And All-Time Filters Let You Verify Whether Recent Study Fixed An Older Blind Spot Or If A New Leak Emerged At Deeper Stacks.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  2. Adaptive 10-Hand Leak Fixes
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Instead Of Searching Manually Through Dozens Of Charts, Each Flagged Card Builds A Direct 10-Hand Adaptive Arena Drill Pre-Filtered To Your Weakest Position And Street. Focused Repetition On One Concrete Node Class Builds Reliable Pattern Recognition Much Faster Than Unstructured Multi-Spot Grinding.
                </p>
              </article>

              <article style={{ padding: 14, borderRadius: 6, background: '#071321', border: '1px solid rgba(56, 189, 248, 0.18)', display: 'grid', gap: 6 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#38BDF8' }}>
                  3. Exploit Archetypes And Coach Quotas
                </h3>
                <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                  Pair Baseline Equilibrium Repairs With Opponent-Specific Exploit Drills And One-Click 20-Hand Coach Homework Quotas. Tracking Target Accuracy Inside Coach Mode Turns Abstract Leak Reports Into Concrete, Server-Verified Mastery Milestones Across Holdem Cash Games, Tournaments, And Pot-Limit Omaha.
                </p>
              </article>
            </div>

            <div style={{ display: 'grid', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#E4E6EB' }}>
                Building A Repeatable Weekly Leak-Elimination Cadence
              </h3>
              <p style={{ margin: 0, fontSize: 13, lineHeight: 1.65, color: '#94a3b8' }}>
                High-Performing Poker Players Rarely Try To Overhaul Their Entire Game Tree In One Afternoon. Instead, Start Every Study Week By Checking Your Last 7 Days Filter Inside Weakness Scanner, Selecting Your Highest-Severity Seat And Street Leak, And Completing Two 10-Hand Adaptive Leak Fix Batches Before Moving On To A Paired Exploit Archetype Drill. Once Your Measured Accuracy On That Node Climbs Above 85 Percent Across Twenty Or More Verified Decisions, Your Assigned Coach Homework Quota Reaches Verified Complete And The Scanner Automatically Surfaces Your Next Highest-Leverage Improvement Opportunity Across Cash Games, Tournaments, And Pot-Limit Omaha.
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <Link href="/hub/training/coach-mode" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Track Quotas In Coach Mode
              </Link>
              <Link href="/hub/training/hand-history-upload" style={{ color: '#00D4FF', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Audit Uploaded Hand Histories
              </Link>
              <Link href="/hub/training/custom-solve" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Query Custom Solver Spots
              </Link>
              <Link href="/hub/personal-assistant/leaks" style={{ color: '#38BDF8', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}>
                Open Personal Assistant Leak Finder
              </Link>
            </div>

            <div style={{ display: 'grid', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#E4E6EB' }}>
                Frequently Asked Questions
              </h3>
              {WEAKNESS_SCANNER_FAQS.map((faq) => (
                <article
                  key={faq.q}
                  style={{
                    padding: '12px 14px',
                    borderRadius: 6,
                    background: '#040d18',
                    border: '1px solid rgba(56, 189, 248, 0.16)',
                    display: 'grid',
                    gap: 6,
                  }}
                >
                  <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#38BDF8', lineHeight: 1.4 }}>
                    {faq.q}
                  </h4>
                  <p style={{ margin: 0, fontSize: 13, lineHeight: 1.6, color: '#e2e8f0' }}>
                    {faq.a}
                  </p>
                </article>
              ))}
            </div>
          </section>
        </div>
      </div>
      <ConnectionToast />
      <HubPageSummary page="training-weakness-scanner" />
    </>
  );
}

WeaknessScannerPage.displayName = 'WeaknessScannerPage';
