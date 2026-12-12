/**
 * POST /api/poker/engine/club-connect
 * 
 * Bridges Club Arena's 'tables' DB with the poker engine.
 * When a player opens a Club Arena table, this endpoint:
 *   1. Checks if the engine already has an in-memory game for this table
 *   2. If not, reads config from 'tables' DB and creates one
 *   3. Enforces observer restriction (restrict_observers setting)
 *   4. Enforces buy-in authorization (buy_in_authorization setting)
 *   5. Returns the engine tableId (same as club table UUID)
 * 
 * Body: { tableId, userId }
 * Returns: { success, tableId, name?, observerRestricted?, buyInAuthRequired? }
 */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { getController } from '../../../../src/lib/poker-engine/GameController';
import { createClient } from '../../../../src/lib/supabaseServerClient';
const { applyCors } = require('../../../../src/lib/cors');
const { applyRateLimit } = require('../../../../src/lib/poker-engine/RateLimiter');
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { isActiveClubMembership } from '../../../../src/lib/club-arena/clubDataAuthorization.mjs';

// A table in one of these states is not reopened by connecting to it.
const CLOSED_TABLE_STATUSES = new Set(['closed', 'deleted']);

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/engine/club-connect');
        _supabase = createClient(url, key);
    }
    return _supabase;
}



export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'POST, OPTIONS', headers: 'Content-Type, x-user-id, Authorization' })) return;
try {
    if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });

    try {
      // Rate limit
      if (!applyRateLimit(req, res, 'poker/engine/club-connect')) return;

      // ── Auth: verify JWT identity ──
      const { authenticatePlayer } = require('../../../../src/lib/poker-engine/authMiddleware');
      const auth = await authenticatePlayer(req, res, { requirePlayerId: false });
      if (!auth) return;

      const { tableId } = req.body;
      const userId = auth.userId; // Guaranteed from JWT
      if (!tableId) return res.status(400).json({ error: 'tableId required' });

      // Only an active member of the table's club may open it, and a closed
      // table stays closed. Security attack-copy scan 2026-12-11: any signed-in
      // account could load another club's table into the engine and flip it
      // from 'closed' to 'running' with the service role.
      const { data: clubTable, error: clubTableError } = await getSupabase()
        .from('tables')
        .select('id, club_id, status, is_deleted')
        .eq('id', tableId)
        .maybeSingle();
      if (clubTableError) return res.status(503).json({ error: 'Table lookup unavailable' });
      if (!clubTable) return res.status(404).json({ error: 'Table not found' });
      if (CLOSED_TABLE_STATUSES.has(clubTable.status) || clubTable.is_deleted === true) {
        return res.status(409).json({ error: 'Table is closed', code: 'TABLE_CLOSED' });
      }
      if (clubTable.club_id) {
        const { data: membership, error: membershipError } = await getSupabase()
          .from('club_members')
          .select('status, is_active, role')
          .eq('club_id', clubTable.club_id)
          .eq('user_id', userId)
          .maybeSingle();
        if (membershipError) return res.status(503).json({ error: 'Membership lookup unavailable' });
        if (!isActiveClubMembership(membership)) {
          return res.status(403).json({ error: 'Not a member of this club', code: 'NOT_CLUB_MEMBER' });
        }
      }

      const controller = await getController();
      const result = await controller.connectToClubTable(tableId);

      if (!result.success) {
        return res.status(400).json(result);
      }

      // ─── Observer Restriction ───────────────────────────────────────
      // ─── Observer Time Limit ─────────────────────────────────────
      // When restrict_observers is enabled, non-seated non-staff users
      // can observe for up to 30 minutes before being booted.
      // Staff (owner/admin/manager/agent) and seated players bypass.
      if (userId) {
        const entry = controller.lobby?.getTable?.(tableId);  // getTable(), not getEntry()
        const settings = entry?.config?.clubSettings || {};
        const clubId = entry?.config?.clubId;

        if (settings.restrict_observers && clubId) {
          // entry.table.seats is the live seat array — each seat has { player: { id, ... }, status }
          const isSeated = entry?.table?.seats?.some(s => s?.player?.id === userId) ?? false;

          if (!isSeated) {
            // Check if user is club staff
            const { data: member } = await getSupabase()
              .from('club_members')
              .select('role')
              .eq('club_id', clubId)
              .eq('user_id', userId)
              .maybeSingle();

            const staffRoles = ['owner', 'admin', 'manager', 'agent'];
            const isStaff = member && staffRoles.includes(member.role);

            if (!isStaff) {
              const OBSERVER_LIMIT_MINUTES = 30;

              // Check for existing observer session
              const { data: existingSession } = await getSupabase()
                .from('table_sessions')
                .select('id, seated_at')
                .eq('table_id', tableId)
                .eq('player_id', userId)
                .eq('is_active', true)
                .eq('seat_index', -1) // -1 = observer (not seated)
                .maybeSingle();

              if (existingSession) {
                const elapsed = (Date.now() - new Date(existingSession.seated_at).getTime()) / 60000;
                if (elapsed >= OBSERVER_LIMIT_MINUTES) {
                  // Time's up — close session and boot
                  const { error: err_table_sessions_hpesd } = await getSupabase()
                    .from('table_sessions')
                    .update({ is_active: false, left_at: new Date().toISOString(), kick_reason: 'observer_time_limit' })
                    .eq('id', existingSession.id);
                  if (err_table_sessions_hpesd) console.warn('[Supabase] Silent mutation failed in table_sessions:', err_table_sessions_hpesd.message);

                  return res.status(403).json({
                    success: false,
                    error: 'Observer time limit reached (30 minutes)',
                    code: 'OBSERVER_TIME_EXPIRED',
                  });
                }
                // Still within limit
                result.observerTimeLimit = {
                  enabled: true,
                  limitMinutes: OBSERVER_LIMIT_MINUTES,
                  elapsedMinutes: Math.round(elapsed),
                  remainingMinutes: Math.round(OBSERVER_LIMIT_MINUTES - elapsed),
                  startedAt: existingSession.seated_at,
                };
              } else {
                // First connect as observer — create observer session
                await getSupabase()
                  .from('table_sessions')
                  .insert({
                    table_id: tableId,
                    player_id: userId,
                    club_id: clubId,
                    seat_index: -1, // -1 = observer
                    is_active: true,
                  })
                  .then(({ error }) => { if (error) throw error; })
                  .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e)); // Ignore duplicates

                result.observerTimeLimit = {
                  enabled: true,
                  limitMinutes: OBSERVER_LIMIT_MINUTES,
                  elapsedMinutes: 0,
                  remainingMinutes: OBSERVER_LIMIT_MINUTES,
                  startedAt: new Date().toISOString(),
                };
              }
            }
          }
        }

      }

      return res.json(result);
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('[club-connect]', err);
      return res.status(500).json({ error: 'Internal error' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
