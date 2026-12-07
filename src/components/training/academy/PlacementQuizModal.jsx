/**
 * PlacementQuizModal.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Optional 60-Second "Where Should I Start?" 6-question server-graded intake.
 * Fetches blind questions from /api/training/academy/assessment?type=placement
 * and submits to /api/training/academy/grade so casual home-game players can
 * cleanly fast-track into Phase 2 or Phase 3 while true beginners start at
 * Phase 1, Day 1.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { AcademySpotHelp } from './AcademySpotReport';
import styles from './AcademyCourse.module.css';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { X, Compass, CheckCircle2, XCircle, ArrowRight, Loader2 } from 'lucide-react';
import { authedFetch, getAccessToken, getAuthUser } from '../../../lib/authUtils';
import { getLessonMetaById } from '../../../content/academy/curriculum';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { recordAcademyFunnelEvent } from '../../../lib/academy/academyTelemetry';
import AcademyLessonCard from './AcademyLessonCard';

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

const PLACEMENT_AXIS_BY_ID = Object.freeze({
  'pl-1': 'Hand Rankings',
  'pl-2': 'Position',
  'pl-3': 'TDA Rules',
  'pl-4': 'Preflop',
  'pl-5': 'Pot Odds',
  'pl-6': 'Postflop',
});

const PLACEMENT_AXIS_BY_TAG = Object.freeze({
  kicker_tiebreaker: 'Hand Rankings',
  postflop_action_order: 'Position',
  one_chip_rule: 'TDA Rules',
  rfi_over_open_limp: 'Preflop',
  pot_odds_vs_rule_of_two: 'Pot Odds',
  dry_board_small_cbet: 'Postflop',
});

const PLACEMENT_AXIS_FALLBACK = Object.freeze([
  'Hand Rankings',
  'Position',
  'TDA Rules',
  'Preflop',
  'Pot Odds',
  'Postflop',
]);

function resolvePlacementAxis(item, idx) {
  return (
    PLACEMENT_AXIS_BY_ID[item?.questionId] ||
    PLACEMENT_AXIS_BY_TAG[item?.conceptTag] ||
    PLACEMENT_AXIS_FALLBACK[idx] ||
    'Poker Fundamentals'
  );
}

function parsePlacementCard(code) {
  const s = String(code || '').trim();
  if (s.length === 3 && s.startsWith('10')) {
    return { rank: 'T', suit: (s[2] || 's').toLowerCase() };
  }
  return {
    rank: (s[0] || 'A').toUpperCase(),
    suit: (s[1] || 's').toLowerCase(),
  };
}

function PlacementQuestionVisual({ visual, fourColorDeck = true, colorBlindDeck = false }) {
  if (!visual) return null;
  const cardGroups = [
    { label: 'Hero Hand', cards: visual.heroCards },
    { label: 'Board', cards: visual.board },
    { label: 'Opponent Hand', cards: visual.villainCards },
  ].filter((g) => Array.isArray(g.cards) && g.cards.length > 0);
  const hasMeta = Boolean(
    visual.heroPosition || visual.pot != null || visual.bet != null || visual.caption
  );
  if (cardGroups.length === 0 && !hasMeta) return null;

  return (
    <div
      style={{
        marginBottom: 10,
        padding: 10,
        borderRadius: 6,
        background: '#06101F',
        border: '1px solid rgba(0, 212, 255, 0.22)',
        display: 'flex',
        flexWrap: 'wrap',
        gap: 12,
        alignItems: 'center',
      }}
    >
      {cardGroups.map((group) => (
        <div key={group.label} style={{ display: 'grid', gap: 4 }}>
          <span style={{ fontSize: 12, fontWeight: 800, color: '#94A3B8', textTransform: 'uppercase' }}>
            {group.label}
          </span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
            {group.cards.map((cardCode, idx) => {
              const { rank, suit } = parsePlacementCard(cardCode);
              return (
                <AcademyLessonCard
                  key={`${cardCode}-${idx}`}
                  rank={rank}
                  suit={suit}
                  fourColorDeck={fourColorDeck}
                  colorBlindDeck={colorBlindDeck}
                  size="small"
                />
              );
            })}
          </div>
        </div>
      ))}
      {hasMeta && (
        <div style={{ fontSize: 12.5, color: '#CBD5E1', display: 'grid', gap: 3 }}>
          {visual.heroPosition && (
            <div>
              <strong style={{ color: '#00D4FF' }}>Seat:</strong> {visual.heroPosition}
            </div>
          )}
          {visual.pot != null && (
            <div>
              <strong style={{ color: '#F8FAFC' }}>Pot:</strong> {visual.pot}
            </div>
          )}
          {visual.bet != null && (
            <div>
              <strong style={{ color: '#F8FAFC' }}>Facing Bet:</strong> {visual.bet}
            </div>
          )}
          {visual.caption && <div style={{ color: '#94A3B8' }}>{visual.caption}</div>}
        </div>
      )}
    </div>
  );
}

export default function PlacementQuizModal({ isOpen, onClose, onCompleted }) {
  const [prefs] = useAcademyPrefs();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const questionRefs = useRef([]);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);

  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    previousFocusRef.current =
      typeof document !== 'undefined' ? document.activeElement : null;
    let rafId = null;
    if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
      rafId = window.requestAnimationFrame(() => {
        dialogRef.current?.focus?.({ preventScroll: true });
      });
    } else {
      dialogRef.current?.focus?.({ preventScroll: true });
    }
    const onKey = (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeRef.current?.();
        return;
      }
      if (e.key === 'Tab' && dialogRef.current) {
        const container = dialogRef.current;
        const focusables = Array.from(container.querySelectorAll(FOCUSABLE_SELECTOR)).filter(
          (el) => el.offsetParent !== null || el === document.activeElement
        );
        if (focusables.length === 0) {
          e.preventDefault();
          container.focus();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const activeEl = document.activeElement;
        if (e.shiftKey) {
          if (!container.contains(activeEl) || activeEl === first || activeEl === container) {
            e.preventDefault();
            last.focus();
          }
        } else if (!container.contains(activeEl) || activeEl === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      if (rafId !== null && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(rafId);
      }
      window.removeEventListener('keydown', onKey);
      const prev = previousFocusRef.current;
      previousFocusRef.current = null;
      if (prev && typeof prev.focus === 'function') {
        prev.focus();
      }
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const user = getAuthUser();
    setError(null);
    setResult(null);
    setAnswers({});
    if (!user?.id || !getAccessToken()) {
      setNeedsSignIn(true);
      setLoading(false);
      return;
    }
    setNeedsSignIn(false);
    setLoading(true);
    recordAcademyFunnelEvent('placement_start', {
      phaseId: 'placement',
      questionId: 'placement',
    });
    authedFetch('/api/training/academy/assessment?type=placement&targetId=placement')
      .then(async (res) => {
        if (res.status === 401) {
          if (active) setNeedsSignIn(true);
          return null;
        }
        return res.json();
      })
      .then((data) => {
        if (!active || !data) return;
        if (data?.success && Array.isArray(data.questions)) {
          setQuestions(data.questions);
        } else {
          setError(data?.error || 'Could Not Load Placement Questions.');
        }
      })
      .catch(() => {
        if (active) setError('Could Not Load Placement Questions.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const allAnswered = questions.length > 0 && questions.every((q) => Boolean(answers[q.id]));

  async function handleSubmit() {
    if (!allAnswered || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        assessmentType: 'placement',
        targetId: 'placement',
        answers: questions.map((q) => ({ questionId: q.id, selectedOptionId: answers[q.id] })),
      };
      const res = await authedFetch('/api/training/academy/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data?.success) {
        const unlockedPhase = Math.max(
          1,
          Math.min(5, Number(data.placementResult?.unlockedPhase) || 1)
        );
        recordAcademyFunnelEvent('placement_complete', {
          phaseId: `phase-${unlockedPhase}`,
          questionId: 'placement',
          result: 'complete',
        });
        setResult(data);
        onCompleted?.(data);
      } else {
        setError(data?.error || 'Could Not Grade Placement Check.');
      }
    } catch {
      setError('Network Error While Grading Placement Check.');
    } finally {
      setSubmitting(false);
    }
  }

  const modalNode = (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 10130,
        background: 'rgba(3, 7, 18, 0.78)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        paddingTop: 'calc(16px + env(safe-area-inset-top, 0px))',
        paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))',
        boxSizing: 'border-box',
      }}
    >
      <button
        type="button"
        className={styles.backdropDismiss}
        aria-hidden="true"
        tabIndex={-1}
        aria-label="Close Placement Check"
        onClick={onClose}
      />
      <div
        className={`smarterdesign sd-panel ${styles.dialog}`}
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="placement-quiz-modal-title"
        tabIndex={-1}
        style={{
          width: 'min(680px, 100%)',
          maxHeight: '90vh',
          overflowY: 'auto',
          borderRadius: 8,
          background: '#0B1220',
          border: '1px solid rgba(0, 212, 255, 0.32)',
          padding: 20,
          color: '#F1F5F9',
          outline: 'none',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Compass size={20} color="#00D4FF" aria-hidden="true" />
            <h2 id="placement-quiz-modal-title" style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              Find Your Starting Chapter
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={styles.dialogClose}
              aria-label="Close Placement Check"
            style={{
              minWidth: 44,
              minHeight: 44,
              borderRadius: 8,
              border: '1px solid rgba(148,163,184,0.25)',
              background: 'rgba(255,255,255,0.04)',
              color: '#E2E8F0',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {loading && (
          <div style={{ padding: 28, textAlign: 'center', color: '#94A3B8' }}>
            <Loader2 size={24} aria-hidden="true" />
            <p style={{ marginTop: 8 }}>Loading Your Questions...</p>
          </div>
        )}

        {needsSignIn && !loading && (
          <div style={{ padding: 18, borderRadius: 8, background: 'rgba(0, 212, 255, 0.08)', border: '1px solid rgba(0, 212, 255, 0.3)', display: 'grid', gap: 12 }}>
            <strong style={{ fontSize: 15, color: '#F8FAFC' }}>Sign In Free To Save Your Placement Fast-Track</strong>
            <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
              Sign In Free To Take The 60-Second Server-Graded Placement Check And Automatically Unlock Phase 2 Or Phase 3 Based On Your Score.
            </p>
            <Link
              href="/auth/login?redirect=/hub/poker-academy"
              rel="nofollow"
              style={{
                minHeight: 46,
                padding: '0 18px',
                borderRadius: 6,
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 800,
                fontSize: 13.5,
                textDecoration: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <span>Sign In Free To Start Placement Check</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        )}

        {error && !needsSignIn && (
          <div style={{ padding: 14, borderRadius: 8, background: 'rgba(248, 113, 113, 0.12)', border: '1px solid rgba(248, 113, 113, 0.35)', color: '#FCA5A5', fontSize: 13.5 }}>
            {error}
          </div>
        )}

        {!loading && !error && !result && questions.length > 0 && (
          <div style={{ display: 'grid', gap: 16 }}>
            <p style={{ margin: 0, fontSize: 13.5, color: '#94A3B8' }}>
              Answer These Questions To Find A Starting Chapter. If You Are New To Poker, You Can Skip This Check And Start With Chapter 1.
            </p>
            {questions.map((q, idx) => {
              const selectedOptionId = answers[q.id];
              const axisLabel = resolvePlacementAxis({ questionId: q.id, conceptTag: q.conceptTag }, idx);
              return (
                <div
                  key={q.id}
                  ref={(el) => {
                    questionRefs.current[idx] = el;
                  }}
                  style={{
                    padding: 14,
                    borderRadius: 8,
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(148,163,184,0.16)',
                  }}
                >
                  <AcademySpotHelp href="/hub/poker-academy" label={q.id} excerpt={q.prompt} />
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                    <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                      Axis {idx + 1} · {axisLabel}
                    </span>
                    {selectedOptionId && (
                      <span style={{ fontSize: 12, fontWeight: 800, color: '#86EFAC' }}>
                        Selection Saved
                      </span>
                    )}
                  </div>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: '#F8FAFC', marginBottom: 10 }}>
                    {idx + 1}. {q.prompt}
                  </div>
                  <PlacementQuestionVisual
                    visual={q.visual}
                    fourColorDeck={Boolean(prefs?.fourColorDeck)}
                    colorBlindDeck={Boolean(prefs?.colorBlindDeck)}
                  />
                  <div style={{ display: 'grid', gap: 8 }}>
                    {q.options.map((opt) => {
                      const selected = selectedOptionId === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.id }))}
                          style={{
                            minHeight: 44,
                            padding: '8px 12px',
                            borderRadius: 8,
                            border: selected ? '1px solid #00D4FF' : '1px solid rgba(148,163,184,0.2)',
                            background: selected ? 'rgba(0, 212, 255, 0.16)' : 'rgba(255,255,255,0.02)',
                            color: '#F1F5F9',
                            fontSize: 13,
                            textAlign: 'left',
                            cursor: 'pointer',
                          }}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  {selectedOptionId && (
                    <div
                      style={{
                        marginTop: 10,
                        padding: '10px 12px',
                        borderRadius: 6,
                        background: 'rgba(0, 212, 255, 0.08)',
                        border: '1px solid rgba(0, 212, 255, 0.28)',
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span data-preserve-case="true" style={{ fontSize: 12.5, color: '#CBD5E1', flex: '1 1 220px' }}>
                        {q.explanation ||
                          `Recorded For ${axisLabel}. Full Right/Wrong Breakdown Appears Immediately After Grading.`}
                      </span>
                      {idx < questions.length - 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            questionRefs.current[idx + 1]?.scrollIntoView?.({
                              behavior: 'smooth',
                              block: 'center',
                            })
                          }
                          style={{
                            minHeight: 44,
                            padding: '0 12px',
                            borderRadius: 6,
                            border: '1px solid rgba(0, 212, 255, 0.45)',
                            background: '#06101F',
                            color: '#BAE6FD',
                            fontSize: 12,
                            fontWeight: 800,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 5,
                          }}
                        >
                          <span>Next Question</span>
                          <ArrowRight size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}

            <button
              type="button"
              disabled={!allAnswered || submitting}
              onClick={handleSubmit}
              style={{
                minHeight: 48,
                borderRadius: 8,
                border: 'none',
                background: allAnswered ? '#00D4FF' : 'rgba(148,163,184,0.2)',
                color: allAnswered ? '#06101F' : '#94A3B8',
                fontWeight: 800,
                fontSize: 14,
                cursor: allAnswered && !submitting ? 'pointer' : 'not-allowed',
              }}
            >
              {submitting ? 'Grading Placement...' : 'Get My Recommended Starting Phase'}
            </button>
          </div>
        )}

        {result && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ padding: 16, borderRadius: 8, background: 'rgba(74, 222, 128, 0.12)', border: '1px solid rgba(74, 222, 128, 0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#4ADE80', fontWeight: 800, fontSize: 14 }}>
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>
                  Score: {result.graded.correctCount}/{result.graded.totalCount} ({result.graded.scorePct}%)
                </span>
              </div>
              <p style={{ margin: '8px 0 0', fontSize: 15, fontWeight: 700, color: '#F8FAFC' }}>
                {result.placementResult?.tierLabel}
              </p>
              <p style={{ margin: '6px 0 0', fontSize: 13, color: '#CBD5E1' }}>
                Phases 1 Through {result.placementResult?.unlockedPhase || 1} Are Now Unlocked For You. You Can Still Review Earlier Lessons Anytime!
              </p>
            </div>

            {/* 6-Axis Diagnostic Breakdown */}
            {Array.isArray(result.graded?.results) && result.graded.results.length > 0 && (
              <div
                aria-label="6-Axis Diagnostic Breakdown"
                style={{
                  padding: 14,
                  borderRadius: 8,
                  background: '#06101F',
                  border: '1px solid rgba(56, 189, 248, 0.24)',
                  display: 'grid',
                  gap: 10,
                }}
              >
                <div style={{ fontSize: 12, fontWeight: 800, color: '#38BDF8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  6-Axis Diagnostic Breakdown
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 8 }}>
                  {result.graded.results.map((item, idx) => {
                    const axisLabel = resolvePlacementAxis(item, idx);
                    const lessonMeta = item.reviewLessonId ? getLessonMetaById(item.reviewLessonId) : null;
                    const reviewHref = lessonMeta
                      ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?lesson=${lessonMeta.id}`
                      : null;
                    return (
                      <div
                        key={item.questionId || `axis-${idx}`}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 6,
                          background: item.isCorrect ? 'rgba(74, 222, 128, 0.08)' : 'rgba(248, 113, 113, 0.08)',
                          border: item.isCorrect
                            ? '1px solid rgba(74, 222, 128, 0.3)'
                            : '1px solid rgba(248, 113, 113, 0.32)',
                          display: 'grid',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 13, color: '#F8FAFC' }}>{axisLabel}</strong>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 800,
                              color: item.isCorrect ? '#86EFAC' : '#FCA5A5',
                            }}
                          >
                            {item.isCorrect ? (
                              <CheckCircle2 size={14} color="#4ADE80" aria-hidden="true" />
                            ) : (
                              <XCircle size={14} color="#F87171" aria-hidden="true" />
                            )}
                            <span>{item.isCorrect ? 'Passed' : 'Study Recommended'}</span>
                          </span>
                        </div>
                        {item.explanation && (
                          <p data-preserve-case="true" style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.45 }}>
                            {item.explanation}
                          </p>
                        )}
                        {!item.isCorrect && reviewHref && (
                          <Link
                            href={reviewHref}
                            onClick={onClose}
                            style={{
                              minHeight: 44,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 700,
                              color: '#00D4FF',
                              textDecoration: 'none',
                            }}
                          >
                            <span>Review Lesson: {lessonMeta.title}</span>
                            <ArrowRight size={13} aria-hidden="true" />
                          </Link>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onClose}
              style={{
                minHeight: 46,
                borderRadius: 8,
                border: 'none',
                background: '#00D4FF',
                color: '#06101F',
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 6,
              }}
            >
              <span>Start My Personalized Roadmap</span>
              <ArrowRight size={16} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
    </div>
  );

  if (typeof document !== 'undefined' && document.body) {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}
