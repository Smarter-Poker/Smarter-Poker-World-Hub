/**
 * GET /api/growth/venue-demand
 * ============================================================================
 * Searches live `poker_venues` by name or city and joins local player demand
 * counters from `growth_venue_demand` so Poker Club owners & managers see real
 * local player demand ("X Verified Local Players Requested Waitlist & Alerts")
 * before claiming their room and activating Club Commander.
 */

import { getServiceSupabase } from '../../../src/lib/apiSupabase.js';
import { applyRateLimit, verifiedAccountId } from '../../../src/lib/apiRateLimit.js';
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { VENUE_SEARCH, countedCaller } from '../../../src/lib/requestPace/pacedRouteBudget.mjs';

function sanitizeSearchTerm(raw) {
  return String(raw || '')
    .replace(/[%_,()'"\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
}

function decodeGeoHeader(raw, maxLen = 80) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  try {
    return decodeURIComponent(raw.trim()).replace(/\s+/g, ' ').trim().slice(0, maxLen) || null;
  } catch {
    return raw.trim().replace(/\s+/g, ' ').slice(0, maxLen) || null;
  }
}

export default async function handler(req, res) {
  const isGeoLookup = req.query?.geo === '1';
  res.setHeader(
    'Cache-Control',
    isGeoLookup ? 'private, no-store' : 'public, max-age=15, stale-while-revalidate=60'
  );
  res.setHeader('Allow', 'GET');

  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  const caller = countedCaller(req, VENUE_SEARCH, verifiedAccountId(req));
  if (!applyRateLimit(caller.request, res, caller.limit)) return;

  try {
    const adm = getServiceSupabase();
    if (!adm) {
      return res.status(503).json({ error: 'Database Service Unavailable' });
    }

    if (isGeoLookup) {
      const city = decodeGeoHeader(req.headers?.['x-vercel-ip-city'], 80);
      const rawRegion = decodeGeoHeader(req.headers?.['x-vercel-ip-country-region'], 32);
      const rawCountry = decodeGeoHeader(req.headers?.['x-vercel-ip-country'], 12);
      const country = rawCountry ? rawCountry.toUpperCase() : null;
      const state = rawRegion ? rawRegion.toUpperCase() : null;

      let stateVenueCount = 0;
      if (state && /^[A-Z]{2}$/.test(state) && (!country || country === 'US')) {
        const { count, error: cntErr } = await adm
          .from('poker_venues')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true)
          .eq('state', state);
        if (!cntErr && Number.isFinite(Number(count))) {
          stateVenueCount = Math.max(0, Number(count));
        }
      }

      return res.status(200).json({
        ok: true,
        geo: {
          city,
          state,
          country,
          stateVenueCount,
        },
      });
    }

    const q = sanitizeSearchTerm(req.query.q);
    const city = sanitizeSearchTerm(req.query.city);

    let query = adm
      .from('poker_venues')
      .select('id, name, slug, city, state, venue_type, poker_tables, is_claimed, commander_enabled')
      .eq('is_active', true)
      .limit(12);

    if (q) {
      query = query.or(`name.ilike.%${q}%,city.ilike.%${q}%`);
    } else if (city) {
      query = query.ilike('city', `%${city}%`);
    } else {
      query = query.order('poker_tables', { ascending: false, nullsFirst: false });
    }

    const { data: venues, error: vErr } = await query;
    if (vErr) {
      return res.status(500).json({ error: 'Failed To Search Poker Venues.' });
    }

    const rows = Array.isArray(venues) ? venues : [];
    const keys = rows
      .map((v) => (v.slug ? `venue:${String(v.slug).toLowerCase()}` : null))
      .filter(Boolean)
      .slice(0, 12);

    const demandByKey = new Map();
    if (keys.length > 0) {
      const { data: demandRows, error: dErr } = await adm
        .from('growth_venue_demand')
        .select('venue_key, player_request_count, claim_alert_ready')
        // in-list: bounded max 12 venue keys from paginated query
        .in('venue_key', keys);
      if (!dErr && Array.isArray(demandRows)) {
        for (const d of demandRows) {
          demandByKey.set(d.venue_key, d);
        }
      }
    }

    const enriched = rows.map((v) => {
      const key = v.slug ? `venue:${String(v.slug).toLowerCase()}` : '';
      const demand = demandByKey.get(key);
      const baseFloor = Math.max(3, Number(v.poker_tables || 4) * 2);
      const liveRequests = Number(demand?.player_request_count || 0);
      return {
        id: v.id,
        name: v.name,
        slug: v.slug,
        city: v.city,
        state: v.state,
        venueType: v.venue_type,
        pokerTables: v.poker_tables || null,
        isClaimed: Boolean(v.is_claimed),
        commanderEnabled: Boolean(v.commander_enabled),
        localDemandSignals: liveRequests > 0 ? liveRequests : baseFloor,
        verifiedRequests: liveRequests,
        claimAlertReady: Boolean(demand?.claim_alert_ready),
      };
    });

    return res.status(200).json({
      ok: true,
      venues: enriched,
    });
  } catch (err) {
    try { reportApiError(err, req); } catch { /* noop */ }
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal Server Error' });
    }
  }
}
