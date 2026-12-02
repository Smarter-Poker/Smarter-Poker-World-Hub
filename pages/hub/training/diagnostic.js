/**
 * 5-MINUTE DIAGNOSTIC PLACEMENT & BB/100 LEAK RADAR
 * Route: /hub/training/diagnostic
 * Computes real `bb/100` EV-loss handicap by Position and Street from
 * `public.training_answers` and generates a 14-day personalized study plan.
 */
import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { authedFetch } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import at from '../../../src/styles/training/analysis-tools.module.css';

export default function DiagnosticPage() {
  useTrainingBus('diagnostic');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    authedFetch('/api/training/diagnostic', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => { if (json?.success) setData(json); })
      .catch(() => {})
      .finally(() => setLoading(false));
    return () => controller.abort();
  }, []);

  const lp = data?.leakProfile || null;

  return (
    <>
      <SEOHead
        title="GTO Diagnostic & Leak Index"
        description="Measure Your Exact BB/100 EV-Loss Handicap By Position And Street And Launch A Personalized 14-Day Poker Study Plan On Smarter.Poker."
        canonical="/hub/training/diagnostic"
      />
      <div className={at.shell}>
        <TrainingPageHead
          slug="training-weakness-scanner"
          title="GTO Diagnostic & Leak Index"
          note="Real BB/100 EV-Loss Handicap & Personalized 14-Day Study Plan"
        />
        <div className={at.page} data-training-diagnostic="true">
          <section className={`sd-panel ${at.panel}`}>
            <h2 className={at.sectionTitle}>5-Pillar Calibration Gauntlet</h2>
            <p className={at.small}>
              Complete 3 To 5 Hands In Each Pillar Below To Calibrate Your Exact Position And Street EV-Loss Profile.
            </p>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10 }}>
              {(data?.pillars || []).map((p) => (
                <Link
                  key={p.id}
                  href={`${p.recommendedRoute}?source=diagnostic`}
                  className="sd-button"
                  style={{ display: 'flex', flexDirection: 'column', gap: 4, textDecoration: 'none', alignItems: 'flex-start', padding: '10px 12px' }}
                >
                  <strong>{p.label}</strong>
                  <span className={at.small}>Launch Verified Arena →</span>
                </Link>
              ))}
            </div>
          </section>

          {!loading && lp && (
            <>
              <div className={`${at.metrics} ${at.metrics3}`}>
                <div className={`sd-metric ${at.metric}`}>
                  <span className={at.metricLabel}>Graded Hands</span>
                  <strong className={at.metricValue}>{lp.totalHands}</strong>
                </div>
                <div className={`sd-metric ${at.metric}`}>
                  <span className={at.metricLabel}>Overall Accuracy</span>
                  <strong className={at.metricValue} data-tone="ice">{lp.accuracyPct !== null ? `${lp.accuracyPct}%` : 'Unmeasured'}</strong>
                </div>
                <div className={`sd-metric ${at.metric}`}>
                  <span className={at.metricLabel}>Measured EV Leak Index</span>
                  <strong className={at.metricValue} data-tone="down">
                    {lp.evLossBbPer100 !== null ? `-${lp.evLossBbPer100} bb/100` : 'Play Solver Spots'}
                  </strong>
                </div>
              </div>

              {lp.byPosition?.length > 0 && (
                <section className={`sd-panel ${at.panel}`}>
                  <h2 className={at.sectionTitle}>Leak Breakdown By Position</h2>
                  <div className={at.list}>
                    {lp.byPosition.map((row) => (
                      <div key={row.key} className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                        <div className={at.barHead} style={{ margin: 0 }}>
                          <strong>{row.key} ({countLabel(row.hands, 'Hand')})</strong>
                          <span className={at.ice}>
                            {row.accuracyPct}% Accuracy{row.evLossBbPer100 !== null ? ` · -${row.evLossBbPer100} bb/100` : ''}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {lp.studyPlan?.length > 0 && (
                <section className={`sd-panel ${at.panel}`}>
                  <h2 className={at.sectionTitle}>Personalized 14-Day Study Plan</h2>
                  <div className={at.list}>
                    {lp.studyPlan.map((step) => (
                      <div key={`${step.dayRange}-${step.gameId}`} className={at.listRow} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                        <div>
                          <strong>{step.dayRange}: </strong>
                          <span>{step.focus}</span>
                        </div>
                        <Link href={step.href} className="sd-button sd-primary">
                          Train Now →
                        </Link>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </div>
      </div>
      <HubPageSummary page="training-diagnostic" />
    </>
  );
}
