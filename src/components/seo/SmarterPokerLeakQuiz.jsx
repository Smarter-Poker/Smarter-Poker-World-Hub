import React, { useEffect, useRef, useState } from 'react';
import { trackSeoFunnelEvent } from '../../lib/seo/seoFunnelTelemetry';

const LEAK_SPOTS = [
  {
    id: 'pot-odds-flush',
    question: '1. Facing A 50% Pot Bet On The Turn With A 9-Out Flush Draw (~19.6% Equity), What Is Your Break-Even Equity Needed?',
    options: [
      { label: '25.0% (3:1 Pot Odds - Fold Without Implied Odds)', correct: true },
      { label: '16.7% (Always Pure Call)', correct: false },
      { label: '33.3% (2:1 Pot Odds)', correct: false },
    ],
    takeaway: 'A half-pot bet always lays 3:1 pot odds, requiring 25.0% equity to break even.',
  },
  {
    id: 'mdf-half-pot',
    question: '2. What Is Your Minimum Defense Frequency (MDF) Against A 50% Pot River Bet?',
    options: [
      { label: '50.0%', correct: false },
      { label: '66.7%', correct: true },
      { label: '75.0%', correct: false },
    ],
    takeaway: 'MDF = Pot / (Pot + Bet) = 1 / 1.5 = 66.7%. Folding more lets villains profitably bluff any two cards.',
  },
  {
    id: 'icm-bubble',
    question: '3. On A 4-Handed Tournament Bubble With A Medium Stack, How Should You Adjust Your Calling Range Versus The Chip Leader Shove?',
    options: [
      { label: 'Call Tighter Than Chip-EV Because Eliminations Cost Pay-Jump Equity', correct: true },
      { label: 'Call Wider To Double Up Quickly', correct: false },
      { label: 'Call Identically To A Cash Game', correct: false },
    ],
    takeaway: 'ICM bubble pressure raises your required equity dramatically when short stacks can bust before you.',
  },
  {
    id: 'live-rake-cap',
    question: '4. In A High-Rake Live $1/$3 Cash Game (10% Up To $7 + $2 Drop), Which Preflop Adjustment Saves The Most BB/100?',
    options: [
      { label: 'Limp Behind More Speculative Hands', correct: false },
      { label: '3-Bet Or Fold More Often To Take Pots Preflop Without Paying Postflop Rake', correct: true },
      { label: 'Flat Call Every Button Open From The Small Blind', correct: false },
    ],
    takeaway: 'No-flop-no-drop rules reward aggressive 3-betting and tighter cold-calling in high-rake live rooms.',
  },
  {
    id: 'cbet-dry-board',
    question: '5. You Open The Button And The Big Blind Calls. On K-7-2 Rainbow, What Is The Standard GTO C-Bet Strategy?',
    options: [
      { label: 'Small Sizing (25%-33% Pot) At High Frequency', correct: true },
      { label: 'Check Back 100% Of Your Range', correct: false },
      { label: 'Overbet 150% Pot With Your Entire Range', correct: false },
    ],
    takeaway: 'Dry King-high boards heavily favor the preflop raiser range, making high-frequency small c-bets dominant.',
  },
];

function gradeForScore(score) {
  if (score === 5) return { grade: 'A+', summary: 'Sharp GTO Fundamentals' };
  if (score === 4) return { grade: 'A-', summary: 'Strong Winning Baseline' };
  if (score === 3) return { grade: 'B', summary: 'Solid Foundation With 1-2 Costly Leaks' };
  if (score === 2) return { grade: 'C', summary: 'Fixable Math & Bubble Leaks Detected' };
  return { grade: 'D', summary: 'High-Impact Study Gains Available Today' };
}

/**
 * Interactive 60-Second 5-Spot Poker Leak Diagnostic Quiz.
 * Converts cold organic visitors with instant grading + 1-Tap signup to unlock
 * personalized study plan, 500 Free Diamonds, and KINGS CLUB access.
 */
export default function SmarterPokerLeakQuiz() {
  const [answers, setAnswers] = useState({});
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const answeredCount = Object.keys(answers).length;
  const completed = answeredCount === LEAK_SPOTS.length;
  const score = LEAK_SPOTS.reduce((acc, spot) => (answers[spot.id] === true ? acc + 1 : acc), 0);
  const result = gradeForScore(score);

  const handleSelect = (spotId, isCorrect) => {
    setAnswers((prev) => ({ ...prev, [spotId]: isCorrect }));
    trackSeoFunnelEvent('seo_leak_quiz_answered', { spot_id: spotId, correct: isCorrect });
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sp:seo-tool-engaged', { detail: { tool: 'poker-leak-quiz', spotId } }));
    }
  };

  const handleUnlockPlan = () => {
    if (typeof window === 'undefined') return;
    const tag = `leak-quiz-score-${score}`;
    trackSeoFunnelEvent('seo_leak_quiz_cta_clicked', { score, grade: result.grade, unlock_key: tag });
    window.dispatchEvent(
      new CustomEvent('sp:open-quick-signup', {
        detail: {
          source: 'poker-leak-diagnostic-quiz',
          unlockKey: tag,
          context: tag,
          redirectPath: '/daily-spot',
          title: `Grade ${result.grade} (${score}/5): Unlock Your Study Plan & 500 Free Diamonds`,
        },
      })
    );
  };

  const handleCopyGrade = async () => {
    const shareUrl = `https://smarter.poker/daily-spot?score=${score}&grade=${encodeURIComponent(result.grade)}&utm_source=share&utm_medium=leak_quiz&utm_campaign=grade_${encodeURIComponent(result.grade)}`;
    const text = `I Scored ${score}/5 (Grade ${result.grade}) On The 60-Second Smarter.Poker Leak Diagnostic: ${shareUrl}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      } else if (typeof document !== 'undefined') {
        const input = document.createElement('input');
        input.value = text;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      trackSeoFunnelEvent('seo_leak_quiz_grade_copied', { score, grade: result.grade });
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
      copyTimerRef.current = setTimeout(() => setCopied(false), 2500);
    } catch (_e) {
      // Clipboard unavailable
    }
  };

  return (
    <section
      aria-labelledby="poker-leak-quiz-heading"
      data-testid="poker-leak-diagnostic-quiz"
      style={{
        background: '#0a1628',
        border: '1px solid rgba(56, 189, 248, 0.4)',
        padding: '22px 20px',
        margin: '24px 0',
      }}
    >
      <div
        style={{
          fontSize: 11,
          fontWeight: 800,
          letterSpacing: '0.08em',
          textTransform: 'uppercase',
          color: '#38bdf8',
          marginBottom: 6,
        }}
      >
        60-Second Poker Leak Diagnostic ({answeredCount}/{LEAK_SPOTS.length} Answered)
      </div>
      <h2 id="poker-leak-quiz-heading" style={{ margin: '0 0 14px', fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
        Find Your Biggest Poker Leaks In 5 Quick Spots
      </h2>

      <div style={{ display: 'grid', gap: 14 }}>
        {LEAK_SPOTS.map((spot) => {
          const picked = answers[spot.id];
          return (
            <div
              key={spot.id}
              style={{
                background: '#07101f',
                border: '1px solid rgba(148, 163, 184, 0.22)',
                padding: '14px 14px',
              }}
            >
              <div style={{ fontSize: 14, fontWeight: 700, color: '#f1f5f9', marginBottom: 10 }}>
                {spot.question}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {spot.options.map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => handleSelect(spot.id, opt.correct)}
                    style={{
                      background:
                        picked !== undefined && opt.correct
                          ? 'rgba(16, 185, 129, 0.22)'
                          : 'rgba(15, 23, 42, 0.9)',
                      border:
                        picked !== undefined && opt.correct
                          ? '1px solid #34d399'
                          : '1px solid rgba(148, 163, 184, 0.35)',
                      color: '#e2e8f0',
                      fontSize: 12.5,
                      fontWeight: 700,
                      padding: '8px 12px',
                      cursor: 'pointer',
                      textAlign: 'left',
                    }}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {picked !== undefined ? (
                <div
                  style={{
                    marginTop: 8,
                    fontSize: 12.5,
                    color: picked ? '#6ee7b7' : '#fcd34d',
                    lineHeight: 1.45,
                  }}
                >
                  {picked ? 'Correct: ' : 'Leak Spotted: '}
                  {spot.takeaway}
                </div>
              ) : null}
            </div>
          );
        })}
      </div>

      {completed ? (
        <div
          data-testid="poker-leak-quiz-result"
          style={{
            marginTop: 18,
            padding: '16px 18px',
            background: 'linear-gradient(135deg, rgba(14, 116, 144, 0.24), rgba(15, 23, 42, 0.95))',
            border: '1px solid rgba(56, 189, 248, 0.5)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 18, fontWeight: 900, color: '#ffffff' }}>
              Your Diagnostic Grade: {result.grade} ({score}/5)
            </div>
            <div style={{ fontSize: 13, color: '#cbd5e1', marginTop: 3 }}>
              {result.summary}. Save Your Results, Claim 500 Free Diamonds &amp; Enter KINGS CLUB.
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={handleUnlockPlan}
              data-testid="leak-quiz-unlock-btn"
              style={{
                background: '#0ea5e9',
                color: '#04121f',
                border: 'none',
                fontWeight: 800,
                fontSize: 13,
                padding: '10px 14px',
                cursor: 'pointer',
              }}
            >
              Unlock Study Plan &amp; 500 Free Diamonds
            </button>
            <button
              type="button"
              onClick={handleCopyGrade}
              data-testid="leak-quiz-share-btn"
              style={{
                background: 'rgba(15, 23, 42, 0.9)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#e2e8f0',
                fontWeight: 700,
                fontSize: 13,
                padding: '9px 13px',
                cursor: 'pointer',
              }}
            >
              {copied ? 'Score Copied!' : 'Share My Grade'}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  );
}
