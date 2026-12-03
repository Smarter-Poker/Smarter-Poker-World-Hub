/**
 * Club Live Games API
 *
 * GET    /api/social/pages/games?page_id=xxx           - List games for a page
 * GET    /api/social/pages/games?game_id=xxx            - Get single game with seats
 * POST   /api/social/pages/games                        - Create a live game (owner only)
 * PUT    /api/social/pages/games                        - Update game status/details
 * DELETE /api/social/pages/games?id=xxx&owner_id=xxx    - Delete a game
 *
 * POST   /api/social/pages/games (action=take_seat)     - Reserve a seat
 * POST   /api/social/pages/games (action=join_waitlist) - Join waitlist
 * POST   /api/social/pages/games (action=leave)         - Leave seat/waitlist
 */
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { requireAuth } from '../../../../src/lib/auth-middleware';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { fetchLiveClubFloorDetail, redactName } from '../../../../src/lib/social/clubLiveSnapshot.mjs';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// PII redaction is implemented centrally in src/lib/social/clubLiveSnapshot.mjs
// via redactName() so every public live floor surface uses identical "First L." redaction.

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (!supabaseUrl || !supabaseServiceKey) {
          return res.status(500).json({ success: false, error: 'Server configuration error' });
      }

      // ===== GET =====
      if (req.method === 'GET') {
          // Live floor, seats, and waitlists change in real time — never serve stale cached floor state.
          res.setHeader('Cache-Control', 'private, no-store, max-age=0');
          const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
          const page_id = safeQ(req.query.page_id);
          const game_id = safeQ(req.query.game_id);

          if (game_id) {
              // Single game with all seats
              const { data: game, error: gErr } = await getSupabase()
                  .from('club_live_games').select('*').eq('id', game_id).maybeSingle();
              if (gErr || !game) return res.status(404).json({ success: false, error: 'Game not found' });

              const { data: seats } = await getSupabase()
                  .from('club_game_seats').select('*').eq('game_id', game_id)
                  .order('seat_number', { ascending: true, nullsFirst: false });

              return res.status(200).json({ success: true, data: { ...game, seats: seats || [] } });
          }

          if (page_id) {
              const { data: pageData } = await getSupabase()
                  .from('social_pages')
                  .select('id, linked_venue_id, linked_entity_type, linked_entity_id, metadata')
                  .eq('id', page_id)
                  .maybeSingle();

              const floor = await fetchLiveClubFloorDetail(
                  getSupabase(),
                  pageData || { id: page_id }
              );

              return res.status(200).json({
                  success: true,
                  data: floor.games,
                  waitlists: floor.waitlists,
                  summary: floor.summary,
                  high_hands: floor.high_hands,
                  active_tournaments: floor.active_tournaments,
                  room_open: floor.room_open,
                  source: floor.source,
                  venue_id: floor.venue_id,
                  venue_type: floor.venue_type,
                  checkins_24h: floor.checkins_24h,
              });
          }

          return res.status(400).json({ success: false, error: 'page_id or game_id required' });
      }

      // ===== POST =====
      if (req.method === 'POST') {
          // Require JWT auth for all game write operations
          const authUser = await requireAuth(req, res);
          if (!authUser) return;
          const verified_user_id = authUser.id;

          const { action } = req.body;

          // === SEAT ACTIONS ===
          // Helper: check follow status before allowing seat/waitlist actions
          const checkFollowStatus = async (game_id, player_id) => {
              if (!player_id) return { allowed: false, reason: 'You must be logged in to join a game' };
              // Get the page_id for this game
              const { data: game } = await getSupabase()
                  .from('club_live_games').select('page_id').eq('id', game_id).maybeSingle();
              if (!game) return { allowed: false, reason: 'Game not found' };
              // Check if player follows the page
              const { data: follow } = await getSupabase()
                  .from('social_page_followers')
                  .select('status')
                  .eq('page_id', game.page_id).eq('user_id', player_id)
                  .maybeSingle();
              if (!follow) return { allowed: false, reason: 'You must follow this page to join a game', code: 'NOT_FOLLOWING' };
              if (follow.status === 'pending') return { allowed: false, reason: 'Your follow request is pending approval', code: 'PENDING_APPROVAL' };
              return { allowed: true };
          };

          if (action === 'take_seat') {
              const { game_id, seat_number: rawSeatNumber, player_name } = req.body;
              const player_id = verified_user_id;
              if (!game_id || !player_name) {
                  return res.status(400).json({ success: false, error: 'game_id and player_name required' });
              }

              // Follow-gate: must be an approved follower
              const followCheck = await checkFollowStatus(game_id, player_id);
              if (!followCheck.allowed) {
                  return res.status(403).json({ success: false, error: followCheck.reason, code: followCheck.code });
              }

              // Check player isn't already in this game (by player_id, not name)
              const { data: playerSeat } = await getSupabase()
                  .from('club_game_seats').select('id')
                  .eq('game_id', game_id).eq('player_id', player_id)
                  .neq('status', 'waitlist').maybeSingle();

              if (playerSeat) {
                  return res.status(409).json({ success: false, error: 'You already have a seat in this game', code: 'ALREADY_SEATED' });
              }

              // Resolve target seat_number: honor explicit seat_number, or auto-pick the first open seat
              let targetSeatNumber = rawSeatNumber != null && rawSeatNumber !== '' ? parseInt(rawSeatNumber, 10) : null;
              if (targetSeatNumber !== null && (!Number.isFinite(targetSeatNumber) || targetSeatNumber < 1)) {
                  return res.status(400).json({ success: false, error: 'Invalid seat_number' });
              }

              if (targetSeatNumber === null) {
                  const [{ data: gameMeta }, { data: occupiedRows }] = await Promise.all([
                      getSupabase().from('club_live_games').select('max_seats').eq('id', game_id).maybeSingle(),
                      getSupabase().from('club_game_seats').select('seat_number').eq('game_id', game_id).neq('status', 'waitlist'),
                  ]);
                  const maxSeats = Math.max(1, Number(gameMeta?.max_seats) || 9);
                  const takenSet = new Set((occupiedRows || []).map((r) => Number(r.seat_number)).filter((n) => Number.isFinite(n)));
                  for (let seatIdx = 1; seatIdx <= maxSeats; seatIdx += 1) {
                      if (!takenSet.has(seatIdx)) {
                          targetSeatNumber = seatIdx;
                          break;
                      }
                  }
                  if (targetSeatNumber === null) {
                      return res.status(409).json({ success: false, error: 'All seats are full - join the waitlist instead', code: 'TABLE_FULL' });
                  }
              } else {
                  // Check explicit seat is available
                  const { data: existing } = await getSupabase()
                      .from('club_game_seats').select('id')
                      .eq('game_id', game_id).eq('seat_number', targetSeatNumber).maybeSingle();

                  if (existing) {
                      return res.status(409).json({ success: false, error: 'Seat already taken', code: 'SEAT_TAKEN' });
                  }
              }

              const { data, error } = await getSupabase()
                  .from('club_game_seats').insert({
                      game_id, seat_number: targetSeatNumber, player_id: player_id || null,
                      player_name, status: 'reserved'
                  }).select().maybeSingle();

              if (error) {
                  if (error.code === '23505') return res.status(409).json({ success: false, error: 'Seat already taken', code: 'SEAT_TAKEN' });
                  return res.status(500).json({ success: false, error: 'Internal server error' });
              }
              return res.status(201).json({ success: true, data, seat_number: targetSeatNumber });
          }

          if (action === 'join_waitlist') {
              const { game_id, player_name } = req.body;
              const player_id = verified_user_id;
              if (!game_id || !player_name) {
                  return res.status(400).json({ success: false, error: 'game_id and player_name required' });
              }

              // Follow-gate: must be an approved follower
              const followCheck = await checkFollowStatus(game_id, player_id);
              if (!followCheck.allowed) {
                  return res.status(403).json({ success: false, error: followCheck.reason, code: followCheck.code });
              }

              // Get current max waitlist position
              const { data: maxPos } = await getSupabase()
                  .from('club_game_seats').select('waitlist_position')
                  .eq('game_id', game_id).eq('status', 'waitlist')
                  .order('waitlist_position', { ascending: false }).limit(1).maybeSingle();

              const nextPos = (maxPos?.waitlist_position || 0) + 1;

              const { data, error } = await getSupabase()
                  .from('club_game_seats').insert({
                      game_id, seat_number: null, player_id: player_id || null,
                      player_name, status: 'waitlist', waitlist_position: nextPos
                  }).select().maybeSingle();

              if (error) return res.status(500).json({ success: false, error: 'Internal server error' });
              return res.status(201).json({ success: true, data, position: nextPos });
          }

          if (action === 'leave') {
              const { game_id, player_name, seat_id } = req.body;
              if (!game_id) return res.status(400).json({ success: false, error: 'game_id required' });

              // Verify the authenticated user owns the seat, or is the page/game owner
              let canRemove = false;
              if (seat_id) {
                  const { data: seatCheck } = await getSupabase()
                      .from('club_game_seats').select('player_id').eq('id', seat_id).maybeSingle();
                  canRemove = seatCheck?.player_id === verified_user_id;
              } else if (player_name) {
                  const { data: seatCheck } = await getSupabase()
                      .from('club_game_seats').select('player_id').eq('game_id', game_id).eq('player_name', player_name).limit(1).maybeSingle();
                  canRemove = seatCheck?.player_id === verified_user_id;
              }

              // Also allow page owner or game creator to remove anyone
              if (!canRemove) {
                  const { data: gameInfo } = await getSupabase()
                      .from('club_live_games').select('created_by, page_id').eq('id', game_id).maybeSingle();
                  if (gameInfo) {
                      if (gameInfo.created_by === verified_user_id) canRemove = true;
                      else {
                          const { data: pageInfo } = await getSupabase()
                              .from('social_pages').select('owner_id').eq('id', gameInfo.page_id).maybeSingle();
                          if (pageInfo?.owner_id === verified_user_id) canRemove = true;
                      }
                  }
              }

              if (!canRemove) {
                  return res.status(403).json({ success: false, error: 'You can only remove yourself or players from your own game' });
              }

              let query = getSupabase().from('club_game_seats').delete().eq('game_id', game_id);
              if (seat_id) query = query.eq('id', seat_id);
              else if (player_name) query = query.eq('player_name', player_name);
              else return res.status(400).json({ success: false, error: 'player_name or seat_id required' });

              const { error } = await query;
              if (error) return res.status(500).json({ success: false, error: 'Internal server error' });
              return res.status(200).json({ success: true });
          }

          // === CREATE GAME ===
          const { page_id, game_name, game_type, stakes, max_seats, table_number, notes } = req.body;
          if (!page_id || !game_name) {
              return res.status(400).json({ success: false, error: 'page_id and game_name required' });
          }

          // Verify user is page owner or admin before allowing game creation
          const { data: pageOwnerCheck } = await getSupabase()
              .from('social_pages').select('owner_id').eq('id', page_id).maybeSingle();
          if (!pageOwnerCheck) return res.status(404).json({ success: false, error: 'Page not found' });
          if (pageOwnerCheck.owner_id !== verified_user_id) {
              // Check if admin/moderator
              const { data: memberCheck } = await getSupabase()
                  .from('social_page_followers').select('role')
                  .eq('page_id', page_id).eq('user_id', verified_user_id).maybeSingle();
              if (!memberCheck || !['admin', 'moderator', 'owner'].includes(memberCheck.role)) {
                  return res.status(403).json({ success: false, error: 'Only page owners and admins can create games' });
              }
          }

          const { data, error } = await getSupabase()
              .from('club_live_games').insert({
                  page_id, game_name, game_type: game_type || 'NLH',
                  stakes: stakes || '1/2', max_seats: max_seats || 9,
                  table_number: table_number || null, notes: notes || null,
                  created_by: verified_user_id, status: 'open'
              }).select().maybeSingle();

          if (error) return res.status(500).json({ success: false, error: 'Internal server error' });
          return res.status(201).json({ success: true, data });
      }

      // ===== PUT =====
      if (req.method === 'PUT') {
          const authUser = await requireAuth(req, res);
          if (!authUser) return;

          const { id, status, game_name, stakes, max_seats, notes, table_number } = req.body;
          if (!id) return res.status(400).json({ success: false, error: 'id required' });

          // Verify game ownership: must be creator or page owner
          const { data: gameCheck } = await getSupabase()
              .from('club_live_games').select('created_by, page_id').eq('id', id).maybeSingle();
          if (!gameCheck) return res.status(404).json({ success: false, error: 'Game not found' });
          if (gameCheck.created_by !== authUser.id) {
              const { data: pageCheck } = await getSupabase()
                  .from('social_pages').select('owner_id').eq('id', gameCheck.page_id).maybeSingle();
              if (!pageCheck || pageCheck.owner_id !== authUser.id) {
                  return res.status(403).json({ success: false, error: 'Not authorized to update this game' });
              }
          }

          const updates = {};
          if (status) {
              updates.status = status;
              if (status === 'running') updates.started_at = new Date().toISOString();
              if (status === 'closed') updates.closed_at = new Date().toISOString();
          }
          if (game_name) updates.game_name = game_name;
          if (stakes) updates.stakes = stakes;
          if (max_seats) updates.max_seats = max_seats;
          if (notes !== undefined) updates.notes = notes;
          if (table_number !== undefined) updates.table_number = table_number;

          const { data, error } = await getSupabase()
              .from('club_live_games').update(updates).eq('id', id).select().maybeSingle();

          if (error || !data) return res.status(404).json({ success: false, error: 'Game not found' });
          return res.status(200).json({ success: true, data });
      }

      // ===== DELETE =====
      if (req.method === 'DELETE') {
          const authUser = await requireAuth(req, res);
          if (!authUser) return;

          const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
          const id = safeQ(req.query.id);
          if (!id) return res.status(400).json({ success: false, error: 'id required' });

          // Verify game ownership: must be creator or page owner
          const { data: gameCheck } = await getSupabase()
              .from('club_live_games').select('created_by, page_id').eq('id', id).maybeSingle();
          if (!gameCheck) return res.status(404).json({ success: false, error: 'Game not found' });
          if (gameCheck.created_by !== authUser.id) {
              const { data: pageCheck } = await getSupabase()
                  .from('social_pages').select('owner_id').eq('id', gameCheck.page_id).maybeSingle();
              if (!pageCheck || pageCheck.owner_id !== authUser.id) {
                  return res.status(403).json({ success: false, error: 'Not authorized to delete this game' });
              }
          }

          const { error } = await getSupabase().from('club_live_games').delete().eq('id', id);
          if (error) return res.status(500).json({ success: false, error: 'Internal server error' });
          return res.status(200).json({ success: true });
      }

      return res.status(405).json({ success: false, error: 'Method not allowed' });

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
