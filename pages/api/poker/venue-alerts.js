import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * API: /api/poker/venue-alerts
 * CRUD for venue game alerts system.
 * GET: List user's alerts
 * POST: Create a new alert
 * DELETE: Remove an alert
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

const VENUE_GAME_ALERT_SELECT = [
  'id',
  'user_id',
  'venue_name',
  'game_type',
  'alert_via',
  'active',
  'last_triggered',
  'created_at',
].join(', ');

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('poker/venue-alerts');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Authorization, Cookie');

  try {
    const supabase = getSupabase();
    const limitType = req.method === 'GET' ? LIMITS.read : LIMITS.write;
    if (!applyRateLimit(req, res, limitType)) return;

    if (req.method === 'OPTIONS') return res.status(200).end();

    // SECURITY: identity always comes from the JWT, never from the query/body.
    // Mirrors pages/api/poker/tournament-alerts.js.
    const token = req.headers.authorization?.replace('Bearer ', '');
    if (!token) return res.status(401).json({ error: 'Auth required' });
    const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
    /* removed duplicate authUser */
    if (authErr || !authUser) return res.status(401).json({ error: 'Invalid token' });
    const user_id = authUser.id;

    if (req.method === 'GET') {
      const { data, error } = await supabase
        .from('venue_game_alerts')
        .select(VENUE_GAME_ALERT_SELECT)
        .eq('user_id', user_id)
        .eq('active', true)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return res.status(200).json({ alerts: data || [] });
    }
    
    if (req.method === 'POST') {
      const { venue_name, game_type, alert_via = 'push' } = req.body || {};
      if (!venue_name || !game_type) {
        return res.status(400).json({ error: 'venue_name and game_type required' });
      }
      // These three fields are stored as sent. They are short labels the page
      // builds itself, so anything that is not short text is refused.
      if (typeof venue_name !== 'string' || venue_name.length > 200
        || typeof game_type !== 'string' || game_type.length > 80
        || typeof alert_via !== 'string' || alert_via.length > 20) {
        return res.status(400).json({ error: 'venue_name, game_type and alert_via must be short text' });
      }
      
      // Check for duplicate
      const { data: existing, error: existingError } = await supabase
        .from('venue_game_alerts')
        .select('id')
        .eq('user_id', user_id)
        .eq('venue_name', venue_name)
        .eq('game_type', game_type)
        .eq('active', true)
        .maybeSingle();
      if (existingError) throw existingError;
      
      if (existing) {
        return res.status(200).json({ message: 'Game Alert Saved. We Will Tell You When Two Players There Confirm This Game Is On.', delivery_status: 'when_players_confirm', alert: existing });
      }
      
      const { data, error } = await supabase
        .from('venue_game_alerts')
        .insert({
          user_id,
          venue_name,
          game_type,
          alert_via,
          active: true,
          last_triggered: null,
        })
        .select(VENUE_GAME_ALERT_SELECT)
        .maybeSingle();
      
      if (error) throw error;
      if (!data) throw new Error('Game preference persistence could not be confirmed');
      return res.status(201).json({ message: 'Game Alert Saved. We Will Tell You When Two Players There Confirm This Game Is On.', delivery_status: 'when_players_confirm', alert: data });
    }
    
    if (req.method === 'DELETE') {
      const { id } = req.body || {};
      if (!id) return res.status(400).json({ error: 'id required' });

      const { error } = await supabase
        .from('venue_game_alerts')
        .update({ active: false })
        .eq('id', id)
        .eq('user_id', user_id);
      
      if (error) throw error;
      return res.status(200).json({ success: true });
    }
    
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('Venue alerts error:', err);
    // The database's error text is logged above and never returned.
    res.status(500).json({ error: 'Internal server error' });
  }
}
