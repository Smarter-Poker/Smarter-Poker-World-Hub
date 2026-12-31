import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { redactPublicVenue } from '../../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';

/**
 * Public AI Agent Venue Detail API
 * GET /api/ai/venues/[id]
 *
 * Detailed venue retrieval for AI agents and chat assistants.
 *
 * [2026-12-10] The row goes through redactPublicVenue before it is returned:
 * this service-role read published the street address and phone of an
 * unverified self-registered listing, which publicVenuePrivacy.mjs withholds
 * on every other public venue surface. source and data_quality are selected
 * only to decide that.
 */
let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('ai/venues/[id]');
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

  const { id } = req.query;
  if (!id) {
    return res.status(400).json({ success: false, error: 'Missing venue ID' });
  }

  try {
    const isNumeric = /^\d+$/.test(String(id).trim());
    let query = getSupabase()
      .from('poker_venues')
      .select('id, name, venue_type, city, state, address, phone, poker_tables, about, website, logo_url, source, data_quality')
      // Published rows only, and never a Home Game group's Club Commander row: the group's own page decides who sees it.
      .eq('is_active', true)
      .eq('is_suppressed', false)
      .is('home_group_id', null);

    if (isNumeric) {
      query = query.eq('id', parseInt(id, 10));
    } else {
      query = query.eq('id', String(id).trim());
    }

    const { data: row, error } = await query.maybeSingle();

    if (error) {
      return res.status(500).json({ success: false, error: 'Venue lookup is unavailable' });
    }

    if (!row) {
      return res.status(404).json({ success: false, error: 'Venue not found' });
    }
    const data = redactPublicVenue(row);

    const vid = String(data.id);
    const tables = data.poker_tables != null ? data.poker_tables : null;
    const ogParams = new URLSearchParams({
      id: vid,
      name: data.name || '',
      city: data.city || '',
      state: data.state || '',
      type: data.venue_type || '',
      tables: tables ? String(tables) : '',
    });

    const venue = {
      id: vid,
      name: data.name,
      venueType: data.venue_type,
      city: data.city,
      state: data.state,
      address: data.address,
      phone: data.phone,
      tablesCount: tables,
      description: data.about || null,
      website: data.website || null,
      url: `https://smarter.poker/hub/venues/${encodeURIComponent(vid)}`,
      ogImageUrl: `https://smarter.poker/api/og/venue-card?${ogParams.toString()}`,
    };

    return res.status(200).json({
      success: true,
      data: venue,
    });
  } catch (_err) {
    if (sendServiceKeyMissing(res, _err)) return;
    return res.status(500).json({ success: false, error: 'Venue lookup is unavailable' });
  }
}
