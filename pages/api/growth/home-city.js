/**
 * GET/POST /api/growth/home-city
 * The caller's own city, and the rooms, tournaments and public home games in it.
 *   GET                         the saved city and what is nearby
 *   POST { city, state }        save it
 *   POST { skip: true }         never ask again
 *   POST { lat, lng }           name the city at a position; nothing is saved
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { cleanCityName, cleanRegion } from '../../../src/lib/growth/cityWelcome.mjs';
import { nightsNearTown } from '../../../src/lib/home-games/importServer.mjs';
import { isListedRoom } from '../../../src/lib/poker-near-me/listedRooms.mjs';
import { nextTournamentsAt, requestOrigin } from '../../../src/lib/poker-near-me/intentPagesServer.mjs';
import { roomsAround } from '../../../src/lib/poker-near-me/tonightNearTown.mjs';

const SHOWN = 8;

/** The position leaves here rounded to about a kilometre: enough to name a city, not a home. */
async function cityAt(lat, lng) {
    const query = new URLSearchParams({ lat: lat.toFixed(2), lon: lng.toFixed(2), format: 'json', zoom: '10' });
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${query}`, {
        headers: { Accept: 'application/json', 'Accept-Language': 'en-US,en', 'User-Agent': 'SmarterPoker/1.0' },
        signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const address = (await res.json().catch(() => null))?.address || {};
    const city = cleanCityName(address.city || address.town || address.village || address.hamlet || '');
    return city ? { city, state: cleanRegion(address.state || address.region || '') } : null;
}

async function nearby(supabase, city, state, origin) {
    // Both values passed cleanCityName / cleanRegion, which refuse the pattern characters % _ and *.
    let venuesQuery = supabase
        .from('poker_venues')
        .select('id, name, city, state, is_active, is_suppressed, canonical_venue_id, source, data_quality, venue_type')
        .eq('is_active', true)
        .ilike('city', city)
        .limit(80);
    if (state) venuesQuery = venuesQuery.ilike('state', state);
    let gamesQuery = supabase
        .from('home_game_groups')
        .select('id, name, slug, city, state')
        .eq('is_active', true)
        .eq('is_private', false)
        .ilike('city', city)
        .limit(SHOWN);
    if (state) gamesQuery = gamesQuery.ilike('state', state);
    const [venues, games, bars] = await Promise.all([venuesQuery, gamesQuery,
        // An extra: the rooms are still worth showing when this cannot be read.
        nightsNearTown(supabase, { city, state: state || undefined, limit: SHOWN }).catch(() => null)]);
    if (venues.error) throw venues.error;
    if (games.error) throw games.error;

    // A suburb with no card room of its own is still near some: show those, with the miles.
    const own = (venues.data || []).filter(isListedRoom);
    const rooms = (own.length ? own : await roomsAround(supabase, { city, state }, 50).catch(() => [])).slice(0, SHOWN);
    // The next ones to start, in order, each with its own page. The same list as the city pages.
    const tournaments = (await nextTournamentsAt({ origin, venues: rooms, limit: SHOWN }))
        ?.map(({ href, name, room, when }) => ({ id: href, href, name, room, when }));
    return {
        venues: rooms.map(({ id, name, miles }) => ({ id, name, ...(Number.isInteger(miles) && { miles }) })),
        homeGames: (games.data || []).filter((game) => game.slug).map(({ id, name, slug }) => ({ id, name, slug })),
        tournaments: tournaments ?? null,
        barNights: bars && bars.map(({ id, title, when, miles }) => ({ id, name: title, when, miles: miles ?? null })),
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

    // `nearby: null` means it could not be read, never that nothing is there.
    const lookAround = (city, state) => nearby(supabase, city, state, requestOrigin(req)).catch((error) => {
        console.warn('[home-city] nearby read failed:', error?.message || error);
        return null;
    });

    if (req.method === 'GET') {
        const [profile, welcome] = await Promise.all([
            supabase.from('profiles').select('city, state').eq('id', user.id).maybeSingle(),
            supabase.from('growth_city_welcome').select('skipped_at').eq('user_id', user.id).maybeSingle(),
        ]);
        if (profile.error || welcome.error) return res.status(503).json({ error: 'Your City Could Not Be Read. Please Try Again.' });
        const city = cleanCityName(profile.data?.city || '');
        const state = cleanRegion(profile.data?.state || '');
        return res.status(200).json({
            city: profile.data?.city || null,
            state: profile.data?.state || null,
            skipped: Boolean(welcome.data?.skipped_at),
            nearby: city ? await lookAround(city, state) : null,
        });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    if ('lat' in body || 'lng' in body) {
        const { lat, lng } = body;
        if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
            return res.status(400).json({ error: 'That Location Could Not Be Read.' });
        }
        const found = await cityAt(lat, lng).catch(() => null);
        if (!found) return res.status(502).json({ error: 'Your City Could Not Be Found From Your Location. Enter It Instead.' });
        return res.status(200).json(found);
    }

    const skip = body.skip === true;
    const city = skip ? null : cleanCityName(body.city);
    const state = skip ? null : cleanRegion(body.state || '');
    if (!skip && !city) return res.status(400).json({ error: 'Enter A City Name.' });

    const { data, error } = await supabase.rpc('fn_growth_save_home_city', {
        p_user: user.id,
        p_city: city,
        p_state: state,
        p_skip: skip,
    });
    if (error || data?.ok !== true) return res.status(503).json({ error: 'Your City Could Not Be Saved. Please Try Again.' });
    return res.status(200).json({ ok: true, city, state, skipped: skip, nearby: city ? await lookAround(city, state) : null });
}
