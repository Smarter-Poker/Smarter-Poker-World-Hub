import { studyText } from '../../../content/academy/es/studyText.mjs';
/**
 * MistakeVaultWarmup.jsx
 * ═══════════════════════════════════════════════════════════════════════════
 * Adaptive Spaced-Repetition 2-Minute Brain Warm-Up powered by
 * academy_review_queue (Leitner Boxes 1 -> 4: 1d, 7d, 21d, 60d; see
 * src/lib/academy/reviewSchedule.mjs). `autoStart` (the home Review queue's
 * "Review Now" link) opens the warm-up once, as soon as cards are known due.
 *
 * When the learner's most recent lesson is known (`recentStudy`: a lesson id
 * or { courseId, phaseId }), due cards whose review lesson is in that course
 * or phase are counted in the header, shown first and labelled
 * "From The Lessons You Just Finished" (src/lib/academy/recentStudyFocus.mjs).
 *
 * The warm-up is a server-issued attempt. Switching the course language while
 * it is open keeps the same attempt, cards, order and entered answers: the
 * same attempt is fetched in the new language and only the text changes. A
 * late reply for an earlier language or account is dropped
 * (src/lib/academy/examRequestGuard.mjs).
 * ═══════════════════════════════════════════════════════════════════════════
 */

import AcademyCopy from './AcademyCopy';
import { AcademySpotHelp } from './AcademySpotReport';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { Brain, CheckCircle2, RefreshCw, XCircle } from 'lucide-react';
import AcademyLessonCard from './AcademyLessonCard';
import { getLessonMetaById } from '../../../content/academy/curriculum';
import { lessonHrefForTopic } from '../../../content/academy/lessonRegistry.mjs';
import { course2LessonHref } from '../../../content/academy/course2/course2Curriculum.mjs';
import { resolveWarmupOptionShortcut } from '../../../lib/academy/readerShortcuts.mjs';
import { useAcademyPrefs } from '../../../lib/academy/academyPrefs';
import { authedFetch, getAuthUser } from '../../../lib/authUtils';
import { applyLanguageSwitch, createExamRequestGuard } from '../../../lib/academy/examRequestGuard.mjs';
import { countLabel } from '../../../lib/format/countLabel.mjs';
import {
  RECENT_LESSONS_LABEL,
  orderWarmupQuestions,
  recentQuestionIds,
  resolveRecentStudyScope,
} from '../../../lib/academy/recentStudyFocus.mjs';
import { trainingSounds } from '../../../utils/trainingSounds';
import { useHaptics } from '../../../hooks/useHaptics';
import AcademyChoiceMark, { ACADEMY_VISUALLY_HIDDEN } from './AcademyChoiceMark';
import { REVIEW_INTERVAL_DAYS } from '../../../lib/academy/reviewSchedule.mjs';

const LEITNER_BOX_LABELS = Object.freeze(Object.fromEntries([1, 2, 3, 4]
  .map((box) => [box, `Box ${box} · ${REVIEW_INTERVAL_DAYS[box]}d`])));

function formatLeitnerBox(boxNum, lang = 'en') {
  const safe = Math.min(4, Math.max(1, Number(boxNum) || 1));
  if (lang === 'es') return `Caja ${safe} · ${REVIEW_INTERVAL_DAYS[safe]} d`;
  return LEITNER_BOX_LABELS[safe] || LEITNER_BOX_LABELS[1];
}

function resolveReviewLessonHref(result, dueLessonByQuestionId) {
  if (typeof result?.reviewLessonHref === 'string' && result.reviewLessonHref.startsWith('/hub/')) {
    return result.reviewLessonHref;
  }
  const lessonId = result?.reviewLessonId || dueLessonByQuestionId?.get(result?.questionId) || null;
  if (lessonId) {
    const meta = getLessonMetaById(lessonId);
    if (meta) return `/hub/training/academy/${meta.phaseId}/${meta.courseId}?lesson=${meta.id}`;
    const c2Href = course2LessonHref(lessonId);
    if (c2Href) return c2Href;
  }
  if (typeof result?.reviewTopic === 'string' && result.reviewTopic) {
    return lessonHrefForTopic(result.reviewTopic);
  }
  return null;
}

function parseWarmupCard(code) {
  const s = String(code || '').trim();
  if (s.length === 3 && s.startsWith('10')) return { rank: 'T', suit: s[2].toLowerCase() };
  return { rank: (s[0] || 'A').toUpperCase(), suit: (s[1] || 's').toLowerCase() };
}

function WarmupVisual({ visual, lang, fourColorDeck = true, colorBlindDeck = false }) {
  if (!visual) return null;
  const t = studyText(lang);
  const rows = [
    { label: t('Hero Hand'), cards: visual.heroCards },
    { label: t('Board'), cards: visual.board },
    { label: t('Opponent'), cards: visual.villainCards },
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
              return (
                <AcademyLessonCard
                  key={`${c}-${i}`}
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
    </div>
  );
}

export default function MistakeVaultWarmup({ dueCount = null, dueReviews = [], recentStudy = null, onCompleted, lang = 'en', autoStart = false }) {
  const t = studyText(lang);
  const haptic = useHaptics();
  const [prefs] = useAcademyPrefs();
  const [active, setActive] = useState(false);
  const [loading, setLoading] = useState(false);
  const [questions, setQuestions] = useState([]);
  const [answers, setAnswers] = useState({});
  const [startingBoxByQid, setStartingBoxByQid] = useState({});
  const [graded, setGraded] = useState(null);
  const [error, setError] = useState(null);
  // The open attempt: its owner, language and signed token.
  const [attempt, setAttempt] = useState(null);
  const guard = useRef(null);
  if (!guard.current) guard.current = createExamRequestGuard();
  const langRef = useRef(lang);
  langRef.current = lang;
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;

  // Language switch mid warm-up: same attempt, same cards, new text only.
  useEffect(() => {
    if (!active || graded || !attempt || attempt.lang === lang) return undefined;
    let live = true;
    const ticket = guard.current.begin({ accountId: attempt.ownerId, language: lang, attemptId: attempt.id });
    authedFetch(`/api/training/academy/assessment?type=warmup&targetId=mistake-vault${lang === 'es' ? '&lang=es' : ''}&attempt=${encodeURIComponent(attempt.token)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!live || !guard.current.accepts(ticket, { accountId: getAuthUser()?.id, language: langRef.current, attemptId: attemptRef.current?.id })) return;
        const next = applyLanguageSwitch({ ownerId: attempt.ownerId, questions, attempt: { id: attempt.id } }, data,
          { accountId: attempt.ownerId, language: lang });
        if (!next) return;
        setQuestions(next.questions);
        setAttempt((current) => (current && current.id === attempt.id ? { ...current, lang, token: data.attempt?.token || current.token } : current));
      })
      .catch(() => {});
    return () => { live = false; };
  }, [lang, active, graded, attempt?.id, attempt?.lang]);

  const reviewBoxByQuestionId = useMemo(() => {
    const map = new Map();
    if (Array.isArray(dueReviews)) {
      for (const row of dueReviews) {
        if (row?.question_id) {
          map.set(row.question_id, Math.min(4, Math.max(1, Number(row.leitner_box) || 1)));
        }
      }
    }
    return map;
  }, [dueReviews]);

  const dueLessonByQuestionId = useMemo(() => {
    const map = new Map();
    if (Array.isArray(dueReviews)) {
      for (const row of dueReviews) {
        const lid = row?.review_lesson_id || row?.reviewLessonId || null;
        if (row?.question_id && lid) {
          map.set(row.question_id, lid);
        }
      }
    }
    return map;
  }, [dueReviews]);

  const warmupKeyStateRef = useRef({ questions: [], answers: {}, loading: false });
  warmupKeyStateRef.current = { questions, answers, loading };

  useEffect(() => {
    if (!active || graded || typeof window === 'undefined') return undefined;
    const onKeyDown = (event) => {
      const state = warmupKeyStateRef.current;
      if (state.loading || !state.questions.length) return;
      const modalOpen =
        typeof document !== 'undefined' &&
        Boolean(document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]'));
      const domFocusedQid =
        typeof document !== 'undefined'
          ? document.activeElement?.closest?.('[data-warmup-question]')?.getAttribute?.('data-warmup-question') || null
          : null;
      const picked = resolveWarmupOptionShortcut(event, state.questions, state.answers, {
        focusedQuestionId: domFocusedQid,
        modalOpen,
      });
      if (!picked) return;
      event.preventDefault();
      haptic('light');
      setAnswers((prev) => ({ ...prev, [picked.questionId]: picked.optionId }));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, graded, haptic]);

  const recentIds = useMemo(
    () => recentQuestionIds(dueReviews, resolveRecentStudyScope(recentStudy)),
    [dueReviews, recentStudy]
  );

  // "Review Now" from the home Review queue starts the warm-up once.
  const autoStarted = useRef(false);
  const startRef = useRef(null);
  useEffect(() => {
    if (!autoStart || autoStarted.current || active || !(Number(dueCount) > 0)) return;
    autoStarted.current = true;
    startRef.current?.();
  }, [autoStart, dueCount, active]);

  if (dueCount == null && !active) return null;
  if (dueCount === 0 && !active) {
    return <p role="status">{t('No Mistake Vault Cards Are Due For Review.')}</p>;
  }

  async function startWarmup() {
    setLoading(true);
    setError(null);
    setGraded(null);
    setAnswers({});
    setAttempt(null);
    const ownerId = getAuthUser()?.id || null;
    const ticket = guard.current.begin({ accountId: ownerId, language: lang });
    try {
      const res = await authedFetch(`/api/training/academy/assessment?type=warmup&targetId=mistake-vault${lang === 'es' ? '&lang=es' : ''}`);
      const data = await res.json();
      if (!guard.current.accepts(ticket, { accountId: getAuthUser()?.id || null, language: langRef.current })) return;
      if (!res.ok || !data?.success || !Array.isArray(data.questions)) {
        setError(t('Could Not Load Mistake Vault Warm-Up.'));
      } else if (data.questions.length > 0) {
        const snapshot = {};
        for (const q of data.questions) {
          snapshot[q.id] = reviewBoxByQuestionId.get(q.id) || 1;
        }
        setStartingBoxByQid(snapshot);
        setQuestions(orderWarmupQuestions(data.questions, dueReviews, resolveRecentStudyScope(recentStudy)));
        setAttempt(data.attempt?.token ? { id: data.attempt.id, token: data.attempt.token, ownerId, lang: data.lang || lang } : null);
        setActive(true);
      } else {
        setError(t('All Caught Up! No Overdue Review Cards Right Now.'));
      }
    } catch {
      setError(t('Could Not Load Mistake Vault Warm-Up.'));
    } finally {
      setLoading(false);
    }
  }

  startRef.current = startWarmup;

  async function submitWarmup() {
    setLoading(true);
    setError(null);
    const ownerId = attempt?.ownerId || getAuthUser()?.id || null;
    const ticket = guard.current.begin({ accountId: ownerId, language: lang, attemptId: attempt?.id || null });
    try {
      const res = await authedFetch('/api/training/academy/grade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assessmentType: 'warmup',
          targetId: 'mistake-vault',
          ...(lang === 'es' ? { lang } : {}),
          ...(attempt?.token ? { attempt: attempt.token, expectedUserId: ownerId } : {}),
          answers: questions.map((q) => ({ questionId: q.id, selectedOptionId: answers[q.id] })),
        }),
      });
      const data = await res.json();
      // A grade for another account or attempt is never shown.
      if (ticket.accountId !== (getAuthUser()?.id || null) || ticket.attemptId !== (attemptRef.current?.id || null)) return;
      if (data?.success) {
        setGraded(data.graded);
        if (data.graded?.correctCount === data.graded?.totalCount) {
          trainingSounds.play('correct');
          haptic('success');
        } else {
          trainingSounds.play('incorrect');
          haptic('medium');
        }
        onCompleted?.(data.progress);
      } else {
        setError((lang !== 'es' && data?.error) || t('Could Not Submit Warm-Up.'));
      }
    } catch {
      setError(t('Network Error Submitting Warm-Up.'));
    } finally {
      setLoading(false);
    }
  }

  const allAnswered = questions.length > 0 && questions.every((q) => Boolean(answers[q.id]));

  return (
    <section
      lang={lang} aria-label={t('Mistake Vault 2-Minute Brain Warm-Up')}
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
              {lang === 'es' ? `Repaso De Dos Minutos (${dueCount} ${dueCount === 1 ? 'Tarjeta Pendiente' : 'Tarjetas Pendientes'})` : `2-Minute Mistake Vault Warm-Up (${countLabel(dueCount, 'Card')} Due)`}
            </strong>
            <span style={{ fontSize: 13, color: '#CBD5E1' }}>
              {t('Spaced Repetition Surfaces Earlier Missed Spots Right Before You Forget Them.')}
            </span>
            {recentIds.size > 0 && (
              <span data-recent-lessons="true" style={{ display: 'block', marginTop: 4, fontSize: 13, fontWeight: 700, color: '#BAE6FD' }}>
                {lang === 'es' ? `${recentIds.size} De Tus Últimas Lecciones Para Repasar Primero` : `${countLabel(recentIds.size, 'Card')} ${RECENT_LESSONS_LABEL}, Shown First`}
              </span>
            )}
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
              borderRadius: 8,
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
            <span>{loading ? t('Loading...') : t('Run 2-Min Warm-Up')}</span>
          </button>
        )}
      </div>

      {error && <p role="status" style={{ margin: '10px 0 0', fontSize: 13, color: '#FCA5A5' }}>{error}</p>}

      {active && !graded && (
        <div style={{ marginTop: 14, display: 'grid', gap: 12 }}>
          {questions.map((q, idx) => {
            const boxNum = startingBoxByQid[q.id] || reviewBoxByQuestionId.get(q.id) || 1;
            return (
              <div key={q.id} data-warmup-question={q.id} style={{ padding: 12, borderRadius: 8, background: '#0B1220', border: '1px solid rgba(148,163,184,0.18)' }}>
      <AcademySpotHelp href="/hub/poker-academy" label={q.id} excerpt={q.prompt} />
                                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8, marginBottom: 8 }}>
                  <div style={{ fontSize: 13.5, fontWeight: 700, color: '#F8FAFC', flex: '1 1 240px' }}>
                    {recentIds.has(q.id) && (
                      <span data-recent-lessons="true" style={{ display: 'block', marginBottom: 4, fontSize: 12, fontWeight: 800, color: '#BAE6FD' }}>
                        {t(RECENT_LESSONS_LABEL)}
                      </span>
                    )}
                    {idx + 1}. {q.prompt}
                  </div>
                  <span
                    style={{
                      padding: '3px 8px',
                      borderRadius: 6,
                      background: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      color: '#BAE6FD',
                      fontSize: 12,
                      fontWeight: 800,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatLeitnerBox(boxNum, lang)}
                  </span>
                </div>
                <WarmupVisual
                  visual={q.visual} lang={lang}
                  fourColorDeck={Boolean(prefs?.fourColorDeck)}
                  colorBlindDeck={Boolean(prefs?.colorBlindDeck)}
                />
                <div role="group" aria-label={`${t('Answers For Question')} ${idx + 1}`} style={{ display: 'grid', gap: 6 }}>
                  {q.options.map((opt) => {
                    const selected = answers[q.id] === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={selected}
                        disabled={loading}
                        onClick={() => {
                          haptic('light');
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
            );
          })}
          <button
            type="button"
            disabled={!allAnswered || loading}
            onClick={submitWarmup}
            style={{
              minHeight: 46,
              borderRadius: 8,
              border: 'none',
              background: allAnswered ? '#00D4FF' : 'rgba(148,163,184,0.2)',
              color: allAnswered ? '#06101F' : '#94A3B8',
              fontWeight: 800,
              fontSize: 14,
              cursor: allAnswered ? 'pointer' : 'not-allowed',
            }}
          >
            {loading ? t('Grading Warm-Up...') : t('Grade Warm-Up & Advance Leitner Boxes')}
          </button>
        </div>
      )}

      {active && graded && (
        <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
          <div role="status" aria-live="polite" style={{ fontWeight: 800, color: '#38BDF8', fontSize: 14 }}>
            {t('Warm-Up Complete:')} {graded.correctCount}/{graded.totalCount} ({graded.scorePct}%)
          </div>
          {graded.results.map((r) => {
            const prevBox = Math.min(4, Math.max(1, Number(startingBoxByQid[r.questionId] || reviewBoxByQuestionId.get(r.questionId) || 1)));
            const isMastered = r.isCorrect && prevBox >= 4;
            const statusText = r.isCorrect
              ? isMastered
                ? t('Mastered!')
                : `${t('Promoted ->')} ${formatLeitnerBox(prevBox + 1, lang)}`
              : t('Reset -> Box 1');
            const reviewHref = !r.isCorrect ? resolveReviewLessonHref(r, dueLessonByQuestionId) : null;
            return (
              <div
                key={r.questionId}
                style={{
                  padding: 12,
                  borderRadius: 8,
                  background: '#0B1220',
                  border: r.isCorrect ? '1px solid rgba(56, 189, 248, 0.36)' : '1px solid rgba(248, 113, 113, 0.32)',
                  fontSize: 13,
                  display: 'flex',
                  gap: 8,
                }}
              >
                {r.isCorrect ? (
                  <CheckCircle2 size={16} color="#38BDF8" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                ) : (
                  <XCircle size={16} color="#F87171" style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <strong style={{ color: '#F8FAFC' }}><span style={ACADEMY_VISUALLY_HIDDEN}>{r.isCorrect ? t('Correct: ') : t('Missed: ')}</span>{r.prompt}</strong>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 800,
                        background: r.isCorrect ? 'rgba(56, 189, 248, 0.14)' : 'rgba(248, 113, 113, 0.14)',
                        border: r.isCorrect ? '1px solid rgba(56, 189, 248, 0.38)' : '1px solid rgba(248, 113, 113, 0.38)',
                        color: r.isCorrect ? '#BAE6FD' : '#FCA5A5',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {statusText}
                    </span>
                  </div>
                  <div style={{ color: '#CBD5E1', marginTop: 4 }}><AcademyCopy text={r.explanation} /></div>
                  {reviewHref && (
                    <div style={{ marginTop: 8 }}>
                      <Link
                        href={reviewHref}
                        data-warmup-review-lesson="true"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          minHeight: 44,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: '1px solid rgba(56, 189, 248, 0.45)',
                          background: 'rgba(56, 189, 248, 0.14)',
                          color: '#BAE6FD',
                          fontSize: 12.5,
                          fontWeight: 800,
                          textDecoration: 'none',
                        }}
                      >
                        {lang === 'es' ? t('Review Lesson:').replace(/:$/, '') : 'Review This Lesson Page'}
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <button
            type="button"
            onClick={() => setActive(false)}
            style={{
              minHeight: 44,
              borderRadius: 8,
              border: '1px solid rgba(148,163,184,0.3)',
              background: 'rgba(255,255,255,0.05)',
              color: '#F1F5F9',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            {t('Close Warm-Up')}
          </button>
        </div>
      )}
    </section>
  );
}
