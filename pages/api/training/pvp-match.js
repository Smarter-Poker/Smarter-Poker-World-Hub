/**
 * GET / POST /api/training/pvp-match
 * -----------------------------------------------------------------------------
 * Real-Time PvP GTO Blitz Matchmaking, Match Rooms, and Ranked ELO API backed
 * by `public.training_pvp_matches` and `public.training_pvp_ratings`.
 *   - GET: returns open waiting rooms, viewer's recent matches, viewer's ELO,
 *     and Top-25 Ranked GTO Blitz Leaderboard with hydrated profile usernames.
 *   - POST action='create': creates a waiting match room with a server-signed
 *     deterministic duel_token so both players face the exact same hand sequence.
 *   - POST action='join': joins an open waiting room -> sets status='active'.
 *   - POST action='complete': verifies participant scores & EV loss server-side
 *     from training_attempts / training_answers and settles atomically (Elo K=32).
 */

import crypto from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { sanitizeParam, withTiming, withTrainingQueryTimeout } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { computeEloUpdate } from '../../../src/lib/training/wave8Logic.mjs';
import {
  createSignedTrainingDuelToken,
  verifyTrainingDuelToken,
} from '../../../src/lib/training/gradingReceipt.mjs';

const VALID_PVP_GAMES = new Set(['mtt-015', 'cash-002', 'mtt-004', 'spins-001', 'cash-007', 'cash-008', 'mtt-010']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Supabase server credentials are not configured');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

function buildFallbackSignedCohortToken({ matchCode, gameId, handCount, challengerId }) {
  const payload = {
    v: 'sp-pvp-cohort-v1',
    matchCode,
    gameId,
    handCount,
    challengerId,
    seed: crypto.randomBytes(16).toString('hex'),
    iat: Math.floor(Date.now() / 1000),
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const secret = process.env.TRAINING_GRADING_RECEIPT_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || matchCode;
  const sig = crypto.createHmac('sha256', String(secret)).update(`pvp-cohort:${encoded}`).digest('base64url');
  return `${encoded}.${sig}`;
}

async function generateDeterministicDuelToken(supabase, { matchCode, gameId, handCount, challengerId, challengerName }) {
  try {
    const { data: cacheRows } = await supabase
      .from('training_question_cache')
      .select('question_id')
      .eq('game_id', gameId)
      .eq('level', 1)
      .in('quality_status', ['active', 'active_fallback'])
      .limit(Math.max(40, handCount * 4));

    const uniqueIds = [...new Set((cacheRows || []).map((r) => String(r?.question_id || '').trim()).filter(Boolean))];
    if (uniqueIds.length > 0) {
      // Cryptographically unbiased Fisher-Yates shuffle before locking the shared match cohort
      for (let i = uniqueIds.length - 1; i > 0; i -= 1) {
        const j = crypto.randomInt(0, i + 1);
        [uniqueIds[i], uniqueIds[j]] = [uniqueIds[j], uniqueIds[i]];
      }
      const selectedIds = uniqueIds.slice(0, handCount);
      return createSignedTrainingDuelToken({
        duelId: matchCode,
        gameId,
        level: 1,
        targetHands: selectedIds.length,
        questionIds: selectedIds,
        challengerId,
        challengerName: challengerName || 'Challenger',
      });
    }
  } catch (err) {
    console.warn('[PvPMatch] Signed duel cohort lookup fallback:', err?.message || err);
  }
  return buildFallbackSignedCohortToken({ matchCode, gameId, handCount, challengerId });
}

async function resolveVerifiedParticipantAttempt(supabase, {
  participantId,
  gameId,
  preferredAttemptId,
  roomCreatedAt,
  maxScore,
  lockedQuestionIds,
  isCaller = false,
}) {
  let attemptId = preferredAttemptId && UUID_RE.test(preferredAttemptId) ? preferredAttemptId : null;
  let attemptStatus = null;

  if (attemptId) {
    const { data: ownedAttempt, error: ownedErr } = await supabase
      .from('training_attempts')
      .select('id, user_id, game_id, started_at, status')
      .eq('id', attemptId)
      .eq('user_id', participantId)
      .maybeSingle();
    if (ownedErr) return { error: ownedErr, status: 503 };
    if (!ownedAttempt) {
      return { error: new Error('Attempt does not belong to this participant'), status: 403, code: 'PVP_ATTEMPT_OWNERSHIP_MISMATCH' };
    }
    if (ownedAttempt.game_id && String(ownedAttempt.game_id) !== String(gameId)) {
      return { error: new Error('Attempt game does not match this PvP room'), status: 400, code: 'PVP_ATTEMPT_GAME_MISMATCH' };
    }
    const roomCreatedMs = roomCreatedAt ? Date.parse(roomCreatedAt) : NaN;
    const attemptStartedMs = ownedAttempt.started_at ? Date.parse(ownedAttempt.started_at) : NaN;
    if (Number.isFinite(roomCreatedMs) && (!Number.isFinite(attemptStartedMs) || attemptStartedMs < roomCreatedMs - 5000)) {
      return {
        error: new Error('Attempt started before this PvP match room was created'),
        status: 400,
        code: 'PVP_ATTEMPT_PRECEDES_ROOM',
      };
    }
    attemptStatus = ownedAttempt.status || null;
  } else {
    let q = supabase
      .from('training_attempts')
      .select('id, user_id, game_id, started_at, status')
      .eq('user_id', participantId)
      .eq('game_id', gameId)
      .order('started_at', { ascending: false })
      .limit(1);
    if (roomCreatedAt) {
      q = q.gte('started_at', roomCreatedAt);
    }
    const { data: latestAttempts, error: latestErr } = await q;
    if (latestErr) return { error: latestErr, status: 503 };
    attemptId = Array.isArray(latestAttempts) && latestAttempts[0]?.id ? latestAttempts[0].id : null;
    attemptStatus = Array.isArray(latestAttempts) && latestAttempts[0]?.status ? latestAttempts[0].status : null;
  }

  if (!attemptId) {
    return { verified: false, attemptId: null, score: null, evLoss: null, answeredCount: 0 };
  }

  const { data: answers, error: ansErr } = await supabase
    .from('training_answers')
    .select('question_id, hand_ordinal, is_correct, ev_loss, ev_loss_measured, solver_verified')
    .eq('attempt_id', attemptId)
    .eq('user_id', participantId)
    .order('hand_ordinal', { ascending: true })
    .limit(50);

  if (ansErr) return { error: ansErr, status: 503 };

  const lockedSet = Array.isArray(lockedQuestionIds) && lockedQuestionIds.length > 0
    ? new Set(lockedQuestionIds.map(String))
    : null;
  const deduped = new Map();
  for (const row of answers || []) {
    const qid = String(row.question_id || '');
    if (lockedSet && qid && !lockedSet.has(qid)) continue;
    const key = qid || String(row.hand_ordinal ?? deduped.size);
    if (!deduped.has(key)) deduped.set(key, row);
  }
  const uniqueAnswers = [...deduped.values()].slice(0, maxScore);
  if (uniqueAnswers.length === 0) {
    return { verified: false, attemptId, score: null, evLoss: null, answeredCount: 0 };
  }
  if (uniqueAnswers.length < maxScore && attemptStatus !== 'completed') {
    if (isCaller) {
      return {
        error: new Error(`Complete all ${maxScore} hands before settling this ranked PvP match (${uniqueAnswers.length}/${maxScore} answered)`),
        status: 400,
        code: 'PVP_ATTEMPT_INCOMPLETE',
      };
    }
    return { verified: false, attemptId, score: null, evLoss: null, answeredCount: uniqueAnswers.length };
  }

  const score = uniqueAnswers.filter((r) => r.is_correct === true).length;
  const evLoss = +uniqueAnswers.reduce((sum, r) => {
    const val = r.solver_verified === true && r.ev_loss_measured === true && Number.isFinite(Number(r.ev_loss))
      ? Math.max(0, Number(r.ev_loss))
      : 0;
    return sum + val;
  }, 0).toFixed(4);

  return {
    verified: true,
    attemptId,
    score: Math.min(maxScore, score),
    evLoss: Math.min(500, Math.max(0, evLoss)),
    answeredCount: uniqueAnswers.length,
  };
}

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Vary', 'Authorization');

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

    const supabase = getSupabase();
    const { user, status: authStatus } = await getServerUserWithFallback(req, supabase).catch(() => ({ user: null, status: 503 }));

    if (req.method === 'GET') {
      const hasAuthHeader = typeof req.headers?.authorization === 'string' && /^Bearer\s+\S/i.test(req.headers.authorization);
      if (hasAuthHeader && authStatus === 503) {
        return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
      }

      const [openRes, lbRes, myRatingRes, myMatchesRes] = await withTrainingQueryTimeout(
        Promise.all([
          supabase
            .from('training_pvp_matches')
            .select('id, match_code, game_id, status, challenger_id, hand_count, shot_clock_sec, created_at')
            .eq('status', 'waiting')
            .order('created_at', { ascending: false })
            .limit(15),
          supabase
            .from('hub_listed_training_pvp_ratings')
            .select('user_id, elo_rating, matches_played, wins, losses, draws, total_ev_loss_bb, updated_at')
            .order('elo_rating', { ascending: false })
            .order('wins', { ascending: false })
            .limit(25),
          user?.id
            ? supabase
              .from('hub_listed_training_pvp_ratings')
              .select('user_id, elo_rating, matches_played, wins, losses, draws, total_ev_loss_bb')
              .eq('user_id', user.id)
              .limit(1)
            : Promise.resolve({ data: [], error: null }),
          user?.id
            ? supabase
              .from('training_pvp_matches')
              .select('id, match_code, game_id, status, challenger_id, opponent_id, hand_count, shot_clock_sec, duel_token, challenger_score, opponent_score, winner_id, created_at')
              .or(`challenger_id.eq.${user.id},opponent_id.eq.${user.id}`)
              .order('created_at', { ascending: false })
              .limit(12)
            : Promise.resolve({ data: [], error: null }),
        ]),
        6_500,
        'TRAINING_PVP_MATCH_TIMEOUT',
      );

      const readErr = openRes.error || lbRes.error || myRatingRes.error || myMatchesRes.error;
      if (readErr) {
        reportApiError(readErr, req);
        res.setHeader('Cache-Control', 'no-store');
        return res.status(503).json({ success: false, error: 'PvP match lobby is temporarily unavailable' });
      }

      const rawOpenRooms = openRes.data || [];
      const rawLeaderboard = lbRes.data || [];
      const rawMyMatches = myMatchesRes.data || [];

      const profileIdSet = new Set();
      for (const r of rawOpenRooms) {
        if (r?.challenger_id && UUID_RE.test(String(r.challenger_id))) profileIdSet.add(String(r.challenger_id));
      }
      for (const r of rawLeaderboard) {
        if (r?.user_id && UUID_RE.test(String(r.user_id))) profileIdSet.add(String(r.user_id));
      }
      for (const r of rawMyMatches) {
        if (r?.challenger_id && UUID_RE.test(String(r.challenger_id))) profileIdSet.add(String(r.challenger_id));
        if (r?.opponent_id && UUID_RE.test(String(r.opponent_id))) profileIdSet.add(String(r.opponent_id));
      }

      const profileMap = new Map();
      const profileIds = [...profileIdSet].slice(0, 100);
      if (profileIds.length > 0) {
        const { data: profileRows, error: profileErr } = await supabase
          .from('hub_listed_profiles')
          .select('id, username, avatar_url')
          // in-list: bounded to <= 100 distinct players from paginated match rows
          .in('id', profileIds.slice(0, 100))
          .limit(100);
        if (profileErr) {
          reportApiError(profileErr, req);
          res.setHeader('Cache-Control', 'no-store');
          return res.status(503).json({ success: false, error: 'PvP player profiles are temporarily unavailable' });
        }
        for (const p of profileRows || []) {
          if (p?.id) profileMap.set(String(p.id), p);
        }
      }

      const openRooms = rawOpenRooms.filter(r => profileMap.has(r.challenger_id)).map((r) => {
        const prof = profileMap.get(String(r.challenger_id || '')) || null;
        return {
          ...r,
          challenger_username: prof?.username || null,
          challenger_avatar_url: prof?.avatar_url || null,
        };
      });

      const leaderboard = rawLeaderboard.filter(r => profileMap.has(r.user_id)).map((r) => {
        const prof = profileMap.get(String(r.user_id || '')) || null;
        return {
          ...r,
          username: prof?.username || null,
          avatar_url: prof?.avatar_url || null,
        };
      });

      const myMatches = rawMyMatches.filter(r => profileMap.has(r.challenger_id) && (!r.opponent_id || profileMap.has(r.opponent_id))).map((r) => {
        const cProf = profileMap.get(String(r.challenger_id || '')) || null;
        const oProf = profileMap.get(String(r.opponent_id || '')) || null;
        return {
          ...r,
          challenger_username: cProf?.username || null,
          challenger_avatar_url: cProf?.avatar_url || null,
          opponent_username: oProf?.username || null,
          opponent_avatar_url: oProf?.avatar_url || null,
        };
      });

      if (!user?.id) {
        res.setHeader('Cache-Control', 'public, no-store');
        if (typeof res.removeHeader === 'function') res.removeHeader('Vary');
      }

      // A signed-out answer is public, and it carried every
      // listed player's account id (open-room hosts and the top 25 ratings)
      // next to their username (2026-12-10, WH-D6). The lobby page uses those
      // ids only to tell a signed-in viewer which room is their own, so a
      // signed-out caller gets the same rows without them.
      const signedIn = Boolean(user?.id);
      const publicOpenRooms = signedIn
        ? openRooms
        : openRooms.map(({ challenger_id: _challengerId, ...room }) => room);
      const publicLeaderboard = signedIn
        ? leaderboard
        : leaderboard.map(({ user_id: _userId, ...row }) => row);
      return res.status(200).json({
        success: true,
        authenticated: signedIn,
        openRooms: publicOpenRooms,
        leaderboard: publicLeaderboard,
        viewerRating: Array.isArray(myRatingRes.data) && myRatingRes.data[0]
          ? myRatingRes.data[0]
          : (user?.id ? { user_id: user.id, elo_rating: 1200, matches_played: 0, wins: 0, losses: 0, draws: 0 } : null),
        myMatches,
      });
    }

    if (authStatus === 503) {
      return res.status(503).json({ success: false, error: 'Authentication service is temporarily unavailable' });
    }
    if (!user?.id) {
      return res.status(401).json({ success: false, error: 'Authentication required' });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = sanitizeParam(body.action, 24).toLowerCase();

    if (action === 'create') {
      const gameId = sanitizeParam(body.gameId, 32) || 'mtt-015';
      if (!VALID_PVP_GAMES.has(gameId)) {
        return res.status(400).json({ success: false, error: 'Unsupported PvP game format' });
      }
      const handCount = Math.max(5, Math.min(20, Number.parseInt(String(body.handCount || '10'), 10) || 10));
      const shotClockSec = Math.max(5, Math.min(60, Number.parseInt(String(body.shotClockSec || '15'), 10) || 15));
      const matchCode = `BLITZ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

      // Look up challenger's display name for the signed duel cohort token
      const { data: challengerProfile } = await supabase
        .from('profiles')
        .select('username')
        .eq('id', user.id)
        .maybeSingle();
      const challengerName = challengerProfile?.username
        || user.user_metadata?.display_name
        || user.user_metadata?.username
        || 'Challenger';

      // Always generate a server-signed deterministic duel_token so both players receive identical hands
      const duelToken = await generateDeterministicDuelToken(supabase, {
        matchCode,
        gameId,
        handCount,
        challengerId: user.id,
        challengerName,
      });

      const { data, error } = await supabase
        .from('training_pvp_matches')
        .insert({
          match_code: matchCode,
          game_id: gameId,
          status: 'waiting',
          challenger_id: user.id,
          hand_count: handCount,
          shot_clock_sec: shotClockSec,
          duel_token: duelToken,
        })
        .select('id, match_code, game_id, status, challenger_id, hand_count, shot_clock_sec, duel_token, created_at')
        .limit(1);

      if (error) {
        reportApiError(error, req);
        return res.status(503).json({ success: false, error: 'Unable to create PvP match room' });
      }
      return res.status(201).json({
        success: true,
        match: Array.isArray(data) ? data[0] : data,
      });
    }

    if (action === 'join') {
      const matchCode = sanitizeParam(body.matchCode, 32).toUpperCase();
      if (!matchCode) {
        return res.status(400).json({ success: false, error: 'matchCode is required' });
      }
      const { data: existing, error: fetchErr } = await supabase
        .from('training_pvp_matches')
        .select('id, match_code, game_id, status, challenger_id, opponent_id, duel_token, hand_count, shot_clock_sec')
        .eq('match_code', matchCode)
        .limit(1);

      if (fetchErr || !existing?.[0]) {
        return res.status(404).json({ success: false, error: 'PvP match room not found' });
      }
      const room = existing[0];
      if (room.status !== 'waiting') {
        return res.status(409).json({ success: false, error: `Match is already ${room.status}` });
      }
      if (room.challenger_id === user.id) {
        return res.status(400).json({ success: false, error: 'Cannot join your own waiting room' });
      }

      const { data: updated, error: updErr } = await supabase
        .from('training_pvp_matches')
        .update({
          opponent_id: user.id,
          status: 'active',
          updated_at: new Date().toISOString(),
        })
        .eq('id', room.id)
        .eq('status', 'waiting')
        .select('id, match_code, game_id, status, challenger_id, opponent_id, duel_token, hand_count, shot_clock_sec')
        .limit(1);

      if (updErr || !updated?.[0]) {
        return res.status(409).json({ success: false, error: 'Match room was already claimed' });
      }
      return res.status(200).json({ success: true, match: updated[0] });
    }

    if (action === 'cancel') {
      const matchCode = sanitizeParam(body.matchCode, 32).toUpperCase();
      if (!matchCode) {
        return res.status(400).json({ success: false, error: 'matchCode is required' });
      }
      const { data: cancelled, error: cancelErr } = await supabase
        .from('training_pvp_matches')
        .update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('match_code', matchCode)
        .eq('challenger_id', user.id)
        .eq('status', 'waiting')
        .select('id, match_code, status')
        .limit(1);
      if (cancelErr) {
        reportApiError(cancelErr, req);
        return res.status(503).json({ success: false, error: 'Unable to cancel PvP match room' });
      }
      if (!cancelled?.[0]) {
        return res.status(409).json({ success: false, error: 'Only your own waiting match room can be cancelled' });
      }
      return res.status(200).json({ success: true, match: cancelled[0] });
    }

    if (action === 'complete') {
      const matchCode = sanitizeParam(body.matchCode, 32).toUpperCase();
      if (!matchCode) {
        return res.status(400).json({ success: false, error: 'matchCode is required' });
      }

      const suppliedAttemptId = typeof body.attemptId === 'string' && body.attemptId.trim()
        ? body.attemptId.trim()
        : null;
      if (suppliedAttemptId && !UUID_RE.test(suppliedAttemptId)) {
        return res.status(400).json({ success: false, error: 'Invalid attemptId format' });
      }

      const { data: rows, error: roomErr } = await supabase
        .from('training_pvp_matches')
        .select('id, status, game_id, challenger_id, opponent_id, hand_count, duel_token, challenger_score, opponent_score, challenger_ev_loss, opponent_ev_loss, created_at')
        .eq('match_code', matchCode)
        .limit(1);
      if (roomErr) {
        reportApiError(roomErr, req);
        return res.status(503).json({ success: false, error: 'Unable to read PvP match state' });
      }
      const room = rows?.[0];
      if (!room || !room.opponent_id) {
        return res.status(404).json({ success: false, error: 'Active two-player match not found' });
      }
      const isChallenger = room.challenger_id === user.id;
      const isOpponent = room.opponent_id === user.id;
      if (!isChallenger && !isOpponent) {
        return res.status(403).json({ success: false, error: 'Only match participants may settle this match' });
      }
      if (room.status === 'completed') {
        return res.status(200).json({ success: true, alreadyCompleted: true });
      }
      if (room.status !== 'active') {
        return res.status(409).json({ success: false, error: `Match cannot be settled while status is ${room.status}` });
      }

      const maxScore = Math.max(1, Number(room.hand_count) || 20);
      const parsedDuel = room.duel_token ? verifyTrainingDuelToken(room.duel_token) : null;
      const lockedQuestionIds = Array.isArray(parsedDuel?.questionIds) ? parsedDuel.questionIds : null;

      // Strictly bind attemptId verification to the authenticated caller's own slot;
      // never allow a caller to fabricate or override the opposing player's score.
      const callerPreferredAttemptId = suppliedAttemptId || null;
      const otherPreferredAttemptId = null;

      const [callerRes, otherRes] = await Promise.all([
        resolveVerifiedParticipantAttempt(supabase, {
          participantId: user.id,
          gameId: room.game_id,
          preferredAttemptId: callerPreferredAttemptId,
          roomCreatedAt: room.created_at,
          maxScore,
          lockedQuestionIds,
          isCaller: true,
        }),
        resolveVerifiedParticipantAttempt(supabase, {
          participantId: isChallenger ? room.opponent_id : room.challenger_id,
          gameId: room.game_id,
          preferredAttemptId: otherPreferredAttemptId,
          roomCreatedAt: room.created_at,
          maxScore,
          lockedQuestionIds,
          isCaller: false,
        }),
      ]);

      if (callerRes.error) {
        if (callerRes.status && callerRes.status < 500) {
          return res.status(callerRes.status).json({
            success: false,
            code: callerRes.code || 'PVP_ATTEMPT_INVALID',
            error: callerRes.error.message,
          });
        }
        reportApiError(callerRes.error, req);
        return res.status(503).json({ success: false, error: 'Unable to verify PvP participant attempt' });
      }
      if (otherRes.error && (!otherRes.status || otherRes.status >= 500)) {
        reportApiError(otherRes.error, req);
        return res.status(503).json({ success: false, error: 'Unable to verify opponent attempt' });
      }

      if (!callerRes.verified) {
        return res.status(409).json({
          success: false,
          code: 'PVP_VERIFIED_ATTEMPT_REQUIRED',
          error: 'A server-verified training attempt with recorded answers is required to submit PvP scores.',
        });
      }

      const nowIso = new Date().toISOString();

      // If the other player has not yet recorded server-verified answers, persist the
      // caller's own verified attempt/score on the active room and wait for opponent.
      if (!otherRes.verified) {
        const callerPatch = isChallenger
          ? {
            challenger_score: callerRes.score,
            challenger_ev_loss: callerRes.evLoss,
            updated_at: nowIso,
          }
          : {
            opponent_score: callerRes.score,
            opponent_ev_loss: callerRes.evLoss,
            updated_at: nowIso,
          };

        const { error: partialErr } = await supabase
          .from('training_pvp_matches')
          .update(callerPatch)
          .eq('id', room.id)
          .eq('status', 'active');

        if (partialErr) {
          reportApiError(partialErr, req);
          return res.status(503).json({ success: false, error: 'Unable to record verified PvP participant result' });
        }

        return res.status(200).json({
          success: true,
          status: 'active',
          awaitingOpponent: true,
          attemptId: callerRes.attemptId,
          verifiedScore: callerRes.score,
          verifiedEvLoss: callerRes.evLoss,
        });
      }

      const challengerVerified = isChallenger ? callerRes : otherRes;
      const opponentVerified = isChallenger ? otherRes : callerRes;
      const challengerScore = challengerVerified.score;
      const opponentScore = opponentVerified.score;
      const challengerEvLoss = challengerVerified.evLoss;
      const opponentEvLoss = opponentVerified.evLoss;

      const scoreA = challengerScore > opponentScore
        ? 1
        : challengerScore < opponentScore
          ? 0
          : challengerEvLoss < opponentEvLoss
            ? 1
            : opponentEvLoss < challengerEvLoss
              ? 0
              : 0.5;
      const winnerId = scoreA === 1 ? room.challenger_id : scoreA === 0 ? room.opponent_id : null;

      // Atomic transition guard: only one concurrent settlement can claim active -> completed.
      const { data: settledRows, error: settleErr } = await supabase
        .from('training_pvp_matches')
        .update({
          status: 'completed',
          challenger_score: challengerScore,
          opponent_score: opponentScore,
          challenger_ev_loss: challengerEvLoss,
          opponent_ev_loss: opponentEvLoss,
          winner_id: winnerId,
          updated_at: nowIso,
        })
        .eq('id', room.id)
        .eq('status', 'active')
        .select('id')
        .limit(1);

      if (settleErr) {
        reportApiError(settleErr, req);
        return res.status(503).json({ success: false, error: 'Unable to settle PvP match' });
      }
      if (!settledRows?.[0]) {
        return res.status(200).json({ success: true, alreadyCompleted: true });
      }

      const { data: ratingRows, error: ratingReadErr } = await supabase
        .from('training_pvp_ratings')
        .select('user_id, elo_rating, matches_played, wins, losses, draws, total_ev_loss_bb')
        .in('user_id', [room.challenger_id, room.opponent_id]);

      if (ratingReadErr) {
        reportApiError(ratingReadErr, req);
        return res.status(503).json({ success: false, error: 'Match settled, but rating read failed' });
      }

      const rMap = new Map((ratingRows || []).map((r) => [r.user_id, r]));
      const curA = rMap.get(room.challenger_id) || { elo_rating: 1200, matches_played: 0, wins: 0, losses: 0, draws: 0, total_ev_loss_bb: 0 };
      const curB = rMap.get(room.opponent_id) || { elo_rating: 1200, matches_played: 0, wins: 0, losses: 0, draws: 0, total_ev_loss_bb: 0 };
      const elo = computeEloUpdate(curA.elo_rating, curB.elo_rating, scoreA);

      const { error: ratingWriteErr } = await supabase.from('training_pvp_ratings').upsert([
        {
          user_id: room.challenger_id,
          elo_rating: elo.nextA,
          matches_played: curA.matches_played + 1,
          wins: curA.wins + (scoreA === 1 ? 1 : 0),
          losses: curA.losses + (scoreA === 0 ? 1 : 0),
          draws: curA.draws + (scoreA === 0.5 ? 1 : 0),
          total_ev_loss_bb: +(Number(curA.total_ev_loss_bb || 0) + challengerEvLoss).toFixed(4),
          updated_at: nowIso,
        },
        {
          user_id: room.opponent_id,
          elo_rating: elo.nextB,
          matches_played: curB.matches_played + 1,
          wins: curB.wins + (scoreA === 0 ? 1 : 0),
          losses: curB.losses + (scoreA === 1 ? 1 : 0),
          draws: curB.draws + (scoreA === 0.5 ? 1 : 0),
          total_ev_loss_bb: +(Number(curB.total_ev_loss_bb || 0) + opponentEvLoss).toFixed(4),
          updated_at: nowIso,
        },
      ], { onConflict: 'user_id' });

      if (ratingWriteErr) {
        reportApiError(ratingWriteErr, req);
        return res.status(503).json({ success: false, error: 'Match settled, but Elo update failed' });
      }

      return res.status(200).json({
        success: true,
        status: 'completed',
        winnerId,
        challengerScore,
        opponentScore,
        challengerEvLoss,
        opponentEvLoss,
        elo,
      });
    }

    return res.status(400).json({ success: false, error: 'Unsupported action (create | join | cancel | complete)' });
  } catch (err) {
    if (err?.code === 'TRAINING_PVP_MATCH_TIMEOUT') {
      return res.status(503).json({
        success: false,
        code: 'TRAINING_PVP_MATCH_TIMEOUT',
        error: 'PvP match lobby lookup timed out. Please retry shortly.',
      });
    }
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
