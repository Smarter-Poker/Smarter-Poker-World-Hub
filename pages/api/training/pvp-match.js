/**
 * GET / POST /api/training/pvp-match
 * -----------------------------------------------------------------------------
 * Real-Time PvP GTO Blitz Matchmaking, Match Rooms, and Ranked ELO API backed
 * by `public.training_pvp_matches` and `public.training_pvp_ratings`.
 *   - GET: returns open waiting rooms, viewer's recent matches, viewer's ELO,
 *     and Top-25 Ranked GTO Blitz Leaderboard.
 *   - POST action='create': creates a waiting match room for a valid gameId.
 *   - POST action='join': joins an open waiting room -> sets status='active'.
 *   - POST action='complete': settles verified match scores & updates Elo (K=32).
 */

import crypto from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { sanitizeParam, withTiming } from '../../../src/utils/trainingApiUtils';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { computeEloUpdate } from '../../../src/lib/training/wave8Logic.mjs';

const VALID_PVP_GAMES = new Set(['mtt-015', 'cash-002', 'mtt-004', 'spins-001', 'cash-007', 'cash-008', 'mtt-010']);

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

export default async function handler(req, res) {
  try {
    withTiming(res);
    res.setHeader('Cache-Control', 'private, no-store');

    if (req.method !== 'GET' && req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!applyRateLimit(req, res, req.method === 'POST' ? LIMITS.write : LIMITS.read)) return;

    const supabase = getSupabase();
    const authResult = await getServerUserWithFallback(req, supabase).catch(() => ({ user: null, status: 401 }));
    const user = authResult?.user || null;

    if (req.method === 'GET') {
      const [openRes, lbRes, myRatingRes, myMatchesRes] = await Promise.all([
        supabase
          .from('training_pvp_matches')
          .select('id, match_code, game_id, status, challenger_id, hand_count, shot_clock_sec, created_at')
          .eq('status', 'waiting')
          .order('created_at', { ascending: false })
          .limit(15),
        supabase
          .from('training_pvp_ratings')
          .select('user_id, elo_rating, matches_played, wins, losses, draws, total_ev_loss_bb, updated_at')
          .order('elo_rating', { ascending: false })
          .order('wins', { ascending: false })
          .limit(25),
        user?.id
          ? supabase
            .from('training_pvp_ratings')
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
      ]);

      return res.status(200).json({
        success: true,
        authenticated: Boolean(user?.id),
        openRooms: openRes.data || [],
        leaderboard: lbRes.data || [],
        viewerRating: Array.isArray(myRatingRes.data) && myRatingRes.data[0]
          ? myRatingRes.data[0]
          : (user?.id ? { user_id: user.id, elo_rating: 1200, matches_played: 0, wins: 0, losses: 0, draws: 0 } : null),
        myMatches: myMatchesRes.data || [],
      });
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
      const duelToken = sanitizeParam(body.duelToken, 4096) || null;
      const matchCode = `BLITZ-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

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
      const challengerScore = Number.parseInt(String(body.challengerScore ?? ''), 10);
      const opponentScore = Number.parseInt(String(body.opponentScore ?? ''), 10);
      const challengerEvLoss = Number(body.challengerEvLoss ?? 0);
      const opponentEvLoss = Number(body.opponentEvLoss ?? 0);
      if (
        !Number.isInteger(challengerScore) || challengerScore < 0 || challengerScore > 100
        || !Number.isInteger(opponentScore) || opponentScore < 0 || opponentScore > 100
        || !Number.isFinite(challengerEvLoss) || challengerEvLoss < 0 || challengerEvLoss > 500
        || !Number.isFinite(opponentEvLoss) || opponentEvLoss < 0 || opponentEvLoss > 500
      ) {
        return res.status(400).json({ success: false, error: 'Valid integer scores (0-100) and non-negative EV loss are required' });
      }

      const { data: rows, error: roomErr } = await supabase
        .from('training_pvp_matches')
        .select('id, status, challenger_id, opponent_id, hand_count')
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
      if (room.challenger_id !== user.id && room.opponent_id !== user.id) {
        return res.status(403).json({ success: false, error: 'Only match participants may settle this match' });
      }
      if (room.status === 'completed') {
        return res.status(200).json({ success: true, alreadyCompleted: true });
      }
      if (room.status !== 'active') {
        return res.status(409).json({ success: false, error: `Match cannot be settled while status is ${room.status}` });
      }
      const maxScore = Math.max(1, Number(room.hand_count) || 20);
      if (challengerScore > maxScore || opponentScore > maxScore) {
        return res.status(400).json({ success: false, error: `Scores cannot exceed match hand_count (${maxScore})` });
      }

      const scoreA = challengerScore > opponentScore ? 1 : challengerScore < opponentScore ? 0 : 0.5;
      const winnerId = scoreA === 1 ? room.challenger_id : scoreA === 0 ? room.opponent_id : null;
      const nowIso = new Date().toISOString();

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
        winnerId,
        elo,
      });
    }

    return res.status(400).json({ success: false, error: 'Unsupported action (create | join | cancel | complete)' });
  } catch (err) {
    reportApiError(err, req);
    return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
