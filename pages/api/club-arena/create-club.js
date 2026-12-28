import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * POST /api/club-arena/create-club
 * Creates a club through fn_create_club_atomic, the same function Club Arena
 * calls. The club, its number, the owner's membership and the request id commit
 * together; the function owns the number (it looks for a free one), the name
 * check, the membership limit and the switch that closes club creation. This
 * route used to insert the rows itself with a random number and none of those
 * checks (issue Club Arena 13660).
 * Auth: Bearer token (any authenticated user)
 */
import { randomUUID } from 'node:crypto';
import { createClient } from '../../../src/lib/supabaseServerClient';
const { applyRateLimit } = require('../../../src/lib/poker-engine/RateLimiter');
const { sanitizeClubName } = require('../../../src/lib/club-arena/sanitize');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { invalidateMessengerClubMetadataCache } from '../../../src/lib/messenger/clubMetadataCache.mjs';
const { checkIdempotency } = require('../../../src/lib/club-arena/idempotency');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// The refusals fn_create_club_atomic words for a player, and what each answers.
const REFUSALS = { 22023: 400, 23505: 409, 23514: 409, P0001: 503 };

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

export default async function handler(req, res) {
  // Idempotency guard — prevents duplicate mutations from laggy mobile networks
  if (req.method === 'POST' || req.method === 'PUT' || req.method === 'PATCH') {
    if (checkIdempotency(req, res)) return;
  }

  try {
      if (req.method !== 'POST') return res.status(405).json({ success: false, error: 'POST only' });

      const token = req.headers.authorization?.replace('Bearer ', '');
      if (!token) return res.status(401).json({ success: false, error: 'No auth token' });

      const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
      const user = authData?.user;
      if (authErr || !user) return res.status(401).json({ success: false, error: 'Invalid token' });

      const { name } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ success: false, error: 'Club name required' });

      // RED TEAM: XSS sanitization + length limit
      const cleanName = sanitizeClubName(name, 100);
      if (!cleanName) return res.status(400).json({ success: false, error: 'Club name contains only invalid characters' });

      // Rate limit
      if (!applyRateLimit(req, res, 'club-arena/create-club')) return;

      try {
          const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
          if (!anonKey) throw new Error('Player client unavailable');
          const player = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, anonKey, {
              auth: { persistSession: false, autoRefreshToken: false },
              global: { headers: { Authorization: 'Bearer ' + token } },
          });
          // The caller's own key when it is a UUID, so a retry returns the first club.
          const key = String(req.headers['x-idempotency-key'] || '');
          const { data: club, error: clubErr } = await player.rpc('fn_create_club_atomic', {
              p_request_id: UUID.test(key) ? key : randomUUID(),
              p_name: cleanName,
          });
          const refusal = REFUSALS[clubErr?.code];
          if (refusal) return res.status(refusal).json({
              success: false,
              error: clubErr.code === '23505' ? 'A club with this name already exists' : clubErr.message,
          });
          if (clubErr) throw clubErr;
          if (!club?.id) throw new Error('Club creation was not confirmed');

          invalidateMessengerClubMetadataCache(club?.id);
          return res.status(200).json({ success: true, club });
      } catch (err) {
          console.warn('[create-club]', err);
          return res.status(500).json({ success: false, error: 'Failed to create club' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
