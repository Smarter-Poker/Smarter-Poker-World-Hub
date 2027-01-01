// TRAIN-CSS-TOKENS-BATCH5-59 — hex sweep batch 5: literals routed to --sp-* tokens
import React, { useCallback, useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import { getFreshAccessToken, authedFetch } from '../../../src/lib/authUtils';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import { computePkoBountyAdjustment } from '../../../src/lib/training/pkoBountyIcmEngine.mjs';

import TrainingPageHead from '../../../src/components/training/TrainingPageHead';
import PreSessionWarmupCard from '../../../src/components/training/PreSessionWarmupCard';
import s from '../../../src/styles/training/training-play.module.css';
import { TOOL_RECORDS_SAVE, pacedTimeout } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';
// BUG FIX (TRAIN-TPP-A11Y-1): SVG icons replacing the bare back-arrow +
// strategy-tip lightbulb. Strict build-safety rules from PR #362/#365/#369
// — no JSX comments inside conditional expressions, no emoji chars in
// legacy fallback strings. Same surface-specific a11y pattern as PR
// #320/#322/#324/#327-#361/#373/#375.
const _TPP_ICON_PROPS = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
};
function TppLightbulbIcon({ size = 14 }) {
  return (
    <svg {..._TPP_ICON_PROPS} width={size} height={size} viewBox="0 0 24 24">
      <path d="M9 18h6" />
      <path d="M10 22h4" />
      <path d="M12 2a7 7 0 0 0-4 12.65V17h8v-2.35A7 7 0 0 0 12 2z" />
    </svg>
  );
}

export default function TournamentPrepPlanner() {
  const router = useRouter();
  useTrainingBus('tournament-prep');

  const [buyIn, setBuyIn] = useState(109);
  const [startStack, setStartStack] = useState(10000);
  const [blindLevelLength, setBlindLevelLength] = useState(15);
  const [currentLevel, setCurrentLevel] = useState(1);
  const [plannerLoaded, setPlannerLoaded] = useState(false);
  const [pkoBountyRatio, setPkoBountyRatio] = useState(1.0);

  useEffect(() => {
    let active = true;
    const loadPlannerState = async () => {
      const token = await getFreshAccessToken();
      if (!token) {
        if (active) setPlannerLoaded(true);
        return;
      }
      try {
        const response = await authedFetch('/api/training/tool-records?toolId=tournament-prep&recordType=planner&limit=1');
        if (!response.ok) throw new Error(`Planner load failed (${response.status})`);
        const payload = await response.json();
        const saved = payload.records?.[0]?.data;
        if (active && saved) {
          const isPositiveMetric = (v) => v !== null && v !== undefined && String(v).trim() !== '' && Number.isFinite(Number(v)) && Number(v) > 0;
          if (isPositiveMetric(saved.buyIn)) setBuyIn(Number(saved.buyIn));
          if (isPositiveMetric(saved.startStack)) setStartStack(Number(saved.startStack));
          if (isPositiveMetric(saved.blindLevelLength)) setBlindLevelLength(Number(saved.blindLevelLength));
          if (isPositiveMetric(saved.currentLevel)) setCurrentLevel(Number(saved.currentLevel));
          if (isPositiveMetric(saved.pkoBountyRatio)) {
            setPkoBountyRatio(Math.max(0.25, Math.min(2.0, Number(saved.pkoBountyRatio))));
          }
        }
      } catch (error) {
        console.warn('Failed to load tournament plan:', error?.message || error);
      } finally {
        if (active) setPlannerLoaded(true);
      }
    };
    loadPlannerState();
    return () => { active = false; };
  }, []);

  // Derived states
  const bls = [
    { level: 1, sb: 25, bb: 50, ante: 5 },
    { level: 2, sb: 50, bb: 100, ante: 10 },
    { level: 3, sb: 75, bb: 150, ante: 15 },
    { level: 4, sb: 100, bb: 200, ante: 25 },
    { level: 5, sb: 150, bb: 300, ante: 40 },
    { level: 6, sb: 200, bb: 400, ante: 50 },
    { level: 7, sb: 250, bb: 500, ante: 60 },
    { level: 8, sb: 300, bb: 600, ante: 75 },
    { level: 9, sb: 400, bb: 800, ante: 100 },
    { level: 10, sb: 500, bb: 1000, ante: 125 },
    { level: 11, sb: 600, bb: 1200, ante: 150 },
    { level: 12, sb: 800, bb: 1600, ante: 200 },
  ];

  const currentBlindInfo = bls.find((b) => b.level === currentLevel) || bls[bls.length - 1];
  const mDenom = currentBlindInfo.sb + currentBlindInfo.bb + currentBlindInfo.ante * 9;
  const initialM = mDenom > 0 ? startStack / mDenom : 0;
  const initialBBs = currentBlindInfo.bb > 0 ? startStack / currentBlindInfo.bb : 0;
  // Standard ~12 hands/hr live/online blended 9-max orbit cadence (~1 orbit every 5 minutes)
  const safeLevelMinutes = Math.max(1, Number(blindLevelLength) || 15);
  const orbitsPerLevel = Math.max(0.5, safeLevelMinutes / 5);
  const elapsedMinutesAtLevel = Math.max(0, (currentLevel - 1) * safeLevelMinutes);

  let drainedStack = startStack;
  for (let i = 1; i < currentLevel; i++) {
    const lvlInfo = bls[i - 1];
    if (lvlInfo) {
      drainedStack -= Math.round((lvlInfo.sb + lvlInfo.bb + lvlInfo.ante * 9) * orbitsPerLevel);
    }
  }
  const effectiveStackAtLevel = Math.max(0, drainedStack);
  const effectiveBBs = currentBlindInfo.bb > 0 ? effectiveStackAtLevel / currentBlindInfo.bb : 0;

  const pushFoldBracket = effectiveBBs <= 8
    ? {
        label: 'Short-Stack Survival (8BB Or Less)',
        utgPush: '22+, A2s+, A7o+, K8s+, KTo+, Q9s+, QJo, J9s+, T9s',
        utgNote: 'Maximize Fold Equity Before Blinds And Antes Erode Your Remaining Chips.',
        btnPush: '22+, A2s+, A2o+, K2s+, K2o+, Q2s+, Q5o+, J4s+, J7o+, T6s+, T7o+, 96s+, 86s+, 76s, 65s',
        btnNote: 'Shove Wide Into Tight Or ICM-Constrained Blinds With Any Playable Equity.',
      }
    : effectiveBBs <= 14
      ? {
          label: 'Core Push/Fold Zone (9BB - 14BB)',
          utgPush: '55+, A7s+, ATo+, KTs+, KQo, QTs+, JTs',
          utgNote: 'Avoid Min-Raising Marginal Hands That Cannot Call A 3-Bet Jam.',
          btnPush: '22+, A2s+, A2o+, K2s+, K7o+, Q6s+, Q9o+, J7s+, J9o+, T7s+, 97s+, 87s, 76s',
          btnNote: 'Apply Relentless Late-Position Shove Pressure Against Medium Stacks.',
        }
      : {
          label: 'Re-Steal & Shallow Jam Zone (15BB - 20BB)',
          utgPush: '77+, A9s+, AJo+, KJs+, KQo (Mix 2x Open With Premiums)',
          utgNote: 'Balance 2x Opens With Direct Shoves On Medium Pocket Pairs And Offsuit Broadways.',
          btnPush: '22-66, A2s-A9s, A7o-ATo, K9s-KJs, Q9s+, J9s+, T9s (2x Open Top & Bottom)',
          btnNote: 'Split Range Into 2x Opens And Direct Shoves Depending On Blind Stack Depths.',
        };

  const [activeTab, setActiveTab] = useState('structure');

  const pkoBountyOverlay = useMemo(() => {
    const startBb = Math.max(20, Math.round(initialBBs > 0 ? initialBBs : 100));
    const villainJamBb = Math.max(6, Math.min(18, Math.round(effectiveBBs > 0 ? Math.min(effectiveBBs, 14) : 10)));
    const heroCoverBb = Math.max(villainJamBb + 8, Math.round(Math.max(effectiveBBs, villainJamBb) * 1.4));
    const potBb = Math.round((villainJamBb + 2.5) * 10) / 10;
    const callAmountBb = Math.max(1, villainJamBb - 1);
    const adjustment = computePkoBountyAdjustment({
      heroStackBb: heroCoverBb,
      villainStackBb: villainJamBb,
      potBb,
      callAmountBb,
      startingStackBb: startBb,
      villainBountyRatio: pkoBountyRatio,
      totalRemainingBounties: Math.max(2, 18 - currentLevel),
      avgStackBb: Math.max(12, Math.round(effectiveBBs > 0 ? effectiveBBs : 25)),
    });
    return {
      villainJamBb,
      heroCoverBb,
      ...adjustment,
    };
  }, [initialBBs, effectiveBBs, pkoBountyRatio, currentLevel]);

  // Planner settings are durable tool state, not a scored training session.
  const savePlannerState = useCallback(async () => {
    const token = await getFreshAccessToken();
    if (!token) return;
    try {
      const response = await authedFetch('/api/training/tool-records', {
        method: 'POST',
        body: JSON.stringify({
          toolId: 'tournament-prep',
          recordType: 'planner',
          recordKey: 'current-plan',
          data: {
            buyIn,
            startStack,
            blindLevelLength,
            currentLevel,
            pkoBountyRatio,
          },
        }),
      });
      if (!response.ok) throw new Error(`Planner sync failed (${response.status})`);
    } catch (e) {
      console.warn('Failed to sync tournament plan:', e);
    }
  }, [blindLevelLength, buyIn, currentLevel, pkoBountyRatio, startStack]);

  useEffect(() => {
    if (!plannerLoaded) return undefined;
    const timer = pacedTimeout(TOOL_RECORDS_SAVE, savePlannerState, 400);
    return () => clearTimeout(timer);
  }, [buyIn, startStack, blindLevelLength, currentLevel, pkoBountyRatio, plannerLoaded, savePlannerState]);

  return (
    <>
    <PageTransition>
      <SEOHead
        title="Tournament Structure & M-Ratio Planner"
        description="Analyze Tournament Blind Level Duration, Starting Stack Depth, And Harrington M-Ratio Zones Before Registering For Your Next Event On Smarter.Poker."
        canonical="/hub/training/tournament-prep"
      />
      <UniversalHeader pageDepth={2} hideLeftIcon />

      <div className={s.shell}>
        <main className={`${s.page} ${s.wide}`}>
          <TrainingPageHead slug="training-tournament-prep" note="ICM-Aware Strategy & Structure Analysis" />
          <div className={s.split}>
            {/* LEFT COLUMN: Controls */}
            <div className={s.splitSide}>
              <section className={`sd-panel ${s.panel}`} aria-labelledby="tpp-settings-title">
                <h2 id="tpp-settings-title" className={s.sectionTitle}>Tournament Settings</h2>
                <div className={s.formGrid}>
                  <label htmlFor="tournament-buy-in" className={s.fieldLabel}>
                    Buy-In ($)
                    <input
                      id="tournament-buy-in"
                      type="number"
                      inputMode="decimal"
                      value={buyIn}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setBuyIn(Number.isFinite(v) && v >= 0 ? v : 0);
                      }}
                      className={s.field}
                    />
                  </label>
                  <label htmlFor="tournament-starting-stack" className={s.fieldLabel}>
                    Starting Stack
                    <input
                      id="tournament-starting-stack"
                      type="number"
                      inputMode="numeric"
                      value={startStack}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setStartStack(Number.isFinite(v) && v >= 0 ? v : 0);
                      }}
                      className={s.field}
                    />
                  </label>
                  <label htmlFor="tournament-blind-level-length" className={s.fieldLabel}>
                    Blind Level Length (Min)
                    <input
                      id="tournament-blind-level-length"
                      type="number"
                      inputMode="numeric"
                      value={blindLevelLength}
                      onChange={(e) => {
                        const v = Number(e.target.value);
                        setBlindLevelLength(Number.isFinite(v) && v >= 1 ? v : 1);
                      }}
                      className={s.field}
                    />
                  </label>
                </div>
                <label htmlFor="tournament-current-level" className={s.fieldLabel}>
                  Current Level
                  <input
                    id="tournament-current-level"
                    type="range"
                    min="1"
                    max="12"
                    value={currentLevel}
                    onChange={(e) => setCurrentLevel(Number(e.target.value))}
                    className={s.range}
                  />
                </label>
                <div className={s.rangeLabels}>
                  <span>Level 1</span>
                  <strong className={s.ice}>Level {currentLevel}</strong>
                  <span>Level 12</span>
                </div>
              </section>

              <section className={`sd-panel ${s.panel}`} aria-labelledby="tpp-status-title">
                <h2 id="tpp-status-title" className={s.sectionTitle}>Current Status</h2>
                <div className={s.metrics2}>
                  <div className={`sd-metric ${s.metric}`}>
                    <span className={s.metricLabel}>Blinds</span>
                    <strong className={s.metricValue}>{currentBlindInfo.sb}/{currentBlindInfo.bb}</strong>
                  </div>
                  <div className={`sd-metric ${s.metric}`}>
                    <span className={s.metricLabel}>Ante</span>
                    <strong className={s.metricValue}>{currentBlindInfo.ante}</strong>
                  </div>
                  <div className={`sd-metric ${s.metric}`}>
                    <span className={s.metricLabel}>Starting Stack In BBs</span>
                    <strong className={s.metricValue} data-tone={initialBBs < 20 ? 'down' : 'ice'}>
                      {Number.isFinite(initialBBs) ? (Number.isFinite(Number(initialBBs)) ? Number(initialBBs) : 0).toFixed(1) : '0.0'} BB
                    </strong>
                  </div>
                  <div className={`sd-metric ${s.metric}`}>
                    <span className={s.metricLabel}>Starting Stack M-Ratio</span>
                    <strong className={s.metricValue}>
                      {Number.isFinite(initialM) ? (Number.isFinite(Number(initialM)) ? Number(initialM) : 0).toFixed(1) : '0.0'}
                    </strong>
                  </div>
                </div>
              </section>
              <PreSessionWarmupCard contextLabel="Tournament Pre-Session Warmup" compact />
            </div>

            {/* RIGHT COLUMN: Analysis Display */}
            <section className={`sd-panel ${s.panel} ${s.splitMain}`} aria-label="Structure Analysis">
              <div className={s.segmented} role="group" aria-label="Analysis View">
                <button
                  type="button"
                  aria-label="View Structure Flow"
                  aria-pressed={activeTab === 'structure'}
                  onClick={() => setActiveTab('structure')}
                  className={`sd-button ${s.button}`}
                >
                  Structure Flow
                </button>
                <button
                  type="button"
                  aria-label="View Push/Fold"
                  aria-pressed={activeTab === 'pushfold'}
                  onClick={() => setActiveTab('pushfold')}
                  className={`sd-button ${s.button}`}
                >
                  Push/Fold Engine
                </button>
              </div>

              {activeTab === 'structure' && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={s.panel}>
                  <h3 className={s.subTitle}>
                    Blind Structure Projections ({orbitsPerLevel.toFixed(1)} Orbits / {safeLevelMinutes} Min Level · Elapsed {elapsedMinutesAtLevel} Min)
                  </h3>
                  <div className={s.tableWrap}>
                    <table className={s.table}>
                      <thead>
                        <tr>
                          <th>Level</th>
                          <th>Blinds</th>
                          <th>Stack If No Hands Played</th>
                          <th>Zone</th>
                        </tr>
                      </thead>
                      <tbody>
                        {bls.map((b) => {
                          let estStack = startStack;
                          for (let i = 1; i <= b.level; i++) {
                            const lvlInfo = bls[i - 1];
                            const drain = Math.round((lvlInfo.sb + lvlInfo.bb + lvlInfo.ante * 9) * orbitsPerLevel);
                            if (i < b.level) estStack -= drain;
                          }
                          const levelElapsedMin = (b.level - 1) * safeLevelMinutes;
                          const bbCount = b.bb > 0 ? estStack / b.bb : 0;
                          const zoneKey =
                            bbCount > 40 ? 'green' : bbCount > 20 ? 'yellow' : bbCount > 10 ? 'orange' : 'red';
                          const zone = {
                            green: 'Blue (Comfort)',
                            yellow: 'Yellow (Active)',
                            orange: 'Orange (Steal)',
                            red: 'Red (Push/Fold)',
                          }[zoneKey];
                          const isCurrent = currentLevel === b.level;
                          return (
                            <tr key={b.level} className={isCurrent ? s.currentRow : undefined} aria-current={isCurrent ? 'step' : undefined}>
                              <td className={isCurrent ? s.ice : undefined}>
                                <span className={s.cellMain}>{b.level}</span>
                                <span className={s.cellSub}>{levelElapsedMin}m</span>
                              </td>
                              <td>
                                <span className={s.cellMain}>{b.sb}/{b.bb}</span>
                                <span className={s.cellSub}>Ante {b.ante}</span>
                              </td>
                              <td>
                                <span className={s.cellMain}>{Math.max(0, estStack)}</span>
                                <span className={s.cellSub}>{Math.max(0, bbCount).toFixed(1)} BB</span>
                              </td>
                              <td>
                                {estStack <= 0 ? (
                                  <span className={s.down}>Busted</span>
                                ) : (
                                  <span className={s.zone}>
                                    <span className={s.zoneSwatch} data-zone={zoneKey} aria-hidden />
                                    <span className={zoneKey === 'red' ? s.down : undefined}>
                                      <span className={s.cellMain}>{zone.split(' (')[0]}</span>
                                      <span className={s.cellSub}>{zone.split(' (')[1].replace(')', '')}</span>
                                    </span>
                                  </span>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </motion.div>
              )}

              {activeTab === 'pushfold' && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={s.panel}>
                  <h3 className={s.subTitle}>
                    {effectiveBBs > 20 ? 'Deep-Stack Open-Raise Strategy' : 'Nash Equilibrium Push/Fold'}
                  </h3>
                  <p className={s.copy}>
                    Calculated For Your Projected Stack Depth At Level {currentLevel} (
                    {Number.isFinite(initialBBs) ? Number(initialBBs).toFixed(1) : '0.0'} BB Starting Stack,{' '}
                    Currently ~{Number.isFinite(effectiveBBs) ? Number(effectiveBBs).toFixed(1) : '0.0'} BB Effective After Blind Drain).
                  </p>
                  {effectiveBBs > 20 ? (
                    <div className={s.grid} data-deep-stack-guidance="true">
                      <div className={`sd-metric ${s.card}`}>
                        <h4 className={`${s.subTitle} ${s.ice}`}>Early Position (UTG - HJ)</h4>
                        <p className={s.copy}>
                          Standard Open: <span className={s.white}>2.0x - 2.2x BB With Top 14% - 19% Of Hands</span>
                          <br />
                          At {Number(effectiveBBs).toFixed(1)}BB Effective, Open-Shoving Destroys EV. Build A Balanced Min-Raise And 3-Bet/4-Bet Tree Instead.
                        </p>
                      </div>
                      <div className={`sd-metric ${s.card}`}>
                        <h4 className={`${s.subTitle} ${s.ice}`}>Late Position (CO - BTN)</h4>
                        <p className={s.copy}>
                          Standard Open: <span className={s.white}>2.0x - 2.2x BB With 28% - 45% Of Hands</span>
                          <br />
                          Preserve Postflop Playability And Apply Positional Pressure With Suited Broadways, Suited Connectors, And Pocket Pairs.
                        </p>
                      </div>
                      <div style={{ gridColumn: '1 / -1', display: 'flex', justifyContent: 'flex-start' }}>
                        <Link
                          href="/hub/training/preflop-charts"
                          className="sd-button sd-primary"
                          style={{ textDecoration: 'none' }}
                        >
                          Open Full Preflop RFI Charts
                        </Link>
                      </div>
                    </div>
                  ) : effectiveBBs <= 0 ? (
                    <div className={s.note}>
                      <p className={s.copy}>
                        Projected Passive Stack Is Depleted By Level {currentLevel}. Win Or Steal Pots In Earlier Levels To Maintain Active Playable Depth.
                      </p>
                    </div>
                  ) : (
                    <>
                      <p className={s.small} style={{ color: '#00D4FF', fontWeight: 700, marginBottom: 8 }}>
                        Active Stack Bracket: {pushFoldBracket.label}
                      </p>
                      <div className={s.grid} data-pushfold-bracket={effectiveBBs <= 8 ? 'short' : effectiveBBs <= 14 ? 'core' : 'shallow'}>
                        <div className={`sd-metric ${s.card}`}>
                          <h4 className={`${s.subTitle} ${s.ice}`}>UTG/Early Position</h4>
                          <p className={s.copy}>
                            Push: <span className={s.white}>{pushFoldBracket.utgPush}</span>
                            <br />
                            <span className={s.ice}>Fold Everything Else.</span> {pushFoldBracket.utgNote}
                          </p>
                        </div>
                        <div className={`sd-metric ${s.card}`}>
                          <h4 className={`${s.subTitle} ${s.ice}`}>BTN/Late Position</h4>
                          <p className={s.copy}>
                            Push: <span className={s.white}>{pushFoldBracket.btnPush}</span>
                            <br />
                            <span className={s.ice}>Expand Shoving Range:</span> {pushFoldBracket.btnNote}
                          </p>
                        </div>
                      </div>
                    </>
                  )}
                  <div className={s.note}>
                    <p className={`${s.subTitle} ${s.iconLabel} ${s.ice}`}>
                      <TppLightbulbIcon size={14} />
                      Strategy Tip (Level {currentLevel})
                    </p>
                    <p className={s.copy}>
                      {effectiveBBs <= 20
                        ? 'You Are In Pure Push/Fold Territory. Do Not Open-Raise To Fold. Shove Or Fold Preflop To Maximize Fold Equity.'
                        : 'You Have Room To Maneuver. Use Smaller Open Sizes (2x - 2.2x) To Preserve Your Stack While Stealing Blinds.'}
                    </p>
                  </div>
                </motion.div>
              )}

              {/* Interactive PKO Bounty Ratio Slider Alongside Nash Push/Fold Brackets */}
              <div
                data-tournament-pko-slider="true"
                className={`sd-metric ${s.card}`}
                style={{
                  marginTop: 14,
                  padding: 14,
                  borderRadius: 8,
                  border: '1px solid rgba(0, 212, 255, 0.3)',
                  background: 'rgba(15, 23, 42, 0.72)',
                  display: 'grid',
                  gap: 10,
                  textAlign: 'left',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                  <div>
                    <h4 className={`${s.subTitle} ${s.ice}`} style={{ margin: 0 }}>
                      PKO Bounty Ratio &amp; Covering-Stack Adjustment
                    </h4>
                    <p style={{ margin: '4px 0 0', fontSize: 12, color: '#94A3B8' }}>
                      Covering A {pkoBountyOverlay.villainJamBb}BB Jam With {pkoBountyOverlay.heroCoverBb}BB At Level {currentLevel} ({pushFoldBracket.label})
                    </p>
                  </div>
                  <strong style={{ fontSize: 14, color: '#00D4FF' }}>
                    {pkoBountyRatio.toFixed(2)}x Starting Bounty
                  </strong>
                </div>

                <label htmlFor="tournament-pko-bounty-ratio" style={{ display: 'grid', gap: 6, fontSize: 12, color: '#E4E6EB' }}>
                  <span>Villain Bounty Multiplier (0.25x To 2.00x)</span>
                  <input
                    id="tournament-pko-bounty-ratio"
                    type="range"
                    min="0.25"
                    max="2.0"
                    step="0.05"
                    value={pkoBountyRatio}
                    onChange={(e) => setPkoBountyRatio(Number(e.target.value))}
                    className={s.range}
                    style={{ accentColor: '#00D4FF' }}
                  />
                </label>

                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94A3B8' }}>
                  <span>0.25x</span>
                  <span>1.00x</span>
                  <span>2.00x</span>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 8 }}>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      border: '1px solid rgba(0, 212, 255, 0.25)',
                      background: 'rgba(0, 212, 255, 0.08)',
                    }}
                  >
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>Covering Bounty Value (Chip EV Estimate)</div>
                    <strong style={{ fontSize: 15, color: '#00D4FF' }}>
                      {pkoBountyOverlay.bountyChipValueBb.toFixed(1)} BB
                    </strong>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                      background: 'rgba(56, 189, 248, 0.08)',
                    }}
                  >
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>Adjusted Calling Odds</div>
                    <strong style={{ fontSize: 15, color: '#38BDF8' }}>
                      {pkoBountyOverlay.bountyAdjustedOddsPct.toFixed(1)}%
                    </strong>
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>
                      Raw {pkoBountyOverlay.rawPotOddsPct.toFixed(1)}% (-{pkoBountyOverlay.oddsDiscountPct.toFixed(1)}%)
                    </div>
                  </div>
                  <div
                    style={{
                      padding: 10,
                      borderRadius: 6,
                      border: '1px solid rgba(56, 189, 248, 0.25)',
                      background: 'rgba(56, 189, 248, 0.08)',
                    }}
                  >
                    <div style={{ fontSize: 12, color: '#94A3B8' }}>Required Equity Drop</div>
                    <strong style={{ fontSize: 15, color: '#38BDF8' }}>
                      -{pkoBountyOverlay.oddsDiscountPct.toFixed(1)} Pts
                    </strong>
                  </div>
                </div>

                <p style={{ margin: 0, fontSize: 12, color: '#E4E6EB', lineHeight: 1.5 }}>
                  <strong style={{ color: '#00D4FF' }}>PKO Bounty Note: </strong>
                  {pkoBountyOverlay.coachingSummary} {pkoBountyOverlay.modelLine}
                </p>
              </div>
            </section>
          </div>
        </main>
      </div>
    </PageTransition>
    <ConnectionToast />
      <HubPageSummary page="training-tournament-prep" />
    </>
  );
}
