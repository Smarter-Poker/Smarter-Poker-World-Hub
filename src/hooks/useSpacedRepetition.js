/**
 * Server-authoritative SM-2 Spaced-Repetition Leak Queue hook.
 *
 * Reads due spots exclusively from `GET /api/training/leak-review-queue`
 * (computed from immutable server-graded `training_answers` rows, with zero
 * answer keys exposed). Review completions are persisted automatically by
 * `POST /api/training/record-question` whenever the user re-answers a spot.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import { authedFetch, getAccessToken } from '../lib/authUtils';

export default function useSpacedRepetition(gameId = null) {
  const [reviewSpots, setReviewSpots] = useState([]);
  const [clubArenaLeaks, setClubArenaLeaks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);
  const requestSeqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (abortRef.current) {
        abortRef.current.abort();
        abortRef.current = null;
      }
    };
  }, []);

  const fetchDueSpots = useCallback(async (overrideGameId = gameId) => {
    const token = getAccessToken?.();
    if (!token) {
      if (mountedRef.current) {
        setReviewSpots([]);
        setClubArenaLeaks([]);
        setError(null);
        setLoading(false);
      }
      return [];
    }
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    abortRef.current = controller;
    const seq = ++requestSeqRef.current;

    if (mountedRef.current) {
      setLoading(true);
      setError(null);
    }
    try {
      const params = new URLSearchParams({ limit: '25' });
      if (overrideGameId) params.set('gameId', String(overrideGameId));
      const res = await authedFetch(
        `/api/training/leak-review-queue?${params.toString()}`,
        controller ? { signal: controller.signal } : {},
      );
      if (!mountedRef.current || seq !== requestSeqRef.current) return [];
      if (!res.ok) {
        setReviewSpots([]);
        setClubArenaLeaks([]);
        setError(`Unable to load review queue (${res.status})`);
        return [];
      }
      const data = await res.json();
      if (!mountedRef.current || seq !== requestSeqRef.current) return [];
      const spots = Array.isArray(data?.spots) ? data.spots : [];
      const leaks = Array.isArray(data?.clubArenaLeaks) ? data.clubArenaLeaks : [];
      setReviewSpots(spots);
      setClubArenaLeaks(leaks);
      return spots;
    } catch (err) {
      if (err?.name === 'AbortError' || !mountedRef.current || seq !== requestSeqRef.current) {
        return [];
      }
      setError(err?.message || 'Unable to load review queue');
      return [];
    } finally {
      if (mountedRef.current && seq === requestSeqRef.current) {
        setLoading(false);
      }
    }
  }, [gameId]);

  useEffect(() => {
    void fetchDueSpots(gameId);
  }, [fetchDueSpots, gameId]);

  const getReviewSession = useCallback(async (overrideGameId = gameId) => {
    const spots = await fetchDueSpots(overrideGameId);
    if (!spots.length) return null;
    return {
      gameId: overrideGameId || spots[0].gameId,
      questionIds: spots.map((s) => s.questionId).filter(Boolean),
      spots,
      practiceOnly: true,
    };
  }, [fetchDueSpots, gameId]);

  // Review outcomes are recorded authoritatively by /api/training/record-question;
  // refreshing the queue recalculates SM-2 intervals directly from server truth.
  const markReviewed = useCallback(async () => {
    await fetchDueSpots(gameId);
    return { success: true };
  }, [fetchDueSpots, gameId]);

  return {
    dueCount: reviewSpots.length,
    reviewSpots,
    clubArenaLeaks,
    loading,
    error,
    available: true,
    fetchDueSpots,
    getReviewSession,
    convertSpotsToQuestions: () => [],
    markReviewed,
  };
}
