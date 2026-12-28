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
