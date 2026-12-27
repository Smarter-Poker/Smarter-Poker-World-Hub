/**
 * GET/POST /api/growth/home-city
 * Persist a new player's city and return nearby rooms, public home games and tournaments.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { cleanCityName, cleanRegion } from '../../../src/lib/growth/cityWelcome.mjs';

async function reverseCity(lat, lng) {
    const url = `https://nominatim.openstreetmap.org/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&format=json&zoom=10`;
    const res = await fetch(url, {
        headers: { Accept: 'application/json', 'User-Agent': 'Smarter.Poker city welcome (https://smarter.poker)' },
        signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const body = await res.json().catch(() => null);
    const address = body?.address || {};
    const city = cleanCityName(address.city || address.town || address.village || address.hamlet || '');
    const state = cleanRegion(address.state || address.region || '');
    return city ? { city, state } : null;
}

async function nearby(supabase, city, state) {
    let venuesQuery = supabase
        .from('poker_venues')
        .select('id, name, city, state, slug')
        .eq('is_active', true)
        .ilike('city', city)
        .limit(8);
    if (state) venuesQuery = venuesQuery.ilike('state', state);
    const { data: venues, error: venueError } = await venuesQuery;
    if (venueError) throw venueError;

    let gamesQuery = supabase
        .from('home_game_groups')
        .select('id, name, slug, city, state')
        .eq('is_active', true)
        .eq('is_private', false)
        .ilike('city', city)
        .limit(8);
    if (state) gamesQuery = gamesQuery.ilike('state', state);
    const { data: games, error: gameError } = await gamesQuery;
    if (gameError) throw gameError;

    const venueIds = (venues || []).map((v) => v.id).filter(Boolean);
    let tournaments = [];
    if (venueIds.length > 0) {
        const { data, error } = await supabase
            .from('venue_daily_tournaments')
            .select('id, venue_id, venue_name, tournament_name, start_time, buy_in, day_of_week')
            .in('venue_id', venueIds.slice(0, 8)) // in-list: bounded by the nearby venue limit of 8
            .eq('is_active', true)
            .limit(12);
        if (error) throw error;
        tournaments = data || [];
    }

    return {
        venues: venues || [],
        homeGames: games || [],
        tournaments,
    };
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, req.method === 'GET' ? LIMITS.read : LIMITS.write)) return;

    let supabase;
    try {
        supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, requireServiceRoleKey('growth/home-city'));
    } catch (error) {
        return sendServiceKeyMissing(res, error);
    }

    const { user, error: authError, status } = await getServerUserWithFallback(req, supabase);
    if (status === 503) return res.status(503).json({ error: 'Your Session Could Not Be Checked. Please Try Again.' });
    if (authError || !user) return res.status(401).json({ error: 'Please Sign In' });

    if (req.method === 'GET') {
        const lat = Number(req.query.lat);
        const lng = Number(req.query.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
            const located = await reverseCity(lat, lng);
            return res.status(200).json(located || { city: null, state: null });
        }
        const { data: profile, error } = await supabase
            .from('profiles')
            .select('city, state')
            .eq('id', user.id)
            .maybeSingle();
        if (error) return res.status(503).json({ error: 'Your City Could Not Be Read.' });
        const { data: welcome } = await supabase
            .from('growth_city_welcome')
            .select('skipped_at, saved_at')
            .eq('user_id', user.id)
            .maybeSingle();
        const city = cleanCityName(profile?.city || '');
        const nearbyRows = city ? await nearby(supabase, city, cleanRegion(profile?.state || '')).catch(() => null) : { venues: [], homeGames: [], tournaments: [] };
        return res.status(200).json({
            city: profile?.city || null,
            state: profile?.state || null,
            skipped: Boolean(welcome?.skipped_at),
            nearby: nearbyRows,
        });
    }

    const skip = req.body?.skip === true;
    const city = skip ? null : cleanCityName(req.body?.city);
    const state = skip ? null : cleanRegion(req.body?.state || '');
    if (!skip && !city) return res.status(400).json({ error: 'Enter A City Name.' });

    const { data, error } = await supabase.rpc('fn_growth_save_home_city', {
        p_user: user.id,
        p_city: city,
        p_state: state,
        p_skip: skip,
    });
    if (error || data?.ok === false) return res.status(503).json({ error: 'Your City Could Not Be Saved. Please Try Again.' });
    const nearbyRows = city ? await nearby(supabase, city, state).catch(() => ({ venues: [], homeGames: [], tournaments: [] })) : null;
    return res.status(200).json({ ok: true, ...data, nearby: nearbyRows });
}
