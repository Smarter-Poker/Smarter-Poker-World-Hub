import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../../src/lib/server/serviceRoleKey';
import { applyRateLimit, LIMITS } from '../../../../src/lib/apiRateLimit';
/**
 * Social Page Tournament Schedule API
 *
 * GET /api/social/pages/schedule?page_id=xxx — Get upcoming/running tournaments
 *     Bridges to commander_tournaments via linked_venue_id
 */
import { createClient } from '../../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../../src/lib/apiErrorHandler';

// NOTE: Removed edge runtime — this handler uses Node.js Pages Router API (req.query/res.status/etc)
// and cannot run on Vercel Edge Runtime. Keep as Node.js runtime.

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('social/pages/schedule');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
  // A public read with no limit at all until 2026-12-10 (WH-E2).
  if (!applyRateLimit(req, res, LIMITS.read)) return;
    try {
        if (req.method !== 'GET') {
            return res.status(405).json({ success: false, error: 'Method not allowed' });
        }

        res.setHeader('Cache-Control', 'no-store');
        const { page_id } = req.query;
        if (!page_id) {
            return res.status(400).json({ success: false, error: 'page_id required' });
        }

        // Look up the social page to get linked_venue_id
        const { data: pageData, error: pageError } = await getSupabase()
            .from('social_pages')
            .select('linked_venue_id, is_public')
            .eq('id', page_id)
            .maybeSingle();

        if (pageError) throw pageError;
        const rawVenueId = pageData?.is_public && pageData.linked_venue_id;
        if (!rawVenueId) {
            return res.status(200).json({ success: true, data: [], source: 'none' });
        }

        const venueId = Number(rawVenueId);
        if (!Number.isSafeInteger(venueId) || venueId <= 0) {
            return res.status(200).json({ success: true, data: [], source: 'none' });
        }

        // Fetch upcoming and running tournaments from Commander
        const { data: tournaments, error } = await getSupabase()
            .from('commander_tournaments')
            .select('id, name, description, tournament_type, buyin_amount, buyin_fee, starting_chips, scheduled_start, registration_opens, late_registration_levels, status, current_entries, players_remaining, min_entries, max_entries, guaranteed_pool, allows_rebuys, rebuy_amount, allows_addon, addon_amount, bounty_amount, series_id, calendar_cover:settings->>calendar_cover')
            .eq('venue_id', venueId)
            .eq('broadcast_to_smarter', true)
            .is('settings->>test_batch', null)
            .in('status', ['scheduled', 'registration', 'running', 'paused', 'final_table', 'break', 'hand_for_hand'])
            .or(`status.neq.scheduled,scheduled_start.gte.${new Date().toISOString()}`)
            .order('scheduled_start', { ascending: true })
            .order('id', { ascending: true })
            .limit(1000);

        if (error) {
            console.warn('[Schedule API] Error:', error);
            return res.status(500).json({ success: false, error: 'Internal server error' });
        }

        // Also fetch recently completed (last 7 days) for reference
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
        const { data: recent, error: recentError } = await getSupabase()
            .from('commander_tournaments')
            .select('id, name, tournament_type, buyin_amount, buyin_fee, status, current_entries, scheduled_start, guaranteed_pool')
            .eq('venue_id', venueId)
            .eq('broadcast_to_smarter', true)
            .is('settings->>test_batch', null)
            .eq('status', 'completed')
            .gte('scheduled_start', sevenDaysAgo)
            .order('scheduled_start', { ascending: false })
            .limit(10);

        if (recentError) throw recentError;
        // Project the public cover alone. Never expose clock or staff settings.
        const coverRoot = `${process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co'}/storage/v1/object/public/social-media/tournaments/${venueId}/`;
        function publicCover(value) {
            if (typeof value !== 'string') return null;
            if (/^(trophy|turbo|deepstack|bounty|freezeout)$/.test(value)) {
                return `https://commander.smarter.poker/images/calendar/${value}.webp`;
            }
            return value.startsWith(coverRoot) && /^[0-9a-f-]{36}\.webp$/.test(value.slice(coverRoot.length)) ? value : null;
        }
        const mapped = (tournaments || []).map(t => ({
            id: t.id,
            name: t.name,
            description: t.description,
            cover_url: publicCover(t.calendar_cover),
            type: t.tournament_type,
            buyin: t.buyin_amount + (t.buyin_fee || 0),
            buyin_amount: t.buyin_amount,
            buyin_fee: t.buyin_fee || 0,
            starting_chips: t.starting_chips,
            scheduled_start: t.scheduled_start,
            registration_opens: t.registration_opens,
            late_reg_levels: t.late_registration_levels,
            status: t.status,
            entries: t.current_entries || 0,
            remaining: t.players_remaining || 0,
            min_entries: t.min_entries,
            max_entries: t.max_entries,
            guaranteed: t.guaranteed_pool,
            rebuys: t.allows_rebuys,
            rebuy_amount: t.rebuy_amount,
            addon: t.allows_addon,
            addon_amount: t.addon_amount,
            bounty: t.bounty_amount,
            series_id: t.series_id,
        }));

        const recentMapped = (recent || []).map(t => ({
            id: t.id,
            name: t.name,
            type: t.tournament_type,
            buyin: t.buyin_amount + (t.buyin_fee || 0),
            status: 'completed',
            entries: t.current_entries || 0,
            scheduled_start: t.scheduled_start,
            guaranteed: t.guaranteed_pool,
        }));

        return res.status(200).json({
            success: true,
            data: mapped,
            recent: recentMapped,
            source: 'commander',
            venue_id: venueId,
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Schedule API Error]', err);
        if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}
