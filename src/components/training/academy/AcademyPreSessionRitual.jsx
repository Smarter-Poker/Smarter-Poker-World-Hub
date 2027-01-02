/**
 * AcademyPreSessionRitual.jsx
 * ===========================================================================
 * Interactive "60-Second Pre-Session Ritual" card for the Zero-To-Hero Poker
 * Academy Command Center.
 *
 * Step 1: Pick Stakes & Lock 3-Buy-In Stop-Loss Cap.
 * Step 2: Honest Tilt & Energy Check (3 discipline checkboxes).
 * Step 3: 1-Rep Mental Warmup (rotates through 4 math/position questions).
 * Launch Bar: Direct CTAs to /hub/club-arena and /hub/bankroll-manager,
 * persisting the locked ritual timestamp to localStorage
 * (`sp_academy_pre_session_ritual_v1`).
 * ===========================================================================
 */

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Lock,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Unlock,
  Wallet,
  XCircle,
} from 'lucide-react';
import { safeGetItem, safeSetItem } from '../../../lib/academy/academyPrefs';

export const PRE_SESSION_RITUAL_STORAGE_KEY = 'sp_academy_pre_session_ritual_v1';

const STAKE_OPTIONS = Object.freeze([
  {
    id: 'club-50-1',
    label: '0.50/1 Club',
    buyInLabel: '100 Credits (100BB)',
    stopLossCap: '300 Credits',
    note: '3 Buy-Ins Max For Club Arena Cash Play',
  },
  {
    id: 'live-1-2',
    label: '1/2 Live',
    buyInLabel: '200 Units (100BB)',
    stopLossCap: '600 Units',
    note: '3 Buy-Ins Max For Low-Stakes Live No-Limit',
  },
  {
    id: 'live-2-5',
    label: '2/5 Live',
    buyInLabel: '500 Units (100BB)',
    stopLossCap: '1,500 Units',
    note: '3 Buy-Ins Max For Mid-Stakes Live Cash',
  },
  {
    id: 'mtt-session',
    label: 'MTT Session',
    buyInLabel: '1 Tournament Entry',
    stopLossCap: '3 Entries Max',
    note: 'Count The Initial Entry And Any Re-Entries Together',
  },
]);

const TILT_CHECKS = Object.freeze([
  {
    id: 'rested',
    label: 'Rested & Alert',
    detail: 'Hydrated, focused, and not playing tired or distracted.',
  },
  {
    id: 'emotional',
    label: 'Zero Emotional Baggage',
    detail: 'I feel calm and have no urge to chase earlier losses.',
  },
  {
    id: 'discipline',
    label: 'Committed To Folding Big Hands When Beat',
    detail: 'Ready to lay down overpairs or top pair facing clear river strength.',
  },
]);

const WARMUP_QUESTIONS = Object.freeze([
  {
    id: 'warmup-pot-odds',
    tag: 'Pot Odds Math',
    prompt:
      'On the turn, your only opponent goes all-in for 50 into a pot of 100. You cover the bet. With no fees, what equity does a call need to break even?',
    correctId: '25',
    choices: [
      { id: '20', label: '20%' },
      { id: '25', label: '25%' },
      { id: '33', label: '33%' },
      { id: '50', label: '50%' },
    ],
    verdict:
      'Exact Math: 50 To Call Divided By 200 Total Final Pot Equals 25%. With Nine Clean Outs And One Card Left, You Hit About 19.6% Of The Time. That Alone Falls Short.',
  },
  {
    id: 'warmup-position',
    tag: 'Table Position',
    prompt:
      'All six players reach the flop with chips left. Which seat acts last on the first pass around the table?',
    correctId: 'btn',
    choices: [
      { id: 'utg', label: 'Under The Gun (UTG)' },
      { id: 'sb', label: 'Small Blind (SB)' },
      { id: 'btn', label: 'Button (BTN)' },
      { id: 'bb', label: 'Big Blind (BB)' },
    ],
    verdict:
      'The button sees the other players act first on each postflop street. A raise can bring the action back around.',
  },
  {
    id: 'warmup-rule-of-4',
    tag: 'Rule Of 4 & 2',
    prompt:
      'You flop a flush draw with nine outs. Using the rule of four, what is the estimated chance of hitting the flush by the river?',
    correctId: '36',
    choices: [
      { id: '18', label: '18%' },
      { id: '27', label: '27%' },
      { id: '36', label: '36%' },
      { id: '45', label: '45%' },
    ],
    verdict:
      'Nine times four gives 36%. The exact chance of hitting is about 35%. Completing a flush does not guarantee winning the pot.',
  },
  {
    id: 'warmup-stop-loss',
    tag: 'Bankroll Discipline',
    prompt:
      'You reach your three-buy-in loss limit after running kings into aces and feel frustrated. Which choice respects your limit?',
    correctId: 'stop',
    choices: [
      { id: 'move-up', label: 'Move Up A Stake Level To Win Back Losses Faster' },
      { id: 'fourth-bullet', label: 'Reload A 4th Buy-In And Play Looser To Recover' },
      { id: 'stop', label: 'Honor Your 3-Buy-In Stop-Loss And End The Session Cleanly' },
      { id: 'limp-all', label: 'Limp Every Hand Hoping To Flop A Disguised Monster' },
    ],
    verdict:
      'Honoring Your Pre-Committed 3-Buy-In Cap Protects Your Bankroll From C-Game Tilt And Saves Your Chips For A Fresh, Sharp Session.',
  },
]);

function loadSavedRitual() {
  const raw = safeGetItem(PRE_SESSION_RITUAL_STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function formatRitualTimestamp(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function AcademyPreSessionRitual({ defaultExpanded = true }) {
  const [expanded, setExpanded] = useState(Boolean(defaultExpanded));
  const [selectedStakeId, setSelectedStakeId] = useState('live-1-2');
  const [stopLossLocked, setStopLossLocked] = useState(false);
  const [tiltChecks, setTiltChecks] = useState({
    rested: false,
    emotional: false,
    discipline: false,
  });
  const [warmupIdx, setWarmupIdx] = useState(0);
  const [warmupPick, setWarmupPick] = useState(null);
  const [warmupCleared, setWarmupCleared] = useState(false);
  const [lockedAt, setLockedAt] = useState('');

  useEffect(() => {
    const saved = loadSavedRitual();
    if (!saved) return;
    if (saved.stakeId && STAKE_OPTIONS.some((s) => s.id === saved.stakeId)) {
      setSelectedStakeId(saved.stakeId);
    }
    if (typeof saved.stopLossLocked === 'boolean') {
      setStopLossLocked(saved.stopLossLocked);
    }
    if (saved.tiltChecks && typeof saved.tiltChecks === 'object') {
      setTiltChecks({
        rested: Boolean(saved.tiltChecks.rested),
        emotional: Boolean(saved.tiltChecks.emotional),
        discipline: Boolean(saved.tiltChecks.discipline),
      });
    }
    if (typeof saved.warmupCleared === 'boolean') {
      setWarmupCleared(saved.warmupCleared);
    }
    if (typeof saved.lockedAt === 'string') {
      setLockedAt(saved.lockedAt);
    }
  }, []);

  const activeStake = useMemo(
    () => STAKE_OPTIONS.find((s) => s.id === selectedStakeId) || STAKE_OPTIONS[1],
    [selectedStakeId]
  );

  const tiltCheckedCount = TILT_CHECKS.filter((c) => Boolean(tiltChecks[c.id])).length;
  const allTiltChecked = tiltCheckedCount === TILT_CHECKS.length;
  const activeWarmup = WARMUP_QUESTIONS[warmupIdx] || WARMUP_QUESTIONS[0];
  const isWarmupCorrect = warmupPick !== null && warmupPick === activeWarmup.correctId;
  const isStep3Done = warmupCleared || isWarmupCorrect;
  const stepsCompletedCount =
    (stopLossLocked ? 1 : 0) + (allTiltChecked ? 1 : 0) + (isStep3Done ? 1 : 0);
  const isRitualReady = stopLossLocked && allTiltChecked && isStep3Done;

  function persistRitualSnapshot({
    nextStakeId = selectedStakeId,
    nextLocked = stopLossLocked,
    nextTilt = tiltChecks,
    nextWarmupCleared = isStep3Done,
    stampNow = false,
  }) {
    const stakeObj = STAKE_OPTIONS.find((s) => s.id === nextStakeId) || STAKE_OPTIONS[1];
    const nextTimestamp = stampNow ? new Date().toISOString() : lockedAt || new Date().toISOString();
    if (stampNow || (nextLocked && !lockedAt)) {
      setLockedAt(nextTimestamp);
    }
    safeSetItem(
      PRE_SESSION_RITUAL_STORAGE_KEY,
      JSON.stringify({
        stakeId: stakeObj.id,
        stakeLabel: stakeObj.label,
        stopLossCap: stakeObj.stopLossCap,
        stopLossLocked: Boolean(nextLocked),
        tiltChecks: nextTilt,
        warmupCleared: Boolean(nextWarmupCleared),
        lockedAt: nextTimestamp,
      })
    );
  }

  function handleSelectStake(stakeId) {
    setSelectedStakeId(stakeId);
    setStopLossLocked(false);
    persistRitualSnapshot({ nextStakeId: stakeId, nextLocked: false });
  }

  function handleToggleLockStopLoss() {
    const nextLocked = !stopLossLocked;
    setStopLossLocked(nextLocked);
    persistRitualSnapshot({ nextLocked, stampNow: nextLocked });
  }

  function handleToggleTiltCheck(id) {
    const nextTilt = { ...tiltChecks, [id]: !tiltChecks[id] };
    setTiltChecks(nextTilt);
    const allNow = TILT_CHECKS.every((c) => Boolean(nextTilt[c.id]));
    persistRitualSnapshot({ nextTilt, stampNow: allNow && stopLossLocked && isStep3Done });
  }

  function handleSelectWarmupChoice(choiceId) {
    if (warmupPick !== null) return;
    setWarmupPick(choiceId);
    const correct = choiceId === activeWarmup.correctId;
    const nextCleared = warmupCleared || correct;
    if (correct) {
      setWarmupCleared(true);
    }
    persistRitualSnapshot({
      nextWarmupCleared: nextCleared,
      stampNow: stopLossLocked && allTiltChecked && nextCleared,
    });
  }

  function handleNextWarmupRep() {
    setWarmupIdx((prev) => (prev + 1) % WARMUP_QUESTIONS.length);
    setWarmupPick(null);
  }

  const formattedLockedAt = formatRitualTimestamp(lockedAt);

  return (
    <section
      aria-labelledby="pre-session-ritual-heading"
      style={{
        padding: 20,
        borderRadius: 8,
        background:
          'linear-gradient(135deg, rgba(11, 18, 32, 0.96) 0%, rgba(6, 16, 31, 0.96) 58%, rgba(0, 212, 255, 0.12) 100%)',
        border: isRitualReady
          ? '1px solid rgba(244, 248, 255, 0.52)'
          : '1px solid rgba(0, 212, 255, 0.36)',
        display: 'grid',
        gap: 14,
      }}
    >
      {/* Collapsible Header */}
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
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              fontWeight: 800,
              color: isRitualReady ? '#F4F8FF' : '#00D4FF',
              textTransform: 'uppercase',
              letterSpacing: '0.06em',
            }}
          >
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              60-Second Pre-Session Ritual · {stepsCompletedCount}/3 Steps Ready
            </span>
          </div>
          <h2
            id="pre-session-ritual-heading"
            style={{ margin: 0, fontSize: 19, fontWeight: 900, color: '#F8FAFC' }}
          >
            Plan Your Session Before Sitting Down
          </h2>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          {formattedLockedAt && (
            <span
              style={{
                padding: '5px 10px',
                borderRadius: 6,
                background: isRitualReady ? 'rgba(244, 248, 255, 0.14)' : '#06101F',
                border: isRitualReady
                  ? '1px solid rgba(244, 248, 255, 0.42)'
                  : '1px solid rgba(56, 189, 248, 0.28)',
                color: isRitualReady ? '#F4F8FF' : '#BAE6FD',
                fontSize: 12,
                fontWeight: 700,
              }}
            >
              {isRitualReady ? `Confirmed ${formattedLockedAt}` : `Saved ${formattedLockedAt}`}
            </span>
          )}

          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setExpanded((prev) => !prev)}
            style={{
              minHeight: 44,
              padding: '0 12px',
              borderRadius: 6,
              border: '1px solid rgba(148, 163, 184, 0.3)',
              background: '#06101F',
              color: '#E2E8F0',
              fontSize: 12.5,
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <span>{expanded ? 'Collapse Ritual' : 'Open 60-Second Ritual'}</span>
            {expanded ? (
              <ChevronUp size={15} aria-hidden="true" />
            ) : (
              <ChevronDown size={15} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <div style={{ display: 'grid', gap: 14 }}>
          {/* Step 1: Stakes & 3-Buy-In Stop-Loss */}
          <div
            style={{
              padding: 14,
              borderRadius: 6,
              background: '#06101F',
              border: stopLossLocked
                ? '1px solid rgba(244, 248, 255, 0.42)'
                : '1px solid rgba(148, 163, 184, 0.22)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
                Step 1: Review An Example Session Limit
              </strong>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: stopLossLocked ? '#F4F8FF' : '#38BDF8',
                }}
              >
                {stopLossLocked ? 'Plan Confirmed' : 'Review Your Plan'}
              </span>
            </div>

            <div
              role="group"
              aria-label="Session Stakes Selection"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))',
                gap: 8,
              }}
            >
              {STAKE_OPTIONS.map((opt) => {
                const active = opt.id === selectedStakeId;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectStake(opt.id)}
                    style={{
                      minHeight: 44,
                      padding: '8px 12px',
                      borderRadius: 6,
                      border: active
                        ? '1px solid #00D4FF'
                        : '1px solid rgba(148, 163, 184, 0.24)',
                      background: active ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                      color: active ? '#F8FAFC' : '#CBD5E1',
                      fontSize: 13,
                      fontWeight: 800,
                      cursor: 'pointer',
                      textAlign: 'left',
                      display: 'grid',
                      gap: 2,
                    }}
                  >
                    <span>{opt.label}</span>
                    <span style={{ fontSize: 12, fontWeight: 600, color: '#94A3B8' }}>
                      Cap: {opt.stopLossCap}
                    </span>
                  </button>
                );
              })}
            </div>

            <div
              style={{
                padding: '10px 12px',
                borderRadius: 6,
                background: '#0B1220',
                border: '1px solid rgba(0, 212, 255, 0.24)',
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ display: 'grid', gap: 2 }}>
                <span style={{ fontSize: 12, color: '#94A3B8', fontWeight: 700 }}>
                  Example Session Cap ({activeStake.buyInLabel} X 3)
                </span>
                <strong style={{ fontSize: 16, color: '#00D4FF' }}>
                  {activeStake.stopLossCap} Example Limit
                </strong>
                <span style={{ fontSize: 12, color: '#CBD5E1' }}>{activeStake.note}</span>
                <span>This Reminder Does Not Enforce A Table Limit. Stop Sooner If You Reach Your Own Limit.</span>
              </div>

              <button
                type="button"
                aria-pressed={stopLossLocked}
                onClick={handleToggleLockStopLoss}
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: stopLossLocked
                    ? '1px solid #F4F8FF'
                    : '1px solid rgba(0, 212, 255, 0.5)',
                  background: stopLossLocked ? 'rgba(244, 248, 255, 0.18)' : '#00D4FF',
                  color: stopLossLocked ? '#F4F8FF' : '#06101F',
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {stopLossLocked ? (
                  <Lock size={14} aria-hidden="true" />
                ) : (
                  <Unlock size={14} aria-hidden="true" />
                )}
                <span>{stopLossLocked ? 'Edit Plan' : 'Confirm Plan'}</span>
              </button>
            </div>
          </div>

          {/* Step 2: Honest Tilt & Energy Check */}
          <div
            style={{
              padding: 14,
              borderRadius: 6,
              background: '#06101F',
              border: allTiltChecked
                ? '1px solid rgba(244, 248, 255, 0.42)'
                : '1px solid rgba(148, 163, 184, 0.22)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
                Step 2: Honest Tilt &amp; Energy Check
              </strong>
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 800,
                  color: allTiltChecked ? '#F4F8FF' : '#94A3B8',
                }}
              >
                {tiltCheckedCount} / {TILT_CHECKS.length} Confirmed
              </span>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {TILT_CHECKS.map((item) => {
                const checked = Boolean(tiltChecks[item.id]);
                return (
                  <label
                    key={item.id}
                    style={{
                      minHeight: 44,
                      padding: '10px 12px',
                      borderRadius: 6,
                      background: checked ? 'rgba(244, 248, 255, 0.1)' : '#0B1220',
                      border: checked
                        ? '1px solid rgba(244, 248, 255, 0.42)'
                        : '1px solid rgba(148, 163, 184, 0.2)',
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleTiltCheck(item.id)}
                      style={{
                        width: 18,
                        height: 18,
                        marginTop: 2,
                        accentColor: '#00D4FF',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    />
                    <span style={{ display: 'grid', gap: 2 }}>
                      <strong style={{ fontSize: 13.5, color: '#F8FAFC' }}>{item.label}</strong>
                      <span style={{ fontSize: 12, color: '#94A3B8', lineHeight: 1.45 }}>
                        {item.detail}
                      </span>
                    </span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Step 3: 1-Rep Mental Warmup */}
          <div
            style={{
              padding: 14,
              borderRadius: 6,
              background: '#06101F',
              border: isStep3Done
                ? '1px solid rgba(244, 248, 255, 0.42)'
                : '1px solid rgba(148, 163, 184, 0.22)',
              display: 'grid',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <Brain size={15} color="#00D4FF" aria-hidden="true" />
                <strong style={{ fontSize: 14, color: '#F8FAFC' }}>
                  Step 3: 1-Rep Mental Warmup ({warmupIdx + 1} Of {WARMUP_QUESTIONS.length} · {activeWarmup.tag})
                </strong>
              </div>

              <button
                type="button"
                onClick={handleNextWarmupRep}
                style={{
                  minHeight: 44,
                  padding: '0 12px',
                  borderRadius: 6,
                  border: '1px solid rgba(56, 189, 248, 0.34)',
                  background: '#0B1220',
                  color: '#BAE6FD',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <RefreshCw size={13} aria-hidden="true" />
                <span>Rotate Question</span>
              </button>
            </div>

            <p style={{ margin: 0, fontSize: 13.5, color: '#E2E8F0', lineHeight: 1.5 }}>
              {activeWarmup.prompt}
            </p>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
                gap: 8,
              }}
            >
              {activeWarmup.choices.map((choice) => {
                const picked = warmupPick === choice.id;
                const isRight = choice.id === activeWarmup.correctId;
                const revealed = warmupPick !== null;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    disabled={revealed}
                    onClick={() => handleSelectWarmupChoice(choice.id)}
                    style={{
                      minHeight: 44,
                      padding: '8px 12px',
                      borderRadius: 6,
                      textAlign: 'left',
                      fontSize: 13,
                      fontWeight: 700,
                      cursor: revealed ? 'default' : 'pointer',
                      border:
                        revealed && isRight
                          ? '1px solid #F4F8FF'
                          : picked && !isRight
                            ? '1px solid #F87171'
                            : '1px solid rgba(148, 163, 184, 0.25)',
                      background:
                        revealed && isRight
                          ? 'rgba(244, 248, 255, 0.16)'
                          : picked && !isRight
                            ? 'rgba(248, 113, 113, 0.16)'
                            : '#0B1220',
                      color: '#F8FAFC',
                    }}
                  >
                    {choice.label}
                  </button>
                );
              })}
            </div>

            {warmupPick !== null && (
              <div
                role="status"
                aria-live="polite"
                style={{
                  padding: '10px 12px',
                  borderRadius: 6,
                  background: isWarmupCorrect
                    ? 'rgba(244, 248, 255, 0.12)'
                    : 'rgba(248, 113, 113, 0.12)',
                  border: isWarmupCorrect
                    ? '1px solid rgba(244, 248, 255, 0.4)'
                    : '1px solid rgba(248, 113, 113, 0.4)',
                  display: 'grid',
                  gap: 6,
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: 13,
                    fontWeight: 800,
                    color: isWarmupCorrect ? '#F4F8FF' : '#FCA5A5',
                  }}
                >
                  {isWarmupCorrect ? (
                    <CheckCircle2 size={15} aria-hidden="true" />
                  ) : (
                    <XCircle size={15} aria-hidden="true" />
                  )}
                  <span>
                    {isWarmupCorrect
                      ? 'Sharp Warmup Rep Cleared!'
                      : 'Good Catch Before Real Chips Hit The Felt - Rotate For Another Rep'}
                  </span>
                </div>
                <p style={{ margin: 0, fontSize: 12.5, color: '#E2E8F0', lineHeight: 1.5 }}>
                  {activeWarmup.verdict}
                </p>
              </div>
            )}
          </div>

          {/* Launch Bar */}
          <div
            style={{
              padding: 14,
              borderRadius: 6,
              background: isRitualReady
                ? 'linear-gradient(135deg, rgba(244, 248, 255, 0.16) 0%, rgba(0, 212, 255, 0.14) 100%)'
                : '#06101F',
              border: isRitualReady
                ? '1px solid rgba(244, 248, 255, 0.52)'
                : '1px solid rgba(148, 163, 184, 0.22)',
              display: 'flex',
              flexWrap: 'wrap',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
            }}
          >
            <div style={{ display: 'grid', gap: 2 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12.5,
                  fontWeight: 800,
                  color: isRitualReady ? '#F4F8FF' : '#BAE6FD',
                }}
              >
                <Sparkles size={14} aria-hidden="true" />
                <span>
                  {isRitualReady
                    ? `Pre-Session Ritual Cleared (${activeStake.label} · ${activeStake.stopLossCap} Cap)`
                    : 'Complete All 3 Steps Above To Highlight Your Pre-Session Launch Bar'}
                </span>
              </div>
              <span style={{ fontSize: 12, color: '#CBD5E1' }}>
                Play Your A-Game With Disciplined Stop-Loss Boundaries And Log Results Right After.
              </span>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <a
                href="/hub/club-arena"
                style={{
                  minHeight: 44,
                  padding: '0 16px',
                  borderRadius: 6,
                  background: isRitualReady ? '#F4F8FF' : '#00D4FF',
                  color: '#06101F',
                  fontSize: 13,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <span>Sit At Club Arena Tables</span>
                <ArrowRight size={14} aria-hidden="true" />
              </a>

              <Link
                href="/hub/bankroll-manager"
                style={{
                  minHeight: 44,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: isRitualReady
                    ? '1px solid rgba(0, 212, 255, 0.55)'
                    : '1px solid rgba(148, 163, 184, 0.34)',
                  background: isRitualReady ? 'rgba(0, 212, 255, 0.16)' : '#0B1220',
                  color: isRitualReady ? '#E0F2FE' : '#CBD5E1',
                  fontSize: 13,
                  fontWeight: 800,
                  textDecoration: 'none',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                <Wallet size={14} aria-hidden="true" />
                <span>Log Session In Bankroll Manager</span>
              </Link>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
