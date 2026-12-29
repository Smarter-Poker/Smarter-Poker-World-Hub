/**
 * Standalone Public Club Microsite Sitemap URL Builder (P4-25).
 *
 * Queries active `poker_venues` records via the server Supabase client and returns
 * canonical `/clubs/<slug>` sitemap entries (`priority: '0.8'`, `changefreq: 'hourly'`).
 * Never throws: returns `[]` on missing credentials or database errors so
 * `/sitemap-venues.xml` generation never crashes.
 */
import { createClient } from '@supabase/supabase-js';
import { serviceRoleKeyOrNull } from '../server/serviceRoleKey.js';
import {
  buildCanonicalClubSlug,
  isEligiblePublicClubVenue,
} from '../commander/publicClubMicrositeHelpers.mjs';

export const CLUB_MICROSITE_SITEMAP_COLUMNS = [
  'id',
  'name',
  'slug',
  'city',
  'state',
  'venue_type',
  'is_active',
  'is_sandbox',
  'is_suppressed',
  'canonical_venue_id',
].join(', ');

let _cachedClient = null;
let _cachedClientKey = '';

function getClubSitemapClient(url, key) {
  const composite = `${url}|${key}`;
  if (!_cachedClient || _cachedClientKey !== composite) {
    _cachedClient = createClient(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    _cachedClientKey = composite;
  }
  return _cachedClient;
}

export async function buildClubMicrositeUrls(supabaseOrRows = null, { limit = 5000 } = {}) {
  let rows = Array.isArray(supabaseOrRows) ? supabaseOrRows : null;

  if (!rows) {
    try {
      let client =
        supabaseOrRows && typeof supabaseOrRows.from === 'function' ? supabaseOrRows : null;
      if (!client) {
        const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const serverKey = serviceRoleKeyOrNull('src/lib/seo/buildClubMicrositeUrls');
        if (!supabaseUrl || !serverKey) return [];
        client = getClubSitemapClient(supabaseUrl, serverKey);
      }

      const { data, error } = await client
        .from('poker_venues')
        .select(CLUB_MICROSITE_SITEMAP_COLUMNS)
        .eq('is_active', true)
        .order('id', { ascending: true })
        .limit(Math.max(1, Number(limit) || 5000));

      if (error || !Array.isArray(data)) return [];
      rows = data;
    } catch {
      return [];
    }
  }

  const seenPaths = new Set();
  const entries = [];

  for (const row of rows) {
    if (!isEligiblePublicClubVenue(row)) continue;
    if (
      row.canonical_venue_id != null
      && Number(row.canonical_venue_id) > 0
      && Number(row.canonical_venue_id) !== Number(row.id)
    ) {
      continue;
    }
    const canonicalSlug = buildCanonicalClubSlug(row);
    if (!canonicalSlug) continue;
    const entryPath = `/clubs/${encodeURIComponent(canonicalSlug)}`;
    if (seenPaths.has(entryPath)) continue;
    seenPaths.add(entryPath);

    entries.push({
      path: entryPath,
      priority: '0.8',
      changefreq: 'hourly',
    });
  }

  return entries;
}

export const CLUB_SERIES_SITEMAP_COLUMNS = [
  'id',
  'venue_id',
  'slug',
  'is_published',
  'start_date',
  'end_date',
  'updated_at',
  'metadata',
].join(', ');

/**
 * Build sitemap URL entries for published Club Commander tournament series (P6-25).
 * Queries published `commander_tournament_series` (`.limit(500)`), maps them to
 * eligible canonical club slugs, and emits `/clubs/<slug>/series/<id>` entries.
 * Never throws so `/sitemap-venues.xml` generation stays resilient.
 */
export async function buildClubSeriesSitemapUrls(supabaseOrData = null, { limit = 500 } = {}) {
  const safeLimit = Math.min(500, Math.max(1, Number(limit) || 500));
  let seriesRows = null;
  let venuesById = new Map();

  if (
    supabaseOrData
    && typeof supabaseOrData === 'object'
    && !Array.isArray(supabaseOrData)
    && Array.isArray(supabaseOrData.series)
  ) {
    seriesRows = supabaseOrData.series;
    for (const v of Array.isArray(supabaseOrData.venues) ? supabaseOrData.venues : []) {
      if (v && v.id != null) venuesById.set(String(v.id), v);
    }
  } else {
    try {
      let client =
        supabaseOrData && typeof supabaseOrData.from === 'function' ? supabaseOrData : null;
      if (!client) {
        const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
        const serverKey = serviceRoleKeyOrNull('src/lib/seo/buildClubMicrositeUrls');
        if (!supabaseUrl || !serverKey) return [];
        client = getClubSitemapClient(supabaseUrl, serverKey);
      }

      const { data: seriesData, error: seriesErr } = await client
        .from('commander_tournament_series')
        .select(CLUB_SERIES_SITEMAP_COLUMNS)
        .eq('is_published', true)
        .order('start_date', { ascending: true })
        .limit(safeLimit);

      if (seriesErr || !Array.isArray(seriesData) || seriesData.length === 0) return [];
      seriesRows = seriesData;

      const uniqueVenueIds = [
        ...new Set(
          seriesRows
            .map((s) => s?.venue_id)
            .filter((v) => v != null && String(v).trim() !== '')
        ),
      ];

      // Fetch venues in bounded 100-item batches so PostgREST URLs stay well under gateway limits.
      for (let i = 0; i < uniqueVenueIds.length; i += 100) {
        const batch = uniqueVenueIds.slice(i, i + 100);
        if (batch.length === 0) continue;
        // in-list: bounded to 100 venue IDs per batch
        const { data: venueBatch } = await client
          .from('poker_venues')
          .select(CLUB_MICROSITE_SITEMAP_COLUMNS)
          .in('id', batch.slice(0, 100))
          .limit(100);
        for (const v of Array.isArray(venueBatch) ? venueBatch : []) {
          if (v && v.id != null) venuesById.set(String(v.id), v);
        }
      }
    } catch {
      return [];
    }
  }

  const seenPaths = new Set();
  const entries = [];

  for (const row of Array.isArray(seriesRows) ? seriesRows : []) {
    if (!row || !row.id || row.is_published === false || row.venue_id == null) continue;
    const meta = row.metadata && typeof row.metadata === 'object' ? row.metadata : {};
    const status = String(meta.status || 'published').trim().toLowerCase();
    if (status === 'draft' || status === 'cancelled') continue;

    const venue = venuesById.get(String(row.venue_id));
    if (!isEligiblePublicClubVenue(venue)) continue;
    if (
      venue.canonical_venue_id != null
      && Number(venue.canonical_venue_id) > 0
      && Number(venue.canonical_venue_id) !== Number(venue.id)
    ) {
      continue;
    }

    const clubSlug = buildCanonicalClubSlug(venue);
    if (!clubSlug) continue;

    const entryPath = `/clubs/${encodeURIComponent(clubSlug)}/series/${encodeURIComponent(String(row.id))}`;
    if (seenPaths.has(entryPath)) continue;
    seenPaths.add(entryPath);

    entries.push({
      path: entryPath,
      priority: '0.75',
      changefreq: 'daily',
      ...(row.updated_at ? { lastmod: row.updated_at } : {}),
    });
  }

  return entries;
}
