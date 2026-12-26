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
import { exactEmailPattern } from '../../../../src/lib/security/exactEmailPattern.mjs';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { requireAuth } from '../../../../src/lib/auth-middleware';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import {
    fetchLiveClubFloorDetail,
    isExpiredWebWaitlistEntry,
    MAX_ACTIVE_WEB_WAITLISTS,
    redactName,
    resolveCanonicalClubSlug,
    resolveSocialPageBySlugOrId,
} from '../../../../src/lib/social/clubLiveSnapshot.mjs';
import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { homeGamePageReadAccess, privateHomeGameFloorPayload } from '../../../../src/lib/home-games/pageReadAccess.mjs';

const PAGE_COLUMNS = 'id, name, slug, page_type, avatar_url, cover_url, location_city, location_state, owner_id, is_public, linked_venue_id, linked_entity_type, linked_entity_id, metadata';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('social/pages/games');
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
          const slug = safeQ(req.query.slug);
          const game_id = safeQ(req.query.game_id);

          // A private Home Game's floor is for the host and the players the
          // host approved (audit F9, 2026-12-11). Identity comes from the
          // verified session only; everyone else gets an empty floor.
          const callerId = async () => {
              if (!req.headers?.authorization) return null;
              const { user } = await getServerUserWithFallback(req, getSupabase());
              return user?.id || null;
          };

          if (game_id) {
              // Single game with all seats
              const { data: game, error: gErr } = await getSupabase()
                  .from('club_live_games').select('*').eq('id', game_id).maybeSingle();
              if (gErr || !game) return res.status(404).json({ success: false, error: 'Game not found' });

              if (game.page_id) {
                  const { data: gamePage } = await getSupabase()
                      .from('social_pages').select(PAGE_COLUMNS).eq('id', game.page_id).maybeSingle();
                  if (gamePage && (await homeGamePageReadAccess(getSupabase(), gamePage, callerId)).restricted) {
                      return res.status(404).json({ success: false, error: 'Game not found' });
                  }
              }

              const { data: seats } = await getSupabase()
                  .from('club_game_seats').select('*').eq('game_id', game_id)
                  .order('seat_number', { ascending: true, nullsFirst: false });

              return res.status(200).json({ success: true, data: { ...game, seats: seats || [] } });
          }

          if (page_id || slug) {
              const targetRef = page_id || slug;
              let pageData = null;
              if (page_id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(page_id))) {
                  const resPage = await getSupabase()
                      .from('social_pages')
                      .select(PAGE_COLUMNS)
                      .eq('id', page_id)
                      .maybeSingle();
                  pageData = resPage?.data || null;
              }
              if (!pageData && targetRef) {
                  pageData = await resolveSocialPageBySlugOrId(getSupabase(), targetRef, PAGE_COLUMNS);
              }
              if (!pageData && slug && !page_id) {
                  return res.status(404).json({ success: false, error: 'Club page not found' });
              }

              if (pageData && (await homeGamePageReadAccess(getSupabase(), pageData, callerId)).restricted) {
                  return res.status(200).json(privateHomeGameFloorPayload(pageData));
              }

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
                  high_hand_ticker: floor.high_hand_ticker || null,
                  progressive_jackpots: floor.progressive_jackpots || [],
                  active_tournaments: floor.active_tournaments,
                  interest_signals: floor.interest_signals || [],
                  waitlist_fairness: floor.waitlist_fairness || null,
                  room_open: floor.room_open,
                  source: floor.source,
                  venue_id: floor.venue_id,
                  venue_type: floor.venue_type,
                  club_logo_url: floor.club_logo_url || pageData?.avatar_url || null,
                  checkins_24h: floor.checkins_24h,
                  page: pageData
                      ? {
                            id: pageData.id,
                            name: pageData.name || null,
                            slug: pageData.slug || null,
                            canonical_slug: resolveCanonicalClubSlug(pageData) || null,
                            location_city: pageData.location_city || null,
                            location_state: pageData.location_state || null,
                            avatar_url: pageData.avatar_url || null,
                        }
                      : null,
              });
          }

          return res.status(400).json({ success: false, error: 'page_id, slug, or game_id required' });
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

          // Helper: enforce responsible-gaming self-exclusion guardrail
          const checkSelfExclusion = async (userObj, venueIdFilter = null) => {
              try {
                  const excludedStatuses = ['self_excluded', 'banned', 'suspended'];
                  const email = userObj?.email ? String(userObj.email).trim().toLowerCase() : null;
                  let q = getSupabase()
                      .from('commander_members')
                      .select('id, venue_id, membership_status')
                      .in('membership_status', excludedStatuses)
                      .limit(5);
                  if (venueIdFilter && Number.isFinite(Number(venueIdFilter))) {
                      q = q.eq('venue_id', Number(venueIdFilter));
                  }
                  if (email) {
                      const byEmail = await q.ilike('email', exactEmailPattern(email));
                      if (Array.isArray(byEmail?.data) && byEmail.data.length > 0) return true;
                  }
                  let q2 = getSupabase()
                      .from('commander_members')
                      .select('id, venue_id, membership_status')
                      .in('membership_status', excludedStatuses)
                      .eq('qr_code', String(userObj?.id || ''))
                      .limit(5);
                  if (venueIdFilter && Number.isFinite(Number(venueIdFilter))) {
                      q2 = q2.eq('venue_id', Number(venueIdFilter));
                  }
                  const byQr = await q2;
                  return Array.isArray(byQr?.data) && byQr.data.length > 0;
              } catch {
                  return false;
              }
          };

          if (action === 'take_seat') {
              const { game_id, seat_number: rawSeatNumber, player_name } = req.body;
              const player_id = verified_user_id;
              if (!game_id || !player_name) {
                  return res.status(400).json({ success: false, error: 'game_id and player_name required' });
              }

              if (await checkSelfExclusion(authUser)) {
                  return res.status(403).json({
                      success: false,
                      code: 'SELF_EXCLUDED',
                      error: 'Self-Exclusion Or Cooling-Off Period Active',
                  });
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

          // Helper: enforce anti-ghosting cap (max 3 active web waitlist entries per player across venues)
          const countActiveWaitlistsForPlayer = async (playerId) => {
              const nowMs = Date.now();
              const [socialWlRes, cmdWlRes] = await Promise.all([
                  getSupabase()
                      .from('club_game_seats')
                      .select('id, game_id, reserved_at')
                      .eq('player_id', playerId)
                      .eq('status', 'waitlist')
                      .limit(20),
                  getSupabase()
                      .from('commander_waitlist')
                      .select('id, venue_id, signup_method, status, created_at, checked_in_at')
                      .eq('player_id', playerId)
                      .in('status', ['waiting', 'called'])
                      .limit(20),
              ]);
              const socialActive = (socialWlRes?.data || []).length;
              const cmdActive = (cmdWlRes?.data || []).filter((w) => !isExpiredWebWaitlistEntry(w, nowMs)).length;
              return socialActive + cmdActive;
          };

          if (action === 'join_waitlist') {
              const { game_id, player_name } = req.body;
              const player_id = verified_user_id;
              if (!game_id || !player_name) {
                  return res.status(400).json({ success: false, error: 'game_id and player_name required' });
              }

              if (await checkSelfExclusion(authUser)) {
                  return res.status(403).json({
                      success: false,
                      code: 'SELF_EXCLUDED',
                      error: 'Self-Exclusion Or Cooling-Off Period Active',
                  });
              }

              // Follow-gate: must be an approved follower
              const followCheck = await checkFollowStatus(game_id, player_id);
              if (!followCheck.allowed) {
                  return res.status(403).json({ success: false, error: followCheck.reason, code: followCheck.code });
              }

              // Anti-ghosting cap: max 3 active waitlist entries across all venues/games
              const activeCount = await countActiveWaitlistsForPlayer(player_id);
              if (activeCount >= MAX_ACTIVE_WEB_WAITLISTS) {
                  return res.status(409).json({
                      success: false,
                      code: 'WAITLIST_CAP_REACHED',
                      max_active: MAX_ACTIVE_WEB_WAITLISTS,
                      active_count: activeCount,
                      error: `Anti-ghosting limit reached: maximum ${MAX_ACTIVE_WEB_WAITLISTS} active waitlist entries allowed across venues.`,
                  });
              }

              // Prevent duplicate entry for same game
              const { data: dupRow } = await getSupabase()
                  .from('club_game_seats')
                  .select('id, waitlist_position')
                  .eq('game_id', game_id)
                  .eq('player_id', player_id)
                  .eq('status', 'waitlist')
                  .maybeSingle();
              if (dupRow) {
                  return res.status(409).json({
                      success: false,
                      code: 'ALREADY_ON_WAITLIST',
                      error: 'You are already on this waitlist',
                  });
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
              return res.status(201).json({ success: true, data, position: nextPos, active_count: activeCount + 1 });
          }

          if (action === 'join_waitlist_multi') {
              const { games: requestedGames, player_name } = req.body || {};
              const player_id = verified_user_id;
              if (!Array.isArray(requestedGames) || requestedGames.length === 0) {
                  return res.status(400).json({ success: false, error: 'At least one game is required' });
              }
              if (await checkSelfExclusion(authUser)) {
                  return res.status(403).json({
                      success: false,
                      code: 'SELF_EXCLUDED',
                      error: 'Self-Exclusion Or Cooling-Off Period Active',
                  });
              }
              if (requestedGames.length > MAX_ACTIVE_WEB_WAITLISTS) {
                  return res.status(400).json({
                      success: false,
                      code: 'WAITLIST_CAP_REACHED',
                      max_active: MAX_ACTIVE_WEB_WAITLISTS,
                      error: `You can join at most ${MAX_ACTIVE_WEB_WAITLISTS} games at once.`,
                  });
              }
              const activeCount = await countActiveWaitlistsForPlayer(player_id);
              const remainingSlots = Math.max(0, MAX_ACTIVE_WEB_WAITLISTS - activeCount);
              if (remainingSlots === 0 || requestedGames.length > remainingSlots) {
                  return res.status(409).json({
                      success: false,
                      code: 'WAITLIST_CAP_REACHED',
                      max_active: MAX_ACTIVE_WEB_WAITLISTS,
                      active_count: activeCount,
                      remaining_slots: remainingSlots,
                      error: `Anti-ghosting limit: you currently have ${activeCount} active waitlist entries (max ${MAX_ACTIVE_WEB_WAITLISTS} across venues).`,
                  });
              }

              const safeName = String(player_name || authUser?.user_metadata?.display_name || authUser?.user_metadata?.username || 'Player').slice(0, 80);
              const joined = [];
              const failed = [];
              for (const item of requestedGames.slice(0, MAX_ACTIVE_WEB_WAITLISTS)) {
                  if (item?.game_id) {
                      const followCheck = await checkFollowStatus(item.game_id, player_id);
                      if (!followCheck.allowed) {
                          failed.push({ game_id: item.game_id, code: followCheck.code || 'FORBIDDEN', error: followCheck.reason });
                          continue;
                      }
                      const { data: maxPos } = await getSupabase()
                          .from('club_game_seats').select('waitlist_position')
                          .eq('game_id', item.game_id).eq('status', 'waitlist')
                          .order('waitlist_position', { ascending: false }).limit(1).maybeSingle();
                      const nextPos = (maxPos?.waitlist_position || 0) + 1;
                      const { data, error } = await getSupabase()
                          .from('club_game_seats')
                          .insert({
                              game_id: item.game_id,
                              seat_number: null,
                              player_id,
                              player_name: safeName,
                              status: 'waitlist',
                              waitlist_position: nextPos,
                          })
                          .select()
                          .maybeSingle();
                      if (error) {
                          failed.push({ game_id: item.game_id, error: 'Could not join waitlist' });
                      } else {
                          joined.push({ source: 'social', game_id: item.game_id, id: data?.id || null, position: nextPos });
                      }
                  } else if (item?.venue_id && item?.game_type) {
                      const venueIdNum = parseInt(String(item.venue_id), 10);
                      if (!Number.isFinite(venueIdNum) || venueIdNum <= 0) {
                          failed.push({ venue_id: item.venue_id, error: 'Invalid venue_id' });
                          continue;
                      }
                      const gameTypeStr = String(item.game_type).trim().toUpperCase().slice(0, 32);
                      const stakesStr = String(item.stakes || '').trim().slice(0, 32);
                      const { data: existingCmd } = await getSupabase()
                          .from('commander_waitlist')
                          .select('id')
                          .eq('venue_id', venueIdNum)
                          .eq('player_id', player_id)
                          .eq('game_type', gameTypeStr)
                          .eq('stakes', stakesStr)
                          .in('status', ['waiting', 'called'])
                          .maybeSingle();
                      if (existingCmd) {
                          failed.push({ venue_id: venueIdNum, game_type: gameTypeStr, stakes: stakesStr, code: 'ALREADY_ON_WAITLIST', error: 'Already on this waitlist' });
                          continue;
                      }
                      const { data: maxCmd } = await getSupabase()
                          .from('commander_waitlist')
                          .select('position')
                          .eq('venue_id', venueIdNum)
                          .eq('game_type', gameTypeStr)
                          .eq('stakes', stakesStr)
                          .in('status', ['waiting', 'called'])
                          .order('position', { ascending: false })
                          .limit(1)
                          .maybeSingle();
                      const nextPos = (maxCmd?.position || 0) + 1;
                      const { data, error } = await getSupabase()
                          .from('commander_waitlist')
                          .insert({
                              venue_id: venueIdNum,
                              game_type: gameTypeStr,
                              stakes: stakesStr,
                              player_id,
                              player_name: safeName,
                              position: nextPos,
                              signup_method: 'web',
                              status: 'waiting',
                          })
                          .select()
                          .maybeSingle();
                      if (error) {
                          failed.push({ venue_id: venueIdNum, game_type: gameTypeStr, stakes: stakesStr, error: 'Could not join Commander waitlist' });
                      } else {
                          joined.push({ source: 'commander', venue_id: venueIdNum, game_type: gameTypeStr, stakes: stakesStr, id: data?.id || null, position: nextPos });
                      }
                  }
              }
              return res.status(joined.length > 0 ? 201 : 409).json({
                  success: joined.length > 0,
                  joined,
                  failed,
                  active_count: activeCount + joined.length,
                  max_active: MAX_ACTIVE_WEB_WAITLISTS,
              });
          }

          if (action === 'checkin') {
              const { entry_id, source = 'commander', venue_id, lat, lng, qr_code } = req.body || {};
              const nowIso = new Date().toISOString();
              const methodTag = qr_code ? `qr:${String(qr_code).slice(0, 40)}` : (lat != null && lng != null ? 'gps' : 'self');
              const checkinNote = `Checked in (${methodTag}) at ${nowIso}`;

              if (source === 'social' && entry_id) {
                  const { data, error } = await getSupabase()
                      .from('club_game_seats')
                      .update({ notes: checkinNote })
                      .eq('id', entry_id)
                      .eq('player_id', verified_user_id)
                      .select()
                      .maybeSingle();
                  if (error || !data) {
                      return res.status(404).json({ success: false, error: 'Waitlist entry not found' });
                  }
                  return res.status(200).json({ success: true, checked_in_at: nowIso, data });
              }

              let q = getSupabase()
                  .from('commander_waitlist')
                  .update({ checked_in_at: nowIso, notes: checkinNote })
                  .eq('player_id', verified_user_id)
                  .in('status', ['waiting', 'called']);
              if (entry_id) q = q.eq('id', entry_id);
              else if (venue_id) q = q.eq('venue_id', parseInt(String(venue_id), 10));
              else return res.status(400).json({ success: false, error: 'entry_id or venue_id required' });

              const { data, error } = await q.select();
              if (error) return res.status(500).json({ success: false, error: 'Could not check in' });
              if (!data || data.length === 0) {
                  return res.status(404).json({ success: false, error: 'Active waitlist entry not found' });
              }
              return res.status(200).json({ success: true, checked_in_at: nowIso, entries_updated: data.length, data });
          }

          if (action === 'extend_waitlist') {
              const { entry_id, source = 'commander' } = req.body || {};
              if (!entry_id) return res.status(400).json({ success: false, error: 'entry_id required' });
              const extendedUntilIso = new Date(Date.now() + 15 * 60 * 1000).toISOString();
              const extendNote = `On my way (+15m hold until ${extendedUntilIso})`;

              if (source === 'social') {
                  const { data, error } = await getSupabase()
                      .from('club_game_seats')
                      .update({ notes: extendNote })
                      .eq('id', entry_id)
                      .eq('player_id', verified_user_id)
                      .select()
                      .maybeSingle();
                  if (error || !data) {
                      return res.status(404).json({ success: false, error: 'Waitlist entry not found' });
                  }
                  return res.status(200).json({ success: true, extended_until: extendedUntilIso, data });
              }

              const { data, error } = await getSupabase()
                  .from('commander_waitlist')
                  .update({ checked_in_at: new Date().toISOString(), notes: extendNote })
                  .eq('id', entry_id)
                  .eq('player_id', verified_user_id)
                  .in('status', ['waiting', 'called'])
                  .select()
                  .maybeSingle();
              if (error || !data) {
                  return res.status(404).json({ success: false, error: 'Active waitlist entry not found' });
              }
              return res.status(200).json({ success: true, extended_until: extendedUntilIso, data });
          }

          if (action === 'request_seat_change') {
              const { venue_id, current_table, preferred_seat, game_type = 'NLH', stakes = '' } = req.body || {};
              const venueIdNum = parseInt(String(venue_id), 10);
              if (!Number.isFinite(venueIdNum) || venueIdNum <= 0) {
                  return res.status(400).json({ success: false, error: 'Valid venue_id required' });
              }
              const seatPref = preferred_seat ? `Seat ${parseInt(String(preferred_seat), 10) || ''}`.trim() : 'Any Better Seat';
              const safeName = String(authUser?.user_metadata?.display_name || authUser?.user_metadata?.username || 'Player').slice(0, 80);
              const noteText = `SEAT_CHANGE_REQUEST | Table: ${String(current_table || 'Current').slice(0, 24)} | Pref: ${seatPref}`;
              const { data: maxPos } = await getSupabase()
                  .from('commander_waitlist')
                  .select('position')
                  .eq('venue_id', venueIdNum)
                  .in('status', ['waiting', 'called'])
                  .order('position', { ascending: false })
                  .limit(1)
                  .maybeSingle();
              const nextPos = (maxPos?.position || 0) + 1;
              const { data, error } = await getSupabase()
                  .from('commander_waitlist')
                  .insert({
                      venue_id: venueIdNum,
                      game_type: String(game_type || 'NLH').toUpperCase().slice(0, 32),
                      stakes: String(stakes || '').slice(0, 32),
                      player_id: verified_user_id,
                      player_name: safeName,
                      position: nextPos,
                      signup_method: 'app',
                      status: 'waiting',
                      notes: noteText,
                  })
                  .select()
                  .maybeSingle();
              if (error) return res.status(500).json({ success: false, error: 'Could not submit seat change request' });
              return res.status(201).json({ success: true, data, message: 'Seat change request sent to the brush stand.' });
          }

          if (action === 'multi_join') {
              const { venue_id, games: rawGames = [], player_name, player_phone } = req.body || {};
              const venueIdNum = parseInt(String(venue_id), 10);
              if (!Number.isFinite(venueIdNum) || venueIdNum <= 0) {
                  return res.status(400).json({ success: false, error: 'Valid venue_id required' });
              }
              if (!Array.isArray(rawGames) || rawGames.length === 0) {
                  return res.status(400).json({ success: false, error: 'At least one game is required' });
              }
              if (await checkSelfExclusion(authUser, venueIdNum)) {
                  return res.status(403).json({
                      success: false,
                      code: 'SELF_EXCLUDED',
                      error: 'Self-Exclusion Or Cooling-Off Period Active',
                  });
              }

              const { data: settingsRow } = await getSupabase()
                  .from('commander_venue_settings')
                  .select('call_timeout_minutes')
                  .eq('venue_id', venueIdNum)
                  .maybeSingle();
              const callInWindowMinutes = Math.min(180, Math.max(15, Number(settingsRow?.call_timeout_minutes) || 60));
              const callInExpiresAt = new Date(Date.now() + callInWindowMinutes * 60 * 1000).toISOString();

              const { data: profileRow } = await getSupabase()
                  .from('profiles')
                  .select('display_name, username')
                  .eq('id', verified_user_id)
                  .maybeSingle();
              const resolvedName = String(
                  player_name || profileRow?.display_name || profileRow?.username || authUser?.user_metadata?.display_name || authUser?.user_metadata?.username || 'Player'
              ).trim().slice(0, 80);
              const resolvedPhone = String(player_phone || authUser?.phone || '').trim().slice(0, 32) || null;

              const { data: existingRows } = await getSupabase()
                  .from('commander_waitlist')
                  .select('id, game_type, stakes')
                  .eq('venue_id', venueIdNum)
                  .eq('player_id', verified_user_id)
                  .in('status', ['waiting', 'called']);

              const normStakes = (s) => String(s || '').replace(/\$/g, '').replace(/\s+/g, '').toLowerCase();
              const seen = new Set();
              const targets = [];
              for (const g of rawGames) {
                  if (!g || typeof g !== 'object') continue;
                  const gt = String(g.game_type || '').trim().toUpperCase().slice(0, 32);
                  const st = String(g.stakes || '').trim().slice(0, 32);
                  if (!gt || !st) continue;
                  const k = `${gt}|${normStakes(st)}`;
                  if (seen.has(k)) continue;
                  seen.add(k);
                  targets.push({ game_type: gt, stakes: st });
                  if (targets.length >= 5) break;
              }

              const joined = [];
              const skipped = [];
              for (const target of targets) {
                  const already = (existingRows || []).find(
                      (r) => String(r.game_type || '').toUpperCase() === target.game_type && normStakes(r.stakes) === normStakes(target.stakes)
                  );
                  if (already) {
                      skipped.push({ ...target, existing_id: already.id });
                      continue;
                  }
                  const { data: maxPos } = await getSupabase()
                      .from('commander_waitlist')
                      .select('position')
                      .eq('venue_id', venueIdNum)
                      .ilike('game_type', target.game_type)
                      .in('status', ['waiting', 'called'])
                      .order('position', { ascending: false })
                      .limit(1)
                      .maybeSingle();
                  const nextPos = (Number(maxPos?.position) || 0) + 1;
                  const { data: inserted, error: insErr } = await getSupabase()
                      .from('commander_waitlist')
                      .insert({
                          venue_id: venueIdNum,
                          game_type: target.game_type,
                          stakes: target.stakes,
                          player_id: verified_user_id,
                          player_name: resolvedName,
                          player_phone: resolvedPhone,
                          position: nextPos,
                          signup_method: 'web',
                          status: 'waiting',
                          estimated_wait_minutes: nextPos * 15,
                      })
                      .select()
                      .maybeSingle();
                  if (!insErr && inserted) {
                      joined.push(inserted);
                  }
              }

              if (joined.length === 0) {
                  return res.status(409).json({
                      success: false,
                      error: 'Already On All Selected Waitlists',
                      skipped,
                  });
              }

              return res.status(201).json({
                  success: true,
                  entries: joined,
                  skipped,
                  call_in_window_minutes: callInWindowMinutes,
                  call_in_expires_at: callInExpiresAt,
              });
          }

          if (action === 'signal_interest') {
              const { venue_id, game_type = 'PLO', stakes = '2/5' } = req.body || {};
              const venueIdNum = parseInt(String(venue_id), 10);
              if (!Number.isFinite(venueIdNum) || venueIdNum <= 0) {
                  return res.status(400).json({ success: false, error: 'Valid venue_id required' });
              }
              if (await checkSelfExclusion(authUser, venueIdNum)) {
                  return res.status(403).json({
                      success: false,
                      code: 'SELF_EXCLUDED',
                      error: 'Self-Exclusion Or Cooling-Off Period Active',
                  });
              }
              const gameTypeStr = String(game_type || 'PLO').trim().toUpperCase().slice(0, 32);
              const stakesStr = String(stakes || '2/5').trim().slice(0, 32);
              const safeName = String(authUser?.user_metadata?.display_name || authUser?.user_metadata?.username || 'Player').slice(0, 80);

              const { data: existingSig } = await getSupabase()
                  .from('commander_waitlist')
                  .select('id')
                  .eq('venue_id', venueIdNum)
                  .eq('player_id', verified_user_id)
                  .eq('game_type', gameTypeStr)
                  .eq('stakes', stakesStr)
                  .in('status', ['waiting', 'called'])
                  .maybeSingle();

              if (!existingSig) {
                  const { data: maxPos } = await getSupabase()
                      .from('commander_waitlist')
                      .select('position')
                      .eq('venue_id', venueIdNum)
                      .eq('game_type', gameTypeStr)
                      .eq('stakes', stakesStr)
                      .in('status', ['waiting', 'called'])
                      .order('position', { ascending: false })
                      .limit(1)
                      .maybeSingle();
                  const nextPos = (maxPos?.position || 0) + 1;
                  const { error: insErr } = await getSupabase()
                      .from('commander_waitlist')
                      .insert({
                          venue_id: venueIdNum,
                          game_type: gameTypeStr,
                          stakes: stakesStr,
                          player_id: verified_user_id,
                          player_name: safeName,
                          position: nextPos,
                          signup_method: 'web',
                          status: 'waiting',
                          notes: 'INTEREST_SIGNAL | Requested Via Social Floor',
                      });
                  if (insErr) {
                      return res.status(500).json({ success: false, error: 'Could not record game interest' });
                  }
              }

              const { data: currentSignals } = await getSupabase()
                  .from('commander_waitlist')
                  .select('id')
                  .eq('venue_id', venueIdNum)
                  .eq('game_type', gameTypeStr)
                  .eq('stakes', stakesStr)
                  .in('status', ['waiting', 'called'])
                  .limit(100);
              const interestCount = (currentSignals || []).length;
              return res.status(201).json({
                  success: true,
                  already_signaled: Boolean(existingSig),
                  interest_count: interestCount,
                  ready_to_launch: interestCount >= 5,
                  game_type: gameTypeStr,
                  stakes: stakesStr,
              });
          }

          if (action === 'preorder_chips') {
              const { venue_id, amount, denominations, table_number, waitlist_id } = req.body || {};
              const venueIdNum = parseInt(String(venue_id), 10);
              const chipAmount = Math.round(Number(amount || 0));
              if (!Number.isFinite(venueIdNum) || venueIdNum <= 0) {
                  return res.status(400).json({ success: false, error: 'Valid venue_id required' });
              }
              if (!Number.isFinite(chipAmount) || chipAmount < 20 || chipAmount > 50000) {
                  return res.status(400).json({ success: false, error: 'Valid chip pre-order amount ($20-$50,000) required' });
              }
              const safeName = redactName(String(authUser?.user_metadata?.display_name || authUser?.user_metadata?.username || 'Player'));
              const denomSummary = denominations && typeof denominations === 'object' ? denominations : { five: Math.min(chipAmount, 100), twenty_five: Math.max(0, chipAmount - 100) };
              const tableNum = table_number && Number.isFinite(Number(table_number)) ? Number(table_number) : 0;
              const descPayload = JSON.stringify({
                  kind: 'chip_preorder',
                  player_label: safeName,
                  amount: chipAmount,
                  denominations: denomSummary,
                  waitlist_id: waitlist_id || null,
                  requested_at: new Date().toISOString(),
              });
              const { data, error } = await getSupabase()
                  .from('commander_floor_calls')
                  .insert({
                      venue_id: venueIdNum,
                      table_number: tableNum,
                      reason: 'chip_preorder',
                      description: descPayload,
                      priority: 'normal',
                      status: 'pending',
                      called_by: verified_user_id,
                  })
                  .select('id, venue_id, table_number, reason, status, created_at')
                  .maybeSingle();
              if (error) {
                  return res.status(500).json({ success: false, error: 'Could not submit chip pre-order' });
              }
              return res.status(201).json({
                  success: true,
                  preorder: data,
                  amount: chipAmount,
                  message: 'Chip rack pre-order sent to the cashier cage.',
              });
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
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
