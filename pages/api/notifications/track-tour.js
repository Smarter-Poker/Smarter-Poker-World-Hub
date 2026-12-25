/* ═══════════════════════════════════════════════════════════════════════════
   USER PREFERENCES — TRACK TOUR API
   POST /api/notifications/track-tour
   
   Toggles a user's subscription to a specific poker tour brand via their
   notification preferences table, ensuring they receive push alerts.
   Auth: Bearer JWT required.
   ═══════════════════════════════════════════════════════════════════════════ */

import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';


let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        const key = requireServiceRoleKey('notifications/track-tour');
        _supabase = createClient(url, key);
    }
    return _supabase;
}

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }

    if (!applyRateLimit(req, res, LIMITS.write)) return;

    try {
        // BUG-21 FIX: Use local HMAC JWT validation instead of GoTrue network roundtrip (~1.5s saved)
        const supabase = getSupabase();
        const { user } = await getServerUserWithFallback(req, supabase);
        
        if (!user) {
            return res.status(401).json({ success: false, error: 'Invalid or expired session token' });
        }

        const rawTour = req.body && typeof req.body === 'object' ? req.body.tour : undefined;
        const VALID_TOUR_RE = /^[A-Za-z0-9_ .-]{1,64}$/;
        const MAX_TRACKED_TOURS = 100;
        if (typeof rawTour !== 'string' || !VALID_TOUR_RE.test(rawTour.trim())) {
            return res.status(400).json({ success: false, error: 'Invalid tour parameter' });
        }
        const tour = rawTour.trim();

        // 1. Fetch existing tracked_tours
        const { data: prefs, error: fetchErr } = await supabase
            .from('user_notification_preferences')
            .select('tracked_tours')
            .eq('user_id', user.id)
            .maybeSingle();

        if (fetchErr && fetchErr.code !== 'PGRST116') { // PGRST116 is 'not found'
            throw fetchErr;
        }

        let currentTours = Array.isArray(prefs?.tracked_tours)
            ? prefs.tracked_tours.filter((t) => typeof t === 'string' && VALID_TOUR_RE.test(t.trim())).map((t) => t.trim())
            : [];
        let isNowTracking = false;

        // Toggle logic
        if (currentTours.includes(tour)) {
            currentTours = currentTours.filter(t => t !== tour);
        } else {
            if (currentTours.length >= MAX_TRACKED_TOURS) {
                return res.status(400).json({ success: false, error: 'Maximum tracked tours limit (100) reached' });
            }
            currentTours.push(tour);
            isNowTracking = true;
        }

        // 2. Upsert the updated list
        const { error: upsertErr } = await supabase
            .from('user_notification_preferences')
            .upsert({ 
                user_id: user.id, 
                tracked_tours: currentTours,
                updated_at: new Date().toISOString()
            }, { onConflict: 'user_id' });

        if (upsertErr) throw upsertErr;

        return res.status(200).json({
            success: true,
            tour,
            isTracking: isNowTracking,
            tracked_tours: currentTours
        });

    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[Track Tour API Error]', err);
        return res.status(500).json({ success: false, error: 'Internal server error processing tour tracking' });
    }
}
