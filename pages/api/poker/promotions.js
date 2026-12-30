import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import allVenuesData from '../../../data/poker-venue-directory-snapshot.json';
import tourSeriesData from '../../../data/poker-tour-series-2026.json';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
const { applyCors } = require('../../../src/lib/cors');
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { sendJsonWithEtag } from '../../../src/lib/poker-near-me/httpCache.mjs';
import { isListedRoom } from '../../../src/lib/poker-near-me/listedRooms.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('poker/promotions');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

// Build lookup maps for page names
function buildNameLookups() {
  const venueNames = {};
  (Array.isArray(allVenuesData) ? allVenuesData : allVenuesData.venues || []).forEach(v => {
    if (v.id) venueNames[String(v.id)] = v.name || v.venue_name || 'Venue';
    if (v.slug) venueNames[v.slug] = v.name || v.venue_name || 'Venue';
  });
  const tourNames = {};
  const seriesNames = {};

  // Handle tours — can be an object dictionary { WSOP: {...}, WPT: {...} } or an array
  const toursRaw = tourSeriesData.tours;
  if (toursRaw && typeof toursRaw === 'object' && !Array.isArray(toursRaw)) {
    // Dictionary format: keys are tour codes
    Object.entries(toursRaw || {}).forEach(([code, t]) => {
      tourNames[code] = t.name || t.tour_name || code;
      // Handle nested series inside tours
      if (t.series && Array.isArray(t.series)) {
        t.series.forEach(s => {
          if (s.id) seriesNames[String(s.id)] = s.name || s.short_name || 'Series';
        });
      }
    });
  } else {
    // Array format (legacy)
    const tourList = Array.isArray(tourSeriesData) ? tourSeriesData : (toursRaw || tourSeriesData.data || []);
    (Array.isArray(tourList) ? tourList : []).forEach(t => {
      if (t.type === 'tour' || t.tour_code) {
        var key = t.id || t.tour_code || t.code;
        if (key) tourNames[String(key)] = t.name || t.tour_name || 'Tour';
      }
      if (t.type === 'series' || t.series_id) {
        var key2 = t.id || t.series_id;
        if (key2) seriesNames[String(key2)] = t.name || t.series_name || t.short_name || 'Series';
      }
      if (t.series && Array.isArray(t.series)) {
        t.series.forEach(s => {
          if (s.id) seriesNames[String(s.id)] = s.name || s.short_name || 'Series';
        });
      }
    });
  }

  // Handle series_2026 key (top-level series array)
  const seriesArr = tourSeriesData.series_2026 || tourSeriesData.series || [];
  if (Array.isArray(seriesArr)) {
    seriesArr.forEach(s => {
      var key = s.id || s.series_id;
      if (key) seriesNames[String(key)] = s.name || s.series_name || s.short_name || 'Series';
    });
  }

  return { venueNames, tourNames, seriesNames };
}

function lookupPageName(lookups, pageType, pageId) {
  var id = String(pageId);
  if (pageType === 'venue') return lookups.venueNames[id] || null;
  if (pageType === 'tour') return lookups.tourNames[id] || null;
  if (pageType === 'series') return lookups.seriesNames[id] || null;
  return null;
}



export default async function handler(req, res) {
    if (!applyCors(req, res, { methods: 'GET, OPTIONS', headers: 'Content-Type, x-user-id' })) return;
try {
    if (!applyRateLimit(req, res, LIMITS.read)) return;

    if (req.method !== 'GET') {
      return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    try {
      const safeQ = (v) => v ? (Array.isArray(v) ? String(v[0]) : typeof v === 'object' ? null : String(v)) : v;
      const page_type = safeQ(req.query.page_type);
      const page_id = safeQ(req.query.page_id);
      const rawLimit = safeQ(req.query.limit) || '30';
      const rawOffset = safeQ(req.query.offset) || '0';
      const limitNum = Math.min(parseInt(rawLimit, 10) || 30, 100);
      const offsetNum = Math.min(parseInt(rawOffset, 10) || 0, 5000);

      // PAGINATION: two independent sources are merged, sorted and sliced, so
      // each source must be read from row 0 up to the END of the requested page
      // — not from `offset`. Applying the same offset to both dropped every item
      // that sorted into page 1 from one source and page 2 from the other, so
      // those rows were never returned at all. The trailing `.limit(100)` calls
      // also silently clobbered `.range()` whenever page_type/page_id was
      // supplied, which is why a caller asking for limit=200 got at most 100.
      const mergeWindow = Math.min(offsetNum + limitNum, 1000); // PostgREST per-response ceiling

      let query = getSupabase()
        .from('page_activity')
        .select('id, page_type, page_id, content, created_at')
        .eq('activity_type', 'promotion')
        .order('created_at', { ascending: false })
        .range(0, mergeWindow - 1);

      let countQuery = getSupabase()
        .from('page_activity')
        .select('id', { count: 'exact', head: true })
        .eq('activity_type', 'promotion');

      if (page_type && page_type !== 'all') {
        query = query.eq('page_type', page_type);
        countQuery = countQuery.eq('page_type', page_type);
      }
      if (page_id) {
        query = query.eq('page_id', page_id);
        countQuery = countQuery.eq('page_id', page_id);
      }

      const { data, error } = await query;

      if (error) {
        console.warn('Error fetching promotions:', error);
        return res.status(500).json({ success: false, error: 'Internal server error' });
      }

      // Also fetch page_notifications with type 'promotion'
      let notifQuery = getSupabase()
        .from('page_notifications')
        .select('id, page_type, page_id, title, message, created_at')
        .eq('notification_type', 'promotion')
        .order('created_at', { ascending: false })
        .range(0, mergeWindow - 1);

      let notifCountQuery = getSupabase()
        .from('page_notifications')
        .select('id', { count: 'exact', head: true })
        .eq('notification_type', 'promotion');

      if (page_type && page_type !== 'all') {
        notifQuery = notifQuery.eq('page_type', page_type);
        notifCountQuery = notifCountQuery.eq('page_type', page_type);
      }
      if (page_id) {
        notifQuery = notifQuery.eq('page_id', page_id);
        notifCountQuery = notifCountQuery.eq('page_id', page_id);
      }

      const { data: notifData, error: notifError } = await notifQuery;

      if (notifError) {
        console.warn('Error fetching promotion notifications:', notifError);
      }

      // Also fetch active Club Commander room promotions so operator-created promos surface live
      const includeCommanderPromos = !page_type || page_type === 'all' || page_type === 'venue';
      const numericPageId = page_id && /^\d+$/.test(String(page_id).trim()) ? Number(String(page_id).trim()) : null;
      let cmdPromoData = [];
      let cmdPromoError = null;
      let cmdPromoCount = 0;
      if (includeCommanderPromos && (!page_id || numericPageId != null)) {
        let cmdQ = getSupabase()
          .from('commander_promotions')
          .select('id, venue_id, name, description, promotion_type, prize_value, days_of_week, start_time, end_time, created_at, updated_at')
          .eq('is_active', true)
          .order('created_at', { ascending: false })
          .range(0, mergeWindow - 1);
        let cmdCountQ = getSupabase()
          .from('commander_promotions')
          .select('id', { count: 'exact', head: true })
          .eq('is_active', true);
        const highHandCutoffIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        let cmdHighHandQ = getSupabase()
          .from('commander_high_hands')
          .select('id, venue_id, hand_rank, prize_amount, table_number, status, created_at, updated_at')
          .eq('status', 'verified')
          .gte('created_at', highHandCutoffIso)
          .order('created_at', { ascending: false })
          .range(0, Math.min(mergeWindow - 1, 50));
        let cmdJackpotQ = getSupabase()
          .from('commander_progressive_jackpots')
          .select('id, venue_id, name, current_amount, seed_amount, status')
          .eq('status', 'active')
          .order('current_amount', { ascending: false })
          .range(0, Math.min(mergeWindow - 1, 50));
        if (numericPageId != null) {
          cmdQ = cmdQ.eq('venue_id', numericPageId);
          cmdCountQ = cmdCountQ.eq('venue_id', numericPageId);
          cmdHighHandQ = cmdHighHandQ.eq('venue_id', numericPageId);
          cmdJackpotQ = cmdJackpotQ.eq('venue_id', numericPageId);
        }
        const [cmdRes, cmdCntRes, cmdHhRes, cmdJpRes] = await Promise.all([cmdQ, cmdCountQ, cmdHighHandQ, cmdJackpotQ]);
        cmdPromoError = cmdHhRes?.error || cmdJpRes?.error || cmdCntRes?.error ||
          ![cmdRes, cmdHhRes, cmdJpRes].every(result => Array.isArray(result?.data));
        if (cmdRes.error) {
          cmdPromoError = cmdRes.error;
          console.warn('Error fetching commander promotions:', cmdRes.error.message);
        } else {
          // Stable hourly timestamp prevents ETag churn on every millisecond while keeping jackpots fresh.
          const jackpotBucketIso = `${new Date().toISOString().slice(0, 13)}:00:00.000Z`;
          const highHandRows = (cmdHhRes && !cmdHhRes.error && Array.isArray(cmdHhRes.data)) ? cmdHhRes.data : [];
          const jackpotRows = (cmdJpRes && !cmdJpRes.error && Array.isArray(cmdJpRes.data))
            ? cmdJpRes.data.filter((jp) => Number(jp.current_amount) > 0)
            : [];
          const rawCmdPromos = [
            ...(cmdRes.data || []),
            ...highHandRows.map((hh) => ({
              id: `hh-${hh.id}`,
              venue_id: hh.venue_id,
              name: hh.hand_rank ? `Active High Hand: ${hh.hand_rank}` : 'Active High Hand Promotion',
              description: hh.prize_amount ? `$${Number(hh.prize_amount).toLocaleString()} High Hand${hh.table_number ? ` (Table ${hh.table_number})` : ''}` : 'Live Room High Hand Promotion',
              promotion_type: 'high_hand',
              prize_value: hh.prize_amount || null,
              days_of_week: null,
              start_time: null,
              end_time: null,
              created_at: hh.created_at,
              updated_at: hh.updated_at || hh.created_at,
            })),
            ...jackpotRows.map((jp) => {
              const rawName = String(jp.name || '').trim();
              const title = rawName
                ? (/\bjackpot\b/i.test(rawName) ? rawName : `${rawName} Jackpot`)
                : 'Progressive Jackpot';
              return {
                id: `jp-${jp.id}`,
                venue_id: jp.venue_id,
                name: title,
                description: `$${Number(jp.current_amount).toLocaleString('en-US')} Progressive Jackpot`,
                promotion_type: 'jackpot',
                prize_value: Number(jp.current_amount),
                days_of_week: null,
                start_time: null,
                end_time: null,
                created_at: jackpotBucketIso,
                updated_at: jackpotBucketIso,
              };
            }),
          ];
          // Filter out promotions belonging to suppressed, inactive, or aliased rooms.
          const distinctPromoVenueIds = Array.from(new Set(
            rawCmdPromos.map((p) => Number(p.venue_id)).filter((id) => Number.isFinite(id) && id > 0)
          ));
          const listedPromoVenueIds = new Set();
          if (distinctPromoVenueIds.length > 0) {
            for (let i = 0; i < distinctPromoVenueIds.length; i += 200) {
              const chunk = distinctPromoVenueIds.slice(i, i + 200);
              const { data: pvRows, error: pvErr } = await getSupabase()
                .from('poker_venues')
                .select('id, is_active, is_suppressed, canonical_venue_id, venue_type, source, data_quality, is_sandbox')
                // in-list: bounded 200-element chunk of distinct Commander promo venue IDs
                .in('id', chunk);
              if (pvErr || !Array.isArray(pvRows)) {
                console.warn('Error checking venue visibility for commander promotions:', pvErr?.message);
                cmdPromoError = true;
                break;
              }
              for (const pv of pvRows || []) {
                if (isListedRoom(pv) && pv.is_sandbox !== true) listedPromoVenueIds.add(Number(pv.id));
              }
            }
          }
          // Only rows with a verified public venue survive a failed lookup.
          cmdPromoData = rawCmdPromos.filter((p) => listedPromoVenueIds.has(Number(p.venue_id)));
          const droppedCount = rawCmdPromos.length - cmdPromoData.length;
          const totalRawCmdCount = (cmdCntRes.count || (cmdRes.data || []).length) + highHandRows.length + jackpotRows.length;
          cmdPromoCount = Math.max(0, totalRawCmdCount - droppedCount);
        }
      }

      // Exact row counts so a client knows when to stop paging. `total` used to
      // be the size of the merged PAGE, which never told the caller anything.
      let totalCount = null;
      try {
        const [{ count: actCount }, { count: nCount }] = await Promise.all([countQuery, notifCountQuery]);
        totalCount = (actCount || 0) + (nCount || 0) + cmdPromoCount;
      } catch (countErr) {
        console.warn('[promotions] exact count failed (non-fatal):', countErr?.message || countErr);
      }

      // Build name lookups for enrichment
      const lookups = buildNameLookups();

      // Combine and sort by created_at
      const promotions = [
        ...(data || []).map(a => ({
          id: 'activity-' + a.id,
          page_type: a.page_type,
          page_id: a.page_id,
          page_name: lookupPageName(lookups, a.page_type, a.page_id),
          title: null,
          content: a.content,
          source: 'activity',
          created_at: a.created_at,
        })),
        ...(notifData || []).map(n => ({
          id: 'notif-' + n.id,
          page_type: n.page_type,
          page_id: n.page_id,
          page_name: lookupPageName(lookups, n.page_type, n.page_id),
          title: n.title,
          content: n.message,
          source: 'notification',
          created_at: n.created_at,
        })),
        ...(cmdPromoData || []).map(cp => ({
          id: 'commander-promo-' + cp.id,
          page_type: 'venue',
          page_id: String(cp.venue_id),
          venue_id: cp.venue_id,
          page_name: lookupPageName(lookups, 'venue', String(cp.venue_id)),
          title: cp.name,
          content: cp.description || cp.name,
          promotion_type: cp.promotion_type || null,
          prize_value: cp.prize_value || null,
          days_of_week: cp.days_of_week || null,
          start_time: cp.start_time || null,
          end_time: cp.end_time || null,
          source: 'club_commander',
          created_at: cp.updated_at || cp.created_at,
        })),
      ].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));

      const pagedPromotions = promotions.slice(offsetNum, offsetNum + limitNum);

      // Public read-only: promotions change daily at most. Cache at the edge for
      // 5 minutes unless a secondary source query errored (never pin partial data).
      const hasSecondaryError = Boolean(notifError || cmdPromoError || !Array.isArray(notifData));
      return sendJsonWithEtag(
        req,
        res,
        {
          success: true,
          promotions: pagedPromotions,
          promotions_unavailable: hasSecondaryError,
          total: totalCount != null ? totalCount : promotions.length,
          offset: offsetNum,
          limit: limitNum,
        },
        {
          prefix: 'promo',
          cacheControl: hasSecondaryError ? 'private, no-store' : 'public, s-maxage=300, stale-while-revalidate=600',
          skipEtag: hasSecondaryError,
        },
      );
    } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      console.warn('Promotions API error:', err);
      return res.status(500).json({ success: false, error: 'Internal server error' });
    }

  } catch (err) {
      if (sendServiceKeyMissing(res, err)) return;
      try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
