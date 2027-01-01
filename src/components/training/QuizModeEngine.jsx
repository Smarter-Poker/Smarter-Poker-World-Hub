/**
 * QUIZ MODE ENGINE
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Timed quiz mode with competitive scoring:
 * - 3 difficulty levels: Quick (30s), Standard (60s), Expert (no timer)
 * - Mixed question types: action, sizing, range, EV estimation
 * - Streak bonuses, speed bonuses, perfect round bonuses
 * - Session summary with accuracy breakdown
 * - Leaderboard-ready score output
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { countLabel } from '../../lib/format/countLabel.mjs';

const DIFFICULTIES = [
  { id: 'quick', label: 'Quick', timer: 15, questions: 10, color: '#38bdf8' },
  { id: 'standard', label: 'Standard', timer: 30, questions: 15, color: '#3b82f6' },
  { id: 'expert', label: 'Expert', timer: 0, questions: 20, color: '#ef4444' },
];

// ●●● QUESTION BANK ●●●
const QUESTION_BANK = [
  // Action questions
  { type: 'action', q: 'Action folds to Under The Gun, who raises to 2.5 BB. You hold A♠K♠ on the Button. What is your best action?', options: ['Fold', 'Call', '3-Bet to 8x', '3-Bet to 10x'], correct: 2, explanation: 'AKs is a premium 3-bet hand from the Button against an Under The Gun raise.' },
  { type: 'action', q: 'Action folds to the Button, who raises to 2.5 BB; the Small Blind folds. You hold 9♣7♣ in the Big Blind. What is your best action?', options: ['Fold', 'Call', '3-Bet', 'All-in'], correct: 1, explanation: '97s has good implied odds and playability to defend the Big Blind against a Button raise.' },
  { type: 'action', q: 'CO with J♥T♥. Folds to you. What do you do?', options: ['Fold', 'Limp', 'Raise 2.2x', 'Raise 3x'], correct: 2, explanation: 'JTs is a clear open-raise from the CO. Standard 2.2x sizing.' },
  { type: 'action', q: 'K♠Q♦8♣ flop. You c-bet 33%, BB check-raises to 3x. You have A♠A♥.', options: ['Fold', 'Call', 'Re-raise', 'All-in'], correct: 1, explanation: 'AA is too strong to fold but re-raising turns our hand face-up. Call and reassess turn.' },
  { type: 'action', q: 'River: A♣K♦7♠4♥2♣. You have Q♠J♠ after barreling flop+turn. BB checks.', options: ['Check back', 'Bet 33%', 'Bet 75%', 'Overbet'], correct: 3, explanation: 'QJ has no showdown value. An overbet bluff is optimal as it polarizes our range and maximizes fold equity.' },

  // Sizing questions
  { type: 'sizing', q: 'Dry A♠7♦2♣ flop, BTN vs BB SRP. You\'re IP with range advantage. What c-bet size?', options: ['25-33%', '50%', '67-75%', 'Pot'], correct: 0, explanation: 'On dry boards with range advantage, small sizing lets you c-bet your entire range profitably.' },
  { type: 'sizing', q: 'Wet T♥9♥8♣ flop, you have J♠J♦ IP in SRP. Bet size?', options: ['33%', '50%', '75%', 'Overbet'], correct: 2, explanation: 'On coordinated boards, bigger sizing is needed to charge draws and protect your equity.' },
  { type: 'sizing', q: 'River with the nuts on a dry board. Opponent has shown strength. Size?', options: ['33%', '50%', '75%', 'Overbet'], correct: 3, explanation: 'With the nuts against a strong range, overbet to extract maximum value.' },

  // Range questions
  { type: 'range', q: 'At 6-max, approximately what percentage of hands should Under The Gun raise first in?', options: ['8-10%', '13-16%', '20-25%', '30-35%'], correct: 1, explanation: 'The Under The Gun raise-first-in range is typically 13-16% - pairs 22+, ATs+, KQs, AQo+.' },
  { type: 'range', q: 'At 6-max, approximately what percentage of hands should the Button raise first in?', options: ['20-25%', '30-35%', '40-50%', '55-65%'], correct: 2, explanation: 'The Button has the widest raise-first-in range at ~40-50% since only the blinds remain.' },
  { type: 'range', q: 'The Button raises first in. What percentage of hands should the Big Blind defend by calling or 3-betting?', options: ['20-30%', '35-45%', '50-60%', '65-75%'], correct: 2, explanation: 'The Big Blind gets the best odds and should defend ~50-60% against the Button, using a mix of calls and 3-bets.' },

  // EV questions
  { type: 'ev', q: 'You face a pot-sized bet on the river. You need at least what equity to call?', options: ['25%', '33%', '40%', '50%'], correct: 1, explanation: 'Facing a pot-sized bet, you need 33% equity: Risk/(Risk+Reward) = Pot/(Pot + 2*Pot) = 1/3.' },
  { type: 'ev', q: 'You have a flush draw on the flop (9 outs). What\'s your approximate equity to hit by the river?', options: ['19%', '27%', '35%', '42%'], correct: 2, explanation: 'Rule of 4: 9 outs × 4 = 36%. Actual: ~35% to hit a flush by the river with 2 cards to come.' },
  { type: 'ev', q: 'Pot is 100bb. You bet 50bb. Opponent needs to fold at least X% for a pure bluff to profit.', options: ['25%', '33%', '40%', '50%'], correct: 1, explanation: 'Bet/(Bet+Pot) = 50/(50+100) = 33%. Villain needs to fold 33%+ for your bluff to be profitable.' },

  // Concept questions
  { type: 'concept', q: 'What is "range advantage"?', options: ['Having more nut hands', 'Higher average equity', 'More combo draws', 'Better position'], correct: 1, explanation: 'Range advantage means your whole range has higher average equity on a board. Having more nut combos is nut advantage - a related but distinct concept.' },
  { type: 'concept', q: 'In a 3-bet pot, the 3-bettor typically has what advantage on most boards?', options: ['Position', 'Range advantage', 'Stack advantage', 'Information'], correct: 1, explanation: 'The 3-bettor has range advantage on most boards because their range is narrower and stronger.' },
  { type: 'concept', q: 'What does "polarized" mean in poker strategy?', options: ['Playing only premium hands', 'Betting with only strong hands and bluffs, not medium strength', 'Always raising or folding', 'Playing from the blinds'], correct: 1, explanation: 'A polarized range contains strong value hands and bluffs, with medium-strength hands checking.' },
];

// ●●● MAIN COMPONENT ●●●
export default function QuizModeEngine() {
  const [phase, setPhase] = useState('setup'); // setup | playing | results
  const [difficulty, setDifficulty] = useState(DIFFICULTIES[1]);
  const [questions, setQuestions] = useState([]);
  const [currentQ, setCurrentQ] = useState(0);
  const [selected, setSelected] = useState(null);
  const [timeLeft, setTimeLeft] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const timerRef = useRef(null);
  // Keep a ref to the latest handleAnswer so the timeout in the interval
  // never calls a stale closure
  const handleAnswerRef = useRef(null);

  // Start quiz
  const startQuiz = useCallback(() => {
    // Phase 62: Fisher-Yates instead of biased sort(()=>Math.random()-0.5).
    const _bank = [...QUESTION_BANK];
    for (let i = _bank.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [_bank[i], _bank[j]] = [_bank[j], _bank[i]];
    }
    const shuffled = _bank.slice(0, difficulty.questions);
    setQuestions(shuffled);
    setCurrentQ(0);
    setSelected(null);
    setAnswers([]);
    setStreak(0);
    setBestStreak(0);
    setTimeLeft(difficulty.timer);
    setPhase('playing');
  }, [difficulty]);

  // Timer
  useEffect(() => {
    if (phase !== 'playing' || difficulty.timer === 0 || selected !== null) return;
    timerRef.current = setInterval(() => {
      setTimeLeft(prev => {
        if (prev <= 1) {
          clearInterval(timerRef.current);
          // Auto-wrong on timeout (via ref to avoid stale closure)
          handleAnswerRef.current?.(-1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timerRef.current);
  }, [phase, currentQ, selected, difficulty.timer]);

  const handleAnswer = useCallback((optIdx) => {
    if (selected !== null) return;
    clearInterval(timerRef.current);
    setSelected(optIdx);
    const q = questions[currentQ];
    const isCorrect = optIdx === q?.correct;
    const timeBonus = difficulty.timer > 0 ? Math.round(timeLeft / difficulty.timer * 50) : 0;
    const streakBonus = isCorrect ? streak * 10 : 0;
    const basePoints = 100;
    // Wrong answers (including timeouts) score zero — no time bonus leaks
    const points = isCorrect ? basePoints + timeBonus + streakBonus : 0;

    setAnswers(prev => [...prev, {
      question: q, selected: optIdx, correct: isCorrect,
      points,
      timeLeft, streak: isCorrect ? streak + 1 : 0,
    }]);

    if (isCorrect) {
      setStreak(prev => {
        const newStreak = prev + 1;
        setBestStreak(best => Math.max(best, newStreak));
        return newStreak;
      });
    } else {
      setStreak(0);
    }
  }, [selected, questions, currentQ, timeLeft, streak, difficulty]);

  handleAnswerRef.current = handleAnswer;

  const nextQuestion = useCallback(() => {
    if (currentQ + 1 >= questions.length) {
      setPhase('results');
    } else {
      setCurrentQ(prev => prev + 1);
      setSelected(null);
      setTimeLeft(difficulty.timer);
    }
  }, [currentQ, questions, difficulty]);

  const totalScore = answers.reduce((s, a) => s + a.points, 0);
  const correctCount = answers.filter(a => a.correct).length;

  // ●●● SETUP PHASE ●●●
  if (phase === 'setup') {
    return (
      <div style={{ background: 'rgba(15,23,42,0.6)', borderRadius: 0, padding: 20, border: '1px solid rgba(255,255,255,0.06)' }}>
        <h3 style={{ color: '#f1f5f9', fontSize: 18, fontWeight: 700, margin: '0 0 16px 0' }}>
          Quiz Mode
        </h3>
        <div style={{ color: '#94a3b8', fontSize: 13, marginBottom: 16 }}>
          Test Your Poker Knowledge Under Pressure. Choose A Difficulty And Go.
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12, marginBottom: 20 }}>
          {DIFFICULTIES.map(d => (
            <div key={d.id} role="button" tabIndex={0} aria-pressed={difficulty.id === d.id} onClick={() => setDifficulty(d)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setDifficulty(d); } }} style={{
              padding: 16, borderRadius: 10, cursor: 'pointer', textAlign: 'center',
              background: difficulty.id === d.id ? `${d.color}15` : 'rgba(0,0,0,0.15)',
              border: difficulty.id === d.id ? `2px solid ${d.color}40` : '2px solid transparent',
              transition: 'all 0.2s',
            }}>
              <div style={{ color: d.color, fontSize: 18, fontWeight: 800, marginBottom: 4 }}>{d.label}</div>
              <div style={{ color: '#94a3b8', fontSize: 12 }}>{countLabel(d.questions, 'Question')}</div>
              <div style={{ color: '#64748b', fontSize: 12 }}>{d.timer > 0 ? `${d.timer}s per question` : 'No time limit'}</div>
            </div>
          ))}
        </div>

        <button onClick={startQuiz} style={{
          width: '100%', padding: '12px', borderRadius: 8, border: 'none', cursor: 'pointer',
          background: 'linear-gradient(135deg, #3b82f6, #60a5fa)', color: '#fff',
          fontSize: 16, fontWeight: 700,
        }}>
          Start Quiz
        </button>
      </div>
    );
  }

  // ●●● RESULTS PHASE ●●●
  if (phase === 'results') {
    const accuracy = questions.length > 0 ? Math.round(correctCount / questions.length * 100) : 0;
    const typeBreakdown = {};
    answers.forEach(a => {
      const type = a.question?.type || 'unknown';
      if (!typeBreakdown[type]) typeBreakdown[type] = { correct: 0, total: 0 };
      typeBreakdown[type].total++;
      if (a.correct) typeBreakdown[type].correct++;
    });

    return (
      <div style={{ background: 'rgba(15,23,42,0.6)', borderRadius: 0, padding: 20, border: '1px solid rgba(255,255,255,0.06)' }}>
        <h3 style={{ color: '#f1f5f9', fontSize: 18, fontWeight: 700, margin: '0 0 16px 0' }}>Quiz Results</h3>

        <div style={{ textAlign: 'center', marginBottom: 20 }}>
          <div style={{ color: accuracy >= 80 ? '#38bdf8' : accuracy >= 60 ? '#86daff' : '#ef4444', fontSize: 48, fontWeight: 800 }}>
            {totalScore}
          </div>
          <div style={{ color: '#94a3b8', fontSize: 14 }}>Points</div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 12, marginBottom: 16 }}>
          {[
            { label: 'Accuracy', value: `${accuracy}%`, color: accuracy >= 80 ? '#38bdf8' : '#86daff' },
            { label: 'Correct', value: `${correctCount}/${questions.length}`, color: '#3b82f6' },
            { label: 'Best Streak', value: bestStreak.toString(), color: '#86daff' },
            { label: 'Difficulty', value: difficulty.label, color: difficulty.color },
          ].map(s => (
            <div key={s.label} style={{ background: 'rgba(0,0,0,0.2)', borderRadius: 8, padding: 10, textAlign: 'center' }}>
              <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600, textTransform: 'uppercase' }}>{s.label}</div>
              <div style={{ color: s.color, fontSize: 18, fontWeight: 800 }}>{s.value}</div>
            </div>
          ))}
        </div>

        {/* Type breakdown */}
        <div style={{ background: 'rgba(0,0,0,0.15)', borderRadius: 8, padding: 12, marginBottom: 16 }}>
          <div style={{ color: '#64748b', fontSize: 12, fontWeight: 600, textTransform: 'uppercase', marginBottom: 8 }}>By Category</div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {Object.entries(typeBreakdown || {}).map(([type, data]) => (
              <div key={type} style={{ padding: '6px 10px', borderRadius: 6, background: 'rgba(255,255,255,0.04)', textAlign: 'center' }}>
                <div style={{ color: '#94a3b8', fontSize: 12, fontWeight: 600, textTransform: 'capitalize' }}>{type}</div>
                <div style={{ color: data.correct === data.total ? '#38bdf8' : '#86daff', fontSize: 14, fontWeight: 700 }}>
                  {data.correct}/{data.total}
                </div>
              </div>
            ))}
          </div>
        </div>

        <button onClick={() => setPhase('setup')} style={{
          width: '100%', padding: '12px', borderRadius: 8, border: 'none', cursor: 'pointer',
          background: 'linear-gradient(135deg, #3b82f6, #60a5fa)', color: '#fff', fontSize: 14, fontWeight: 700,
        }}>
          Play Again
        </button>
      </div>
    );
  }

  // ●●● PLAYING PHASE ●●●
  const q = questions[currentQ];
  if (!q) return null;

  return (
    <div style={{ background: 'rgba(15,23,42,0.6)', borderRadius: 0, padding: 20, border: '1px solid rgba(255,255,255,0.06)' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: '#f1f5f9', fontSize: 14, fontWeight: 700 }}>Q{currentQ + 1}/{questions.length}</span>
          <span style={{ color: '#64748b', fontSize: 12 }}>Score: {totalScore}</span>
          {streak > 1 && (
            <span style={{ padding: '2px 8px', borderRadius: 4, background: 'rgba(56, 189, 248,0.15)', color: '#38bdf8', fontSize: 12, fontWeight: 700 }}>
              ▲ {streak} Streak
            </span>
          )}
        </div>
        {difficulty.timer > 0 && (
          <div style={{
            color: timeLeft <= 5 ? '#ef4444' : '#f1f5f9',
            fontSize: 20, fontWeight: 800, fontFamily: 'var(--font-inter, Inter), -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
          }}>
            {timeLeft}s
          </div>
        )}
      </div>

      {/* Timer bar */}
      {difficulty.timer > 0 && (
        <div style={{ height: 3, background: 'rgba(255,255,255,0.06)', borderRadius: 2, marginBottom: 16 }}>
          <div style={{
            height: '100%', borderRadius: 2, transition: 'width 1s linear',
            width: `${(timeLeft / difficulty.timer) * 100}%`,
            background: timeLeft <= 5 ? '#ef4444' : timeLeft <= 10 ? '#38bdf8' : '#3b82f6',
          }} />
        </div>
      )}

      {/* Question */}
      <div style={{
        background: 'rgba(0,0,0,0.2)', borderRadius: 10, padding: 16, marginBottom: 16,
      }}>
        <div style={{
          padding: '2px 8px', borderRadius: 4, display: 'inline-block', marginBottom: 8,
          background: 'rgba(96, 165, 250,0.15)', color: '#60a5fa', fontSize: 12, fontWeight: 700,
          textTransform: 'uppercase',
        }}>
          {q.type}
        </div>
        <div style={{ color: '#f1f5f9', fontSize: 15, fontWeight: 600, lineHeight: 1.5 }}>
          {q.q}
        </div>
      </div>

      {/* Options */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginBottom: 16 }}>
        {q.options.map((opt, i) => {
          const isSelected = selected === i;
          const isCorrect = i === q.correct;
          const showResult = selected !== null;

          return (
            <button key={i} onClick={() => handleAnswer(i)} disabled={selected !== null} style={{
              padding: '12px 16px', borderRadius: 8,
              cursor: selected !== null ? 'default' : 'pointer', textAlign: 'left',
              background: showResult
                ? isCorrect ? 'rgba(56,189,248,0.15)' : isSelected ? 'rgba(239,68,68,0.15)' : 'rgba(255,255,255,0.03)'
                : 'rgba(255,255,255,0.06)',
              border: showResult
                ? isCorrect ? '1px solid rgba(56,189,248,0.3)' : isSelected ? '1px solid rgba(239,68,68,0.3)' : '1px solid transparent'
                : '1px solid rgba(255,255,255,0.06)',
              color: showResult
                ? isCorrect ? '#38bdf8' : isSelected ? '#ef4444' : '#64748b'
                : '#f1f5f9',
              fontSize: 13, fontWeight: 600, transition: 'all 0.2s',
            }}>
              {opt}
            </button>
          );
        })}
      </div>

      {/* Explanation */}
      {selected !== null && (
        <div style={{
          background: 'rgba(59,130,246,0.08)', borderRadius: 8, padding: 12, marginBottom: 12,
          border: '1px solid rgba(59,130,246,0.15)',
        }}>
          <div style={{ color: '#cbd5e1', fontSize: 12, lineHeight: 1.5 }}>{q.explanation}</div>
        </div>
      )}

      {selected !== null && (
        <button onClick={nextQuestion} style={{
          width: '100%', padding: '10px', borderRadius: 8, border: 'none', cursor: 'pointer',
          background: 'linear-gradient(135deg, #3b82f6, #60a5fa)', color: '#fff', fontSize: 14, fontWeight: 700,
        }}>
          {currentQ + 1 >= questions.length ? 'See Results' : 'Next Question'}
        </button>
      )}
    </div>
  );
}
