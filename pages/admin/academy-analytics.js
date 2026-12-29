/**
 * /admin/academy-analytics - Poker Academy Operator Analytics Console
 * ===========================================================================
 * Displays zero-PII Poker Academy funnel telemetry, Phase 1-5 drop-off,
 * top courses, interactive lab breakdowns, and recent signed Friend Duels,
 * plus the owner learning report: where learners stop (lesson by lesson in
 * curriculum order) and the most-missed graded questions of the current bank.
 * ===========================================================================
 */

import React, { useCallback, useEffect, useState } from 'react';
import dynamic from 'next/dynamic';
import Head from 'next/head';
import Link from 'next/link';
import consoleStyles from '../../src/components/admin/OperatorAdminSurface.module.css';
import { countLabel } from '../../src/lib/format/countLabel.mjs';
import { authedFetch, getAccessToken } from '../../src/lib/authUtils';

const AcademyFilmInventory = dynamic(() => import('../../src/components/admin/AcademyFilmInventory'), { ssr: false });
const DAY_RANGES = [7, 30, 90];
const FIRST_WEEK_DAY_NUMS = [1, 2, 3, 4, 5, 6, 7];

function formatDateTime(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatResultSummary(resultsObj) {
  if (!resultsObj || typeof resultsObj !== 'object') return '-';
  const entries = Object.entries(resultsObj);
  if (!entries.length) return '-';
  return entries
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 4)
    .map(([key, count]) => `${key}: ${Number(count).toLocaleString('en-US')}`)
    .join(' · ');
}

export default function AdminAcademyAnalyticsPage() {
  const [days, setDays] = useState(30);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authRequired, setAuthRequired] = useState(false);
  const [error, setError] = useState(null);

  const loadAnalytics = useCallback(async (selectedDays) => {
    const token = getAccessToken();
    if (!token) {
      setAuthRequired(true);
      setLoading(false);
      setError(null);
      setData(null);
      return;
    }

    setLoading(true);
    setAuthRequired(false);
    setError(null);

    try {
      const res = await authedFetch(
        `/api/admin/academy-analytics?days=${encodeURIComponent(selectedDays)}`
      );

      if (res.status === 401) {
        setAuthRequired(true);
        setData(null);
        setLoading(false);
        return;
      }

      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(json.error || `HTTP ${res.status}`);
        setData(null);
      } else {
        setData(json);
      }
    } catch (err) {
      setError(err?.message || 'Unable To Load Poker Academy Analytics');
      setData(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics(days);
  }, [days, loadAnalytics]);

  const kpis = data?.kpis || {
    totalEvents: 0,
    lessonViews: 0,
    lessonCompletions: 0,
    placementStarts: 0,
    placementCompletions: 0,
    labRuns: 0,
    duelCreatedCount: 0,
    duelRematchCount: 0,
    duelConversionPct: 0,
  };

  const placementRatePct =
    kpis.placementStarts > 0
      ? Math.round((kpis.placementCompletions / kpis.placementStarts) * 1000) / 10
      : 0;

  const phaseDropoff = Array.isArray(data?.phaseDropoff) ? data.phaseDropoff : [];
  const maxPhaseTotal = Math.max(
    1,
    ...phaseDropoff.map((p) => Number(p.totalEvents || 0))
  );
  const topCourses = Array.isArray(data?.topCourses) ? data.topCourses : [];
  const topLabs = Array.isArray(data?.topLabs) ? data.topLabs : [];
  const recentDuels = Array.isArray(data?.recentDuels) ? data.recentDuels : [];
  const warnings = Array.isArray(data?.warnings) ? data.warnings : [];
  const learningReport = data?.learningReport || null;
  const lessonFunnel = Array.isArray(learningReport?.lessonFunnel) ? learningReport.lessonFunnel : [];
  const missed = learningReport?.missedQuestions || null;
  const missedQuestions = Array.isArray(missed?.questions) ? missed.questions : [];
  const signupFunnel = Array.isArray(data?.funnel?.steps) ? data.funnel.steps : [];
  const wrongAnswers = data?.confusingPages?.wrongAnswers || null;
  const wrongAnswerPages = Array.isArray(wrongAnswers?.pages) ? wrongAnswers.pages : [];
  const stopReport = data?.confusingPages?.stops || null;
  const stopPages = Array.isArray(stopReport?.pages) ? stopReport.pages : [];
  const entryVariants = Array.isArray(data?.entryExperiment?.variants) ? data.entryExperiment.variants : [];
  const topQuestions = data?.confusingPages?.topQuestions || null;
  const topQuestionPages = Array.isArray(topQuestions?.pages) ? topQuestions.pages : [];
  const graduateSteps = Array.isArray(data?.graduateFunnel?.steps) ? data.graduateFunnel.steps : [];
  const course1 = data?.course1Summary || null;
  const programHealth = data?.programHealth || null;
  const firstWeekDaysMap = programHealth?.firstWeek?.dayCompletionsByDay || {};
  const maxFirstWeekDay = Math.max(
    1,
    ...FIRST_WEEK_DAY_NUMS.map((dayNum) => Number(firstWeekDaysMap[dayNum] || 0))
  );
  const biggestStops = lessonFunnel
    .filter((row) => row.dropOffPct != null && row.stoppedAfter > 0)
    .sort((a, b) => b.stoppedAfter - a.stoppedAfter || b.dropOffPct - a.dropOffPct)
    .slice(0, 3);

  return (
    <>
      <Head>
        <title>Poker Academy Analytics - Smarter.Poker Operator Console</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>

      <main className={consoleStyles.surface} style={S.page}>
        <header style={S.header}>
          <div>
            <div style={S.eyebrow}>SMARTER.POKER OPERATOR CONSOLE</div>
            <h1 style={S.h1}>Poker Academy Analytics</h1>
            <p style={S.subtitle}>
              Zero-PII Funnel Telemetry, Phase Drop-Off, Lab Activity &amp; Signed Friend Duels
              {data?.generatedAt ? ` · Updated ${formatDateTime(data.generatedAt)}` : ''}
            </p>
            <div style={S.navLinks}>
              <Link href="/admin/auth-health" style={S.link}>
                Auth Health
              </Link>
              <span style={S.dot}>·</span>
              <Link href="/admin/venue-reports" style={S.link}>
                Venue Reports
              </Link>
              <span style={S.dot}>·</span>
              <Link href="/hub/training/academy" style={S.link}>
                Open Poker Academy
              </Link>
            </div>
          </div>

          <div style={S.controls}>
            <div style={S.rangeGroup} role="group" aria-label="Analytics Date Range">
              {DAY_RANGES.map((option) => {
                const active = days === option;
                return (
                  <button
                    key={option}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setDays(option)}
                    style={active ? S.rangeBtnActive : S.rangeBtn}
                  >
                    {countLabel(option, 'Day')}
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => loadAnalytics(days)}
              disabled={loading}
              style={S.refreshBtn}
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </header>

        {authRequired && (
          <section className={consoleStyles.panel} style={S.section} role="alert">
            <h2 style={S.h2}>Admin Sign-In Required</h2>
            <p style={S.stateText}>
              Sign In With A Platform Admin Account To View Poker Academy Funnel Telemetry And Signed Duel Metrics.
            </p>
            <Link
              href={`/auth/login?redirect=${encodeURIComponent('/admin/academy-analytics')}`}
              style={S.primaryCta}
            >
              Sign In To Operator Console
            </Link>
          </section>
        )}

        {!authRequired && loading && !data && (
          <section className={consoleStyles.panel} style={S.section} role="status">
            <div style={S.stateText}>Loading Poker Academy Analytics...</div>
          </section>
        )}

        {!authRequired && error && (
          <section className={consoleStyles.panel} style={S.section} role="alert">
            <h2 style={S.h2}>Unable To Load Analytics</h2>
            <p style={S.errText}>{error}</p>
            <button type="button" onClick={() => loadAnalytics(days)} style={S.refreshBtn}>
              Retry
            </button>
          </section>
        )}

        {!authRequired && data && (
          <>
            {warnings.length > 0 && (
              <section className={consoleStyles.panel} style={S.warnBanner} role="status">
                <strong>Schema Notice:</strong> {warnings.join(' · ')}
              </section>
            )}

            <AcademyFilmInventory />
            {/* 6 KPI Cards */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Academy Key Performance Indicators">
              <h2 style={S.h2}>Key Metrics ({countLabel(days, 'Day')})</h2>
              <div style={S.kpiGrid}>
                <div className={consoleStyles.metric} style={S.statCard}>
                  <div style={S.statLabel}>Total Events</div>
                  <div style={S.statValue}>{Number(kpis.totalEvents).toLocaleString('en-US')}</div>
                  <div style={S.statSub}>{countLabel(kpis.lessonViews, 'Lesson View')}</div>
                </div>

                <div className={consoleStyles.metric} style={S.statCard}>
                  <div style={S.statLabel}>Lesson Completions</div>
                  <div style={{ ...S.statValue, color: '#00D4FF' }}>
                    {Number(kpis.lessonCompletions).toLocaleString('en-US')}
                  </div>
                  <div style={S.statSub}>
                    {kpis.lessonViews > 0
                      ? `${Math.min(100, Math.round((kpis.lessonCompletions / kpis.lessonViews) * 100))}% View-To-Complete`
                      : 'No Views Recorded Yet'}
                  </div>
                </div>

                <div className={consoleStyles.metric} style={S.statCard}>
                  <div style={S.statLabel}>Placement Rate</div>
                  <div style={{ ...S.statValue, color: '#38BDF8' }}>{placementRatePct}%</div>
                  <div style={S.statSub}>
                    {Number(kpis.placementCompletions).toLocaleString('en-US')} /{' '}
                    {Number(kpis.placementStarts).toLocaleString('en-US')} Completed
                  </div>
                </div>

                <div className={consoleStyles.metric} style={S.statCard}>
                  <div style={S.statLabel}>Lab Runs</div>
                  <div style={{ ...S.statValue, color: '#00D4FF' }}>
                    {Number(kpis.labRuns).toLocaleString('en-US')}
                  </div>
                  <div style={S.statSub}>{countLabel(topLabs.length, 'Active Lab')}</div>
                </div>

                <div className={consoleStyles.metric} style={S.statCard}>
                  <div style={S.statLabel}>Signed Duels</div>
                  <div style={S.statValue}>
                    {Number(kpis.duelCreatedCount).toLocaleString('en-US')}
                  </div>
                  <div style={S.statSub}>HMAC-SHA256 Verified</div>
                </div>

                <div className={consoleStyles.metric} style={S.statCard}>
                  <div style={S.statLabel}>Rematch Conversion</div>
                  <div style={{ ...S.statValue, color: '#38BDF8' }}>{kpis.duelConversionPct}%</div>
                  <div style={S.statSub}>
                    {countLabel(kpis.duelRematchCount, 'Rematch', 'Rematches')} Played
                  </div>
                </div>
              </div>
            </section>

            {/* Wave 1-3 Program Health And Live 1x Diamond Cap Audit */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Program Health And 1x Diamond Cap Audit">
              <h2 style={S.h2}>Program Health And 1x Diamond Cap Audit</h2>
              <p style={S.sectionNote}>
                Zero-PII Wave 1 To 3 Adoption And Live Flat 1x Diamond Cap Audit Across All Learners. Maximum Lifetime Cap Is 590 Diamonds Per Account.
                {programHealth?.sampled ? ' Counts Come From A Capped Sample.' : ''}
              </p>
              {!programHealth ? (
                <p style={S.emptyText}>Program Health Metrics Could Not Be Loaded.</p>
              ) : (
                <>
                  <div style={S.kpiGrid} data-program-health="">
                    <div className={consoleStyles.metric} style={S.statCard}>
                      <div style={S.statLabel}>Play Limits Saved</div>
                      <div style={S.statValue}>{Number(programHealth.playLimits?.totalLearners || 0).toLocaleString('en-US')}</div>
                      <div style={S.statSub}>
                        {programHealth.playLimits?.tiltCheckPassRatePct || 0}% Tilt Pass · {programHealth.playLimits?.avgSessionMinutes || 0} Min · {programHealth.playLimits?.avgStopLossBuyins || 0} Buy-In Avg
                      </div>
                    </div>

                    <div className={consoleStyles.metric} style={S.statCard}>
                      <div style={S.statLabel}>First Week Active Learners</div>
                      <div style={{ ...S.statValue, color: '#38BDF8' }}>
                        {Number(programHealth.firstWeek?.activeLearners || 0).toLocaleString('en-US')}
                      </div>
                      <div style={S.statSub}>
                        {countLabel(programHealth.firstWeek?.totalDaysCompleted || 0, 'Day')} Done · {programHealth.firstWeek?.handAccuracyPct || 0}% Hand Accuracy · {Number(programHealth.firstWeek?.completedAllSevenCount || 0).toLocaleString('en-US')} Finished All 7
                      </div>
                    </div>

                    <div className={consoleStyles.metric} style={S.statCard}>
                      <div style={S.statLabel}>Study Groups</div>
                      <div style={S.statValue}>{Number(programHealth.studyGroups?.totalGroups || 0).toLocaleString('en-US')}</div>
                      <div style={S.statSub}>
                        {countLabel(programHealth.studyGroups?.totalMembers || 0, 'Member')} · Avg Size {programHealth.studyGroups?.avgGroupSize || 0}
                      </div>
                    </div>

                    <div className={consoleStyles.metric} style={S.statCard}>
                      <div style={S.statLabel}>Spaced Review Cards</div>
                      <div style={{ ...S.statValue, color: '#00D4FF' }}>
                        {Number(programHealth.spacedReview?.totalCards || 0).toLocaleString('en-US')}
                      </div>
                      <div style={S.statSub}>
                        {Number(programHealth.spacedReview?.dueNowCards || 0).toLocaleString('en-US')} Due Now · {programHealth.spacedReview?.masteryRatePct || 0}% Mastered
                      </div>
                    </div>

                    <div className={consoleStyles.metric} style={S.statCard}>
                      <div style={S.statLabel}>Course 2 Active Learners</div>
                      <div style={S.statValue}>{Number(programHealth.course2?.learnersStarted || 0).toLocaleString('en-US')}</div>
                      <div style={S.statSub}>
                        {countLabel(programHealth.course2?.totalLessonsCompleted || 0, 'Lesson')} Completed · {Number(programHealth.course2?.learnersCompletedAll || 0).toLocaleString('en-US')} Completed All
                      </div>
                    </div>

                    <div className={consoleStyles.metric} style={S.statCard}>
                      <div style={S.statLabel}>Diamond Cap Audit</div>
                      <div style={{ ...S.statValue, color: programHealth.diamondCapAudit?.withinCap ? '#00D4FF' : '#F87171' }}>
                        {Number(programHealth.diamondCapAudit?.maxDiamondsSingleLearner || 0).toLocaleString('en-US')} / {Number(programHealth.diamondCapAudit?.capDiamonds || 590).toLocaleString('en-US')}
                      </div>
                      <div
                        style={{
                          ...S.statSub,
                          color: programHealth.diamondCapAudit?.withinCap ? '#00D4FF' : '#FCA5A5',
                          fontWeight: 700,
                        }}
                        data-diamond-cap-status={programHealth.diamondCapAudit?.withinCap ? 'within_cap' : 'review_needed'}
                      >
                        {programHealth.diamondCapAudit?.withinCap
                          ? 'Within 1x Cap'
                          : `Cap Review Needed (${Number(programHealth.diamondCapAudit?.earnersAboveCapCount || 0).toLocaleString('en-US')} Above Cap)`}
                      </div>
                      <div style={S.statSub}>
                        {Number(programHealth.diamondCapAudit?.totalDiamondsPaidInRange || 0).toLocaleString('en-US')} Paid ({countLabel(days, 'Day')}) · {Number(programHealth.diamondCapAudit?.totalDiamondsPaidAllTime || 0).toLocaleString('en-US')} All-Time
                      </div>
                    </div>
                  </div>

                  <div className={consoleStyles.tableWell} style={{ ...S.tableWrap, marginTop: 14 }} tabIndex={0} role="region" aria-label="First Week Day 1 To 7 Breakdown Table">
                    <table style={S.table}>
                      <thead>
                        <tr>
                          <th style={S.th}>First Week Day</th>
                          <th style={S.thRight}>Completions</th>
                          <th style={S.th}>Progress</th>
                        </tr>
                      </thead>
                      <tbody>
                        {FIRST_WEEK_DAY_NUMS.map((dayNum) => {
                          const dayCount = Number(firstWeekDaysMap[dayNum] || 0);
                          const pctWidth = dayCount > 0 ? Math.max(4, Math.round((dayCount / maxFirstWeekDay) * 100)) : 0;
                          return (
                            <tr key={dayNum} data-first-week-day={dayNum}>
                              <td style={S.td}><div style={S.cellPrimary}>Day {dayNum}</div></td>
                              <td style={S.tdRight}>{dayCount.toLocaleString('en-US')}</td>
                              <td style={S.td}>
                                <div style={S.barTrack}>
                                  <div style={{ ...S.barFill, width: `${pctWidth}%` }} />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            {/* Signup To Graduate Funnel */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Signup To Graduate Funnel">
              <h2 style={S.h2}>Signup To Graduate Funnel ({countLabel(days, 'Day')})</h2>
              <p style={S.sectionNote}>
                Accounts Created In This Range, Followed To Today. Chapters Count A Passed Chapter Quiz; Course 1 Counts Graduation;
                Course 2 Counts Any Saved Course 2 Lesson And A Passed Course 2 Final. Step Is This Row Over The Row Above.
              </p>
              {signupFunnel.length === 0 ? (
                <p style={S.emptyText}>The Signup Funnel Could Not Be Loaded.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={{ ...S.tableWrap, ...S.tallTable }} tabIndex={0} role="region" aria-label="Signup To Graduate Funnel Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Step</th>
                        <th style={S.thRight}>Learners</th>
                        <th style={S.thRight}>Step</th>
                        <th style={S.thRight}>Of Signups</th>
                      </tr>
                    </thead>
                    <tbody>
                      {signupFunnel.map((step) => (
                        <tr key={step.key} data-funnel-step={step.key}>
                          <td style={S.td}><div style={S.cellPrimary}>{step.label}</div></td>
                          <td style={S.tdRight}>{Number(step.count).toLocaleString('en-US')}</td>
                          <td style={S.tdRight}>{step.order === 1 ? '-' : `${step.stepConversionPct}%`}</td>
                          <td style={S.tdRight}>{step.overallConversionPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Academy Entry First-Screen A/B Test */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Academy Entry A/B Test">
              <h2 style={S.h2}>Academy Entry A/B Test ({countLabel(days, 'Day')})</h2>
              <p style={S.sectionNote}>
                Visitors With No Lesson Progress See One Of Two First Screens, Kept Per Browser. Lesson Names The First Lesson;
                Promise Describes The Free Course. Start Rate Is Visitors Who Pressed Start Over Visitors Shown That Screen, Once Each.
                Paid Means The First Visit Came From A Paid Campaign.
              </p>
              {entryVariants.length === 0 ? (
                <p style={S.emptyText}>The Entry Test Could Not Be Loaded.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={S.tableWrap} tabIndex={0} role="region" aria-label="Academy Entry A/B Test Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Screen</th>
                        <th style={S.thRight}>Shown</th>
                        <th style={S.thRight}>Started</th>
                        <th style={S.thRight}>Start Rate</th>
                        <th style={S.thRight}>Organic</th>
                        <th style={S.thRight}>Paid</th>
                      </tr>
                    </thead>
                    <tbody>
                      {entryVariants.map((row) => (
                        <tr key={row.variant} data-entry-variant={row.variant}>
                          <td style={S.td}><div style={S.cellPrimary}>{row.name}</div><div style={S.cellSub}>Variant {row.variant.toUpperCase()}</div></td>
                          <td style={S.tdRight}>{Number(row.exposures).toLocaleString('en-US')}</td>
                          <td style={S.tdRight}>{Number(row.starts).toLocaleString('en-US')}</td>
                          <td style={{ ...S.tdRight, fontWeight: 800 }}>{row.startRatePct}%</td>
                          <td style={S.tdRight}>{row.organic.starts}/{row.organic.exposures} ({row.organic.startRatePct}%)</td>
                          <td style={S.tdRight}>{row.paid.starts}/{row.paid.exposures} ({row.paid.startRatePct}%)</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Graduate Funnel: Take Your First Seat */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Graduate First Seat Funnel">
              <h2 style={S.h2}>Graduate Funnel: Take Your First Seat</h2>
              <p style={S.sectionNote}>
                All Course 1 Graduates To Date. Saw And Pressed Count Browsers That Showed Or Pressed The First Seat Card, Once Each,
                From Anonymous Telemetry. Seated Counts Graduates With A Club Arena Seat Taken After Graduating, And 20 Hands Counts
                Graduates Dealt Into 20 Hands Since Graduating, Read From The Shared Club Arena Tables.
                {data?.graduateFunnel?.sampled ? ` Seats And Hands Follow The ${Number(data.graduateFunnel.followed).toLocaleString('en-US')} Most Recent Graduates.` : ''}
              </p>
              {graduateSteps.length === 0 ? (
                <p style={S.emptyText}>The Graduate Funnel Could Not Be Loaded.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={S.tableWrap} tabIndex={0} role="region" aria-label="Graduate First Seat Funnel Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Step</th>
                        <th style={S.thRight}>Count</th>
                        <th style={S.thRight}>Step</th>
                        <th style={S.thRight}>Of Graduates</th>
                      </tr>
                    </thead>
                    <tbody>
                      {graduateSteps.map((step) => (
                        <tr key={step.key} data-graduate-step={step.key}>
                          <td style={S.td}><div style={S.cellPrimary}>{step.label}</div><div style={S.cellSub}>{step.unit}</div></td>
                          <td style={S.tdRight}>{Number(step.count).toLocaleString('en-US')}</td>
                          <td style={S.tdRight}>{step.order === 1 ? '-' : `${step.stepConversionPct}%`}</td>
                          <td style={S.tdRight}>{step.overallConversionPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Course 1 Completion And Drop-Off */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Course 1 Completion And Drop-Off">
              <h2 style={S.h2}>Course 1 Completion And Drop-Off</h2>
              <p style={S.sectionNote}>
                All Learners To Date, Across Every Course 1 Lesson. Lost Counts Learners Who Stalled Inside A Lesson Or Finished It
                And Never Opened The Next One.
              </p>
              {!course1 ? (
                <p style={S.emptyText}>The Course 1 Summary Could Not Be Loaded.</p>
              ) : (
                <div style={S.kpiGrid} data-course1-summary="">
                  <div className={consoleStyles.metric} style={S.statCard}>
                    <div style={S.statLabel}>Started Lesson 1</div>
                    <div style={S.statValue}>{Number(course1.startedFirst).toLocaleString('en-US')}</div>
                    <div style={S.statSub}>{countLabel(course1.lessons, 'Lesson')} In Course 1</div>
                  </div>
                  <div className={consoleStyles.metric} style={S.statCard}>
                    <div style={S.statLabel}>Completed The Last Lesson</div>
                    <div style={S.statValue}>{Number(course1.completedLast).toLocaleString('en-US')}</div>
                    <div style={S.statSub}>{course1.throughPct}% Of Lesson 1 Starters</div>
                  </div>
                  <div className={consoleStyles.metric} style={S.statCard}>
                    <div style={S.statLabel}>Lesson Completion</div>
                    <div style={S.statValue}>{course1.lessonCompletionPct}%</div>
                    <div style={S.statSub}>Completed Over Reached, Every Lesson</div>
                  </div>
                  {course1.biggestLosses.map((row) => (
                    <div key={row.lessonId} className={consoleStyles.metric} style={S.statCard}>
                      <div style={S.statLabel}>Lesson {row.order} Loses</div>
                      <div style={{ ...S.statValue, color: '#F87171' }}>{countLabel(row.lost, 'Learner')}</div>
                      <div style={S.statSub}>{row.title} · {row.lostPct}% Of Those Who Reached It</div>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Most Confusing Pages: First-Answer Wrong Rate */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Most Confusing Pages By Wrong Answers">
              <h2 style={S.h2}>Most Confusing Pages: Wrong Answers ({countLabel(days, 'Day')})</h2>
              <p style={S.sectionNote}>
                The First Answer To Each Reader Page Question Or Activity, From Anonymous Reader Telemetry. A Page Needs
                {' '}{countLabel(wrongAnswers?.minAnswers || 10, 'Answer')} Before It Is Ranked
                {wrongAnswers?.belowSampleCount > 0 ? `; ${countLabel(wrongAnswers.belowSampleCount, 'Page')} Below That Are Left Out` : ''}.
              </p>
              {wrongAnswerPages.length === 0 ? (
                <p style={S.emptyText}>No Reader Page Has Enough Answers In This Range Yet.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={{ ...S.tableWrap, ...S.tallTable }} tabIndex={0} role="region" aria-label="Most Confusing Pages By Wrong Answers Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Lesson Page</th>
                        <th style={S.thRight}>Views</th>
                        <th style={S.thRight}>Answers</th>
                        <th style={S.thRight}>Wrong First Try</th>
                      </tr>
                    </thead>
                    <tbody>
                      {wrongAnswerPages.map((row) => (
                        <tr key={`${row.lessonId}-${row.page}`}>
                          <td style={S.td}>
                            <div data-user-content="true" style={S.cellPrimary}>{row.lessonTitle} · Page {row.page}{row.pageCount ? ` Of ${row.pageCount}` : ''}</div>
                            <div style={S.cellSub}>{row.course}{row.pageTitle ? ` · ${row.pageTitle}` : ''} · <code>{row.lessonId}</code></div>
                          </td>
                          <td style={S.tdRight}>{Number(row.views).toLocaleString('en-US')}</td>
                          <td style={S.tdRight}>{Number(row.answers).toLocaleString('en-US')}</td>
                          <td style={{ ...S.tdRight, color: '#FCA5A5', fontWeight: 800 }}>{row.wrongRatePct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Most Confusing Pages: Where Learners Stop And Do Not Return */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Most Confusing Pages By Stops">
              <h2 style={S.h2}>Most Confusing Pages: Last Page Before Leaving</h2>
              <p style={S.sectionNote}>
                All Learners To Date. A Learner Whose Latest Lesson Record Is {countLabel(stopReport?.stopAfterDays || 7, 'Day')} Old Or More
                Has Stopped On That Page; Learners Who Finished That Course Are Not Counted. Rate Is Stops Over Learners Who Reached The Page,
                With At Least {countLabel(stopReport?.minReached || 5, 'Learner')} Reaching It.
                {stopReport ? ` ${countLabel(stopReport.stoppedLearners, 'Learner')} Stopped Of ${countLabel(stopReport.learnersWithProgress, 'Learner')} With Progress.` : ''}
              </p>
              {stopPages.length === 0 ? (
                <p style={S.emptyText}>No Reader Page Has Enough Learners To Rank Yet.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={{ ...S.tableWrap, ...S.tallTable }} tabIndex={0} role="region" aria-label="Most Confusing Pages By Stops Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Lesson Page</th>
                        <th style={S.thRight}>Reached</th>
                        <th style={S.thRight}>Stopped</th>
                        <th style={S.thRight}>Stop Rate</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stopPages.map((row) => (
                        <tr key={`${row.lessonId}-${row.page}`}>
                          <td style={S.td}>
                            <div data-user-content="true" style={S.cellPrimary}>
                              {row.lessonTitle} · {row.endOfLesson ? 'After The Last Page' : `Page ${row.page}${row.pageCount ? ` Of ${row.pageCount}` : ''}`}
                            </div>
                            <div style={S.cellSub}>{row.course}{row.pageTitle ? ` · ${row.pageTitle}` : ''} · <code>{row.lessonId}</code></div>
                          </td>
                          <td style={S.tdRight}>{Number(row.reached).toLocaleString('en-US')}</td>
                          <td style={S.tdRight}>{Number(row.stopped).toLocaleString('en-US')}</td>
                          <td style={{ ...S.tdRight, color: '#F87171', fontWeight: 800 }}>{row.stopRatePct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Top Questions By Page: what learners ask through Ask About This Page */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Top Questions By Page">
              <h2 style={S.h2}>Top Questions By Page ({countLabel(days, 'Day')})</h2>
              <p style={S.sectionNote}>
                What Learners Asked Through Ask About This Page, Ranked By Reader Page. No Personal Data Is Kept: No Account,
                Email Or Address, And Emails, Phone Numbers And Links Are Removed From The Text Before It Is Stored.
                {topQuestions ? ` ${countLabel(topQuestions.totalQuestions || 0, 'Question')} On ${countLabel(topQuestions.pageCount || 0, 'Page')}.` : ''}
              </p>
              {topQuestionPages.length === 0 ? (
                <p style={S.emptyText}>No Questions Have Been Asked In This Range Yet.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={{ ...S.tableWrap, ...S.tallTable }} tabIndex={0} role="region" aria-label="Top Questions By Page Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Lesson Page And Most Asked Questions</th>
                        <th style={S.thRight}>Asked</th>
                        <th style={S.thRight}>Not Answered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {topQuestionPages.map((row) => (
                        <tr key={`${row.lessonId}-${row.page}`}>
                          <td style={S.td}>
                            <div data-user-content="true" style={S.cellPrimary}>{row.lessonTitle} · Page {row.page}{row.pageCount ? ` Of ${row.pageCount}` : ''}</div>
                            <div style={S.cellSub}>{row.course}{row.pageTitle ? ` · ${row.pageTitle}` : ''} · <code>{row.lessonId}</code></div>
                            <ol style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                              {(row.questions || []).map((q) => (
                                <li key={q.text} style={S.cellSub}>
                                  <span data-user-content="true">{q.text}</span>
                                  {` · ${countLabel(q.count, 'Time')}`}{q.unanswered > 0 ? ` · ${q.unanswered} Not Answered` : ''}
                                </li>
                              ))}
                            </ol>
                          </td>
                          <td style={S.tdRight}>{Number(row.asked).toLocaleString('en-US')}</td>
                          <td style={{ ...S.tdRight, color: row.unanswered > 0 ? '#FCA5A5' : undefined, fontWeight: 800 }}>
                            {Number(row.unanswered).toLocaleString('en-US')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Owner Learning Report: Where Learners Stop */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Where Learners Stop">
              <h2 style={S.h2}>Where Learners Stop</h2>
              <p style={S.sectionNote}>
                Every Lesson In Course Order. Reached And Completed Count Learners With A Saved Lesson Record (All Time).
                Stopped After Counts Learners Who Completed The Lesson But Never Opened The Next One.
                {learningReport?.sampled ? ' Counts Come From A Capped Sample.' : ''}
              </p>
              {!learningReport ? (
                <p style={S.emptyText}>The Learning Report Could Not Be Loaded.</p>
              ) : (
                <>
                  {biggestStops.length > 0 && (
                    <div style={S.kpiGrid}>
                      {biggestStops.map((row) => (
                        <div key={row.lessonId} className={consoleStyles.metric} style={S.statCard}>
                          <div style={S.statLabel}>Lesson {row.order} Stop</div>
                          <div style={{ ...S.statValue, color: '#F87171' }}>{row.dropOffPct}%</div>
                          <div style={S.statSub}>
                            {row.title} · {countLabel(row.stoppedAfter, 'Learner')} Stopped
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className={consoleStyles.tableWell} style={{ ...S.tableWrap, ...S.tallTable, marginTop: 12 }} tabIndex={0} role="region" aria-label="Lesson By Lesson Funnel Table">
                    <table style={S.table}>
                      <thead>
                        <tr>
                          <th style={S.thRight}>No.</th>
                          <th style={S.th}>Lesson</th>
                          <th style={S.thRight}>Reached</th>
                          <th style={S.thRight}>Completed</th>
                          <th style={S.thRight}>Stopped After</th>
                          <th style={S.thRight}>Drop-Off</th>
                        </tr>
                      </thead>
                      <tbody>
                        {lessonFunnel.map((row) => (
                          <tr key={row.lessonId}>
                            <td style={S.tdRight}>{row.order}</td>
                            <td style={S.td}>
                              <div style={S.cellPrimary}>{row.title}</div>
                              <div style={S.cellSub}>{row.courseTitle}</div>
                            </td>
                            <td style={S.tdRight}>{Number(row.reached).toLocaleString('en-US')}</td>
                            <td style={S.tdRight}>
                              {Number(row.completed).toLocaleString('en-US')} ({row.completionPct}%)
                            </td>
                            <td style={S.tdRight}>{row.dropOffPct == null ? '-' : Number(row.stoppedAfter).toLocaleString('en-US')}</td>
                            <td style={S.tdRight}>{row.dropOffPct == null ? '-' : `${row.dropOffPct}%`}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </section>

            {/* Owner Learning Report: Most-Missed Graded Questions */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Most-Missed Graded Questions">
              <h2 style={S.h2}>Most-Missed Graded Questions ({countLabel(days, 'Day')})</h2>
              <p style={S.sectionNote}>
                Current Question Bank Only, Warm-Ups Excluded. A Question Needs {countLabel(missed?.minAnswers || 5, 'Answer')} Before It Is Ranked.
                {missed?.staleAnswersExcluded > 0
                  ? ` ${countLabel(missed.staleAnswersExcluded, 'Answer')} To Older Question Versions Left Out.`
                  : ''}
              </p>
              {missedQuestions.length === 0 ? (
                <p style={S.emptyText}>No Graded Question Has Enough Answers In This Range Yet.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={{ ...S.tableWrap, ...S.tallTable }} tabIndex={0} role="region" aria-label="Most-Missed Graded Questions Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Question</th>
                        <th style={S.th}>Review Lesson</th>
                        <th style={S.thRight}>Answers</th>
                        <th style={S.thRight}>Miss Rate</th>
                        <th style={S.thRight}>In Vault</th>
                      </tr>
                    </thead>
                    <tbody>
                      {missedQuestions.map((q) => (
                        <tr key={q.questionId}>
                          <td style={S.td}>
                            <div data-user-content="true" style={S.cellPrimary}>{q.prompt}</div>
                            <div style={S.cellSub}><code>{q.questionId}</code></div>
                          </td>
                          <td style={S.td}>
                            <div data-user-content="true" style={S.cellPrimary}>{q.reviewLessonTitle || '-'}</div>
                            <div style={S.cellSub}>{q.reviewLessonId || ''}</div>
                          </td>
                          <td style={S.tdRight}>{Number(q.attempts).toLocaleString('en-US')}</td>
                          <td style={{ ...S.tdRight, color: '#FCA5A5', fontWeight: 800 }}>{q.missRatePct}%</td>
                          <td style={S.tdRight}>{Number(q.openVaultCards).toLocaleString('en-US')}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Phase 1-5 Funnel Drop-Off */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Phase 1 To 5 Funnel Drop-Off">
              <h2 style={S.h2}>Phase 1-5 Funnel Drop-Off</h2>
              <div style={S.barList}>
                {phaseDropoff.map((phase) => {
                  const total = Number(phase.totalEvents || 0);
                  const pctWidth = total > 0 ? Math.max(4, Math.round((total / maxPhaseTotal) * 100)) : 0;
                  return (
                    <div key={phase.phaseId} style={S.barRow}>
                      <div style={S.barHeader}>
                        <span style={S.barLabel}>{phase.title}</span>
                        <span style={S.barMeta}>
                          {countLabel(total, 'Event')} · {countLabel(phase.lessonViews, 'View')} ·{' '}
                          {countLabel(phase.lessonCompletions, 'Completion')} ·{' '}
                          {countLabel(phase.labRuns, 'Lab Run')}
                        </span>
                      </div>
                      <div style={S.barTrack}>
                        <div style={{ ...S.barFill, width: `${pctWidth}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Top Courses & Interactive Lab Breakdown */}
            <div style={S.twoColGrid} className={consoleStyles.responsiveGrid}>
              <section className={consoleStyles.panel} style={S.section} aria-label="Top Courses">
                <h2 style={S.h2}>Top Courses</h2>
                {topCourses.length === 0 ? (
                  <p style={S.emptyText}>No Course Funnel Events Recorded In This Range.</p>
                ) : (
                  <div className={consoleStyles.tableWell} style={S.tableWrap} tabIndex={0} role="region" aria-label="Top Courses Table">
                    <table style={S.table}>
                      <thead>
                        <tr>
                          <th style={S.th}>Course</th>
                          <th style={S.th}>Phase</th>
                          <th style={S.thRight}>Views</th>
                          <th style={S.thRight}>Completed</th>
                          <th style={S.thRight}>Rate</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topCourses.map((course) => (
                          <tr key={course.courseId}>
                            <td style={S.td}>
                              <div style={S.cellPrimary}>{course.title}</div>
                              <div style={S.cellSub}>{course.courseId}</div>
                            </td>
                            <td style={S.td}>{course.phaseId}</td>
                            <td style={S.tdRight}>{Number(course.lessonViews).toLocaleString('en-US')}</td>
                            <td style={S.tdRight}>{Number(course.lessonCompletions).toLocaleString('en-US')}</td>
                            <td style={S.tdRight}>{course.completionPct}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className={consoleStyles.panel} style={S.section} aria-label="Interactive Lab Breakdown">
                <h2 style={S.h2}>Interactive Lab Breakdown</h2>
                {topLabs.length === 0 ? (
                  <p style={S.emptyText}>No Interactive Lab Runs Recorded In This Range.</p>
                ) : (
                  <div className={consoleStyles.tableWell} style={S.tableWrap} tabIndex={0} role="region" aria-label="Interactive Lab Breakdown Table">
                    <table style={S.table}>
                      <thead>
                        <tr>
                          <th style={S.th}>Lab ID</th>
                          <th style={S.thRight}>Runs</th>
                          <th style={S.thRight}>Avg Sec</th>
                          <th style={S.th}>Results</th>
                        </tr>
                      </thead>
                      <tbody>
                        {topLabs.map((lab) => (
                          <tr key={lab.labId}>
                            <td style={S.td}>
                              <code>{lab.labId}</code>
                            </td>
                            <td style={S.tdRight}>{Number(lab.totalRuns).toLocaleString('en-US')}</td>
                            <td style={S.tdRight}>{Number(lab.avgDurationSec || 0)}s</td>
                            <td style={S.td}>{formatResultSummary(lab.results)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>

            {/* Recent Signed Friend Duels & Rematch Leaderboard */}
            <section className={consoleStyles.panel} style={S.section} aria-label="Recent Signed Friend Duels">
              <h2 style={S.h2}>Recent Signed Friend Duels &amp; Rematch Leaderboard</h2>
              {recentDuels.length === 0 ? (
                <p style={S.emptyText}>No Signed Friend Duels Created Yet.</p>
              ) : (
                <div className={consoleStyles.tableWell} style={S.tableWrap} tabIndex={0} role="region" aria-label="Recent Signed Friend Duels Table">
                  <table style={S.table}>
                    <thead>
                      <tr>
                        <th style={S.th}>Duel Code</th>
                        <th style={S.th}>Creator</th>
                        <th style={S.th}>Mode</th>
                        <th style={S.thRight}>Creator Score</th>
                        <th style={S.thRight}>Rematches</th>
                        <th style={S.thRight}>Best Challenger</th>
                        <th style={S.th}>Created</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentDuels.map((duel) => (
                        <tr key={duel.code}>
                          <td style={S.td}>
                            <Link
                              href={`/hub/training/academy/duel/${encodeURIComponent(duel.code)}`}
                              style={S.codeLink}
                            >
                              {duel.code}
                            </Link>
                          </td>
                          <td style={S.td}>{duel.creatorName}</td>
                          <td style={S.td}>
                            <span style={S.modeBadge}>
                              {duel.mode === 'floor' ? 'Floor Ruling' : 'Showdown'}
                            </span>
                          </td>
                          <td style={S.tdRight}>
                            {duel.score}/{duel.total}
                          </td>
                          <td style={S.tdRight}>{Number(duel.rematchCount).toLocaleString('en-US')}</td>
                          <td style={S.tdRight}>
                            {duel.bestChallengerScore !== null
                              ? `${duel.bestChallengerScore}/${duel.total}`
                              : '-'}
                          </td>
                          <td style={S.td}>{formatDateTime(duel.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}

const S = {
  page: {
    minHeight: '100vh',
    padding: 'clamp(14px, 4vw, 28px)',
    maxWidth: 1280,
    margin: '0 auto',
    boxSizing: 'border-box',
    color: '#EAF4F7',
  },
  header: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 16,
    marginBottom: 24,
  },
  eyebrow: {
    fontSize: 12,
    fontWeight: 800,
    letterSpacing: '0.14em',
    color: '#38BDF8',
    marginBottom: 4,
  },
  h1: {
    fontSize: 28,
    fontWeight: 800,
    margin: '0 0 6px',
    color: '#F8FAFC',
  },
  h2: {
    fontSize: 16,
    fontWeight: 800,
    margin: '0 0 14px',
    color: '#F8FAFC',
    letterSpacing: '0.02em',
  },
  subtitle: {
    fontSize: 13,
    color: '#94A3B8',
    margin: '0 0 8px',
  },
  navLinks: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    fontSize: 13,
  },
  dot: {
    color: '#64748B',
  },
  link: {
    color: '#00D4FF',
    textDecoration: 'none',
    fontWeight: 600,
  },
  controls: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 10,
  },
  rangeGroup: {
    display: 'inline-flex',
    border: '1px solid rgba(56, 189, 248, 0.35)',
    borderRadius: 4,
    overflow: 'hidden',
    background: '#06121C',
  },
  rangeBtn: {
    minHeight: 44,
    padding: '0 14px',
    border: 'none',
    background: 'transparent',
    color: '#CBD5E1',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  rangeBtnActive: {
    minHeight: 44,
    padding: '0 14px',
    border: 'none',
    background: 'rgba(0, 212, 255, 0.2)',
    color: '#00D4FF',
    fontSize: 13,
    fontWeight: 800,
    cursor: 'pointer',
  },
  refreshBtn: {
    minHeight: 44,
    padding: '0 16px',
    borderRadius: 4,
    border: '1px solid #00D4FF',
    background: 'rgba(0, 212, 255, 0.14)',
    color: '#F8FAFC',
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  primaryCta: {
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 44,
    padding: '0 18px',
    borderRadius: 4,
    background: '#00D4FF',
    color: '#04101B',
    fontWeight: 800,
    fontSize: 13,
    textDecoration: 'none',
    marginTop: 8,
  },
  section: {
    marginBottom: 22,
    padding: 20,
    minWidth: 0,
  },
  warnBanner: {
    marginBottom: 18,
    padding: '12px 16px',
    fontSize: 13,
    color: '#BAE6FD',
  },
  stateText: {
    fontSize: 14,
    color: '#CBD5E1',
    margin: '0 0 10px',
  },
  errText: {
    fontSize: 14,
    color: '#FCA5A5',
    margin: '0 0 12px',
  },
  sectionNote: {
    fontSize: 13,
    color: '#94A3B8',
    margin: '0 0 12px',
    lineHeight: 1.5,
  },
  tallTable: {
    maxHeight: 520,
    overflowY: 'auto',
  },
  emptyText: {
    fontSize: 13,
    color: '#94A3B8',
    margin: 0,
  },
  kpiGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
    gap: 12,
  },
  statCard: {
    padding: 16,
    minWidth: 0,
  },
  statLabel: {
    fontSize: 12,
    fontWeight: 700,
    letterSpacing: '0.08em',
    textTransform: 'uppercase',
    color: '#94A3B8',
  },
  statValue: {
    fontSize: 28,
    fontWeight: 800,
    marginTop: 6,
    color: '#F8FAFC',
    fontVariantNumeric: 'tabular-nums',
  },
  statSub: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 4,
  },
  barList: {
    display: 'grid',
    gap: 14,
  },
  barRow: {
    display: 'grid',
    gap: 6,
  },
  barHeader: {
    display: 'flex',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 8,
    fontSize: 13,
  },
  barLabel: {
    fontWeight: 700,
    color: '#F8FAFC',
  },
  barMeta: {
    color: '#94A3B8',
    fontSize: 12,
    fontVariantNumeric: 'tabular-nums',
  },
  barTrack: {
    height: 12,
    background: 'rgba(15, 23, 42, 0.9)',
    border: '1px solid rgba(56, 189, 248, 0.25)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    background: 'linear-gradient(90deg, #0284C7 0%, #38BDF8 55%, #00D4FF 100%)',
    transition: 'width 200ms ease',
  },
  twoColGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
    gap: 20,
    alignItems: 'start',
  },
  tableWrap: {
    overflowX: 'auto',
    WebkitOverflowScrolling: 'touch',
    maxWidth: '100%',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: 13,
  },
  th: {
    textAlign: 'left',
    padding: '10px 12px',
    borderBottom: '1px solid rgba(138, 161, 172, 0.3)',
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  thRight: {
    textAlign: 'right',
    padding: '10px 12px',
    borderBottom: '1px solid rgba(138, 161, 172, 0.3)',
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: 700,
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
  },
  td: {
    padding: '10px 12px',
    borderBottom: '1px solid rgba(30, 41, 59, 0.7)',
    color: '#E2E8F0',
    verticalAlign: 'middle',
  },
  tdRight: {
    padding: '10px 12px',
    borderBottom: '1px solid rgba(30, 41, 59, 0.7)',
    color: '#E2E8F0',
    textAlign: 'right',
    fontVariantNumeric: 'tabular-nums',
    verticalAlign: 'middle',
  },
  cellPrimary: {
    fontWeight: 700,
    color: '#F8FAFC',
  },
  cellSub: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  codeLink: {
    color: '#00D4FF',
    fontWeight: 800,
    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
    textDecoration: 'none',
  },
  modeBadge: {
    display: 'inline-block',
    padding: '2px 8px',
    borderRadius: 3,
    fontSize: 12,
    fontWeight: 700,
    background: 'rgba(0, 212, 255, 0.14)',
    border: '1px solid rgba(0, 212, 255, 0.35)',
    color: '#BAE6FD',
  },
};
