/**
 * 5-MINUTE DIAGNOSTIC PLACEMENT & BB/100 LEAK RADAR
 * Route: /hub/training/diagnostic
 * Computes real `bb/100` EV-loss handicap by Position and Street from
 * `public.training_answers` and generates a 14-day personalized study plan.
 */
import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import { authedFetch, getFreshAccessToken } from '../../../src/lib/authUtils';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import { formatCoachDossierCsv, formatCoachDossierJson } from '../../../src/lib/training/wave9Logic.mjs';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import at from '../../../src/styles/training/analysis-tools.module.css';

const HEATMAP_STREET_GAME_IDS = Object.freeze({
  preflop: 'cash-001',
  flop: 'cash-002',
  turn: 'cash-024',
  river: 'cash-012',
});

const RADAR_PILLARS = [
  { id: 'preflop', label: 'Preflop', streetKey: 'preflop', academyHref: '/hub/poker-academy', academyTitle: 'Preflop Open, 3-Bet & Range Construction' },
  { id: 'flop', label: 'Flop C-Bet', streetKey: 'flop', academyHref: '/hub/poker-academy', academyTitle: 'Flop C-Betting & Board Texture Geometry' },
  { id: 'turn', label: 'Turn Barrel', streetKey: 'turn', academyHref: '/hub/poker-academy', academyTitle: 'Turn Barreling, Overbets & Delayed Lines' },
  { id: 'river', label: 'River Bluff-Catch', streetKey: 'river', academyHref: '/hub/poker-academy', academyTitle: 'River Polarization, Blockers & MDF Defense' },
  { id: 'icm', label: 'ICM / Short-Stack', streetKey: 'icm', academyHref: '/hub/poker-academy', academyTitle: 'MTT ICM Pressure & Final Table Survival' },
];

function downloadDossierFile(filename, mime, content) {
  if (typeof window === 'undefined') return;
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildAdaptiveStudyHref(step) {
  const baseHref = step?.href || `/hub/training/arena/${encodeURIComponent(step?.gameId || 'cash-002')}?level=1`;
  const [pathname, existingQuery] = String(baseHref).split('?');
  const params = new URLSearchParams(existingQuery || '');
  params.set('mode', 'adaptive');
  if (step?.street) params.set('street', String(step.street).toLowerCase());
  if (step?.position) params.set('position', String(step.position).toUpperCase());
  return `${pathname}?${params.toString()}`;
}

function PillarRadarChart({ axes }) {
  const cx = 170;
  const cy = 148;
  const maxR = 96;
  const n = axes.length;

  const pointAt = (index, ratio) => {
    const angle = -Math.PI / 2 + (2 * Math.PI * index) / n;
    return {
      x: +(cx + Math.cos(angle) * maxR * ratio).toFixed(2),
      y: +(cy + Math.sin(angle) * maxR * ratio).toFixed(2),
    };
  };

  const rings = [0.25, 0.5, 0.75, 1];
  const dataPoints = axes.map((axis, i) => {
    const pct = axis.accuracyPct !== null ? Math.max(8, Math.min(100, Number(axis.accuracyPct))) : 0;
    return pointAt(i, pct / 100);
  });
  const polygonStr = dataPoints.map((pt) => `${pt.x},${pt.y}`).join(' ');
  const untestedAxes = axes.filter((axis) => axis.accuracyPct === null);

  return (
    <div
      data-diagnostic-radar="true"
      style={{
        display: 'grid',
        gap: 10,
        justifyItems: 'center',
        padding: '12px 8px',
        background: 'rgba(15, 23, 42, 0.72)',
        border: '1px solid rgba(56, 189, 248, 0.25)',
        borderRadius: 8,
      }}
    >
      <svg
        viewBox="0 0 340 296"
        width="100%"
        style={{ maxWidth: 360, height: 'auto' }}
        role="img"
        aria-label={`5-Pillar GTO Accuracy Radar: ${axes.map((a) => `${a.label} ${a.accuracyPct !== null ? `${a.accuracyPct}%` : 'Unmeasured'}`).join(', ')}`}
      >
        {rings.map((ring) => {
          const pts = axes.map((_, i) => pointAt(i, ring)).map((pt) => `${pt.x},${pt.y}`).join(' ');
          return (
            <polygon
              key={ring}
              points={pts}
              fill="none"
              stroke="rgba(148, 163, 184, 0.24)"
              strokeWidth="1"
            />
          );
        })}

        {axes.map((axis, i) => {
          const outer = pointAt(i, 1);
          const labelPt = pointAt(i, 1.24);
          const anchor = Math.abs(labelPt.x - cx) < 14 ? 'middle' : labelPt.x > cx ? 'start' : 'end';
          return (
            <g key={axis.id}>
              <line x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke="rgba(148, 163, 184, 0.28)" strokeWidth="1" />
              <text
                x={labelPt.x}
                y={labelPt.y - 4}
                textAnchor={anchor}
                fill="#e2e8f0"
                fontSize="11"
                fontWeight="700"
              >
                {axis.label}
              </text>
              <text
                x={labelPt.x}
                y={labelPt.y + 10}
                textAnchor={anchor}
                fill={axis.accuracyPct !== null ? '#38bdf8' : '#94a3b8'}
                fontSize="10"
                fontWeight="700"
              >
                {axis.accuracyPct !== null ? `${axis.accuracyPct}%` : 'Not Tested Yet'}
              </text>
              <title>
                {axis.accuracyPct !== null
                  ? `${axis.label}: ${axis.accuracyPct}% Accuracy (${countLabel(axis.hands, 'Hand')})`
                  : `${axis.label}: Not Tested Yet (0 Hands)`}
              </title>
            </g>
          );
        })}

        <polygon
          points={polygonStr}
          fill="rgba(56, 189, 248, 0.24)"
          stroke="#38bdf8"
          strokeWidth="2.2"
        />

        {dataPoints.map((pt, i) => (
          <circle
            key={axes[i].id}
            cx={pt.x}
            cy={pt.y}
            r="4"
            fill={axes[i].accuracyPct === null ? '#64748b' : axes[i].accuracyPct >= 75 ? '#f4f8ff' : '#38bdf8'}
            stroke="#0f172a"
            strokeWidth="1.5"
          >
            <title>
              {axes[i].accuracyPct !== null
                ? `${axes[i].label}: ${axes[i].accuracyPct}%`
                : `${axes[i].label}: Not Tested Yet`}
            </title>
          </circle>
        ))}
      </svg>
      {untestedAxes.length > 0 && (
        <div
          data-untested-pillars="true"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center' }}
        >
          {untestedAxes.map((axis) => (
            <span
              key={axis.id}
              title={`${axis.label} Has 0 Tested Hands`}
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: '3px 8px',
                borderRadius: 6,
                background: 'rgba(148, 163, 184, 0.14)',
                border: '1px solid rgba(148, 163, 184, 0.35)',
                color: '#cbd5e1',
              }}
            >
              {axis.label}: Not Tested Yet
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export default function DiagnosticPage() {
  useTrainingBus('diagnostic');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [sm2Queue, setSm2Queue] = useState({ dueCount: 0, totalTrackedLeaks: 0, spots: [], loaded: false });
  const [roiAuth, setRoiAuth] = useState(false);
  const [roiData, setRoiData] = useState(null);
  const [roiLoading, setRoiLoading] = useState(false);
  const [shareCardCopied, setShareCardCopied] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    authedFetch('/api/training/diagnostic', { signal: controller.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((json) => {
        if (controller.signal.aborted) return;
        if (json?.success) {
          setData(json);
        } else {
          setLoadError('Unable To Load Diagnostic Telemetry Right Now.');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoadError('Unable To Reach The Diagnostic Service Right Now.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });

    (async () => {
      const token = await getFreshAccessToken();
      if (controller.signal.aborted || !token) return;
      setRoiAuth(true);
      setRoiLoading(true);
      authedFetch('/api/training/leak-review-queue', { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (controller.signal.aborted) return;
          if (json?.success) {
            setSm2Queue({
              dueCount: Number(json.dueCount || 0),
              totalTrackedLeaks: Number(json.totalTrackedLeaks || 0),
              spots: Array.isArray(json.spots) ? json.spots : [],
              loaded: true,
            });
          }
        })
        .catch(() => {});

      authedFetch('/api/training/roi-correlation', { signal: controller.signal })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => {
          if (controller.signal.aborted) return;
          if (json?.success) {
            setRoiData(json);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (!controller.signal.aborted) setRoiLoading(false);
        });
    })();

    return () => controller.abort();
  }, []);

  const lp = data?.leakProfile || null;
  const recentAnswers = Array.isArray(data?.recentAnswers) ? data.recentAnswers : [];
  const hasExportData = Boolean(lp && (recentAnswers.length > 0 || lp.byPosition?.length > 0));

  const radarAxes = useMemo(() => {
    const streetMap = new Map(
      (lp?.byStreet || []).map((row) => [String(row.key || '').toLowerCase(), row]),
    );
    const apiPillarMap = new Map(
      (data?.pillars || []).map((p) => [String(p.id || '').toLowerCase(), p]),
    );
    const icmSource = lp?.icmPillar || (() => {
      const mttRows = recentAnswers.filter((a) => /^(mtt|icm|sng|spin)/i.test(String(a?.gameId || '')));
      if (mttRows.length === 0) return null;
      const correctCount = mttRows.filter((a) => Boolean(a?.correct)).length;
      return {
        hands: mttRows.length,
        accuracyPct: +((correctCount / mttRows.length) * 100).toFixed(1),
      };
    })();
    return RADAR_PILLARS.map((pillar) => {
      const st = pillar.id === 'icm' ? icmSource : streetMap.get(pillar.streetKey);
      const apiP = apiPillarMap.get(pillar.id);
      const acc = st?.accuracyPct !== undefined && st?.accuracyPct !== null
        ? Number(st.accuracyPct)
        : apiP?.accuracyPct !== undefined && apiP?.accuracyPct !== null
          ? Number(apiP.accuracyPct)
          : null;
      const handsCount = Number(st?.hands || apiP?.hands || 0);
      return {
        ...pillar,
        accuracyPct: handsCount > 0 || acc !== null ? acc : null,
        hands: handsCount,
      };
    });
  }, [lp, data?.pillars, recentAnswers]);

  const weakestPillar = useMemo(() => {
    const measured = radarAxes.filter((a) => a.accuracyPct !== null);
    if (measured.length === 0) return radarAxes[1];
    return [...measured].sort((a, b) => a.accuracyPct - b.accuracyPct)[0];
  }, [radarAxes]);

  const sm2DrillHref = useMemo(() => {
    const topSpot = sm2Queue.spots?.[0];
    if (topSpot?.gameId) {
      const params = new URLSearchParams({
        level: '1',
        mode: 'adaptive',
        source: 'sm2-leak-review',
      });
      if (topSpot.street) params.set('street', String(topSpot.street).toLowerCase());
      if (topSpot.heroPosition) params.set('position', String(topSpot.heroPosition).toUpperCase());
      return `/hub/training/arena/${encodeURIComponent(topSpot.gameId)}?${params.toString()}`;
    }
    return '/hub/training/arena/cash-002?level=1&mode=adaptive&source=sm2-leak-review';
  }, [sm2Queue.spots]);

  const rollingEvTrendPoints = useMemo(() => {
    const cutoffMs = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const byDay = new Map();
    for (const ans of recentAnswers) {
      if (!ans?.answeredAt || ans.evLossBb === null || ans.evLossBb === undefined) continue;
      const ev = Number(ans.evLossBb);
      const ts = Date.parse(ans.answeredAt);
      if (!Number.isFinite(ev) || !Number.isFinite(ts) || ts < cutoffMs) continue;
      const dayKey = new Date(ts).toISOString().slice(0, 10);
      const bucket = byDay.get(dayKey) || { evSum: 0, hands: 0 };
      bucket.evSum += Math.max(0, ev);
      bucket.hands += 1;
      byDay.set(dayKey, bucket);
    }
    const dayPoints = [...byDay.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([dayKey, b]) => ({
        label: dayKey.slice(5),
        bb100: b.hands > 0 ? +((b.evSum / b.hands) * 100).toFixed(1) : 0,
        hands: b.hands,
      }));
    if (dayPoints.length >= 2) return dayPoints;

    const roiWeeks = Array.isArray(roiData?.weeks)
      ? roiData.weeks
      : Array.isArray(roiData?.weekly)
        ? roiData.weekly
        : [];
    return roiWeeks
      .map((wk, idx) => {
        const raw = wk?.evLossBbPer100 ?? (Number.isFinite(Number(wk?.avgEvLossBb)) ? Number(wk.avgEvLossBb) * 100 : null);
        if (raw === null || !Number.isFinite(Number(raw))) return null;
        return {
          label: String(wk.weekStart || wk.weekLabel || `W${idx + 1}`).slice(0, 10),
          bb100: +Math.max(0, Number(raw)).toFixed(1),
          hands: Number(wk.handsTrained ?? wk.hands ?? 0),
        };
      })
      .filter(Boolean);
  }, [recentAnswers, roiData]);

  const posStreetHeatmap = useMemo(() => {
    const positions = ['UTG', 'HJ', 'CO', 'BTN', 'SB', 'BB'];
    const streets = ['preflop', 'flop', 'turn', 'river'];
    const map = {};
    for (const p of positions) {
      for (const st of streets) {
        map[`${p}:${st}`] = { hands: 0, correct: 0, evSum: 0, measuredEv: 0 };
      }
    }
    for (const ans of recentAnswers) {
      const rawPos = String(ans?.heroPosition || '').toUpperCase();
      const pos = rawPos === 'MP' || rawPos === 'LJ' ? 'HJ' : rawPos;
      const st = String(ans?.street || '').toLowerCase();
      const key = `${pos}:${st}`;
      if (!map[key]) continue;
      map[key].hands += 1;
      if (ans.correct) map[key].correct += 1;
      if (ans.evLossBb !== null && ans.evLossBb !== undefined && Number.isFinite(Number(ans.evLossBb))) {
        map[key].evSum += Math.max(0, Number(ans.evLossBb));
        map[key].measuredEv += 1;
      }
    }
    return { positions, streets, map };
  }, [recentAnswers]);

  const diagnosticShareCardPath = useMemo(() => {
    const pillarById = Object.fromEntries(radarAxes.map((a) => [a.id, a.accuracyPct]));
    const params = new URLSearchParams({
      preflop: pillarById.preflop !== null && pillarById.preflop !== undefined ? String(Math.round(pillarById.preflop)) : '0',
      flop: pillarById.flop !== null && pillarById.flop !== undefined ? String(Math.round(pillarById.flop)) : '0',
      turn: pillarById.turn !== null && pillarById.turn !== undefined ? String(Math.round(pillarById.turn)) : '0',
      river: pillarById.river !== null && pillarById.river !== undefined ? String(Math.round(pillarById.river)) : '0',
      icm: pillarById.icm !== null && pillarById.icm !== undefined ? String(Math.round(pillarById.icm)) : '0',
      hands: String(Number(lp?.totalHands || 0)),
    });
    if (lp?.evLossBbPer100 !== null && lp?.evLossBbPer100 !== undefined && Number.isFinite(Number(lp.evLossBbPer100))) {
      const absLoss = Math.abs(Number(lp.evLossBbPer100));
      params.set('bb100', String(absLoss === 0 ? 0 : -absLoss));
    }
    return `/api/og/training-diagnostic-card?${params.toString()}`;
  }, [radarAxes, lp]);

  const handleCopyShareCard = async () => {
    const fullUrl = typeof window !== 'undefined'
      ? `${window.location.origin}${diagnosticShareCardPath}`
      : `https://smarter.poker${diagnosticShareCardPath}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(fullUrl);
        setShareCardCopied(true);
        window.setTimeout(() => setShareCardCopied(false), 2500);
      }
    } catch {
      setShareCardCopied(false);
    }
  };

  const buildDossierHands = () => {
    if (recentAnswers.length > 0) {
      return recentAnswers.map((a) => ({
        gameId: a.gameId || 'diagnostic',
        street: a.street || '',
        heroPosition: a.heroPosition || '',
        chosenAction: a.chosenAction || '',
        correct: Boolean(a.correct),
        evLossBb: a.evLossBb,
      }));
    }
    return (lp?.byPosition || []).map((row) => ({
      gameId: 'diagnostic',
      heroPosition: row.key,
      street: 'aggregate',
      hands: row.hands,
      accuracyPct: row.accuracyPct,
      evLossBbPer100: row.evLossBbPer100,
      correct: Number(row.accuracyPct || 0) >= 80,
      evLossBb: row.evLossBbPer100 !== null ? +(Number(row.evLossBbPer100) / 100).toFixed(4) : null,
    }));
  };

  return (
    <>
      <SEOHead
        title="GTO Diagnostic & Leak Index"
        description="Measure Your Exact BB/100 EV-Loss Handicap By Position And Street And Launch A Personalized 14-Day Poker Study Plan On Smarter.Poker."
        canonical="/hub/training/diagnostic"
        jsonLd={{
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'SoftwareApplication',
              name: 'Smarter.Poker GTO Diagnostic & Leak Index',
              applicationCategory: 'EducationalApplication',
              operatingSystem: 'Web, iOS, Android',
              url: 'https://smarter.poker/hub/training/diagnostic',
              description: 'Measure Your Exact BB/100 EV-Loss Handicap By Position And Street And Launch A Personalized 14-Day Poker Study Plan On Smarter.Poker.',
              offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
              publisher: { '@id': 'https://smarter.poker/#organization' },
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker' },
                { '@type': 'ListItem', position: 2, name: 'GTO Training', item: 'https://smarter.poker/hub/training' },
                { '@type': 'ListItem', position: 3, name: 'GTO Diagnostic & Leak Index', item: 'https://smarter.poker/hub/training/diagnostic' },
              ],
            },
          ],
        }}
      />
      <div className={at.shell}>
        <TrainingPageHead
          slug="training-weakness-scanner"
          title="GTO Diagnostic & Leak Index"
          note="Real BB/100 EV-Loss Handicap & Personalized 14-Day Study Plan"
        />
        <main className={at.page} data-training-diagnostic="true" aria-label="GTO Diagnostic & Leak Radar">
          <section className={`sd-panel ${at.panel}`} aria-labelledby="diagnostic-radar-heading">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <h2 id="diagnostic-radar-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
                  5-Pillar Calibration Gauntlet &amp; Skill Radar
                </h2>
                <p className={at.small} style={{ margin: 0 }}>
                  Complete 15 Adaptive Placement Hands Across All Five Solver Pillars To Benchmark Your Exact Position And Street EV-Loss Profile.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <button
                  type="button"
                  className="sd-button"
                  data-diagnostic-share-card="true"
                  onClick={handleCopyShareCard}
                >
                  {shareCardCopied ? '5-Pillar Scorecard Copied' : 'Share 5-Pillar Scorecard'}
                </button>
                <a
                  href={diagnosticShareCardPath}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="sd-button"
                  style={{ textDecoration: 'none' }}
                >
                  Preview Scorecard Card
                </a>
                <Link
                  href="/hub/training/arena/cash-002?level=1&mode=adaptive&hands=15&source=diagnostic-gauntlet"
                  className="sd-button sd-primary"
                  data-diagnostic-gauntlet-cta="true"
                  aria-label="Start 5-Min 15-Hand Placement Gauntlet"
                  style={{ textDecoration: 'none' }}
                >
                  Start 5-Min 15-Hand Placement Gauntlet →
                </Link>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 14, alignItems: 'center', marginTop: 10 }}>
              <PillarRadarChart axes={radarAxes} />

              <div style={{ display: 'grid', gap: 10 }}>
                <div
                  data-diagnostic-sm2-card="true"
                  style={{
                    padding: '12px 14px',
                    borderRadius: 8,
                    background: 'rgba(15, 23, 42, 0.78)',
                    border: '1px solid rgba(56, 189, 248, 0.3)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ color: '#e2e8f0', fontSize: 13 }}>SM-2 Spaced-Repetition Leak Queue</strong>
                    <span style={{ color: sm2Queue.dueCount > 0 ? '#38bdf8' : '#a5dcfb', fontWeight: 800, fontSize: 13 }}>
                      {sm2Queue.dueCount} Due Now
                    </span>
                  </div>
                  <p className={at.small} style={{ margin: 0 }}>
                    {sm2Queue.dueCount > 0
                      ? `You Have ${countLabel(sm2Queue.dueCount, 'Due Leak')} Scheduled For Spaced-Repetition Review Out Of ${sm2Queue.totalTrackedLeaks} Tracked Spots.`
                      : 'Sign In Or Complete Graded Drills To Populate Your SM-2 Leak Review Cadence.'}
                  </p>
                  <Link
                    href={sm2DrillHref}
                    className="sd-button sd-primary"
                    data-drill-sm2-leaks="true"
                    aria-label="Drill Due SM-2 Leaks"
                    style={{ textDecoration: 'none', justifySelf: 'start' }}
                  >
                    Drill Due SM-2 Leaks ({sm2Queue.dueCount}) →
                  </Link>
                </div>

                {weakestPillar && (
                  <div
                    data-diagnostic-academy-bridge="true"
                    style={{
                      padding: '12px 14px',
                      borderRadius: 8,
                      background: 'rgba(15, 23, 42, 0.72)',
                      border: '1px solid rgba(244, 248, 255, 0.28)',
                      display: 'grid',
                      gap: 6,
                    }}
                  >
                    <strong style={{ color: '#a5dcfb', fontSize: 12, textTransform: 'uppercase', letterSpacing: 0.6 }}>
                      Recommended Poker Academy Course ({weakestPillar.label})
                    </strong>
                    <span style={{ color: '#e2e8f0', fontSize: 13, fontWeight: 700 }}>{weakestPillar.academyTitle}</span>
                    <Link
                      href={weakestPillar.academyHref}
                      className="sd-button"
                      aria-label={`Open Poker Academy Course For ${weakestPillar.label}`}
                      style={{ textDecoration: 'none', justifySelf: 'start' }}
                    >
                      Open Poker Academy Course →
                    </Link>
                  </div>
                )}
              </div>
            </div>

            <div
              role="list"
              aria-label="Diagnostic Pillar Quick Launchers"
              style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 10, marginTop: 12 }}
            >
              {(data?.pillars || []).map((p) => (
                <Link
                  key={p.id}
                  role="listitem"
                  href={`${p.recommendedRoute}${String(p.recommendedRoute || '').includes('?') ? '&' : '?'}source=diagnostic&mode=adaptive`}
                  className="sd-button"
                  aria-label={`Launch ${p.label} Calibration Arena`}
                  style={{ display: 'flex', flexDirection: 'column', gap: 4, textDecoration: 'none', alignItems: 'flex-start', padding: '10px 12px' }}
                >
                  <strong>{p.label}</strong>
                  <span className={at.small}>Launch Verified Arena →</span>
                </Link>
              ))}
            </div>
          </section>

          {/* 30-Day Rolling BB/100 EV-Loss SVG Trendline */}
          <section
            className={`sd-panel ${at.panel}`}
            data-diagnostic-ev-trend="true"
            aria-labelledby="diagnostic-ev-trend-heading"
          >
            <h2 id="diagnostic-ev-trend-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
              30-Day Rolling BB/100 EV-Loss Trendline
            </h2>
            <p className={at.small} style={{ margin: 0 }}>
              Tracks Your Verified Daily Solver EV-Loss Rate (Lower Is Stronger). Only Real Server-Audited Days Are Plotted.
            </p>
            {rollingEvTrendPoints.length < 2 ? (
              <p className={at.small} style={{ marginTop: 10, color: '#94A3B8' }}>
                Complete Verified Solver Drills Across At Least 2 Days Within 30 Days To Render Your Rolling BB/100 EV-Loss Trendline.
              </p>
            ) : (() => {
              const w = 520;
              const h = 180;
              const padL = 46;
              const padR = 18;
              const padT = 18;
              const padB = 30;
              const plotW = w - padL - padR;
              const plotH = h - padT - padB;
              const maxVal = Math.max(5, ...rollingEvTrendPoints.map((p) => p.bb100));
              const pts = rollingEvTrendPoints.map((pt, idx) => ({
                ...pt,
                x: +(padL + (idx / Math.max(1, rollingEvTrendPoints.length - 1)) * plotW).toFixed(1),
                y: +(padT + plotH - (pt.bb100 / maxVal) * plotH).toFixed(1),
              }));
              const polyline = pts.map((p) => `${p.x},${p.y}`).join(' ');
              return (
                <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: 'rgba(15, 23, 42, 0.78)', border: '1px solid rgba(56, 189, 248, 0.25)' }}>
                  <svg
                    viewBox={`0 0 ${w} ${h}`}
                    width="100%"
                    style={{ maxWidth: 680, height: 'auto', display: 'block' }}
                    role="img"
                    aria-label="30-Day Rolling BB/100 EV-Loss Trendline"
                  >
                    {[0, 0.5, 1].map((frac) => {
                      const y = +(padT + plotH - frac * plotH).toFixed(1);
                      const labelVal = (frac * maxVal).toFixed(1);
                      return (
                        <g key={frac}>
                          <line x1={padL} y1={y} x2={w - padR} y2={y} stroke="rgba(148, 163, 184, 0.22)" strokeWidth="1" />
                          <text x={padL - 6} y={y + 4} textAnchor="end" fill="#94A3B8" fontSize="12">{labelVal}</text>
                        </g>
                      );
                    })}
                    <polyline fill="none" stroke="#00D4FF" strokeWidth="2.5" points={polyline} />
                    {pts.map((p, idx) => (
                      <g key={`${p.label}-${idx}`}>
                        <circle cx={p.x} cy={p.y} r="4" fill="#38BDF8" stroke="#0f172a" strokeWidth="1.5">
                          <title>{`${p.label}: -${p.bb100} BB/100 (${countLabel(p.hands, 'Hand')})`}</title>
                        </circle>
                        {(idx === 0 || idx === pts.length - 1 || idx % Math.max(1, Math.ceil(pts.length / 5)) === 0) && (
                          <text x={p.x} y={h - 8} textAnchor="middle" fill="#94A3B8" fontSize="12">{p.label}</text>
                        )}
                      </g>
                    ))}
                  </svg>
                </div>
              );
            })()}
          </section>

          {/* Clickable 6-Position x 4-Street Weakness Heatmap */}
          <section
            className={`sd-panel ${at.panel}`}
            data-diagnostic-pos-street-heatmap="true"
            aria-labelledby="diagnostic-pos-street-heading"
          >
            <h2 id="diagnostic-pos-street-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
              6-Position By 4-Street Weakness Heatmap
            </h2>
            <p className={at.small} style={{ margin: 0 }}>
              Click Any Position And Street Cell To Launch A Targeted 10-Hand Adaptive Arena Drill For That Exact Node.
            </p>
            <div style={{ overflowX: 'auto', marginTop: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '64px repeat(4, minmax(90px, 1fr))', gap: 6, minWidth: 440, alignItems: 'center' }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8' }}>Pos</div>
                {posStreetHeatmap.streets.map((st) => (
                  <div key={st} style={{ fontSize: 12, fontWeight: 800, color: '#E4E6EB', textAlign: 'center', textTransform: 'capitalize' }}>
                    {st}
                  </div>
                ))}
                {posStreetHeatmap.positions.map((pos) => (
                  <React.Fragment key={pos}>
                    <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8' }}>{pos}</div>
                    {posStreetHeatmap.streets.map((st) => {
                      const cell = posStreetHeatmap.map[`${pos}:${st}`];
                      const acc = cell.hands > 0 ? Math.round((cell.correct / cell.hands) * 100) : null;
                      const bg = acc === null
                        ? 'rgba(15, 23, 42, 0.72)'
                        : acc >= 80
                          ? 'rgba(244, 248, 255, 0.24)'
                          : acc >= 60
                            ? 'rgba(56, 189, 248, 0.22)'
                            : 'rgba(239, 68, 68, 0.28)';
                      const border = acc === null
                        ? '1px solid rgba(148, 163, 184, 0.22)'
                        : acc >= 80
                          ? '1px solid #F4F8FF'
                          : acc >= 60
                            ? '1px solid #38BDF8'
                            : '1px solid #EF4444';
                      const heatmapGameId = HEATMAP_STREET_GAME_IDS[st] || 'cash-002';
                      return (
                        <Link
                          key={`${pos}-${st}`}
                          href={`/hub/training/arena/${encodeURIComponent(heatmapGameId)}?level=1&mode=adaptive&hands=10&position=${encodeURIComponent(pos)}&street=${encodeURIComponent(st)}`}
                          style={{
                            display: 'grid',
                            gap: 2,
                            padding: '8px 6px',
                            borderRadius: 6,
                            background: bg,
                            border,
                            color: '#E4E6EB',
                            textDecoration: 'none',
                            textAlign: 'center',
                            fontSize: 12,
                          }}
                        >
                          <strong style={{ fontSize: 13 }}>{acc !== null ? `${acc}%` : 'Drill'}</strong>
                          <span style={{ fontSize: 12, color: '#94A3B8' }}>
                            {cell.hands > 0 ? countLabel(cell.hands, 'Hand') : '0 Hands'}
                          </span>
                        </Link>
                      );
                    })}
                  </React.Fragment>
                ))}
              </div>
            </div>
          </section>

          {/* Bankroll Manager & Training ROI Correlation */}
          <section
            className={`sd-panel ${at.panel}`}
            data-training-bankroll-roi="true"
            aria-labelledby="diagnostic-roi-heading"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div>
                <h2 id="diagnostic-roi-heading" className={at.sectionTitle} style={{ marginBottom: 4 }}>
                  Bankroll Manager &amp; Training ROI Correlation
                </h2>
                <p className={at.small} style={{ margin: 0 }}>
                  Track How Weekly Solver EV-Loss Burn-Down Correlates Against Your Real Bankroll Manager Net USD Trend.
                </p>
              </div>
              <Link
                href="/hub/bankroll-manager"
                className="sd-button"
                style={{ textDecoration: 'none' }}
              >
                Open Bankroll Manager →
              </Link>
            </div>

            {!roiAuth ? (
              <div
                style={{
                  display: 'grid',
                  gap: 10,
                  padding: '12px 14px',
                  borderRadius: 8,
                  background: 'rgba(15, 23, 42, 0.72)',
                  border: '1px solid rgba(56, 189, 248, 0.25)',
                }}
              >
                <p className={at.small} style={{ margin: 0, color: '#cbd5e1' }}>
                  Sign In To Link Your Verified Training EV-Loss Burn-Down With Weekly Bankroll Net Results. Verified Session Telemetry Appears Once You Sign In.
                </p>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                  <Link
                    href="/auth/login?redirect=/hub/training/diagnostic"
                    className="sd-button sd-primary"
                    style={{ textDecoration: 'none' }}
                  >
                    Sign In To View Bankroll ROI
                  </Link>
                  <span style={{ fontSize: 12, color: '#94a3b8' }}>
                    Tracks Weekly EV-Loss (BB/100) Vs. Bankroll Net ($USD)
                  </span>
                </div>
              </div>
            ) : roiLoading ? (
              <p className={at.small} aria-live="polite">Loading Weekly Training EV Vs. Bankroll ROI Correlation...</p>
            ) : (() => {
              const weeks = Array.isArray(roiData?.weeks)
                ? roiData.weeks
                : Array.isArray(roiData?.weekly)
                  ? roiData.weekly
                  : Array.isArray(roiData?.series)
                    ? roiData.series
                    : [];
              const summary = roiData?.summary || roiData || {};
              const corrDir = summary.correlationDirection || null;
              const corrVal = summary.correlationR ?? summary.correlation ?? null;
              const totalNetUsd = summary.totalBankrollNetUsd ?? summary.netProfitUsd ?? null;
              const evBurnDownPct = summary.evLossDeltaPct ?? null;
              const evBurnDownBb = summary.evLossDeltaBb100 ?? summary.evImprovementBb100 ?? null;
              if (weeks.length === 0) {
                return (
                  <p className={at.small} style={{ margin: 0 }}>
                    Complete Graded Training Sessions And Log Sessions In Bankroll Manager To Populate Weekly EV-Loss Vs. Net USD Correlation.
                  </p>
                );
              }
              return (
                <div style={{ display: 'grid', gap: 10 }}>
                  <div className={`${at.metrics} ${at.metrics3}`}>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Weekly ROI Correlation</span>
                      <strong className={at.metricValue} data-tone="ice">
                        {corrDir
                          ? String(corrDir).replace(/[_-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
                          : (Number.isFinite(Number(corrVal)) ? Number(corrVal).toFixed(2) : 'Calibrating')}
                      </strong>
                    </div>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>EV-Loss Burn-Down</span>
                      <strong className={at.metricValue} data-tone="up">
                        {evBurnDownPct !== null && Number.isFinite(Number(evBurnDownPct))
                          ? `${Number(evBurnDownPct) > 0 ? '+' : ''}${Number(evBurnDownPct).toFixed(1)}%`
                          : (evBurnDownBb !== null && Number.isFinite(Number(evBurnDownBb))
                            ? `${Number(evBurnDownBb) >= 0 ? '+' : ''}${Number(evBurnDownBb).toFixed(1)} BB/100`
                            : 'Tracking')}
                      </strong>
                    </div>
                    <div className={`sd-metric ${at.metric}`}>
                      <span className={at.metricLabel}>Bankroll Net Trend</span>
                      <strong className={at.metricValue} data-tone={Number(totalNetUsd) >= 0 ? 'up' : 'down'}>
                        {Number.isFinite(Number(totalNetUsd)) ? `${Number(totalNetUsd) >= 0 ? '+' : '-'}$${Math.abs(Number(totalNetUsd)).toLocaleString()}` : '$0'}
                      </strong>
                    </div>
                  </div>
                  <div className={at.list}>
                    {weeks.slice(-8).map((wk, idx) => {
                      const label = wk.weekStart || wk.weekLabel || wk.week || wk.label || `Week ${idx + 1}`;
                      const evVal = wk.avgEvLossBb ?? wk.evLossBbPer100 ?? wk.evLossBb ?? null;
                      const usdVal = wk.bankrollNetUsd ?? wk.netProfitUsd ?? wk.netUsd ?? 0;
                      const handsCount = Number(wk.handsTrained ?? wk.trainingHands ?? wk.hands ?? 0);
                      return (
                        <div key={label} className={at.listRow} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <div>
                            <strong style={{ fontSize: 13, color: '#e2e8f0' }}>{label}</strong>{' '}
                            <span className={at.small}>({countLabel(handsCount, 'Hand')})</span>
                          </div>
                          <div style={{ display: 'flex', gap: 12, fontSize: 12, fontWeight: 700 }}>
                            <span style={{ color: '#38bdf8' }}>
                              EV Loss: {evVal !== null && Number.isFinite(Number(evVal)) ? `${Number(evVal).toFixed(3)} BB` : 'Unmeasured'}
                            </span>
                            <span style={{ color: Number(usdVal) >= 0 ? '#f4f8ff' : '#f87171' }}>
                              Net: {Number(usdVal) >= 0 ? '+' : '-'}${Math.abs(Number(usdVal)).toLocaleString()}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </section>

          {loading && (
            <section className={`sd-panel ${at.panel}`} aria-live="polite">
              <p className={at.small}>Loading Your Verified Training Telemetry...</p>
            </section>
          )}

          {!loading && loadError && (
            <section className={`sd-panel ${at.panel}`} role="alert">
              <p className={at.small}>{loadError}</p>
            </section>
          )}

          {!loading && !loadError && data?.authenticated === false && (
            <section className={`sd-panel ${at.panel}`} aria-labelledby="diagnostic-signin-heading">
              <h2 id="diagnostic-signin-heading" className={at.sectionTitle}>Sign In For Your Personal BB/100 Leak Index</h2>
              <p className={at.small}>
                Sign In To Compute Your Measured Position &amp; Street EV-Loss Handicap And Export Your Coach Dossier.
              </p>
              <Link href="/auth/login?redirect=/hub/training/diagnostic" className="sd-button sd-primary" aria-label="Sign In To View Leak Index">
                Sign In To View Leak Index →
              </Link>
            </section>
          )}

          {!loading && lp && (
            <>
              <div className={`${at.metrics} ${at.metrics3}`} role="region" aria-label="Diagnostic Summary Metrics">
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

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }} data-diagnostic-dossier-export="true" role="group" aria-label="Export Coach Dossier">
                <button
                  type="button"
                  className="sd-button"
                  disabled={!hasExportData}
                  aria-label="Export Coach Dossier As CSV"
                  onClick={() => {
                    downloadDossierFile(
                      'smarter-poker-diagnostic-dossier.csv',
                      'text/csv;charset=utf-8',
                      formatCoachDossierCsv({ gameId: 'diagnostic', hands: buildDossierHands() }),
                    );
                  }}
                >
                  Export Coach Dossier (CSV)
                </button>
                <button
                  type="button"
                  className="sd-button"
                  disabled={!hasExportData}
                  aria-label="Export Coach Dossier As JSON"
                  onClick={() => {
                    downloadDossierFile(
                      'smarter-poker-diagnostic-dossier.json',
                      'application/json;charset=utf-8',
                      formatCoachDossierJson({
                        gameId: 'diagnostic',
                        gameTitle: 'GTO Diagnostic & Leak Index',
                        diagnosticSummary: {
                          totalHands: lp.totalHands,
                          measuredEvHands: lp.measuredEvHands,
                          accuracyPct: lp.accuracyPct,
                          evLossBbPer100: lp.evLossBbPer100,
                          byPosition: lp.byPosition,
                          byStreet: lp.byStreet,
                        },
                        hands: buildDossierHands(),
                      }),
                    );
                  }}
                >
                  Export Coach Dossier (JSON)
                </button>
              </div>

              {lp.byPosition?.length > 0 && (
                <section className={`sd-panel ${at.panel}`} aria-labelledby="diagnostic-position-heading">
                  <h2 id="diagnostic-position-heading" className={at.sectionTitle}>Leak Breakdown By Position</h2>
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

              {lp.byStreet?.length > 0 && (
                <section className={`sd-panel ${at.panel}`} aria-labelledby="diagnostic-street-heading">
                  <h2 id="diagnostic-street-heading" className={at.sectionTitle}>Leak Breakdown By Street</h2>
                  <div className={at.list}>
                    {lp.byStreet.map((row) => (
                      <div key={row.key} className={at.listRow} style={{ display: 'grid', gap: 4 }}>
                        <div className={at.barHead} style={{ margin: 0 }}>
                          <strong style={{ textTransform: 'capitalize' }}>{row.key} ({countLabel(row.hands, 'Hand')})</strong>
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
                <section className={`sd-panel ${at.panel}`} aria-labelledby="diagnostic-study-plan-heading">
                  <h2 id="diagnostic-study-plan-heading" className={at.sectionTitle}>Personalized 14-Day Study Plan</h2>
                  <div className={at.list}>
                    {lp.studyPlan.map((step) => (
                      <div key={`${step.dayRange}-${step.gameId}`} className={at.listRow} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                        <div>
                          <strong>{step.dayRange}: </strong>
                          <span>{step.focus}</span>
                        </div>
                        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                          <Link
                            href={buildAdaptiveStudyHref(step)}
                            className="sd-button sd-primary"
                            aria-label={`Train ${step.focus} In Adaptive Mode`}
                            style={{ textDecoration: 'none' }}
                          >
                            Train Now →
                          </Link>
                          <Link
                            href="/hub/poker-academy"
                            className="sd-button"
                            aria-label={`Open Poker Academy For ${step.focus}`}
                            style={{ textDecoration: 'none' }}
                          >
                            Academy Course
                          </Link>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>
      <HubPageSummary page="training-diagnostic" />
    </>
  );
}
