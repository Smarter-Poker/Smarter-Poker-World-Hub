import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/router';
import { countLabel } from '../../lib/format/countLabel.mjs';

const STORAGE_KEY = 'sp_training_placement_v1';

const FORMAT_OPTIONS = [
  {
    id: 'cash',
    label: 'Cash 6-Max',
    subtitle: '100 BB Deep-Stack Postflop & Preflop Solver Mastery',
  },
  {
    id: 'mtt',
    label: 'MTT & ICM',
    subtitle: 'Short-Stack Push/Fold, Bubble Pressure & Final Table ICM',
  },
  {
    id: 'spins',
    label: 'Spins 3-Max',
    subtitle: 'Hyper-Turbo 25 BB Ranges, Button Limps & Endgame Battles',
  },
];

const PLACEMENT_SPOTS = [
  {
    id: 'spot-preflop-rfi',
    stepLabel: 'Hand 1 Of 3: Preflop RFI',
    tag: 'Preflop RFI',
    situation: 'Action Folds To You On The Button With 100 BB Effective. You Hold A♠ 5♠.',
    prompt: 'What Is The Solver-Optimal First-In Action?',
    options: [
      { id: 'raise', label: 'Raise 2.5 BB', isCorrect: true },
      { id: 'raise_big', label: 'Raise 4 BB', isCorrect: false },
      { id: 'limp', label: 'Limp 1 BB', isCorrect: false },
      { id: 'fold', label: 'Fold', isCorrect: false },
    ],
    takeaway: 'Suited Wheel Aces Play Pure Raise First In On The Button For High Playability And Ace Blockers.',
  },
  {
    id: 'spot-flop-cbet',
    stepLabel: 'Hand 2 Of 3: Flop C-Bet Texture',
    tag: 'Flop C-Bet Texture',
    situation: 'Button Raises First In To 2.5 BB, Big Blind Calls. Flop Comes K♠ 7♦ 2♣ Rainbow. You Hold A♦ Q♣ In Position.',
    prompt: 'How Does PioSOLVER Play Across This High-Card Dry Texture?',
    options: [
      { id: 'bet_33', label: 'Bet 33% Pot', isCorrect: true },
      { id: 'bet_66', label: 'Bet 66% Pot', isCorrect: false },
      { id: 'bet_100', label: 'Bet 100% Overbet', isCorrect: false },
      { id: 'check', label: 'Pure Check Back', isCorrect: false },
    ],
    takeaway: 'On Dry King-High Rainbow Boards, In-Position Holds Massive Range Advantage And Fires High-Frequency Small C-Bets.',
  },
  {
    id: 'spot-turn-bluff-catcher',
    stepLabel: 'Hand 3 Of 3: Turn Bluff-Catcher',
    tag: 'Turn Bluff-Catcher',
    situation: 'Big Blind Vs. Button. Board Is Q♥ 9♥ 4♣ 2♠. Villain Fires A 75% Pot Turn Barrel. You Hold Q♣ T♦.',
    prompt: 'What Is The Solver Defense Line With Top Pair Unblocking Hearts?',
    options: [
      { id: 'call', label: 'Call', isCorrect: true },
      { id: 'raise_small', label: 'Check-Raise 2.5x', isCorrect: false },
      { id: 'raise', label: 'Check-Raise All-In', isCorrect: false },
      { id: 'fold', label: 'Fold', isCorrect: false },
    ],
    takeaway: 'Unblocking Missed Heart Draws Makes Q♣ T♦ A Pure Turn Bluff-Catcher That Calls Profitably Against Polarized Barrels.',
  },
];

const RECOMMENDED_GAMES = {
  cash: {
    simple: { id: 'cash-001', name: 'Preflop Blueprint' },
    grouped: { id: 'cash-002', name: 'C-Bet Academy' },
    exact: { id: 'cash-005', name: 'Bluff Catcher' },
  },
  mtt: {
    simple: { id: 'mtt-001', name: 'Push/Fold Mastery' },
    grouped: { id: 'mtt-002', name: 'ICM Fundamentals' },
    exact: { id: 'mtt-004', name: 'Final Table ICM' },
  },
  spins: {
    simple: { id: 'spins-001', name: 'Hyper Opener' },
    grouped: { id: 'spins-003', name: 'Button Limp' },
    exact: { id: 'spins-002', name: 'Jackpot Pressure' },
  },
};

function resolveTierFromScore(score) {
  if (score >= 3) {
    return {
      tier: 'exact',
      tierLabel: 'Crusher / Exact',
      description: 'Full Exact Solver Sizing Vocabulary With Precision Mixed-Frequency Grading.',
    };
  }
  if (score === 2) {
    return {
      tier: 'grouped',
      tierLabel: 'Intermediate / Grouped',
      description: 'Grouped Bet-Sizing Buckets Focused On Range Advantage And Street Planning.',
    };
  }
  return {
    tier: 'simple',
    tierLabel: 'Beginner / Simple',
    description: 'Simplified Action Choices Built To Lock In Core Preflop And Flop Fundamentals.',
  };
}

export default function FirstRunPlacementModal({
  isOpen = true,
  onClose,
  onComplete = null,
}) {
  const router = useRouter();
  const [step, setStep] = useState(0); // 0 = format, 1..3 = spots, 4 = result
  const [selectedFormat, setSelectedFormat] = useState('cash');
  const [answers, setAnswers] = useState({});

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return undefined;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && typeof onClose === 'function') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const score = useMemo(() => {
    let correct = 0;
    for (const spot of PLACEMENT_SPOTS) {
      const pickedId = answers[spot.id];
      const matched = spot.options.find((o) => o.id === pickedId);
      if (matched?.isCorrect) correct += 1;
    }
    return correct;
  }, [answers]);

  const calibration = useMemo(() => {
    const tierInfo = resolveTierFromScore(score);
    const fmtGroup = RECOMMENDED_GAMES[selectedFormat] || RECOMMENDED_GAMES.cash;
    const game = fmtGroup[tierInfo.tier] || fmtGroup.simple;
    return {
      format: selectedFormat,
      score,
      totalSpots: PLACEMENT_SPOTS.length,
      tier: tierInfo.tier,
      tierLabel: tierInfo.tierLabel,
      description: tierInfo.description,
      recommendedGameId: game.id,
      recommendedGameName: game.name,
    };
  }, [score, selectedFormat]);

  // Persist calibration when reaching Result Screen (step 4)
  useEffect(() => {
    if (step !== 4) return;
    const record = {
      ...calibration,
      completedAt: new Date().toISOString(),
    };
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(record));
      } catch {
        // ignore storage errors
      }
    }
    if (typeof onComplete === 'function') {
      onComplete(record);
    }
  }, [step, calibration, onComplete]);

  const handleSelectAnswer = useCallback((spotId, optionId) => {
    setAnswers((prev) => ({ ...prev, [spotId]: optionId }));
    setStep((prev) => prev + 1);
  }, []);

  const handleRetake = useCallback(() => {
    setAnswers({});
    setStep(0);
  }, []);

  const handleLaunchArena = useCallback(() => {
    const targetUrl = `/hub/training/arena/${encodeURIComponent(calibration.recommendedGameId)}?difficulty=${encodeURIComponent(calibration.tier)}`;
    if (typeof onClose === 'function') {
      onClose();
    }
    if (router && typeof router.push === 'function') {
      void router.push(targetUrl);
    } else if (typeof window !== 'undefined') {
      window.location.href = targetUrl;
    }
  }, [calibration, onClose, router]);

  if (!isOpen) return null;

  const activeSpot = step >= 1 && step <= 3 ? PLACEMENT_SPOTS[step - 1] : null;
  const progressPct = Math.round((Math.min(4, step) / 4) * 100);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Interactive 3-Hand Skill Placement"
      data-first-run-placement="true"
      className="smarterdesign"
      onClick={(e) => {
        if (e.target === e.currentTarget && typeof onClose === 'function') {
          onClose();
        }
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1250,
        background: 'rgba(2, 6, 23, 0.84)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        overflowY: 'auto',
      }}
    >
      <div
        className="sp-training-modal-surface"
        style={{
          width: '100%',
          maxWidth: 580,
          background: 'linear-gradient(180deg, #0f172a 0%, #020617 100%)',
          border: '1px solid rgba(56, 189, 248, 0.5)',
          borderRadius: 10,
          padding: 20,
          color: '#f8fafc',
          display: 'grid',
          gap: 16,
          boxShadow: '0 20px 50px rgba(0, 0, 0, 0.65)',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8' }}>
              60-Second Skill Calibration
            </div>
            <h2 style={{ margin: '2px 0 0', fontSize: 18, fontWeight: 800, color: '#f8fafc' }}>
              Interactive 3-Hand Skill Placement
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Skill Placement"
            style={{
              background: 'rgba(30, 41, 59, 0.9)',
              border: '1px solid rgba(148, 163, 184, 0.4)',
              borderRadius: 6,
              color: '#e2e8f0',
              fontSize: 12,
              fontWeight: 700,
              padding: '6px 12px',
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>

        {/* Progress Bar */}
        <div style={{ display: 'grid', gap: 4 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#94a3b8' }}>
            <span>
              {step === 0
                ? 'Step 0 Of 3: Primary Format'
                : step <= 3
                  ? `Step ${step} Of 3: Calibration Hand`
                  : 'Calibration Complete'}
            </span>
            <span>{progressPct}%</span>
          </div>
          <div
            style={{
              height: 6,
              borderRadius: 4,
              background: '#1e293b',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                width: `${progressPct}%`,
                height: '100%',
                background: 'linear-gradient(90deg, #0ea5e9 0%, #34d399 100%)',
                transition: 'width 0.2s ease',
              }}
            />
          </div>
        </div>

        {/* Step 0: Choose Primary Format */}
        {step === 0 && (
          <div style={{ display: 'grid', gap: 12 }} data-placement-step="0">
            <div style={{ fontSize: 14, fontWeight: 700, color: '#e2e8f0' }}>
              Choose Your Primary Poker Format
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {FORMAT_OPTIONS.map((fmt) => {
                const isSelected = selectedFormat === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    aria-pressed={isSelected}
                    data-placement-format={fmt.id}
                    onClick={() => setSelectedFormat(fmt.id)}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: 8,
                      cursor: 'pointer',
                      display: 'grid',
                      gap: 4,
                      background: isSelected ? 'rgba(14, 165, 233, 0.22)' : 'rgba(30, 41, 59, 0.72)',
                      border: `1px solid ${isSelected ? '#38bdf8' : 'rgba(148, 163, 184, 0.3)'}`,
                      color: '#f8fafc',
                    }}
                  >
                    <span style={{ fontSize: 14, fontWeight: 800, color: isSelected ? '#38bdf8' : '#f8fafc' }}>
                      {fmt.label}
                    </span>
                    <span style={{ fontSize: 12, color: '#cbd5e1' }}>{fmt.subtitle}</span>
                  </button>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button
                type="button"
                data-placement-start="true"
                onClick={() => setStep(1)}
                style={{
                  padding: '10px 18px',
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: 'linear-gradient(180deg, #0ea5e9 0%, #0284c7 100%)',
                  border: '1px solid #38bdf8',
                  color: '#f8fafc',
                }}
              >
                Start 3-Hand Calibration
              </button>
            </div>
          </div>
        )}

        {/* Steps 1-3: Deterministic Poker Spot Questions */}
        {activeSpot && (
          <div style={{ display: 'grid', gap: 12 }} data-placement-step={String(step)}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: 6,
                  fontSize: 12,
                  fontWeight: 700,
                  background: 'rgba(14, 165, 233, 0.2)',
                  border: '1px solid rgba(56, 189, 248, 0.5)',
                  color: '#38bdf8',
                }}
              >
                {activeSpot.stepLabel}
              </span>
              <span style={{ fontSize: 12, color: '#94a3b8', fontWeight: 600 }}>
                {activeSpot.tag}
              </span>
            </div>

            <div
              style={{
                background: 'rgba(30, 41, 59, 0.78)',
                border: '1px solid rgba(148, 163, 184, 0.3)',
                borderRadius: 8,
                padding: 14,
                display: 'grid',
                gap: 8,
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', lineHeight: 1.5 }}>
                {activeSpot.situation}
              </div>
              <div style={{ fontSize: 13, fontWeight: 600, color: '#38bdf8' }}>
                {activeSpot.prompt}
              </div>
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {activeSpot.options.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  data-placement-option={opt.id}
                  onClick={() => handleSelectAnswer(activeSpot.id, opt.id)}
                  style={{
                    padding: '11px 14px',
                    borderRadius: 8,
                    fontSize: 14,
                    fontWeight: 700,
                    textAlign: 'left',
                    cursor: 'pointer',
                    background: 'rgba(15, 23, 42, 0.9)',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    color: '#f8fafc',
                  }}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Step 4: Result Screen */}
        {step === 4 && (
          <div style={{ display: 'grid', gap: 14 }} data-placement-result="true">
            <div
              style={{
                background: 'rgba(16, 185, 129, 0.14)',
                border: '1px solid rgba(52, 211, 153, 0.5)',
                borderRadius: 8,
                padding: 14,
                display: 'grid',
                gap: 6,
              }}
            >
              <div style={{ fontSize: 12, fontWeight: 700, color: '#6ee7b7' }}>
                Calibrated Skill Tier ({countLabel(calibration.score, 'Correct Spot')} Out Of 3)
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
                {calibration.tierLabel}
              </div>
              <div style={{ fontSize: 12, color: '#e2e8f0', lineHeight: 1.5 }}>
                {calibration.description}
              </div>
              <div style={{ fontSize: 12, color: '#38bdf8', fontWeight: 700, marginTop: 4 }}>
                Recommended Arena Launch: {calibration.recommendedGameName} ({calibration.recommendedGameId})
              </div>
            </div>

            <div style={{ display: 'grid', gap: 6 }}>
              {PLACEMENT_SPOTS.map((spot) => {
                const picked = answers[spot.id];
                const isRight = spot.options.find((o) => o.id === picked)?.isCorrect;
                return (
                  <div
                    key={spot.id}
                    style={{
                      padding: '8px 10px',
                      borderRadius: 6,
                      background: 'rgba(30, 41, 59, 0.72)',
                      border: `1px solid ${isRight ? 'rgba(52, 211, 153, 0.45)' : 'rgba(248, 113, 113, 0.45)'}`,
                      fontSize: 12,
                    }}
                  >
                    <div style={{ fontWeight: 700, color: isRight ? '#6ee7b7' : '#f87171' }}>
                      {spot.tag}: {isRight ? 'Solver Optimal' : 'Adjustment Needed'}
                    </div>
                    <div style={{ color: '#cbd5e1', marginTop: 2 }}>{spot.takeaway}</div>
                  </div>
                );
              })}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                onClick={handleRetake}
                style={{
                  padding: '9px 14px',
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: 'rgba(30, 41, 59, 0.9)',
                  border: '1px solid rgba(148, 163, 184, 0.4)',
                  color: '#cbd5e1',
                }}
              >
                Retake Placement
              </button>

              <button
                type="button"
                data-launch-calibrated-arena="true"
                onClick={handleLaunchArena}
                style={{
                  padding: '10px 18px',
                  borderRadius: 6,
                  fontSize: 13,
                  fontWeight: 800,
                  cursor: 'pointer',
                  background: 'linear-gradient(180deg, #10b981 0%, #059669 100%)',
                  border: '1px solid #34d399',
                  color: '#f8fafc',
                }}
              >
                Launch Calibrated Arena
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
