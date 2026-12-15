/**
 * PUBLIC LIVE CLUB COMMANDER FREEROLLS FEED
 * GET /api/freerolls/live?state=&city=&venue_id=&q=&limit=50
 *
 * Serves publicly listed (`is_public = true`) live cardroom & club freerolls
 * managed through Club Commander for World Hub (/freerolls), Poker Near Me,
 * and the dynamic iCalendar (.ics) feed.
 *
 * Privacy invariants:
 *   1. Venue metadata passes through redactPublicVenue() and safeImageUrl().
 *   2. Qualification count queries select ONLY freeroll_id where
 *      is_qualified = true AND is_alternate = false -- never reading or
 *      returning player_id, player_name, notes, or any player PII.
 *   3. Server key resolution uses serviceRoleKeyOrNull() and NEVER falls back
 *      to NEXT_PUBLIC_SUPABASE_ANON_KEY. Missing DB env vars in offline test
 *      builds degrade cleanly to an empty feed.
 */
import { serviceRoleKeyOrNull } from '../../../src/lib/server/serviceRoleKey.js';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit.js';
import { redactPublicVenue } from '../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import imageHosts from '../../../src/lib/security/imageHosts.js';

const { safeImageUrl } = imageHosts;

export const LIVE_FREEROLL_STATUSES = Object.freeze([
  'upcoming',
  'qualifying',
  'running',
  'closed',
]);

const US_STATE_NAME_TO_CODE = Object.freeze({
  alabama: 'AL', alaska: 'AK', arizona: 'AZ', arkansas: 'AR', california: 'CA',
  colorado: 'CO', connecticut: 'CT', delaware: 'DE', florida: 'FL', georgia: 'GA',
  hawaii: 'HI', idaho: 'ID', illinois: 'IL', indiana: 'IN', iowa: 'IA',
  kansas: 'KS', kentucky: 'KY', louisiana: 'LA', maine: 'ME', maryland: 'MD',
  massachusetts: 'MA', michigan: 'MI', minnesota: 'MN', mississippi: 'MS', missouri: 'MO',
  montana: 'MT', nebraska: 'NE', nevada: 'NV', 'new hampshire': 'NH', 'new jersey': 'NJ',
  'new mexico': 'NM', 'new york': 'NY', 'north carolina': 'NC', 'north dakota': 'ND', ohio: 'OH',
  oklahoma: 'OK', oregon: 'OR', pennsylvania: 'PA', 'rhode island': 'RI', 'south carolina': 'SC',
  'south dakota': 'SD', tennessee: 'TN', texas: 'TX', utah: 'UT', vermont: 'VT',
  virginia: 'VA', washington: 'WA', 'west virginia': 'WV', wisconsin: 'WI', wyoming: 'WY',
  'district of columbia': 'DC',
});

function scalarParam(val) {
  if (val == null) return '';
  if (Array.isArray(val)) return val.length > 0 ? String(val[0] ?? '').trim() : '';
  if (typeof val === 'object') return '';
  return String(val).trim();
}

function normalizeStateToken(raw) {
  const cleaned = String(raw || '').trim();
  if (!cleaned) return '';
  if (cleaned.length === 2) return cleaned.toUpperCase();
  const mapped = US_STATE_NAME_TO_CODE[cleaned.toLowerCase()];
  return mapped || cleaned.toUpperCase();
}

function sanitizeHttpsUrl(raw) {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  return null;
}

export function sanitizeSponsor(rawSettings) {
  const settings = rawSettings && typeof rawSettings === 'object' ? rawSettings : {};
  const candidate = settings.sponsor;
  if (!candidate) return null;
  if (typeof candidate === 'string') {
    const name = candidate.trim();
    return name ? { name, tagline: null, logo_url: null, url: null } : null;
  }
  if (typeof candidate !== 'object' || Array.isArray(candidate)) return null;
  if (candidate.enabled === false) return null;
  const name = String(candidate.name || '').trim();
  if (!name) return null;
  const tagline = String(candidate.tagline || '').trim() || null;
  const logoUrl = safeImageUrl(candidate.logo_url || candidate.logoUrl || '') || null;
  const url = sanitizeHttpsUrl(candidate.url || candidate.website || '');
  return {
    name,
    tagline,
    logo_url: logoUrl,
    url,
  };
}

export function sanitizeWinnerSpotlight(fr, venue = null) {
  const recap = fr?.winner_recap_payload;
  if (!recap || typeof recap !== 'object' || Array.isArray(recap)) return null;

  const basePool = Math.max(0, Number(fr?.prize_pool) || 0);
  const progressiveAccrued = Math.max(0, Number(fr?.progressive_pool_accrued) || 0);
  const effectivePool = Math.round((basePool + progressiveAccrued) * 100) / 100;

  const rawWinners = Array.isArray(recap.winners_summary)
    ? recap.winners_summary
    : Array.isArray(recap.winners)
      ? recap.winners
      : Array.isArray(recap.top_finishers)
        ? recap.top_finishers
        : [];

  const topFinishers = rawWinners
    .slice(0, 3)
    .map((entry, idx) => {
      if (!entry || typeof entry !== 'object') return null;
      const name = String(entry.player_name || entry.display_name || entry.name || '').trim();
      if (!name) return null;
      return {
        place: Number(entry.finish_position ?? entry.place ?? entry.finish ?? idx + 1) || (idx + 1),
        player_name: name,
        payout: Math.max(0, Number(entry.payout_amount ?? entry.payout ?? entry.prize ?? entry.amount ?? 0) || 0),
      };
    })
    .filter(Boolean);

  const championName = String(
    recap.champion_name ||
    recap.winner_name ||
    recap.first_place_name ||
    topFinishers[0]?.player_name ||
    ''
  ).trim();

  if (!championName) return null;

  const winningPayout = Math.max(
    0,
    Number(
      recap.champion_payout ??
      recap.first_place_prize ??
      recap.winning_payout ??
      recap.prize_amount ??
      topFinishers[0]?.payout ??
      effectivePool
    ) || 0
  );

  const entrantsCount = Math.max(
    0,
    Number(
      recap.total_field ??
      recap.entrants_count ??
      recap.field_size ??
      recap.total_entries ??
      0
    ) || 0
  );
  const completedAt = recap.completed_at || recap.generated_at || fr.scheduled_date || null;
  const headline = String(recap.headline || recap.summary || '').trim() || null;

  return {
    id: fr.id,
    venue_id: fr.venue_id ?? null,
    freeroll_name: fr.name || 'Club Event',
    scheduled_date: fr.scheduled_date || null,
    completed_at: completedAt,
    effective_prize_pool: effectivePool,
    prize_description: fr.prize_description || null,
    champion_name: championName,
    winning_payout: winningPayout,
    entrants_count: entrantsCount,
    headline,
    top_finishers: topFinishers,
    public_standings_url: `/commander/freerolls/public/${encodeURIComponent(fr.id)}`,
    pnm_venue_url: venue
      ? `/hub/venues/${encodeURIComponent(venue.slug || venue.id)}`
      : '/hub/poker-near-me/lobby',
    venue,
  };
}

export function formatQualificationLabel(fr) {
  const type = String(fr?.qualification_type || 'open').toLowerCase();
  const threshold = Number(fr?.qualification_threshold) || 0;
  const period = String(fr?.qualification_period || '').trim();
  const periodSuffix = period && period !== 'custom'
    ? ` (${period.charAt(0).toUpperCase()}${period.slice(1)})`
    : '';

  if (type === 'open') return 'Open Entry';
  if (type === 'cash_hours') {
    return threshold > 0 ? `${threshold} Cash Hours Required${periodSuffix}` : `Cash Hours Qualifier${periodSuffix}`;
  }
  if (type === 'tournament_points') {
    return threshold > 0 ? `${threshold} Tournament Points Required${periodSuffix}` : `Tournament Points Qualifier${periodSuffix}`;
  }
  if (type === 'hybrid') {
    return threshold > 0 ? `${threshold} Hours Or Points Required${periodSuffix}` : `Hybrid Hours + Points Qualifier${periodSuffix}`;
  }
  if (type === 'high_hand') return `High-Hand Winner Qualifier${periodSuffix}`;
  if (type === 'vip_tier') return `VIP Tier Invitational${periodSuffix}`;
  if (type === 'new_player') return 'New Member Welcome Event';
  if (fr?.qualification_rules_text) return String(fr.qualification_rules_text).trim();
  return threshold > 0 ? `${threshold} Qualification Credits${periodSuffix}` : 'Club Qualifier';
}

async function resolveDefaultSupabase() {
  const url = String(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || '').trim();
  if (!url) return null;
  const serverKey = serviceRoleKeyOrNull('freerolls/live');
  if (!serverKey) return null;
  try {
    const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
    return createClient(url, serverKey);
  } catch (err) {
    if (err && err.code === 'ERR_MODULE_NOT_FOUND') {
      return null;
    }
    throw err;
  }
}

async function safeReportApiError(err, context) {
  try {
    const reporter = await import('../../../src/lib/apiErrorHandler.js');
    if (typeof reporter.reportApiError === 'function') {
      reporter.reportApiError(err, context);
      return;
    }
  } catch (_) {
    /* Isolated raw-ESM test runner fallback */
  }
  console.error('[API Error]', {
    route: context?.route || '/api/freerolls/live',
    method: context?.method || 'GET',
    name: err?.name || 'Error',
    message: err?.message || String(err),
  });
}

export async function fetchLiveCommanderFreerolls(
  rawParams = {},
  { getSupabase = resolveDefaultSupabase } = {}
) {
  const stateFilter = normalizeStateToken(scalarParam(rawParams.state));
  const cityFilter = scalarParam(rawParams.city).toLowerCase();
  const venueIdRaw = scalarParam(rawParams.venue_id);
  const searchQuery = scalarParam(rawParams.q).toLowerCase();
  const parsedLimit = Number.parseInt(scalarParam(rawParams.limit) || '50', 10);
  const boundedLimit = Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 50, 1), 100);

  let venueIdNum = null;
  if (venueIdRaw) {
    if (!/^\d+$/.test(venueIdRaw)) {
      return { freerolls: [], count: 0, winner_spotlights: [], configured: true };
    }
    venueIdNum = Number.parseInt(venueIdRaw, 10);
    if (!Number.isFinite(venueIdNum) || venueIdNum <= 0) {
      return { freerolls: [], count: 0, winner_spotlights: [], configured: true };
    }
  }

  const supabase = typeof getSupabase === 'function' ? await getSupabase() : getSupabase;
  if (!supabase) {
    return { freerolls: [], count: 0, winner_spotlights: [], configured: false };
  }

  const hasPostFilter = Boolean(stateFilter || cityFilter || searchQuery);
  const dbFetchCap = hasPostFilter ? 250 : boundedLimit;

  let frQuery = supabase
    .from('commander_freerolls')
    .select(
      'id, venue_id, name, description, qualification_type, qualification_threshold, qualification_period, qualification_game_types, qualification_min_stakes, qualification_rules_text, qualification_start, qualification_end, scheduled_date, prize_pool, progressive_pool_accrued, prize_description, max_qualifiers, status, is_public, winner_recap_payload, sponsor_impressions, sponsor_clicks, settings'
    )
    .eq('is_public', true)
    .in('status', ['upcoming', 'qualifying', 'running', 'closed']);

  if (venueIdNum !== null) {
    frQuery = frQuery.eq('venue_id', venueIdNum);
  }

  const { data: rawFreerolls, error: frError } = await frQuery
    .order('scheduled_date', { ascending: true })
    .limit(dbFetchCap);

  if (frError) {
    throw new Error(`commander_freerolls query failed: ${frError.message}`);
  }

  const rows = Array.isArray(rawFreerolls) ? rawFreerolls : [];

  // Also fetch up to 6 recent completed public freerolls with winner_recap_payload
  let spotlightQuery = supabase
    .from('commander_freerolls')
    .select(
      'id, venue_id, name, scheduled_date, prize_pool, progressive_pool_accrued, prize_description, status, is_public, winner_recap_payload, sponsor_impressions, sponsor_clicks, settings'
    )
    .eq('is_public', true)
    .eq('status', 'completed');

  if (venueIdNum !== null) {
    spotlightQuery = spotlightQuery.eq('venue_id', venueIdNum);
  }
  if (typeof spotlightQuery.not === 'function') {
    spotlightQuery = spotlightQuery.not('winner_recap_payload', 'is', null);
  }

  let rawSpotlights = [];
  try {
    const { data: spRows, error: spError } = await spotlightQuery
      .order('scheduled_date', { ascending: false })
      .limit(24);
    if (!spError && Array.isArray(spRows)) {
      rawSpotlights = spRows.filter((r) => r && r.winner_recap_payload != null);
    }
  } catch (_) {
    rawSpotlights = [];
  }

  if (rows.length === 0 && rawSpotlights.length === 0) {
    return { freerolls: [], count: 0, winner_spotlights: [], configured: true };
  }

  // Batch fetch venue metadata for all referenced venue_ids (live + spotlights)
  const venueIds = [...new Set(
    [...rows, ...rawSpotlights]
      .map((r) => Number(r?.venue_id))
      .filter((id) => Number.isInteger(id) && id > 0)
  )];

  const venueById = new Map();
  const suppressedVenueIds = new Set();

  if (venueIds.length > 0) {
    for (let start = 0; start < venueIds.length; start += 100) {
      const { data: venueRows, error: venueError } = await supabase
        .from('poker_venues')
        .select('id, name, city, state, slug, logo_url, address, source, data_quality, is_active, is_suppressed')
        .in('id', venueIds.slice(start, start + 100));

      if (venueError) {
        throw new Error(`poker_venues query failed: ${venueError.message}`);
      }

      for (const rawVenue of Array.isArray(venueRows) ? venueRows : []) {
        const vid = Number(rawVenue?.id);
        if (!Number.isInteger(vid)) continue;
        if (rawVenue.is_suppressed === true || rawVenue.is_active === false) {
          suppressedVenueIds.add(vid);
          continue;
        }
        const redacted = redactPublicVenue(rawVenue);
        venueById.set(vid, {
          id: redacted.id,
          name: redacted.name || null,
          city: redacted.city || null,
          state: redacted.state || null,
          slug: redacted.slug || null,
          logo_url: safeImageUrl(redacted.logo_url) || null,
          address: redacted.address || null,
        });
      }
    }
  }

  // Filter rows by venue suppression + optional state / city / q filters
  const filteredRows = [];
  for (const fr of rows) {
    if (!fr || !fr.id) continue;
    if (fr.is_public === false) continue;
    const vid = Number(fr.venue_id);
    if (Number.isInteger(vid) && suppressedVenueIds.has(vid)) continue;

    const venue = Number.isInteger(vid) ? venueById.get(vid) || null : null;

    if (stateFilter) {
      const venueStateNorm = normalizeStateToken(venue?.state || '');
      if (!venueStateNorm || venueStateNorm !== stateFilter) continue;
    }

    if (cityFilter) {
      const venueCityNorm = String(venue?.city || '').trim().toLowerCase();
      if (!venueCityNorm || !venueCityNorm.includes(cityFilter)) continue;
    }

    if (searchQuery) {
      const haystack = [
        fr.name,
        fr.description,
        venue?.name,
        venue?.city,
        venue?.state,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchQuery)) continue;
    }

    filteredRows.push({ fr, venue });
    if (filteredRows.length >= boundedLimit) break;
  }

  // Build winner spotlights (up to 6 recent completed public freerolls with non-null winner_recap_payload)
  const winnerSpotlights = [];
  for (const fr of rawSpotlights) {
    if (!fr || !fr.id || fr.is_public === false) continue;
    const vid = Number(fr.venue_id);
    if (Number.isInteger(vid) && suppressedVenueIds.has(vid)) continue;
    const venue = Number.isInteger(vid) ? venueById.get(vid) || null : null;

    if (stateFilter) {
      const venueStateNorm = normalizeStateToken(venue?.state || '');
      if (!venueStateNorm || venueStateNorm !== stateFilter) continue;
    }
    if (cityFilter) {
      const venueCityNorm = String(venue?.city || '').trim().toLowerCase();
      if (!venueCityNorm || !venueCityNorm.includes(cityFilter)) continue;
    }
    if (searchQuery) {
      const haystack = [fr.name, venue?.name, venue?.city, venue?.state]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(searchQuery)) continue;
    }

    const spotlight = sanitizeWinnerSpotlight(fr, venue);
    if (spotlight) {
      winnerSpotlights.push(spotlight);
      if (winnerSpotlights.length >= 6) break;
    }
  }

  if (filteredRows.length === 0) {
    return { freerolls: [], count: 0, winner_spotlights: winnerSpotlights, configured: true };
  }

  // Batch count qualified non-alternate seats WITHOUT reading any player PII
  // Paginate .range(offset, offset + 999) per chunk to avoid silent 1000-row PostgREST truncation.
  const freerollIds = filteredRows.map(({ fr }) => fr.id);
  const qualifiedCounts = new Map();
  const QUAL_PAGE_SIZE = 1000;

  for (let start = 0; start < freerollIds.length; start += 100) {
    const chunkIds = freerollIds.slice(start, start + 100);
    let offset = 0;
    while (true) {
      let qualQuery = supabase
        .from('commander_freeroll_qualifications')
        .select('freeroll_id')
        .in('freeroll_id', chunkIds)
        .eq('is_qualified', true)
        .eq('is_alternate', false);

      const hasRange = typeof qualQuery.range === 'function';
      if (hasRange) {
        qualQuery = qualQuery.range(offset, offset + QUAL_PAGE_SIZE - 1);
      }

      const { data: qualRows, error: qualError } = await qualQuery;

      if (qualError) {
        throw new Error(`commander_freeroll_qualifications query failed: ${qualError.message}`);
      }

      const batch = Array.isArray(qualRows) ? qualRows : [];
      for (const qr of batch) {
        const fid = qr?.freeroll_id;
        if (!fid) continue;
        qualifiedCounts.set(fid, (qualifiedCounts.get(fid) || 0) + 1);
      }

      if (!hasRange || batch.length < QUAL_PAGE_SIZE) {
        break;
      }
      offset += QUAL_PAGE_SIZE;
    }
  }

  const freerolls = filteredRows.map(({ fr, venue }) => {
    const basePool = Math.max(0, Number(fr.prize_pool) || 0);
    const progressiveAccrued = Math.max(0, Number(fr.progressive_pool_accrued) || 0);
    const effectivePool = Math.round((basePool + progressiveAccrued) * 100) / 100;
    const qualSummary = {
      qualification_type: fr.qualification_type || 'open',
      qualification_threshold: Number(fr.qualification_threshold) || 0,
      qualification_period: fr.qualification_period || null,
      qualification_start: fr.qualification_start || null,
      qualification_end: fr.qualification_end || null,
      qualification_min_stakes: fr.qualification_min_stakes || null,
      qualification_game_types: Array.isArray(fr.qualification_game_types) ? fr.qualification_game_types : [],
      qualification_rules_text: fr.qualification_rules_text || null,
      label: formatQualificationLabel(fr),
    };
    const sponsor = sanitizeSponsor(fr.settings);
    const rawDurationHours = Number(
      fr?.settings?.tournament_config?.duration_hours ?? fr?.settings?.duration_hours
    );
    const durationHours = Number.isFinite(rawDurationHours) && rawDurationHours > 0
      ? rawDurationHours
      : null;
    const publicStandingsUrl = `/commander/freerolls/public/${encodeURIComponent(fr.id)}`;
    const calendarIcsUrl = fr.venue_id
      ? `/api/calendar/freerolls.ics?venue_id=${encodeURIComponent(fr.venue_id)}`
      : '/api/calendar/freerolls.ics';
    const pnmVenueUrl = venue
      ? `/hub/venues/${encodeURIComponent(venue.slug || venue.id)}`
      : '/hub/poker-near-me/lobby';

    return {
      id: fr.id,
      venue_id: fr.venue_id ?? null,
      name: fr.name || 'Club Event',
      description: fr.description || null,
      status: fr.status || 'upcoming',
      scheduled_date: fr.scheduled_date || null,
      duration_hours: durationHours,
      prize_pool: basePool,
      progressive_pool_accrued: progressiveAccrued,
      effective_prize_pool: effectivePool,
      prize_description: fr.prize_description || null,
      max_qualifiers: fr.max_qualifiers ?? null,
      qualified_count: qualifiedCounts.get(fr.id) || 0,
      qualification_type: qualSummary.qualification_type,
      qualification_threshold: qualSummary.qualification_threshold,
      qualification_period: qualSummary.qualification_period,
      qualification_end: qualSummary.qualification_end,
      qualification_rules_text: qualSummary.qualification_rules_text,
      qualification_summary: qualSummary,
      sponsor,
      sponsor_impressions: Math.max(0, Number(fr.sponsor_impressions) || 0),
      sponsor_clicks: Math.max(0, Number(fr.sponsor_clicks) || 0),
      public_standings_url: publicStandingsUrl,
      calendar_ics_url: calendarIcsUrl,
      pnm_venue_url: pnmVenueUrl,
      venue,
    };
  });

  return {
    freerolls,
    count: freerolls.length,
    winner_spotlights: winnerSpotlights,
    configured: true,
  };
}

export function createLiveFreerollsHandler({ getSupabase = resolveDefaultSupabase } = {}) {
  return async function liveFreerollsHandler(req, res) {
    if (req?.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.read)) {
      return;
    }

    try {
      const result = await fetchLiveCommanderFreerolls(req?.query || {}, { getSupabase });
      res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
      const data = {
        freerolls: result.freerolls,
        count: result.count,
      };
      if (result.configured) {
        data.winner_spotlights = Array.isArray(result.winner_spotlights) ? result.winner_spotlights : [];
      }
      return res.status(200).json({
        success: true,
        data,
      });
    } catch (err) {
      await safeReportApiError(err, { route: '/api/freerolls/live', method: req?.method || 'GET' });
      res.setHeader('Cache-Control', 'private, no-store');
      return res.status(500).json({
        success: false,
        error: 'Failed to load live club freerolls',
      });
    }
  };
}

export default createLiveFreerollsHandler();
