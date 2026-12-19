/**
 * Daily Training Challenge - Hand of the Day (#SMARTERCASINOREALISM)
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 * Phase 24: Daily canonical poker spot with server-authoritative grading and
 * streak tracking. One challenge per day, changes at midnight Central Time.
 *
 * Route: /hub/training/daily-challenge
 * ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
 */

// TRAIN-CATCH-FIX-1 - replaced silent catch blocks with console.warn-backed handlers
// TRAIN-CSS-TOKENS-BATCH4-15 - hex sweep batch 4: literals routed to --sp-* tokens
// TRAIN-CSS-GRADIENT-ADOPT-7 - gradient hex routed to rgba(var(--sp-*-rgb), 1)
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { useRouter } from 'next/router';
import { motion, AnimatePresence } from 'framer-motion';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { eventBus, EventType } from '../../../src/engine/EventBus';
import Card, { parseCards } from '../../../src/components/training/Card';
import { authedFetch } from '../../../src/lib/authUtils';
import ConnectionToast from '../../../src/components/training/ConnectionToast';
import TrainingSignInPrompt from '../../../src/components/training/TrainingSignInPrompt';
import { useTrainingFeedback } from '../../../src/hooks/useTrainingFeedback';
import QuizAnswer from '../../../src/components/poker/QuizAnswer';
import FeedbackCard from '../../../src/components/poker/FeedbackCard';
import DailyPersonalQuiz from '../../../src/components/training/DailyPersonalQuiz';
import CitationBacklinkBox from '../../../src/components/seo/CitationBacklinkBox';
import { trainingSourcePresentation } from '../../../src/lib/training/cacheTruthContract.mjs';
import { formatTrainingQuestionPrompt } from '../../../src/lib/training/formatQuestionPrompt.mjs';
import { buildDailyConsistencyStrip, buildSpoilerFreeDailyShareText } from '../../../src/lib/training/wave16Core.mjs';
import { countLabel } from '../../../src/lib/format/countLabel.mjs';
import styles from '../../../src/styles/training/daily-challenge-casino.module.css';

import TrainingPageHead, { TrainingDailyNav } from '../../../src/components/training/TrainingPageHead';
// TRAIN-WIRE-FX-4d - adoption: feedback hook for daily-challenge.fresh.js

/**
 * Convert abstract hand notation (A5s, KK, K5o) OR specific (Ah5s) to card objects.
 * Falls back to parseCards for specific notation with explicit suits.
 */
function handToCards(hand) {
    if (!hand) return [];
    // If hand has 4+ chars and every other char is a suit letter, use parseCards
    if (hand.length >= 4 && /^[AKQJT2-9][hdsc][AKQJT2-9][hdsc]$/i.test(hand.slice(0, 4))) {
        return parseCards(hand);
    }
    // Abstract notation: "AA", "AKs", "K5o"
    if (hand.length === 2) {
        // Pair: "AA", "KK"
        return [{ rank: hand[0], suit: 'h' }, { rank: hand[1], suit: 's' }];
    }
    if (hand.length === 3) {
        const r1 = hand[0], r2 = hand[1], flag = hand[2];
        if (flag === 's') {
            return [{ rank: r1, suit: 's' }, { rank: r2, suit: 's' }];
        }
        return [{ rank: r1, suit: 'h' }, { rank: r2, suit: 'd' }];
    }
    // Fallback: try parseCards
    const parsed = parseCards(hand);
    return parsed.length > 0 ? parsed : [];
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// COUNTDOWN TIMER
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function CountdownTimer({ expiresAt }) {
  const [remaining, setRemaining] = useState('');

  useEffect(() => {
    if (!expiresAt) return;
    const tick = () => {
      const now = Date.now();
      const expires = new Date(expiresAt).getTime();
      const diff = Math.max(0, expires - now);
      const h = Math.floor(diff / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      setRemaining(`${h}h ${m}m ${s}s`);
    };
    tick();
    const iv = setInterval(tick, 1000);
    return () => clearInterval(iv);
  }, [expiresAt]);

  return (
    <div className={styles.countdown}>
      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M11.99 2C6.47 2 2 6.48 2 12s4.47 10 9.99 10C17.52 22 22 17.52 22 12S17.52 2 11.99 2zM12 20c-4.42 0-8-3.58-8-8s3.58-8 8-8 8 3.58 8 8-3.58 8-8 8zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z" />
      </svg>
      <span>Next Challenge In {remaining}</span>
    </div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// STREAK CALENDAR (30 days)
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

function StreakCalendar({ completedDays, todayKey }) {
  const days = [];
  const today = /^\d{4}-\d{2}-\d{2}$/.test(String(todayKey || ''))
    ? new Date(`${todayKey}T12:00:00Z`)
    : new Date();
  for (let i = 29; i >= 0; i--) {
    const d = new Date(today);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    const isCompleted = completedDays.includes(key);
    const isToday = i === 0;
    days.push({ key, isCompleted, isToday, day: d.getUTCDate() });
  }

  return (
    <div className={styles.streakGrid} aria-label="Thirty Day Challenge History">
      {days.map((d) => (
        <div
          key={d.key}
          className={`${styles.streakDay} ${d.isCompleted ? styles.streakDayComplete : ''} ${d.isToday ? styles.streakDayToday : ''}`}
          aria-label={`${d.key}: ${d.isCompleted ? 'Completed' : d.isToday ? 'Today' : 'Not Completed'}`}
        >
          {d.day}
        </div>
      ))}
    </div>
  );
}

// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●
// PAGE COMPONENT
// ●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●●

export default function DailyChallengePage() {
  const router = useRouter();
  const bus = useTrainingBus('daily-challenge');
  const fb = useTrainingFeedback();

  const answerStartRef = useRef(Date.now());

  const [challenge, setChallenge] = useState(null);
  const [dailyId, setDailyId] = useState(null);
  const [expiresAt, setExpiresAt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selected, setSelected] = useState(null);
  const [persistedCorrect, setPersistedCorrect] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [completion, setCompletion] = useState(null);
  const [activeAttemptId, setActiveAttemptId] = useState(null);
  const [showResult, setShowResult] = useState(false);
  const [alreadyCompleted, setAlreadyCompleted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [completionPending, setCompletionPending] = useState(false);
  const [completedDays, setCompletedDays] = useState([]);
  const [currentStreak, setCurrentStreak] = useState(0);
  const [spotOfTheDay, setSpotOfTheDay] = useState(null);
  const [spotShareCopied, setSpotShareCopied] = useState(false);
  const [resultShareStatus, setResultShareStatus] = useState('idle');
  const [spoilerShareStatus, setSpoilerShareStatus] = useState('idle');
  const resultShareTimerRef = useRef(null);
  useEffect(() => () => {
    if (resultShareTimerRef.current) window.clearTimeout(resultShareTimerRef.current);
  }, []);
  // Signed-out visitors read today's hand (Dan, 2026-10-12: "THEY SHOULD OPEN
  // TO EVERYONE"). The server sends no grading receipt and no answer key to
  // them, so answering is a signed-in action and the page says so.
  const [signedOut, setSignedOut] = useState(false);
  const completionResponseTimeRef = useRef(0);
  const answered = useRef(false);
  const challengeAbortRef = useRef(null);

  // Fetch daily challenge
  const fetchChallenge = useCallback(async () => {
    challengeAbortRef.current?.abort();
    const controller = new AbortController();
    challengeAbortRef.current = controller;
    setLoading(true);
    setError(null);
    setSelected(null);
    setPersistedCorrect(null);
    setFeedback(null);
    setCompletion(null);
    setActiveAttemptId(null);
    setShowResult(false);
    setAlreadyCompleted(false);
    setCompleting(false);
    setCompletionPending(false);
    setSignedOut(false);
    answered.current = false;
    try {
      // authedFetch attaches Authorization only when a session token exists.
      let res = await authedFetch('/api/training/hand-of-the-day', { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (res.status === 401) {
        // A stored session that could not be refreshed is a signed-out visit:
        // read the shared hand without the stale credential.
        res = await authedFetch('/api/training/hand-of-the-day', {
          anonymous: true,
          cache: 'no-store',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
      }
      if (controller.signal.aborted) return;
      const data = await res.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
      if (data.success) {
        setChallenge(data.question);
        setDailyId(data.dailyId);
        setExpiresAt(data.expiresAt);
        setSignedOut(data.viewer === 'anonymous');
        answerStartRef.current = Date.now(); // Reset timer when challenge loads

        // Completion truth comes exclusively from the sealed attempt returned
        // by the server. Browser storage is never grading or progress evidence.
        if (data.completion) {
          setAlreadyCompleted(true);
          setCompletion(data.completion);
          setActiveAttemptId(data.completion.attemptId || null);
          setSelected(data.completion.selectedAction || null);
          setPersistedCorrect(
            typeof data.completion.isCorrect === 'boolean'
              ? data.completion.isCorrect
              : null
          );
          setFeedback(data.feedback || null);
          setShowResult(Boolean(data.feedback));
          answered.current = true;
        } else if (data.completionPending && data.persistedAnswer?.attemptId) {
          setActiveAttemptId(data.persistedAnswer.attemptId);
          setSelected(data.persistedAnswer.selectedAction || null);
          setPersistedCorrect(
            typeof data.persistedAnswer.isCorrect === 'boolean'
              ? data.persistedAnswer.isCorrect
              : null
          );
          setFeedback(data.feedback || null);
          setShowResult(Boolean(data.feedback));
          setCompletionPending(true);
          setError('Your answer is safely recorded. Finish the Daily Challenge below.');
          answered.current = true;
        } else {
          setActiveAttemptId(data.question?._gradingContext?.attemptId || null);
        }

        const streakData = Array.isArray(data.completedDays) ? data.completedDays : [];
        setCompletedDays(streakData);

        // Derive the display streak from authenticated completion dates. Use a
        // UTC-noon cursor so timezone conversion cannot skip a calendar date.
        let streak = 0;
        const today = String(data.dailyId || '').replace(/^daily-/, '');
        const d = new Date(`${today}T12:00:00Z`);
        for (let i = 0; i < 365; i++) {
          const key = d.toISOString().slice(0, 10);
          if (streakData.includes(key)) {
            streak++;
          } else {
            break;
          }
          d.setUTCDate(d.getUTCDate() - 1);
        }
        setCurrentStreak(streak);
      } else {
        setError(data.error || 'Failed to load daily challenge');
      }
    } catch (err) {
      if (controller.signal.aborted || err?.name === 'AbortError') return;
      setError(err.message);
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchChallenge();
    return () => {
      challengeAbortRef.current?.abort();
    };
  }, [fetchChallenge]);

  // Fetch public CDN-cached Daily GTO Spot Of The Day
  useEffect(() => {
    const ctrl = new AbortController();
    authedFetch('/api/training/spot-of-the-day', {
      signal: ctrl.signal,
      headers: { Accept: 'application/json' },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!ctrl.signal.aborted && json?.success) {
          setSpotOfTheDay(json);
        }
      })
      .catch(() => {});
    return () => ctrl.abort();
  }, []);

  // Bus listener
  useEffect(() => {
    const unsub = eventBus.on(EventType?.SESSION_END || 'session:end', () => fetchChallenge());
    return unsub;
  }, [fetchChallenge]);

  const completeDailyAttempt = useCallback(async (attemptId, responseTimeMs) => {
    if (!attemptId) return false;
    setCompleting(true);
    setCompletionPending(false);
    try {
      const completionResponse = await authedFetch('/api/training/save-progress', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ attemptId }),
      });
      const completed = await completionResponse.json().catch(() => null);
      if (
        !completionResponse.ok
        || completed?.success !== true
        || String(completed?.attemptId || '') !== String(attemptId)
      ) {
        throw new Error(completed?.error || 'Daily completion could not be verified');
      }
      setCompletion(completed);
      setActiveAttemptId(attemptId);
      setAlreadyCompleted(true);
      setCompleting(false);
      setCompletionPending(false);
      setError(null);

      const completedDate = String(
        completed.dailyChallenge?.daily_id || completed.dailyChallenge?.dailyId || dailyId || '',
      ).replace(/^daily-/, '');
      if (completedDate) {
        setCompletedDays((days) => (
          days.includes(completedDate) ? days : [...days, completedDate]
        ));
      }
      const authoritativeStreak = Number(completed.trainingStreak?.current_streak);
      if (Number.isInteger(authoritativeStreak) && authoritativeStreak >= 0) {
        setCurrentStreak(authoritativeStreak);
      }

      const isCorrect = completed.correct === 1;
      if (bus?.emitAnswerSpeed) bus.emitAnswerSpeed(responseTimeMs, { is_correct: isCorrect });
      if (bus?.emitStreakUpdate && Number.isInteger(authoritativeStreak)) {
        bus.emitStreakUpdate(authoritativeStreak);
      }
      if (bus?.emitCardViewed && challenge?.boardCards) {
        bus.emitCardViewed(challenge.boardCards);
      }
      eventBus?.emit?.(
        'training:daily-challenge-completed',
        {
          accuracy: (completed.accuracy !== null && completed.accuracy !== undefined && String(completed.accuracy).trim() !== '' && Number.isFinite(Number(completed.accuracy)))
            ? Number(completed.accuracy)
            : null,
          responseTimeMs,
          attemptId,
        },
        'DailyChallenge'
      );
      void import('../../../src/lib/meta/completeRegistration')
        .then((m) => {
          void m.reportMetaActivation({
            eventName: 'FirstHandPlayed',
            userId: 'daily_challenge',
            customData: { source: 'daily_challenge' },
          });
          return m.reportMetaActivation({
            eventName: 'FirstDrillCompleted',
            userId: 'daily_challenge',
            customData: { source: 'daily_challenge' },
          });
        })
        .catch(() => {});
      return true;
    } catch (completionError) {
      console.warn('[DailyChallenge] Completion failed:', completionError?.message || completionError);
      setCompleting(false);
      setCompletionPending(true);
      setError('Your answer is safely recorded. Completion is temporarily unavailable; retry below.');
      return false;
    }
  }, [bus, challenge, dailyId]);

  // Persist the signed answer before revealing any grading information. Once
  // grading is durable, completion is a separate idempotent transaction so a
  // temporary failure can be retried without asking the player to answer again.
  const handleAnswer = useCallback(
    async (actionId) => {
      if (answered.current || submitting || !challenge || signedOut) return;
      const context = challenge._gradingContext;
      if (
        !context?.receipt
        || !context?.attemptId
        || !context?.snapshotKey
        || !context?.submissionId
        || !challenge.id
        || !/^[0-9a-f]{64}$/i.test(String(challenge.policyChecksum || ''))
      ) {
        setError('This Daily Challenge is missing its secure grading receipt. Reload and try again.');
        return;
      }

      answered.current = true;
      setSelected(actionId);
      setSubmitting(true);
      setError(null);
      try {
        const recordResponse = await authedFetch('/api/training/record-question', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            gameId: 'daily-challenge',
            questionId: challenge.id,
            answerId: actionId,
            policyChecksum: challenge.policyChecksum,
            gradingReceipt: context.receipt,
            submissionId: context.submissionId,
            sessionId: context.sessionId,
            attemptId: context.attemptId,
            snapshotKey: context.snapshotKey,
            gradingMode: context.difficultyMode,
          }),
        });
        const recorded = await recordResponse.json().catch(() => null);
        if (
          !recordResponse.ok
          || recorded?.success !== true
          || String(recorded?.attemptId || '') !== String(context.attemptId)
          || typeof recorded?.evidence?.isCorrect !== 'boolean'
          || !recorded?.feedback
        ) {
          throw new Error(recorded?.error || 'Daily answer could not be verified');
        }

        const responseTimeMs = Date.now() - answerStartRef.current;
        completionResponseTimeRef.current = responseTimeMs;
        setActiveAttemptId(recorded.attemptId);
        setPersistedCorrect(recorded.evidence.isCorrect);
        setFeedback({
          ...recorded.feedback,
          evLossMeasured: recorded.evidence.evLossMeasured === true,
          evLoss: recorded.evidence.evLossMeasured === true
            && recorded.evidence.evLoss !== null
            && recorded.evidence.evLoss !== undefined
            && String(recorded.evidence.evLoss).trim() !== ''
            && Number.isFinite(Number(recorded.evidence.evLoss))
            ? Number(recorded.evidence.evLoss)
            : null,
        });
        setShowResult(true);
        setSubmitting(false);
        if (recorded.evidence.isCorrect) fb.correct(); else fb.incorrect();
        await completeDailyAttempt(recorded.attemptId, responseTimeMs);
      } catch (recordError) {
        console.warn('[DailyChallenge] Answer recording failed:', recordError?.message || recordError);
        answered.current = false;
        setSubmitting(false);
        setSelected(null);
        setError('Your answer was not recorded and no result was revealed. Please try again.');
      }
    },
    [challenge, completeDailyAttempt, fb, signedOut, submitting]
  );

  // Derive question data
  const options = (challenge?.options || challenge?.choices || []).map((option) => ({
    id: String(option?.id ?? option),
    text: String(option?.text ?? option),
  }));

  // Keyboard shortcuts 1-4 for action buttons
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = event.target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || event.target?.isContentEditable) return;
      if (loading || showResult || submitting || signedOut || answered.current) return;
      if (!['1', '2', '3', '4'].includes(event.key)) return;
      const idx = Number(event.key) - 1;
      const opt = options[idx];
      if (!opt) return;
      event.preventDefault();
      handleAnswer(opt.id);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleAnswer, loading, options, showResult, signedOut, submitting]);
  const correctAnswer = feedback?.correctAnswer || '';
  const correctAnswerText = feedback?.correctAnswerText
    || options.find((option) => option.id === correctAnswer)?.text
    || correctAnswer;
  const board = challenge?.boardCards || challenge?.board_cards || challenge?.board || [];
  const heroHand = challenge?.scenario?.heroHand || challenge?.heroHand || challenge?.hero_hand || challenge?.hand || '';
  const scenario = formatTrainingQuestionPrompt(
    challenge?.question || challenge?.scenario_text || challenge?.scenario?.context || 'What Is The Best Play?',
  );
  const explanation = feedback?.explanation || '';
  const frequencies = feedback?.gtoFrequencies || feedback?.frequencies || null;
  const position = challenge?.scenario?.heroPosition || challenge?.hero_position || challenge?.position || '';
  const street = challenge?.scenario?.street || challenge?.street || '';
  const resultIsCorrect = persistedCorrect === true;
  const awardedDiamonds = Number(completion?.diamondsEarned ?? completion?.diamondsAwarded);
  const hasAwardedDiamonds = Number.isFinite(awardedDiamonds) && awardedDiamonds > 0;
  const recordStatus = signedOut
    ? 'Sign In'
    : completing
      ? 'Saving'
      : completion
        ? 'Saved'
        : completionPending
          ? 'Retry'
          : showResult
            ? 'Recorded'
            : challenge?._gradingContext?.receipt
              ? 'Sealed'
              : 'Waiting';
  const sourceBadge = trainingSourcePresentation(challenge?.sourceClassification);

  const spotLabHref = spotOfTheDay?.spotLabUrl || '/hub/training/spot-lab';
  const spotArenaHref = spotOfTheDay?.arenaDrillUrl || spotOfTheDay?.arenaUrl || '/hub/training/arena/cash-002?level=1&source=spot-of-the-day';
  const spotPermalink = spotOfTheDay?.permalink
    || spotOfTheDay?.shareUrl
    || (typeof window !== 'undefined' ? `${window.location.origin}${spotLabHref}` : `https://smarter.poker${spotLabHref}`);

  const handleCopySpotPermalink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(spotPermalink);
      }
      setSpotShareCopied(true);
      window.setTimeout(() => setSpotShareCopied(false), 2500);
    } catch {
      setSpotShareCopied(false);
    }
  };

  const dailyOgCardHref = useMemo(() => {
    const cleanDate = String(dailyId || new Date().toISOString().slice(0, 10)).replace(/^daily-/, '');
    const grade = resultIsCorrect
      ? 'PERFECT'
      : (alreadyCompleted || showResult ? 'LEAK' : 'SOLVED');
    const params = new URLSearchParams({
      date: cleanDate,
      streak: String(currentStreak || 0),
      grade,
    });
    if (feedback?.evLossMeasured === true && Number.isFinite(Number(feedback?.evLoss))) {
      params.set('evLoss', Number(feedback.evLoss).toFixed(2));
    }
    return `/api/og/training-daily-card?${params.toString()}`;
  }, [dailyId, currentStreak, resultIsCorrect, alreadyCompleted, showResult, feedback]);

  const handleCopySpoilerFreeGrid = async () => {
    const text = buildSpoilerFreeDailyShareText({
      dailyId: dailyId || new Date().toISOString().slice(0, 10),
      streak: currentStreak || 0,
      isCorrect: resultIsCorrect,
      evLossBb: feedback?.evLossMeasured === true && Number.isFinite(Number(feedback?.evLoss))
        ? Number(feedback.evLoss)
        : null,
      accuracyPct: (alreadyCompleted || showResult) ? (resultIsCorrect ? 100 : 0) : null,
    });
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({ title: 'Smarter.Poker Daily GTO Grid', text });
        setSpoilerShareStatus('copied');
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        setSpoilerShareStatus('copied');
      } else {
        setSpoilerShareStatus('error');
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      try {
        if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text);
          setSpoilerShareStatus('copied');
        } else {
          setSpoilerShareStatus('error');
        }
      } catch {
        setSpoilerShareStatus('error');
      }
    }
    window.setTimeout(() => setSpoilerShareStatus('idle'), 2500);
  };

  const dailyConsistency = useMemo(
    () => buildDailyConsistencyStrip({
      completedDays,
      todayDateKey: spotOfTheDay?.dateCST || dailyId || null,
      days: 7,
    }),
    [completedDays, spotOfTheDay?.dateCST, dailyId],
  );

  const spotJarvisHref = useMemo(() => {
    const params = new URLSearchParams({
      context: 'spot',
      source: 'daily-challenge',
      position: String(spotOfTheDay?.heroPosition || 'BTN').toUpperCase(),
      street: String(spotOfTheDay?.street || 'flop').toLowerCase(),
    });
    if (Array.isArray(spotOfTheDay?.board) && spotOfTheDay.board.length > 0) {
      params.set('board', spotOfTheDay.board.join(' '));
    }
    return `/hub/training/jarvis?${params.toString()}`;
  }, [spotOfTheDay?.heroPosition, spotOfTheDay?.street, spotOfTheDay?.board]);

  return (
    <>
      <SEOHead
        title="Daily Poker Hand Challenge"
        description="Solve The Daily Poker Hand Of The Day Challenge On Smarter.Poker With Signed Delivery, Server Solver Grading, And Verified Consecutive Streak Tracking."
        canonical="/hub/training/daily-challenge"
      />

      <main className={styles.shell}>
        <TrainingPageHead slug="training-daily-challenge" nav={<TrainingDailyNav current="/hub/training/daily-challenge" />}>
          <p className="sp-head-note">
            <span>Table Resets</span>{' '}
            {expiresAt ? <CountdownTimer expiresAt={expiresAt} /> : <strong>Awaiting Dealer</strong>}
          </p>
        </TrainingPageHead>

        <div className={styles.commandDeck}>

          {/* Daily GTO Spot Of The Day Card */}
          <section
            data-spot-of-the-day="true"
            aria-labelledby="spot-of-the-day-heading"
            className="sd-panel"
            style={{
              display: 'grid',
              gap: 10,
              padding: '14px 16px',
              marginBottom: 14,
              background: 'rgba(15, 23, 42, 0.84)',
              border: '1px solid rgba(56, 189, 248, 0.32)',
              borderRadius: 8,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ display: 'grid', gap: 3 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: 0.5 }}>
                  Featured Solver Spot {spotOfTheDay?.dateCST ? `· ${spotOfTheDay.dateCST} CST` : ''}
                </span>
                <h2 id="spot-of-the-day-heading" style={{ margin: 0, fontSize: 16, fontWeight: 800, color: '#f8fafc' }}>
                  Daily GTO Spot Of The Day
                </h2>
                <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1' }}>
                  {spotOfTheDay?.headline || spotOfTheDay?.title || spotOfTheDay?.spot?.title || 'Inspect Today\'s Featured PioSOLVER Decision Tree Across Spot Lab And Arena.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <Link
                  href={spotLabHref}
                  className="sd-button sd-primary"
                  style={{ textDecoration: 'none', fontSize: 12, fontWeight: 700 }}
                >
                  Open In Spot Lab
                </Link>
                <Link
                  href={spotArenaHref}
                  className="sd-button"
                  style={{ textDecoration: 'none', fontSize: 12, fontWeight: 700 }}
                >
                  Drill In Arena
                </Link>
                <Link
                  href={spotJarvisHref}
                  className="sd-button"
                  data-daily-ask-jarvis="true"
                  style={{ textDecoration: 'none', fontSize: 12, fontWeight: 700 }}
                >
                  Ask Jarvis
                </Link>
                <button
                  type="button"
                  className="sd-button"
                  data-share-spot-permalink="true"
                  onClick={handleCopySpotPermalink}
                  style={{ fontSize: 12, fontWeight: 700 }}
                >
                  {spotShareCopied ? 'Share Link Copied' : 'Copy Share Link'}
                </button>
              </div>
            </div>
          </section>

          <section className={styles.metrics} aria-label="Daily Challenge Status">
            <div><span>Current Run</span><strong>{currentStreak}</strong><small>Day Streak</small></div>
            <div><span>History</span><strong>{completedDays.length}</strong><small>Days Completed</small></div>
            <div className={styles.rewardMetric}><span>Decision Record</span><strong>{recordStatus}</strong><small>Server Status</small></div>
          </section>

          {/* Wave V: 7-Day Daily Challenge Consistency Strip */}
          <section
            data-daily-7day-strip="true"
            aria-label="7-Day Daily Challenge Consistency"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              padding: '10px 14px',
              marginBottom: 12,
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.84)',
              border: '1px solid rgba(56, 189, 248, 0.28)',
            }}
          >
            <div style={{ display: 'grid', gap: 2 }}>
              <strong style={{ fontSize: 13, color: '#f8fafc' }}>
                7-Day Consistency: {dailyConsistency.completedCount} / {countLabel(dailyConsistency.days, 'Day')} ({dailyConsistency.consistencyPct}%)
              </strong>
              <span style={{ fontSize: 12, color: '#94a3b8' }}>
                Rolling Central Time Completion Window
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {dailyConsistency.slots.map((slot) => (
                <div
                  key={slot.dateKey}
                  title={`${slot.dateKey}: ${slot.completed ? 'Completed' : 'Open'}`}
                  style={{
                    minWidth: 38,
                    padding: '4px 6px',
                    borderRadius: 6,
                    textAlign: 'center',
                    fontSize: 12,
                    fontWeight: 700,
                    background: slot.completed ? 'rgba(34, 197, 94, 0.2)' : 'rgba(30, 41, 59, 0.85)',
                    border: `1px solid ${slot.completed ? 'rgba(34, 197, 94, 0.6)' : (slot.isToday ? 'rgba(56, 189, 248, 0.65)' : 'rgba(148, 163, 184, 0.25)')}`,
                    color: slot.completed ? '#6ee7b7' : (slot.isToday ? '#38bdf8' : '#94a3b8'),
                  }}
                >
                  {slot.dayLabel}
                </div>
              ))}
            </div>
          </section>

          {/* Earned Streak Shield & Spoiler-Free Wordle Grid Share Bar */}
          <section
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 10,
              flexWrap: 'wrap',
              padding: '10px 14px',
              marginBottom: 14,
              borderRadius: 8,
              background: 'rgba(15, 23, 42, 0.84)',
              border: currentStreak >= 7 ? '1px solid #22C55E' : '1px solid rgba(56, 189, 248, 0.3)',
            }}
          >
            <div data-earned-streak-shield="true" style={{ display: 'grid', gap: 2 }}>
              <strong style={{ fontSize: 13, color: currentStreak >= 7 ? '#22C55E' : '#38BDF8' }}>
                {currentStreak >= 7 ? 'Earned Streak Shield Active' : 'Earned Streak Shield Locked'}
              </strong>
              <span style={{ fontSize: 12, color: '#94A3B8' }}>
                {currentStreak >= 7
                  ? `Protected By Your Verified ${countLabel(currentStreak, 'Day')} Streak.`
                  : `${Math.min(7, currentStreak)} Of 7 Days To Unlock Shield`}
              </span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <button
                type="button"
                className="sd-button sd-primary"
                data-daily-spoiler-free-share="true"
                onClick={handleCopySpoilerFreeGrid}
                style={{ fontSize: 12, fontWeight: 700 }}
              >
                {spoilerShareStatus === 'copied'
                  ? 'Spoiler-Free Grid Copied'
                  : spoilerShareStatus === 'error'
                    ? 'Copy Failed - Retry'
                    : 'Share Spoiler-Free Grid'}
              </button>
              <a
                href={dailyOgCardHref}
                target="_blank"
                rel="noopener noreferrer"
                className="sd-button"
                style={{ textDecoration: 'none', fontSize: 12, fontWeight: 700 }}
              >
                Preview Daily Share Card
              </a>
            </div>
          </section>

          {error && (
            <div className={styles.errorBay} role="alert">
              <span>{error}</span>
              <button
                type="button"
                onClick={fetchChallenge}
                aria-label="Retry Loading Today's Challenge"
              >
                Retry Challenge
              </button>
            </div>
          )}

          {loading && (
            <div className={styles.loadingBay} role="status">
              <span className={styles.dealerLight} aria-hidden="true" />
              <strong>Dealing Today's Challenge</strong>
              <small>Synchronizing Signed Challenge</small>
            </div>
          )}

          {!loading && challenge && (
            <motion.div className={styles.challengeStage} initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <div className={styles.challengeLayout}>
                <article className={styles.feltTable} aria-labelledby="daily-spot-question">
                  <div className={styles.tableRail}>
                    <div className={styles.spotMeta}>
                      <span>Today's Table</span>
                      {position && <strong>{position}</strong>}
                      {street && <strong>{street}</strong>}
                    </div>
                    {alreadyCompleted && <div className={styles.completedStamp}>Challenge Completed</div>}
                  </div>

                  <div className={styles.cardLayout}>
                    {Array.isArray(board) && board.length > 0 && (
                      <div className={styles.cardZone}>
                        <span>Board</span>
                        <div className={styles.cards}>
                          {board.map((card, i) => (
                            <Card
                              key={i}
                              rank={card[0]?.toUpperCase()}
                              suit={card[1]?.toLowerCase()}
                              size="small"
                            />
                          ))}
                        </div>
                      </div>
                    )}
                    {heroHand && (
                      <div className={`${styles.cardZone} ${styles.heroZone}`}>
                        <span>Your Hand</span>
                        <div className={styles.cards}>
                          {handToCards(heroHand).map((card, i) => (
                            <Card key={i} rank={card.rank} suit={card.suit} size="small" />
                          ))}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className={styles.decisionWell}>
                    <span>Decision Required</span>
                    <h2 id="daily-spot-question">{scenario}</h2>
                  </div>

                  {signedOut && (
                    <TrainingSignInPrompt
                      returnPath="/hub/training/daily-challenge"
                      message="Sign In To Lock Your Decision, See The Verified Answer, And Build Your Streak."
                    />
                  )}

                  <div className={styles.actionKeys} aria-label="Challenge Actions">
                    {options.map((action, idx) => {
                      const rawActionText = String(action?.text || '').toLowerCase();
                      const semanticAction = !showResult
                        ? (/\bfold\b/.test(rawActionText)
                          ? 'fold'
                          : /\b(all[\s-]?in|shove|jam)\b/.test(rawActionText)
                            ? 'allin'
                            : /\b(check)\b/.test(rawActionText)
                              ? 'check'
                              : /\b(call)\b/.test(rawActionText)
                                ? 'call'
                                : /\b(raise|3-bet|4-bet|bet|open)\b/.test(rawActionText)
                                  ? 'raise'
                                  : undefined)
                        : undefined;
                      return (
                        <QuizAnswer
                          key={action.id}
                          label={action.text}
                          shortcut={idx + 1}
                          selected={selected === action.id}
                          correct={showResult && action.id === correctAnswer}
                          show={showResult}
                          disabled={answered.current || submitting || signedOut}
                          onClick={() => handleAnswer(action.id)}
                          ariaLabel={`Choose ${action.text}`}
                          size="md"
                          data-action={semanticAction}
                        />
                      );
                    })}
                  </div>

                  {submitting && !showResult && (
                    <div className={styles.explanation} role="status" aria-live="polite">
                      Verifying And Recording Your Answer...
                    </div>
                  )}
                </article>

                <aside className={styles.pitRail} aria-label="Challenge Progress And Rules">
                  <section className={styles.streakPanel}>
                    <div className={styles.panelHeading}>
                      <span>Last Thirty Days</span>
                      <strong>{currentStreak} Day Run</strong>
                    </div>
                    <StreakCalendar
                      completedDays={completedDays}
                      todayKey={String(dailyId || '').replace(/^daily-/, '')}
                    />
                    <div className={styles.legend}>
                      <span><i className={styles.completeKey} /> Completed</span>
                      <span><i className={styles.todayKey} /> Today</span>
                    </div>
                  </section>
                  <section className={styles.rulesPanel}>
                    <span>House Rules</span>
                    <h2>One Canonical Policy Spot Every Day</h2>
                    <p>
                      Choose Once. The Training Service Grades And Saves The Signed Decision. Any
                      Reward Or Streak Change Appears Only After The Server Confirms Completion.
                    </p>
                    <div title={sourceBadge.title}><strong>{sourceBadge.label}</strong><small>Source Classification</small></div>
                    <div><strong>Manual</strong><small>Continue Control</small></div>
                  </section>
                </aside>
              </div>

              <AnimatePresence>
                {showResult && (
                  <motion.div
                    className={`${styles.resultDrawer} ${resultIsCorrect ? styles.resultCorrect : styles.resultIncorrect}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                  >
                    <div className={styles.feedbackWrap}>
                      <FeedbackCard
                        verdict={resultIsCorrect ? 'correct' : 'incorrect'}
                        userAction={options.find((option) => option.id === selected)?.text || selected || ''}
                        solverAction={feedback?.solverVerified === true ? correctAnswerText : undefined}
                        referenceLabel={sourceBadge.label}
                        evLoss={feedback?.evLossMeasured === true
                          && feedback?.evLoss !== null
                          && feedback?.evLoss !== undefined
                          && String(feedback.evLoss).trim() !== ''
                          && Number.isFinite(Number(feedback?.evLoss))
                          ? Number(feedback.evLoss)
                          : undefined}
                        whyShort={feedback?.solverVerified
                          ? (resultIsCorrect ? 'Solver Correct.' : `Solver Prefers ${correctAnswerText}.`)
                          : (resultIsCorrect ? 'Correct.' : `The Canonical Answer Is ${correctAnswerText}.`)}
                        compact
                      />
                    </div>
                    <div className={styles.answerReadout}>
                      {feedback?.solverVerified === true ? 'Solver Verified' : 'Audited'} Answer: {correctAnswerText}
                    </div>

                    {frequencies && feedback?.solverVerified === true && (
                      <div className={styles.frequencyBlock}>
                        <span>Solver Frequencies</span>
                        <div>
                          {Object.entries(frequencies)
                            .sort(([, a], [, b]) => b - a)
                            .map(([action, frequency]) => (
                              <span
                                key={action}
                                data-optimal={action === correctAnswer || action === correctAnswerText || undefined}
                              >
                                {action}: {frequency}%
                              </span>
                            ))}
                        </div>
                      </div>
                    )}

                    {explanation && (
                      <div className={styles.explanation}>{explanation}</div>
                    )}

                    <div className={styles.resultActions}>
                      {completing && (
                        <div className={styles.rewardWin} role="status" aria-live="polite">
                          Answer Recorded. Verifying Completion...
                        </div>
                      )}

                      {completion && (
                        <motion.div
                          className={styles.rewardWin}
                          initial={{ scale: 0.9, opacity: 0 }}
                          animate={{ scale: 1, opacity: 1 }}
                        >
                          Daily Challenge Complete{hasAwardedDiamonds ? ` · +${awardedDiamonds} Diamonds` : ''}
                        </motion.div>
                      )}

                      {completionPending && !completing && (
                        <button
                          className={styles.shareButton}
                          type="button"
                          onClick={() => completeDailyAttempt(
                            activeAttemptId,
                            completionResponseTimeRef.current,
                          )}
                          aria-label="Retry Saving Daily Challenge Completion"
                        >
                          Retry Completion
                        </button>
                      )}

                      {(completion || alreadyCompleted) && !completionPending && !completing && (
                        <>
                          <button
                            className={styles.shareButton}
                            type="button"
                            data-daily-share-card="true"
                            onClick={async () => {
                              const evVal = typeof feedback?.evLoss === 'number' && Number.isFinite(feedback.evLoss)
                                ? `-${Math.abs(feedback.evLoss).toFixed(2)} BB EV`
                                : (resultIsCorrect ? '0.00 BB EV' : 'Mistake');
                              const badge = resultIsCorrect ? '[GTO PASS]' : '[REVIEW]';
                              const shareText = `${badge} Smarter.Poker Daily GTO #${dailyId || 'Today'} | ${evVal} | Streak ${currentStreak || 1} | https://smarter.poker/hub/training/daily-challenge`;
                              try {
                                if (typeof navigator !== 'undefined' && navigator.share) {
                                  await navigator.share({ title: 'Smarter.Poker Daily GTO', text: shareText });
                                  setResultShareStatus('copied');
                                } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                                  await navigator.clipboard.writeText(shareText);
                                  setResultShareStatus('copied');
                                } else {
                                  setResultShareStatus('error');
                                }
                              } catch (shareErr) {
                                if (shareErr?.name === 'AbortError') return;
                                try {
                                  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                                    await navigator.clipboard.writeText(shareText);
                                    setResultShareStatus('copied');
                                  } else {
                                    setResultShareStatus('error');
                                  }
                                } catch {
                                  setResultShareStatus('error');
                                }
                              }
                              if (resultShareTimerRef.current) window.clearTimeout(resultShareTimerRef.current);
                              resultShareTimerRef.current = window.setTimeout(() => setResultShareStatus('idle'), 2500);
                            }}
                            aria-label="Share Daily GTO Result Card"
                          >
                            {resultShareStatus === 'copied'
                              ? 'Copied!'
                              : resultShareStatus === 'error'
                                ? 'Copy Failed - Try Again'
                                : 'Share Daily GTO Result'}
                          </button>
                          <button
                            className={styles.shareButton}
                            type="button"
                            onClick={() => router.push('/hub/training')}
                            aria-label="Continue To Training Hub"
                          >
                            Continue To Training Hub
                          </button>
                        </>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {alreadyCompleted && !showResult && (
                <div className={`${styles.resultDrawer} ${styles.resultCorrect}`}>
                  <div className={styles.explanation}>
                    Your Sealed Completion Is Saved. Detailed Feedback Is Temporarily Unavailable.
                  </div>
                  <div className={styles.resultActions}>
                    <button
                      className={styles.shareButton}
                      type="button"
                      onClick={() => router.push('/hub/training')}
                      aria-label="Continue To Training Hub"
                    >
                      Continue To Training Hub
                    </button>
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {!loading && !challenge && !error && (
            <div className={styles.emptyBay}>
              <strong>No Challenge At The Table</strong>
              <span>Check Back Soon For The Next Audited Spot.</span>
            </div>
          )}

          <DailyPersonalQuiz />

          <section className={styles.referenceSection} aria-labelledby="daily-challenge-methodology-heading">
            <div className={styles.referenceHeader}>
              <span>Casino Realism Reference · Solver Methodology</span>
              <h2 id="daily-challenge-methodology-heading">
                Daily GTO Hand Challenge Reference &amp; Solver Methodology
              </h2>
              <p>
                Every Daily Hand Of The Day On Smarter.Poker Presents One Canonical No-Limit Holdem
                Or Tournament Decision Spot Sealed With A Cryptographic Grading Receipt And Audited
                Against Game-Theoretic Equilibrium Baselines.
              </p>
            </div>
            <div className={styles.referenceGrid}>
              <article className={styles.referenceCard}>
                <h3>Signed Policy Delivery</h3>
                <p>
                  Each Daily Spot Rotates At Midnight Central Time With A Verifiable Policy Checksum
                  So Every Player Evaluates Identical Board Texture, Stack Depth, And Street Context.
                </p>
              </article>
              <article className={styles.referenceCard}>
                <h3>Server-Authoritative Grading</h3>
                <p>
                  Action Selections Are Graded Exclusively On The Server Before Revealing Equilibrium
                  Action Frequencies, Expected Value Loss Telemetry, And Strategic Explanations.
                </p>
              </article>
              <article className={styles.referenceCard}>
                <h3>Verified Streak Ledger</h3>
                <p>
                  Consecutive Daily Completions And Personal Weakness Drills Feed Directly Into Your
                  Permanent Training Ledger, Daily Goals Vault, And Milestone Streak Records.
                </p>
              </article>
            </div>
            <CitationBacklinkBox
              title="Daily GTO Poker Hand Challenge & Solver Reference"
              canonicalUrl="https://smarter.poker/hub/training/daily-challenge"
              badgeType="daily"
              badgeLabel="Daily GTO Challenge"
              badgeValue="Solver Verified On Smarter.Poker"
              summary="Daily canonical Texas Holdem solver spot with cryptographic grading receipts, EV loss telemetry, and streak verification."
              publishedYear="2026"
              slug="daily-gto-poker-challenge"
            />
          </section>
        </div>
      </main>
      <ConnectionToast />
      <HubPageSummary page="training-daily-challenge" />
    </>
  );
}
