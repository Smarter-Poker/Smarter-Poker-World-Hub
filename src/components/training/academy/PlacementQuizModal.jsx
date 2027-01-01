import { studyText } from '../../../content/academy/es/studyText.mjs';
import { academyNavigationTitle } from '../../../content/academy/es/navigation.mjs';
/** Optional study diagnostic with one server-graded question per screen. */
import AcademyCopy from './AcademyCopy';
import { WORLD_COPY_SCOPE_CLASS } from '../../../lib/world-copy-policy.mjs';
import { AcademySpotHelp } from './AcademySpotReport';
import styles from './AcademyCourse.module.css';
import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { X, Compass, CheckCircle2, XCircle, ArrowRight, Loader2 } from 'lucide-react';
import { authedFetch, getAccessToken, getAuthUser } from '../../../lib/authUtils';
import { academyCourseOrder } from '../../../lib/academy/courseOrder.mjs';
import { getLessonMetaById } from '../../../content/academy/curriculum';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { recordAcademyFunnelEvent } from '../../../lib/academy/academyTelemetry';
import AcademyLessonCard from './AcademyLessonCard';
import { placementDraftKey, recoverPlacement } from '../../../lib/academy/learnerPractice.mjs';
import AcademyChoiceMark from './AcademyChoiceMark';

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

function PlacementQuestionVisual({ visual, lang, fourColorDeck = true, colorBlindDeck = false }) {
  if (!visual) return null;
  const t = studyText(lang);
  const cardGroups = [
    { label: t('Hero Hand'), cards: visual.heroCards },
    { label: t('Board'), cards: visual.board },
    { label: t('Opponent Hand'), cards: visual.villainCards },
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
                  suit={suit} lang={lang}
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
              <strong style={{ color: '#00D4FF' }}>{t('Seat:')}</strong> {visual.heroPosition}
            </div>
          )}
          {visual.pot != null && (
            <div>
              <strong style={{ color: '#F8FAFC' }}>{t('Pot:')}</strong> {visual.pot}
            </div>
          )}
          {visual.bet != null && (
            <div>
              <strong style={{ color: '#F8FAFC' }}>{t('Facing Bet:')}</strong> {visual.bet}
            </div>
          )}
          {visual.caption && <div style={{ color: '#94A3B8' }}>{visual.caption}</div>}
        </div>
      )}
    </div>
  );
}

export default function PlacementQuizModal({ isOpen, onClose, onCompleted, courseOrder, userId, lang = 'en' }) {
  const t = studyText(lang);
  const [prefs] = useAcademyPrefs();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [error, setError] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [result, setResult] = useState(null);
  const [questionIndex, setQuestionIndex] = useState(0);
  const [savedDraft, setSavedDraft] = useState(null);
  const draftKey = placementDraftKey(userId, questions);
  const questionRef = useRef(null);
  const dialogRef = useRef(null);
  const previousFocusRef = useRef(null);
  const visitVersion = useRef(0);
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
    visitVersion.current += 1;
    setSubmitting(false);
    const user = getAuthUser();
    setError(null);
    setResult(null);
    setAnswers({});
    setQuestions([]);
    setQuestionIndex(0);
    setSavedDraft(null);
    if (!user?.id || user.id !== userId || !getAccessToken()) {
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
    authedFetch(`/api/training/academy/assessment?type=placement&targetId=placement${lang === 'es' ? '&lang=es' : ''}`)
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
          if (getAuthUser()?.id !== userId) return;
          try {
            const raw = window.localStorage.getItem(placementDraftKey(userId, data.questions));
            setSavedDraft(recoverPlacement(raw, data.questions));
          } catch { /* The diagnostic also works without storage. */ }
          setQuestions(data.questions);
        } else {
          setError((lang !== 'es' && data?.error) || t('Could Not Load Placement Questions.'));
        }
      })
      .catch(() => {
        if (active) setError(t('Could Not Load Placement Questions.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      visitVersion.current += 1;
    };
  }, [isOpen, userId, lang, t]);

  useEffect(() => {
    if (isOpen && !loading && !result && questionRef.current) {
      if (dialogRef.current) dialogRef.current.scrollTop = 0;
      questionRef.current.focus({ preventScroll: true });
    }
  }, [questionIndex, isOpen, loading, result]);

  if (!isOpen) return null;

  const allAnswered = questions.length > 0 && questions.every((q) => Boolean(answers[q.id]));

  const currentQuestion = questions[questionIndex];
  const selectedOptionId = currentQuestion ? answers[currentQuestion.id] : null;
  const axisLabel = currentQuestion ? resolvePlacementAxis({ questionId: currentQuestion.id, conceptTag: currentQuestion.conceptTag }, questionIndex) : '';
  const allowed = courseOrder || academyCourseOrder(result?.progress?.completedLessonIds, result?.progress?.bestScoresByTarget);

  function updateDraft(nextAnswers, index) {
    if (getAuthUser()?.id !== userId) return;
    setAnswers(nextAnswers);
    setQuestionIndex(index);
    try {
      if (Object.keys(nextAnswers).length) {
        window.localStorage.setItem(draftKey, JSON.stringify({ answers: nextAnswers, index }));
      } else {
        window.localStorage.removeItem(draftKey);
      }
    } catch { /* Keep the current visit usable without browser storage. */ }
  }

  async function handleSubmit() {
    if (!allAnswered || submitting) return;
    const requestVisit = visitVersion.current;
    const readerId = getAuthUser()?.id;
    const isCurrent = () => requestVisit === visitVersion.current && readerId === getAuthUser()?.id;
    setSubmitting(true);
    setError(null);
    try {
      const payload = {
        assessmentType: 'placement',
        targetId: 'placement',
        ...(lang === 'es' ? { lang } : {}),
        answers: questions.map((q) => ({ questionId: q.id, selectedOptionId: answers[q.id] })),
      };
      const res = await authedFetch('/api/training/academy/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!isCurrent()) return;
      if (data?.success) {
        recordAcademyFunnelEvent('placement_complete', {
          phaseId: 'placement',
          questionId: 'placement',
          result: 'complete',
        });
        try { window.localStorage.removeItem(draftKey); } catch {}
        setResult(data);
        onCompleted?.(data);
      } else {
        setError((lang !== 'es' && data?.error) || t('Could Not Grade Placement Check.'));
      }
    } catch {
      if (isCurrent()) setError(t('Network Error While Grading Placement Check.'));
    } finally {
      if (isCurrent()) setSubmitting(false);
    }
  }

  const modalNode = (
    <div
      className={WORLD_COPY_SCOPE_CLASS}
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
        aria-label={t('Close Study Diagnostic')}
        onClick={onClose}
      />
      <div
        className={`smarterdesign sd-panel ${styles.dialog}`}
        ref={dialogRef}
        lang={lang} role="dialog"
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
              {t('Study Diagnostic')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={styles.dialogClose}
              aria-label={t('Close Study Diagnostic')}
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
          <div role="status" style={{ padding: 28, textAlign: 'center', color: '#94A3B8' }}>
            <Loader2 size={24} aria-hidden="true" />
            <p style={{ marginTop: 8 }}>{t('Loading Your Questions...')}</p>
          </div>
        )}

        {needsSignIn && !loading && (
          <div style={{ padding: 18, borderRadius: 8, background: 'rgba(0, 212, 255, 0.08)', border: '1px solid rgba(0, 212, 255, 0.3)', display: 'grid', gap: 12 }}>
            <strong style={{ fontSize: 15, color: '#F8FAFC' }}>{t('Sign In To Save Your Study Diagnostic')}</strong>
            <p style={{ margin: 0, fontSize: 13.5, color: '#CBD5E1', lineHeight: 1.55 }}>
              {t('Review Six Poker Topics And Save Your Results In My Study.')}
            </p>
            <Link
              href="/auth/login?redirect=/hub/poker-academy%3Ftab%3Dstudy"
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
              <span>{t('Sign In To My Study')}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
        )}

        {error && !needsSignIn && (
          <div role="alert" style={{ padding: 14, borderRadius: 8, background: 'rgba(248, 113, 113, 0.12)', border: '1px solid rgba(248, 113, 113, 0.35)', color: '#FCA5A5', fontSize: 13.5 }}>
            {error}
          </div>
        )}

        {!loading && !needsSignIn && savedDraft && (
          <section aria-label={t('Saved Diagnostic')}>
            <p>{t('Continue From Question')} {savedDraft.index + 1} {t('Of')} {questions.length}?</p>
            <button type="button" className="sd-button sd-primary" onClick={() => {
              updateDraft(savedDraft.answers, savedDraft.index);
              setSavedDraft(null);
            }}>{t('Resume')}</button>
            <button type="button" className="sd-button" onClick={() => {
              updateDraft({}, 0);
              setSavedDraft(null);
            }}>{t('Start Over')}</button>
          </section>
        )}
        {!loading && !needsSignIn && !result && !savedDraft && currentQuestion && (
          <div style={{ display: 'grid', gap: 16 }}>
            <div
              key={currentQuestion.id}
              ref={questionRef} tabIndex={-1} aria-label={`${t('Question')} ${questionIndex + 1} ${t('Of')} ${questions.length}`}
              style={{
                padding: 14,
                borderRadius: 8,
                background: 'rgba(255,255,255,0.03)',
                border: '1px solid rgba(148,163,184,0.16)',
              }}
            >
              <AcademySpotHelp href="/hub/poker-academy" label={currentQuestion.id} excerpt={currentQuestion.prompt} />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 800, color: '#00D4FF', textTransform: 'uppercase' }}>
                  {t('Question')} {questionIndex + 1} {t('Of')} {questions.length} · {t(axisLabel)}
                </span>
                {selectedOptionId && (
                  <span style={{ fontSize: 12, fontWeight: 800, color: '#BAE6FD' }}>
                    {t('Selection Saved')}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: '#F8FAFC', marginBottom: 10 }}>
                {currentQuestion.prompt}
              </div>
              <PlacementQuestionVisual
                visual={currentQuestion.visual} lang={lang}
                fourColorDeck={Boolean(prefs?.fourColorDeck)}
                colorBlindDeck={Boolean(prefs?.colorBlindDeck)}
              />
              <div role="group" aria-label={t('Choose One Answer')} style={{ display: 'grid', gap: 8 }}>
                {currentQuestion.options.map((opt) => {
                  const selected = selectedOptionId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateDraft({ ...answers, [currentQuestion.id]: opt.id }, questionIndex)}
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
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <AcademyChoiceMark selected={selected} />
                      <span style={{ minWidth: 0 }}>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <nav aria-label={t('Diagnostic Questions')} style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <button className="sd-button" type="button" disabled={questionIndex === 0 || submitting}
                aria-label={t('Previous Question')} onClick={() => updateDraft(answers, questionIndex - 1)}>{t('Previous')}</button>
              <button className="sd-button sd-primary" type="button" disabled={!answers[currentQuestion.id] || submitting}
                aria-label={questionIndex + 1 < questions.length ? t('Next Question') : t('Next, Submit Diagnostic')}
                aria-busy={submitting || undefined} onClick={() => {
                  if (questionIndex + 1 < questions.length) updateDraft(answers, questionIndex + 1);
                  else handleSubmit();
                }}>{t('Next')}</button>
            </nav>
          </div>
        )}

        {result && (
          <div style={{ display: 'grid', gap: 14 }}>
            <div style={{ padding: 16, borderRadius: 8, background: 'rgba(125, 211, 252, 0.12)', border: '1px solid rgba(125, 211, 252, 0.35)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#7DD3FC', fontWeight: 800, fontSize: 14 }}>
                <CheckCircle2 size={18} aria-hidden="true" />
                <span>
                  {t('Score:')} {result.graded.correctCount}/{result.graded.totalCount} ({result.graded.scorePct}%)
                </span>
              </div>
            </div>

            {/* 6-Axis Diagnostic Breakdown */}
            {Array.isArray(result.graded?.results) && result.graded.results.length > 0 && (
              <div
                aria-label={t('6-Axis Diagnostic Breakdown')}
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
                  {t('6-Axis Diagnostic Breakdown')}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))', gap: 8 }}>
                  {result.graded.results.map((item, idx) => {
                    const axisLabel = resolvePlacementAxis(item, idx);
                    const lessonMeta = item.reviewLessonId ? getLessonMetaById(item.reviewLessonId) : null;
                    const reviewHref = lessonMeta && allowed.canReadLesson(lessonMeta.id)
                      ? `/hub/training/academy/${lessonMeta.phaseId}/${lessonMeta.courseId}?lesson=${lessonMeta.id}`
                      : null;
                    return (
                      <div
                        key={item.questionId || `axis-${idx}`}
                        style={{
                          padding: '10px 12px',
                          borderRadius: 6,
                          background: item.isCorrect ? 'rgba(125, 211, 252, 0.08)' : 'rgba(248, 113, 113, 0.08)',
                          border: item.isCorrect
                            ? '1px solid rgba(125, 211, 252, 0.3)'
                            : '1px solid rgba(248, 113, 113, 0.32)',
                          display: 'grid',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <strong style={{ fontSize: 13, color: '#F8FAFC' }}>{t(axisLabel)}</strong>
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 12,
                              fontWeight: 800,
                              color: item.isCorrect ? '#BAE6FD' : '#FCA5A5',
                            }}
                          >
                            {item.isCorrect ? (
                              <CheckCircle2 size={14} color="#7DD3FC" aria-hidden="true" />
                            ) : (
                              <XCircle size={14} color="#F87171" aria-hidden="true" />
                            )}
                            <span>{item.isCorrect ? t('Passed') : t('Study Recommended')}</span>
                          </span>
                        </div>
                        {item.explanation && (
                          <p style={{ margin: 0, fontSize: 12.5, color: '#CBD5E1', lineHeight: 1.45 }}>
                            <AcademyCopy text={item.explanation} />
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
                            <span>{t('Review Lesson:')} {academyNavigationTitle(lang, lessonMeta.id, lessonMeta.title)}</span>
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
              <span>{t('Return To My Study')}</span>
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
