/**
 * MistakeVaultWarmup.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Adaptive Spaced-Repetition 2-Minute Brain Warm-Up powered by
 * academy_review_queue (Leitner Boxes 1 -> 4: 1d, 3d, 7d, 14d).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import React, { useState } from 'react';
import { Brain, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import Card from '../Card';
import { authedFetch } from '../../../lib/authUtils';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';

function parseWarmupCard(code) {
  const s = String(code || '').trim();
  if (s.length === 3 && s.startsWith('10')) return { rank: 'T', suit: s[2].toLowerCase() };
  return { rank: (s[0] || 'A').toUpperCase(), suit: (s[1] || 's').toLowerCase() };
}

function WarmupVisual({ visual }) {
  if (!visual) return null;
  const rows = [
    { label: 'Hero Hand', cards: visual.heroCards },
    { label: 'Board', cards: visual.board },
    { label: 'Opponent', cards: visual.villainCards },
  ].filter((r) => Array.isArray(r.cards) && r.cards.length > 0);
  if (rows.length === 0) return null;
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, marginBottom: 10, padding: 10, borderRadius: 6, background: '#06101F', border: '1px solid rgba(0, 212, 255, 0.2)' }}>
      {rows.map((r) => (
        <div key={r.label} style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: '#94A3B8', textTransform: 'uppercase' }}>{r.label}</span>
          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
            {r.cards.map((c, i) => {
              const { rank, suit } = parseWarmupCard(c);
              return <Card key={`${c}-${i}`} rank={rank} suit={suit} size="small" animate="none" />;
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function MistakeVaultWarmup({ dueCount = 0, onCompleted }) {
  const { tap, success, error: hapticError } = useHaptics();
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [graded, setGraded] = useState(null);
  const [error, setError] = useState(null);

  if (dueCount <= 0 && !active) return null;

  async function startWarmup() {
    setLoading(true);
    setError(null);
    setGraded(null);
    setAnswers({});
    try {
      const res = await authedFetch('/api/training/academy/assessment?type=warmup&targetId=mistake-vault');
      const data = await res.json();
      if (data?.success && Array.isArray(data.questions) && data.questions.length > 0) {
        setQuestions(data.questions);
        setActive(true);
      } else {
        setError('All caught up! No overdue review cards right now.');
      }
    } catch {
      setError('Could not load Mistake Vault warm-up.');
    } finally {
      setLoading(false);
    }
  }

  async function submitWarmup() {
    setLoading(true);
    setError(null);
    try {
      const res = await authedFetch('/api/training/academy/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assessmentType: 'warmup',
          targetId: 'mistake-vault',
          answers: questions.map((q) => ({ questionId: q.id, selectedOptionId: answers[q.id] })),
        }),
      });
      const data = await res.json();
      if (data?.success) {
        setGraded(data.graded);
        if (data.graded?.correctCount === data.graded?.totalCount) {
          trainingSounds.play('correct');
          success();
        } else {
          trainingSounds.play('wrong');
          hapticError();
        }
        onCompleted?.(data.progress);
      } else {
        setError(data?.error || 'Could not submit warm-up.');
      }
    } catch {
      setError('Network error submitting warm-up.');
    } finally {
      setLoading(false);
    }
  }

  const allAnswered = questions.length > 0 && questions.every((q) => Boolean(answers[q.id]));

  return (
    <section
      aria-label="Mistake Vault 2-Minute Brain Warm-Up"
      style={{
        padding: 18,
        borderRadius: 8,
        background: 'rgba(56, 189, 248, 0.08)',
        border: '1px solid rgba(56, 189, 248, 0.3)',
        marginBottom: 20,
      }}
    >
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Brain size={20} color="#38BDF8" aria-hidden="true" />
          <div>
            <strong style={{ fontSize: 15, color: '#BAE6FD', display: 'block' }}>
              2-Minute Mistake Vault Warm-Up ({dueCount} {dueCount === 1 ? 'Card' : 'Cards'} Due)
            </strong>
            <span style={{ fontSize: 13, color: '#CBD5E1' }}>
              Spaced Repetition Surfaces Earlier Missed Spots Right Before You Forget Them.
            </span>
          </div>
        </div>

        {!active && (
          <button
            type="button"
            disabled={loading}
            onClick={startWarmup}
            style={{
              minHeight: 44,
              padding: '0 16px',
              borderRadius: 10,
              border: 'none',
              background: '#38BDF8',
              color: '#0B1220',
              fontWeight: 800,
              fontSize: 13,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
          >
            <RefreshCw size={14} aria-hidden="true" />
            <span>{loading ? 'Loading...' : 'Run 2-Min Warm-Up'}</span>
          </button>
        )}
      </div>

      {error && <p style={{ margin: '10px 0 0', fontSize: 13, color: '#FCA5A5' }}>{error}</p>}

      {active && !graded && (
        <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
          {questions.map((q, idx) => (
            <div key={q.id} style={{ padding: 12, borderRadius: 10, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#F8FAFC', marginBottom: 8 }}>
                {idx + 1}. {q.prompt}
              </div>
              <WarmupVisual visual={q.visual} />
              <div style={{ display: 'grid', gap: 6 }}>
                {q.options.map((opt) => {
                  const selected = answers[q.id] === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        tap();
                        setAnswers((prev) => ({ ...prev, [q.id]: opt.id }));
                      }}
                      style={{
                        minHeight: 44,
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: selected ? '1px solid #38BDF8' : '1px solid rgba(148,163,184,0.2)',
                        background: selected ? 'rgba(56, 189, 248, 0.14)' : 'rgba(255,255,255,0.03)',
                        color: '#F1F5F9',
                        textAlign: 'left',
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <button
            type="button"
            disabled={!allAnswered || loading}
            onClick={submitWarmup}
            style={{
              minHeight: 46,
              borderRadius: 10,
              border: 'none',
              background: allAnswered ? '#00D4FF' : 'rgba(148,163,184,0.2)',
              color: allAnswered ? '#06101F' : '#94A3B8',
              fontWeight: 800,
              fontSize: 14,
              cursor: allAnswered ? 'pointer' : 'not-allowed',
            }}
          >
            {loading ? 'Grading Warm-Up...' : 'Grade Warm-Up & Advance Leitner Boxes'}
          </button>
        </div>
      )}

      {graded && (
        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          <div style={{ fontWeight: 800, color: '#4ADE80', fontSize: 14 }}>
            Warm-Up Complete: {graded.correctCount}/{graded.totalCount} ({graded.scorePct}%)
          </div>
          {graded.results.map((r) => (
            <div key={r.questionId} style={{ padding: 10, borderRadius: 10, background: '#0B1220', fontSize: 13, display: 'flex', gap: 8 }}>
              {r.isCorrect ? (
                <CheckCircle2 size={16} color="#4ADE80" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              ) : (
                <XCircle size={16} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
              )}
              <div>
                <strong style={{ color: '#F8FAFC' }}>{r.prompt}</strong>
                <div style={{ color: '#CBD5E1', marginTop: 4 }}>{r.explanation}</div>
              </div>
            </div>
          ))}
          <button
            type="button"
            onClick={() => setActive(false)}
            style={{
              minHeight: 44,
              borderRadius: 10,
              border: '1px solid rgba(148,163,184,0.3)',
              background: 'rgba(255,255,255,0.05)',
              color: '#F1F5F9',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Close Warm-Up
          </button>
        </div>
      )}
    </section>
  );
}
