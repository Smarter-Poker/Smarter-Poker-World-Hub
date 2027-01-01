import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { redactPublicVenue } from '../../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import { searchTerm } from '../../../../src/lib/security/postgrestInput.mjs';

/**
 * Public AI Agent Venues API
 * GET /api/ai/venues?query=Bellagio&state=NV&city=Las+Vegas&limit=20
 *
 * Clean, structured endpoint optimized for tool-calling agents, ChatGPT actions,
 * and autonomous LLM search bots without browser cookies or session overhead.
 *
 * [2026-12-10] This route reads with the service role and returned every
 * venue's street address and phone, so it published what
 * publicVenuePrivacy.mjs withholds everywhere else: the address and phone of
 * an unverified self-registered listing. Each row now goes through
 * redactPublicVenue (source and data_quality are selected only to decide
 * that, and are not returned). The search text went into an or() filter as
 * typed, which let a caller add conditions on columns this route never
 * selects; it is reduced to a plain search term first.
 */
let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('ai/venues/index');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  // A public read with no limit at all until 2026-12-10 (WH-E2).
  if (!applyRateLimit(req, res, LIMITS.read)) return;
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, error: 'Method Not Allowed' });
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400');

  const { query, state, city, limit = '20' } = req.query;
  const parsedLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 1), 100);

  try {
    let q = getSupabase()
      .from('poker_venues')
      .select('id, name, venue_type, city, state, address, phone, poker_tables, logo_url, source, data_quality')
      // Published rows only, and never a Home Game group's Club Commander row: the group's own page decides who sees it.
      .eq('is_active', true)
      .eq('is_suppressed', false)
      .is('home_group_id', null)
      .order('name', { ascending: true })
      .limit(parsedLimit);

    const stateTerm = searchTerm(Array.isArray(state) ? state[0] : state, 40);
    if (stateTerm) {
      q = q.ilike('state', stateTerm);
    }

    const cityTerm = searchTerm(Array.isArray(city) ? city[0] : city);
    if (cityTerm) {
      q = q.ilike('city', `%${cityTerm}%`);
    }

    const queryTerm = searchTerm(Array.isArray(query) ? query[0] : query);
    if (queryTerm) {
      // Name and city only: matching on address would tell a caller whether a
      // withheld address contains their text.
      q = q.or(`name.ilike.%${queryTerm}%,city.ilike.%${queryTerm}%`);
    }

    const { data, error } = await q;

    if (error) {
      return res.status(500).json({ success: false, error: 'Venue search is unavailable' });
    }

    const venues = (data || []).map(redactPublicVenue).map((v) => {
      const vid = String(v.id);
      const tables = v.poker_tables != null ? v.poker_tables : null;
      const ogParams = new URLSearchParams({
        id: vid,
        name: v.name || '',
        city: v.city || '',
        state: v.state || '',
        type: v.venue_type || '',
        tables: tables ? String(tables) : '',
      });

      return {
        id: vid,
        name: v.name,
        venueType: v.venue_type,
        city: v.city,
        state: v.state,
        address: v.address,
        phone: v.phone,
        tablesCount: tables,
        url: `https://smarter.poker/hub/venues/${encodeURIComponent(vid)}`,
        ogImageUrl: `https://smarter.poker/api/og/venue-card?${ogParams.toString()}`,
      };
    });

    return res.status(200).json({
      success: true,
      count: venues.length,
      data: venues,
    });
  } catch (_err) {
    if (sendServiceKeyMissing(res, _err)) return;
    return res.status(500).json({ success: false, error: 'Venue search is unavailable' });
  }
}
