import { isClubStaffMembership } from '../../../src/lib/club-arena/clubDataAuthorization.mjs';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Table Chat API — In-table messaging and dealer announcements
 * ═══════════════════════════════════════════════════════════════
 * POST /api/club-arena/table-chat
 *
 * Actions:
 *   - send:          Player sends a chat message to a table
 *   - dealer_msg:    Admin sends a dealer/system message
 *   - history:       Get recent chat history for a table
 *   - mute:          Admin mutes a player at a table
 */

import { createClient } from '../../../src/lib/supabaseServerClient';
import { sanitizeNote } from '../../../src/lib/club-arena/sanitize';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
const { checkIdempotency } = require('../../../src/lib/club-arena/idempotency');

const TABLE_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

/**
 * A client that acts as the caller: PostgREST takes the role and auth.uid()
 * from the caller's own token, so the database's row policies apply.
 */
function callerDb(token) {
    return createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co',
        process.env.SUPABASE_SERVICE_ROLE_KEY,
        { global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { persistSession: false, autoRefreshToken: false } }
    );
}

export default async function handler(req, res) {
  // Idempotency guard — prevents duplicate mutations from laggy mobile networks
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    if (checkIdempotency(req, res)) return;
  }

  try {
      if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) return res.status(401).json({ error: 'Not authenticated' });

      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) return res.status(401).json({ error: 'Invalid token' });

      const { action, tableId, clubId, message, targetUserId } = req.body || {};
      if (!tableId) return res.status(400).json({ error: 'tableId required' });

      // ANONYMOUS TABLES CARRY NO CHAT (2026-12-10, security lane WH-D5).
      // At a table with tables.is_anonymous every seat is shown as
      // "Player <seat>". A chat row carries user_id, display_name and
      // avatar_url, so one line names its author to the whole table. The
      // database refuses such a line for browser roles; this route writes
      // with the service role, which no row policy binds, and it never read
      // the flag. It is read here, before any action, and the answer is
      // explicit: no line is written at an anonymous table and none is read
      // back. A table that cannot be read is refused, never assumed open.
      //
      // THE TABLE BELONGS TO THE CLUB THE STAFF CHECK READ (2026-12-10, WH-D6).
      // dealer_msg and mute checked that the caller is staff of the clubId the
      // caller sent, then wrote against whatever tableId the caller sent, so
      // the owner of any club could post a Dealer line at, or mute a player
      // at, another club's table. The table's own club_id is read here, and
      // both actions are refused unless it is the club the staff check used
      // (the database's own mute rule, mutes_admin_manage, joins the same way).
      let chatTable = null;
      if (action === 'send' || action === 'dealer_msg' || action === 'history' || action === 'mute') {
          if (typeof tableId !== 'string' || !TABLE_ID_PATTERN.test(tableId)) {
              return res.status(400).json({ error: 'tableId must be a table id' });
          }
          const { data: tableRow, error: chatTableError } = await getSupabase()
              .from('tables')
              .select('id, is_anonymous, club_id')
              .eq('id', tableId)
              .maybeSingle();
          if (chatTableError) {
              console.warn('[table-chat] table rule could not be read:', chatTableError?.message || chatTableError);
              return res.status(503).json({ error: 'Chat is unavailable right now. Try again' });
          }
          if (!tableRow) return res.status(404).json({ error: 'Table not found' });
          chatTable = tableRow;
          if (chatTable.is_anonymous === true && action !== 'mute') {
              if (action === 'history') return res.status(200).json({ success: true, messages: [], anonymousTable: true });
              return res.status(403).json({ error: 'Chat is off at anonymous tables', code: 'anonymous_table_chat_refused' });
          }
          if ((action === 'dealer_msg' || action === 'mute')
              && (!chatTable.club_id || typeof clubId !== 'string' || String(chatTable.club_id) !== clubId)) {
              return res.status(403).json({ error: 'This table is not in your club', code: 'table_not_in_club' });
          }
      }

      try {
          switch (action) {
              case 'send': {
                  if (!message?.trim()) return res.status(400).json({ error: 'Message required' });

                  // 1. Sanitize input to strip XSS, Null Bytes, and Unicode control chars
                  const cleanMessage = sanitizeNote(message, 200);
                  if (!cleanMessage) return res.status(400).json({ error: 'Invalid message content' });

                  // 2. Centralized Edge-friendly Rate Limiting (1 request per second)
                  // Use custom window for chat to prevent spam, allowing bursts but averaging 1/sec
                  if (!applyRateLimit(req, res, { max: 5, windowMs: 5000, scope: ':chat_send' })) return;

                  // Check if user is muted
                  const { data: muteCheck } = await getSupabase()
                      .from('table_chat_mutes')
                      .select('id')
                      .eq('table_id', tableId)
                      .eq('user_id', user.id)
                      .gte('expires_at', new Date().toISOString())
                      .maybeSingle();

                  if (muteCheck) return res.status(403).json({ error: 'You are muted at this table' });

                  // THE SEAT IS READ FROM table_seats, AND THE LINE IS WRITTEN AS
                  // THE CALLER (2026-12-10, security lane WH-E1).
                  // This used to read active_tables by its own id and then
                  // tableData.table_state.seats. active_tables has no
                  // table_state column and its id is not tables.id (that is
                  // active_tables.table_id), so the lookup found nothing or
                  // threw on the undefined state: every message answered 404
                  // or 500 and no line was ever saved. A live seat is a
                  // table_seats row for this table and this account that has
                  // not been left or closed, the same rule the horse and floor
                  // reports count by. A seat that cannot be read is a refusal,
                  // never an assumed seat.
                  const { data: seatRows, error: seatError } = await getSupabase()
                    // freeze-exempt: a read of the caller's own seat to allow a chat line; nothing here moves chips or seats
                      .from('table_seats')
                      .select('id')
                      .eq('table_id', tableId)
                      .eq('user_id', user.id)
                      .is('left_at', null)
                      .is('terminal_closed_at', null)
                      .limit(1);
                  if (seatError) {
                      console.warn('[table-chat] seat could not be read:', seatError?.message || seatError);
                      return res.status(503).json({ error: 'Chat is unavailable right now. Try again' });
                  }
                  const isSeated = Array.isArray(seatRows) && seatRows.length > 0;

                  if (!isSeated) {
                      // Staff of THIS table's club may chat without a seat
                      // (WH-D6 bound the lookup to the table's club). The
                      // same staff rule as dealer_msg and mute: an active
                      // owner, co-owner or admin membership.
                      const { data: membership } = chatTable?.club_id ? await getSupabase()
                          .from('club_members')
                          .select('role, status, is_active')
                          .eq('club_id', chatTable.club_id)
                          .eq('user_id', user.id)
                          .maybeSingle() : { data: null };
                      if (!isClubStaffMembership(membership)) {
                          return res.status(403).json({ error: 'Spectators cannot chat at live tables' });
                      }
                  }

                  // Get user profile for display
                  const { data: profile } = await getSupabase()
                      .from('profiles')
                      .select('display_name, avatar_url')
                      .eq('id', user.id)
                      .maybeSingle();

                  const chatMsg = {
                      table_id: tableId,
                      user_id: user.id,
                      message: cleanMessage,
                      message_type: 'player',
                      display_name: profile?.display_name || 'Player',
                      avatar_url: profile?.avatar_url || null,
                  };

                  // Written with the caller's own token, so every rule the
                  // database holds a browser to applies to this line too:
                  // table_chat_insert (the author is the caller, a player
                  // line, the table or event has not banned chat, the caller
                  // is not muted, the caller may read this table) and the
                  // restrictive table_chat_not_at_an_anonymous_table. The
                  // service role, which no row policy binds, never writes a
                  // player line.
                  const { data, error } = await callerDb(token)
                      .from('table_chat')
                      .insert(chatMsg)
                      .select()
                      .maybeSingle();

                  if (error && String(error.code) === '42501') {
                      return res.status(403).json({ error: 'You cannot chat at this table right now', code: 'chat_refused' });
                  }
                  if (error) throw error;
                  return res.status(201).json({ success: true, chat: data });
              }

              case 'dealer_msg': {
                  if (!clubId) return res.status(400).json({ error: 'clubId required' });
                  if (!message?.trim()) return res.status(400).json({ error: 'Message required' });

                  // Verify admin
                  const { data: membership } = await getSupabase()
                      .from('club_members')
                      .select('role, status, is_active')
                      .eq('club_id', clubId)
                      .eq('user_id', user.id)
                      .maybeSingle();
                  if (!isClubStaffMembership(membership)) {
                      return res.status(403).json({ error: 'Admin access required' });
                  }

                  const { data, error } = await getSupabase()
                      .from('table_chat')
                      .insert({
                          table_id: tableId,
                          user_id: user.id,
                          message: message.trim().slice(0, 500),
                          message_type: 'dealer',
                          display_name: 'Dealer',
                      })
                      .select()
                      .maybeSingle();

                  if (error) throw error;
                  return res.status(201).json({ success: true, chat: data });
              }

              case 'history': {
                  // THE DATABASE'S READ RULE DECIDES (2026-12-10, WH-D6). This
                  // route reads with the service role, which no row policy
                  // binds, so any signed-in account could read the last 50
                  // lines of a private club's table. The rule browsers are held
                  // to (table_chat_read_follows_its_table) is
                  // fn_ca_can_read_table_chat(table_id), which reads auth.uid():
                  // it is asked here as the caller, with the caller's own token.
                  // Anything but a plain true is a refusal.
                  const { data: canRead, error: readRuleError } = await callerDb(token)
                      .rpc('fn_ca_can_read_table_chat', { p_table_id: tableId });
                  if (readRuleError) {
                      console.warn('[table-chat] read rule could not be asked:', readRuleError?.message || readRuleError);
                      return res.status(503).json({ error: 'Chat is unavailable right now. Try again' });
                  }
                  if (canRead !== true) return res.status(403).json({ error: 'You cannot read the chat at this table' });

                  const { data, error } = await getSupabase()
                      .from('table_chat')
                      .select('*')
                      .eq('table_id', tableId)
                      .order('created_at', { ascending: false })
                      .limit(50);

                  if (error) throw error;
                  return res.status(200).json({ success: true, messages: (data || []).reverse() });
              }

              case 'mute': {
                  if (!clubId || !targetUserId) return res.status(400).json({ error: 'clubId and targetUserId required' });

                  const { data: membership } = await getSupabase()
                      .from('club_members')
                      .select('role, status, is_active')
                      .eq('club_id', clubId)
                      .eq('user_id', user.id)
                      .maybeSingle();
                  if (!isClubStaffMembership(membership)) {
                      return res.status(403).json({ error: 'Admin access required' });
                  }

                  // Mute for 30 minutes
                  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
                  const { error } = await getSupabase()
                      .from('table_chat_mutes')
                      .upsert({
                          table_id: tableId,
                          user_id: targetUserId,
                          muted_by: user.id,
                          expires_at: expiresAt,
                      }, { onConflict: 'table_id,user_id' });

                  if (error) throw error;
                  return res.status(200).json({ success: true, expiresAt });
              }

              default:
                  return res.status(400).json({ error: `Unknown action: ${action}` });
          }
      } catch (err) {
          console.warn('[table-chat]', err);
          return res.status(500).json({ error: 'Internal error' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
