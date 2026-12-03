/**
 * Server-authoritative SM-2 Spaced-Repetition Leak Queue hook.
 *
 * Reads due spots exclusively from `GET /api/training/leak-review-queue`
 * (computed from immutable server-graded `training_answers` rows, with zero
 * answer keys exposed). Review completions are persisted automatically by
 * `POST /api/training/record-question` whenever the user re-answers a spot.
 */
import { useState, useEffect, useCallback } from 'react';
import { authedFetch, getAccessToken } from '../lib/authUtils';

export default function useSpacedRepetition(gameId = null) {
  const [reviewSpots, setReviewSpots] = useState([]);
  const [clubArenaLeaks, setClubArenaLeaks] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchDueSpots = useCallback(async (overrideGameId = gameId) => {
    const token = getAccessToken?.();
    if (!token) {
      setReviewSpots([]);
      setClubArenaLeaks([]);
      return [];
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ limit: '25' });
      if (overrideGameId) params.set('gameId', String(overrideGameId));
      const res = await authedFetch(`/api/training/leak-review-queue?${params.toString()}`);
      if (!res.ok) {
        setReviewSpots([]);
        setClubArenaLeaks([]);
        return [];
      }
      const data = await res.json();
      const spots = Array.isArray(data?.spots) ? data.spots : [];
      const leaks = Array.isArray(data?.clubArenaLeaks) ? data.clubArenaLeaks : [];
      setReviewSpots(spots);
      setClubArenaLeaks(leaks);
      return spots;
    } catch (err) {
      setError(err?.message || 'Unable to load review queue');
      return [];
    } finally {
      setLoading(false);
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
