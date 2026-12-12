/**
 * Live Clubs Snapshot & Discovery API
 *
 * GET /api/social/live-clubs?page_ids=uuid1,uuid2,...  - Batch live snapshot refresh for visible cards
 * GET /api/social/live-clubs?limit=10                  - Discovery mode: active live clubs sorted by live tables running, waiting, check-ins, followers
 *
 * Always sets Cache-Control: private, no-store so live table/waitlist counts are never stale.
 * Public venue fields pass through redactPublicVenue().
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { redactPublicVenue } from '../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import {
    fetchLiveSnapshotsForPages,
    isTournamentTable,
    isSyntheticTestClub,
    resolveCanonicalClubSlug,
} from '../../../src/lib/social/clubLiveSnapshot.mjs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('social/live-clubs');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

function normalizeAvatarUrl(url) {
    if (!url) return null;
    if (url.startsWith('/') && !url.startsWith('//')) {
        const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://smarter.poker';
        return `${siteUrl}${url}`;
    }
    return url;
}

function toPublicClubCard(page, liveSummary, venueMeta = null) {
    const safeVenue = venueMeta ? redactPublicVenue(venueMeta) : null;
    const canonicalSlug = resolveCanonicalClubSlug(page);
    return {
        id: page.id,
        name: page.name,
        slug: page.slug || null,
        canonical_slug: canonicalSlug || null,
        page_type: page.page_type || 'club',
        category: page.category || null,
        avatar_url: normalizeAvatarUrl(page.avatar_url || page.metadata?.logo_url || safeVenue?.profile_photo_url || null),
        cover_url: page.cover_url || page.metadata?.cover_photo_url || safeVenue?.cover_photo_url || null,
        location_city: page.location_city || safeVenue?.city || null,
        location_state: page.location_state || safeVenue?.state || null,
        follower_count: Number(page.follower_count || 0),
        is_verified: page.is_verified === true,
        linked_venue_id: page.linked_venue_id || page.metadata?.linked_venue_id || safeVenue?.id || null,
        commander_enabled: safeVenue ? safeVenue.commander_enabled === true : Boolean(page.linked_venue_id || page.metadata?.linked_venue_id),
        live_summary: liveSummary || null,
    };
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store, max-age=0');

    try {
        if (req.method !== 'GET') {
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }
        if (!applyRateLimit(req, res, LIMITS.read)) return;

        const supabase = getSupabase();
        const safeQ = (v) => (v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : '');
        const rawPageIds = safeQ(req.query.page_ids);
        const parsedLimit = parseInt(safeQ(req.query.limit), 10);
        const limit = Math.min(Math.max(Number.isFinite(parsedLimit) ? parsedLimit : 10, 1), 30);

        const PAGE_COLUMNS =
            'id, name, slug, page_type, category, avatar_url, cover_url, location_city, location_state, follower_count, is_verified, is_public, linked_venue_id, linked_entity_type, linked_entity_id, metadata';

        // Mode 1: Batch refresh for specific page IDs
        if (rawPageIds) {
            const pageIds = [...new Set(rawPageIds.split(',').map((s) => s.trim()).filter((id) => UUID_RE.test(id)))].slice(0, 50);
            if (pageIds.length === 0) {
                return res.status(200).json({ success: true, clubs: [], snapshots: {}, updated_at: new Date().toISOString() });
            }

            const { data: pages, error } = await supabase
                .from('social_pages')
                .select(PAGE_COLUMNS)
                // in-list: bounded to 50 requested page IDs
                .in('id', pageIds.slice(0, 50))
                .eq('is_public', true)
                .neq('page_type', 'home_game')
                .limit(50);

            if (error) {
                return res.status(500).json({ success: false, error: 'Database query failed' });
            }

            const pageList = pages || [];
            const snapshotMap = await fetchLiveSnapshotsForPages(supabase, pageList);
            const snapshots = {};
            const clubs = pageList.map((p) => {
                const snap = snapshotMap.get(String(p.id)) || null;
                snapshots[p.id] = snap;
                return toPublicClubCard(p, snap);
            });

            return res.status(200).json({
                success: true,
                clubs,
                snapshots,
                updated_at: new Date().toISOString(),
            });
        }

        // Mode 2: Discovery — find active live clubs first, then top clubs/venues
        const [activeTablesRes, activeWaitlistRes, activeSocialGamesRes, topPagesRes] = await Promise.all([
            supabase
                .from('commander_tables')
                .select('venue_id, mode, table_purpose, tournament_id')
                .eq('status', 'in_use')
                .limit(500)
                .then((r) => r.data || [])
                .catch(() => []),
            supabase
                .from('commander_waitlist')
                .select('venue_id')
                .in('status', ['waiting', 'called'])
                .limit(500)
                .then((r) => r.data || [])
                .catch(() => []),
            supabase
                .from('club_live_games')
                .select('page_id')
                .in('status', ['open', 'running'])
                .limit(200)
                .then((r) => r.data || [])
                .catch(() => []),
            supabase
                .from('social_pages')
                .select(PAGE_COLUMNS)
                .eq('is_public', true)
                .neq('page_type', 'home_game')
                .in('page_type', ['venue', 'club', 'charity'])
                .order('follower_count', { ascending: false })
                .limit(40)
                .then((r) => r.data || [])
                .catch(() => []),
        ]);

        const activeVenueIds = [
            ...new Set([
                ...(activeTablesRes || []).filter((t) => !isTournamentTable(t)).map((t) => Number(t.venue_id)),
                ...(activeWaitlistRes || []).map((w) => Number(w.venue_id)),
            ].filter((v) => Number.isFinite(v) && v > 0)),
        ].slice(0, 60);

        const activeSocialPageIds = [
            ...new Set((activeSocialGamesRes || []).map((g) => g.page_id).filter((id) => UUID_RE.test(String(id || '')))),
        ].slice(0, 40);

        // Fetch social_pages matching active Commander venues or active social games
        const [venuePages, socialGamePages, venueMetaRows] = await Promise.all([
            activeVenueIds.length > 0
                ? supabase
                      .from('social_pages')
                      .select(PAGE_COLUMNS)
                      // in-list: bounded to 60 active Commander venues
                      .in('linked_venue_id', activeVenueIds.slice(0, 60).map(String))
                      .eq('is_public', true)
                      .neq('page_type', 'home_game')
                      .limit(60)
                      .then((r) => r.data || [])
                      .catch(() => [])
                : Promise.resolve([]),
            activeSocialPageIds.length > 0
                ? supabase
                      .from('social_pages')
                      .select(PAGE_COLUMNS)
                      // in-list: bounded to 40 active social game pages
                      .in('id', activeSocialPageIds.slice(0, 40))
                      .eq('is_public', true)
                      .neq('page_type', 'home_game')
                      .limit(40)
                      .then((r) => r.data || [])
                      .catch(() => [])
                : Promise.resolve([]),
            activeVenueIds.length > 0
                ? supabase
                      .from('poker_venues')
                      .select('id, name, city, state, source, data_quality, commander_enabled, profile_photo_url, cover_photo_url')
                      // in-list: bounded to 60 active Commander venues
                      .in('id', activeVenueIds.slice(0, 60))
                      .eq('is_active', true)
                      .limit(60)
                      .then((r) => r.data || [])
                      .catch(() => [])
                : Promise.resolve([]),
        ]);

        // Deduplicate candidate pages and exclude synthetic/test/cert clubs from public discovery
        const pageById = new Map();
        for (const p of [...venuePages, ...socialGamePages, ...topPagesRes]) {
            if (p && p.id && !pageById.has(p.id) && !isSyntheticTestClub(p)) {
                pageById.set(p.id, p);
            }
        }
        const candidates = Array.from(pageById.values());

        const venueMetaById = new Map();
        for (const v of venueMetaRows || []) {
            venueMetaById.set(String(v.id), redactPublicVenue(v));
        }

        const snapshotMap = await fetchLiveSnapshotsForPages(supabase, candidates);

        const ranked = candidates
            .map((p) => {
                const snap = snapshotMap.get(String(p.id)) || null;
                const vid = p.linked_venue_id || p.metadata?.linked_venue_id || null;
                const vMeta = vid ? venueMetaById.get(String(vid)) || null : null;
                return toPublicClubCard(p, snap, vMeta);
            })
            .sort((a, b) => {
                const sa = a.live_summary || {};
                const sb = b.live_summary || {};
                if ((sb.tables_running || 0) !== (sa.tables_running || 0)) {
                    return (sb.tables_running || 0) - (sa.tables_running || 0);
                }
                if ((sb.total_waiting || 0) !== (sa.total_waiting || 0)) {
                    return (sb.total_waiting || 0) - (sa.total_waiting || 0);
                }
                if ((sb.total_seated || 0) !== (sa.total_seated || 0)) {
                    return (sb.total_seated || 0) - (sa.total_seated || 0);
                }
                if ((sb.checkins_24h || 0) !== (sa.checkins_24h || 0)) {
                    return (sb.checkins_24h || 0) - (sa.checkins_24h || 0);
                }
                return (b.follower_count || 0) - (a.follower_count || 0);
            })
            .slice(0, limit);

        return res.status(200).json({
            success: true,
            clubs: ranked,
            total: ranked.length,
            updated_at: new Date().toISOString(),
        });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_e) { /* non-fatal */ }
        console.warn('[API/live-clubs] Error:', err?.message || err);
        if (!res.headersSent) {
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }
    }
}
