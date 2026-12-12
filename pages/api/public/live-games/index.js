import { getServerUserWithFallback } from '../../../../src/lib/serverAuth';
/**
 * Live Games API - Public endpoint for viewing live games
 *
 * GET: List live games (optionally filtered by location, game type, stakes)
 * POST: Report a new live game (requires auth + geo-verification)
 */

import { supabase } from '../../../../src/lib/supabase';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';
import { redactPublicVenue } from '../../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';

// What a live game report shows the public (2026-12-10, route audit WH-D4).
// These reads run as the service role and selected every column, so each
// answer to an anonymous caller carried live_games.user_id: the account id of
// the player who reported the game, tied to a card room and a time. The
// reporter is checked server-side where it matters (DELETE) and is never
// published.
const PUBLIC_LIVE_GAME_COLUMNS =
    'id, venue_id, game_type, stakes, table_count, wait_time, game_quality, notes, confirmation_count, is_active, created_at, expires_at';


// ─── Haversine distance (miles) ────────────────────────────────────────────────
function haversineServerMiles(lat1, lon1, lat2, lon2) {
    if (!lat1 || !lon1 || !lat2 || !lon2) return Infinity;
    const R = 3958.8;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
        Math.sin(dLon / 2) ** 2;
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// Server-side geo tolerance (slightly more generous than client 0.5 mi, to handle GPS jitter)
const GEO_SERVER_RADIUS_MILES = 1.0;

// Admin client for RPC calls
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

    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }

      if (req.method === 'GET') {
          return handleGet(req, res);
      } else if (req.method === 'POST') {
          return handlePost(req, res);
      }

      return res.status(405).json({ success: false, error: 'Method not allowed' });

  } catch (err) {
    try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

async function handleGet(req, res) {
    try {
        const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
        const lat = safeQ(req.query.lat);
        const lng = safeQ(req.query.lng);
        const radius = safeQ(req.query.radius) || 50;
        const game_type = safeQ(req.query.game_type);
        const stakes = safeQ(req.query.stakes);
        const venue_id = safeQ(req.query.venue_id);
        const limit = safeQ(req.query.limit) || 50;
        const offset = safeQ(req.query.offset) || 0;

        // If location provided, use PostGIS function
        if (lat && lng) {
            const { data, error } = await getSupabase().rpc('find_live_games_nearby', {
                p_lat: parseFloat(lat),
                p_lng: parseFloat(lng),
                p_radius_miles: parseFloat(radius),
                p_game_type: game_type || null,
                p_stakes: stakes || null
            });

            if (error) {
                console.warn('Error fetching nearby live games:', error);
                return res.status(500).json({ success: false, error: 'Failed to fetch live games' });
            }

            return res.status(200).json({
                games: data?.slice(parseInt(offset), parseInt(offset) + parseInt(limit)) || [],
                total: data?.length || 0,
                lat: parseFloat(lat),
                lng: parseFloat(lng),
                radius: parseFloat(radius)
            });
        }

        // Otherwise, fetch all active live games
        let query = getSupabase()
            .from('live_games')
            .select(PUBLIC_LIVE_GAME_COLUMNS)
            .eq('is_active', true)
            .gt('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false })
                .limit(100);

        if (venue_id) {
            query = query.eq('venue_id', parseInt(venue_id))
                .limit(100);
        }

        if (game_type) {
            query = query.eq('game_type', game_type);
        }

        if (stakes) {
            query = query.eq('stakes', stakes);
        }

        const { data, error, count } = await query
            .range(parseInt(offset), parseInt(offset) + parseInt(limit) - 1);

        if (error) {
            console.warn('Error fetching live games:', error);
            return res.status(500).json({ success: false, error: 'Failed to fetch live games' });
        }

        // Enrich with venue data (no FK relationship exists for PostgREST join)
        let enrichedGames = data || [];
        if (enrichedGames.length > 0) {
            const venueIds = [...new Set(enrichedGames.map(g => g.venue_id).filter(Boolean))];
            if (venueIds.length > 0) {
                const { data: venues } = await getSupabase()
                    .from('poker_venues')
                    .select('id, name, city, state, latitude, longitude, source, data_quality')
                    .in('id', venueIds);
                const venueMap = {};
                // An unverified self-registered listing keeps its coordinates
                // private on every public venue surface (publicVenuePrivacy).
                // source and data_quality are read only to decide that.
                (venues || []).forEach(v => {
                    const { source: _source, data_quality: _quality, ...publicVenue } = redactPublicVenue(v);
                    venueMap[String(v.id)] = publicVenue;
                });
                enrichedGames = enrichedGames.map(g => ({
                    ...g,
                    reported_at: g.reported_at || g.created_at,
                    venue: venueMap[String(g.venue_id)] || null
                }));
            }
        }

        return res.status(200).json({
            games: enrichedGames,
            total: count || enrichedGames.length || 0
        });

    } catch (error) {
        console.warn('Live games GET error:', error);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}

async function handlePost(req, res) {
    try {
        // Get user from auth header
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ success: false, error: 'Authentication required' });
        }

        const token = authHeader.replace('Bearer ', '');
        const { user: authUser, error: authErr } = await getServerUserWithFallback(req, getSupabase());
    const authData = { user: authUser };
        const user = authData?.user;

        if (authErr || !user) {
            return res.status(401).json({ success: false, error: 'Invalid or expired token' });
        }

        const {
            venue_id,
            game_type,
            stakes,
            seats_open = 0,
            waitlist_size = 0,
            table_count = 1,
            notes,
            game_quality,
            // Geo evidence from client
            reporter_lat,
            reporter_lng,
        } = req.body;

        // Validate required fields
        if (!venue_id || !game_type || !stakes) {
            return res.status(400).json({
                success: false, error: 'Missing required fields',
                required: ['venue_id', 'game_type', 'stakes']
            });
        }

        // stakes, notes and game_quality are published with the game. They
        // must be text; anything else is refused before it reaches the report
        // function, and text is cut to a fixed length (never refused for it).
        const isBlank = (value) => value === undefined || value === null || value === '';
        if (typeof stakes !== 'string'
            || (!isBlank(notes) && typeof notes !== 'string')
            || (!isBlank(game_quality) && typeof game_quality !== 'string')) {
            return res.status(400).json({
                success: false,
                error: 'stakes, notes and game_quality must be text',
            });
        }
        const safeStakes = stakes.slice(0, 40);
        const safeNotes = isBlank(notes) ? null : notes.slice(0, 1000);
        const safeGameQuality = isBlank(game_quality) ? null : game_quality.slice(0, 40);

        // Validate game type
        const validGameTypes = ['nlh', 'plo', 'plo8', 'mixed', 'stud', 'razz', 'omaha', 'other'];
        if (!validGameTypes.includes(game_type)) {
            return res.status(400).json({
                success: false, error: 'Invalid game type',
                valid: validGameTypes
            });
        }

        // Verify venue exists (also fetch coordinates for geo-check)
        const { data: venue, error: venueError } = await getSupabase()
            .from('poker_venues')
            .select('id, name, latitude, longitude')
            .eq('id', parseInt(venue_id))
            .maybeSingle();

        if (venueError || !venue) {
            return res.status(404).json({ success: false, error: 'Venue not found' });
        }

        // ── SERVER-SIDE GEO-VERIFICATION ─────────────────────────────────────────
        // If the client sends reporter coordinates, verify they are within 1 mile.
        // This is the server-side backstop; the client already enforces 0.5 mi.
        // We skip the check if the venue itself has no coordinates (rare edge case).
        if (reporter_lat != null && reporter_lng != null && venue.latitude && venue.longitude) {
            const dist = haversineServerMiles(
                parseFloat(reporter_lat), parseFloat(reporter_lng),
                venue.latitude, venue.longitude
            );
            if (dist > GEO_SERVER_RADIUS_MILES) {
                console.warn(`[GEO_RESTRICTED] User ${user.id} tried to report at ${venue.name} from ${dist.toFixed(2)} mi away`);
                return res.status(403).json({
                    success: false,
                    error: 'GEO_RESTRICTED',
                    message: `You must be at the venue to report a live game. You are ${dist.toFixed(1)} miles away from ${venue.name}.`,
                    distance_miles: dist,
                    required_miles: GEO_SERVER_RADIUS_MILES,
                });
            }
        }

        // Use the report_live_game function
        const { data: gameId, error: reportError } = await getSupabase().rpc('report_live_game', {
            p_venue_id: parseInt(venue_id),
            p_user_id: user.id,
            p_game_type: game_type,
            p_stakes: safeStakes,
            p_seats_open: parseInt(seats_open),
            p_waitlist_size: parseInt(waitlist_size),
            p_table_count: parseInt(table_count),
            p_notes: safeNotes,
            p_game_quality: safeGameQuality
        });

        if (reportError) {
            console.warn('Error reporting live game:', reportError);
            return res.status(500).json({ success: false, error: 'Failed to report game' });
        }

        // Fetch the created/updated game
        const { data: game, error: fetchError } = await getSupabase()
            .from('live_games')
            .select(PUBLIC_LIVE_GAME_COLUMNS)
            .eq('id', gameId)
            .maybeSingle();

        if (fetchError) {
            console.warn('Error fetching reported game:', fetchError);
        }

        return res.status(201).json({
            success: true,
            game: game || { id: gameId },
            message: 'Game reported successfully'
        });

    } catch (error) {
        try { reportApiError(error, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('Live games POST error:', error);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
