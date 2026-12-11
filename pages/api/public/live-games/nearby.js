import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
/**
 * Nearby Live Games API
 * Find live games near a location using PostGIS
 */

import { createClient } from '../../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        // Service role only (2026-12-10, W3-C): never fall back to the anon key.
        // A missing service key used to turn this route into an anon-key client
        // that silently returned RLS-filtered (empty or partial) answers. The
        // handler refuses with 503 instead; this throw is the second line.
        const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
        if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY is not configured');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  // A public read with no limit at all until 2026-12-10 (WH-E2).
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  try {
      // Fail closed when the service key is missing, as the repo's other
      // service-role routes do. Never an anon-key fallback (2026-12-10, W3-C).
      if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
          return res.status(503).json({ error: 'Service temporarily unavailable' });
      }

    // CDN cache: fresh for 60s, serve stale up to 300s
    if (req.method === 'GET') {
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    }

      if (req.method !== 'GET') {
          return res.status(405).json({ error: 'Method not allowed' });
      }

      try {
          const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
          const lat = safeQ(req.query.lat);
          const lng = safeQ(req.query.lng);
          const radius = safeQ(req.query.radius) || 50;
          const game_type = safeQ(req.query.game_type);
          const stakes = safeQ(req.query.stakes);
          const limit = safeQ(req.query.limit) || 50;

          if (!lat || !lng) {
              return res.status(400).json({
                  error: 'Location required',
                  required: ['lat', 'lng']
              });
          }

          const latitude = parseFloat(lat);
          const longitude = parseFloat(lng);
          const radiusMiles = parseFloat(radius);

          if (isNaN(latitude) || isNaN(longitude)) {
              return res.status(400).json({ error: 'Invalid coordinates' });
          }

          // Call PostGIS function
          const { data, error } = await getSupabase().rpc('find_live_games_nearby', {
              p_lat: latitude,
              p_lng: longitude,
              p_radius_miles: radiusMiles,
              p_game_type: game_type || null,
              p_stakes: stakes || null
          });

          if (error) {
              console.warn('Error fetching nearby games:', error);
              return res.status(500).json({ error: 'Failed to fetch nearby games' });
          }

          // Group games by venue for better display
          const gamesByVenue = {};
          (data || []).forEach(game => {
              if (!gamesByVenue[game.venue_id]) {
                  gamesByVenue[game.venue_id] = {
                      venue_id: game.venue_id,
                      venue_name: game.venue_name,
                      venue_city: game.venue_city,
                      venue_state: game.venue_state,
                      distance_miles: game.distance_miles,
                      games: []
                  };
              }
              gamesByVenue[game.venue_id].games.push({
                  id: game.id,
                  game_type: game.game_type,
                  stakes: game.stakes,
                  seats_open: game.seats_open,
                  waitlist_size: game.waitlist_size,
                  table_count: game.table_count,
                  reported_at: game.reported_at,
                  confirmation_count: game.confirmation_count,
                  game_quality: game.game_quality
              });
          });

          const venues = Object.values(gamesByVenue || {})
              .sort((a, b) => a.distance_miles - b.distance_miles)
              .slice(0, parseInt(limit));

          return res.status(200).json({
              venues,
              total_games: data?.length || 0,
              total_venues: venues.length,
              search: {
                  lat: latitude,
                  lng: longitude,
                  radius_miles: radiusMiles
              }
          });

      } catch (error) {
          console.warn('Nearby games error:', error);
          return res.status(500).json({ error: 'Internal server error' });
      }

  } catch (err) {
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
