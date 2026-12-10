import { createClient } from '../../../src/lib/supabaseServerClient';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { sendPushNotification } from '../../../src/lib/onesignal-server';
import { authorizedAlert } from '../../../src/lib/operationalAlerts.mjs';
// NOTE: onesignal-server is now a VAPID-backed compatibility shim. See that file.

async function handler(req, res) {
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    // Vercel Cron Security Authentication
    // SECURITY: a missing CRON_SECRET is a server misconfiguration, not a grant.
    // This previously FAILED OPEN: the entire check was wrapped in
    // `if (process.env.CRON_SECRET)` with no else, so an unset CRON_SECRET
    // skipped authentication altogether and left this push-notification route
    // world-callable.
    const cronSecret = process.env.CRON_SECRET;
    if (!cronSecret) {
        console.warn('[late-reg-cron] CRON_SECRET is not configured - rejecting request');
        return res.status(500).json({ error: 'Server misconfigured' });
    }
    if (!authorizedAlert(req, cronSecret)) {
        return res.status(401).json({ error: 'Unauthorized' });
    }

    try {
        const supabase = getSupabase(); // Assumes getSupabase wrapper or createClient logic

        // 1. Fetch upcoming tournaments within the next 24-48 hours
        // Here we'll check against our mocked alert table
        const { data: alerts, error } = await supabase
            .from('user_pwa_alerts')
            .select(`
                id,
                user_id,
                tournament_id,
                users:user_id ( id )
            `)
            .eq('alert_type', 'late_reg')
            .eq('is_active', true);

        if (error) throw error;
        if (!alerts || alerts.length === 0) {
            return res.status(200).json({ success: true, processed: 0, message: 'No active late_reg alerts to process' });
        }

        // Gather all distinct tournament IDs
        const tournamentIds = [...new Set(alerts.map(a => a.tournament_id).filter(id => id))];
        
        // 2. Fetch those tournaments to see if they are entering late registration within our threshold
        const { data: tournaments, error: tErr } = await supabase
            .from('venue_daily_tournaments')
            .select('id, tournament_name, venue_name, start_time, event_date')
            .in('id', tournamentIds)
            // Do not push alerts for rows that have been retired or suppressed
            // since the alert was created.
            .eq('is_active', true)
            .in('data_quality', ['scraped_verified', 'scraped_inferred']);

        if (tErr) throw tErr;

        // 3. Process time windows and batch by tournament to avoid Vercel timeouts and push-service rate limits
        const alertsByTournament = {};
        for (const alert of alerts) {
            const tournament = tournaments?.find(t => t.id === alert.tournament_id);
        // PUSH MIGRATION 2026-08-19: OneSignal removed. Targeting is now by
        // Supabase user id (externalIds), which maps directly onto
        // push_subscriptions.user_id. onesignal_player_id is a dead column.
        const targetUserId = alert.user_id || alert.users?.id;

            if (!tournament || !targetUserId) continue;

            // Treat DB local string as a pure Date. Coerce the current time to Eastern Time 
            // wall-clock string, then parse it identically so they are compared without TZ diffs.
            const tourneyDate = new Date(`${tournament.event_date}T${tournament.start_time || '00:00:00'}`);
            const nowEtStr = new Date().toLocaleString('en-US', { timeZone: 'America/New_York', hourCycle: 'h23' });
            // Format: "4/16/2026, 08:52:00" -> replace commas, format it so Date() plays nice
            const nowEt = new Date(nowEtStr); 
            
            const diffMs = tourneyDate - nowEt;
            const diffMins = Math.floor(diffMs / 60000);
            
            // Trigger if the tournament starts in exactly/under 60 minutes OR has started within the last 150 minutes
            const isLateRegWindow = diffMins > -150 && diffMins <= 60;

            if (isLateRegWindow) {
                if (!alertsByTournament[tournament.id]) {
                    alertsByTournament[tournament.id] = { tournament, targets: [] };
                }
                alertsByTournament[tournament.id].targets.push({ userId: targetUserId, alertId: alert.id });
            }
        }

        let processedCount = 0;
        let errorsCount = 0;

        // Throttler helper 
        const sleep = ms => new Promise(res => setTimeout(res, ms));

        // Use sequential execution over `Promise.allSettled` network stampeding to prevent 429 Too Many Requests
        for (const { tournament, targets } of Object.values(alertsByTournament || {})) {
            const chunkSize = 2000;
            for (let i = 0; i < targets.length; i += chunkSize) {
                const chunkTargets = targets.slice(i, i + chunkSize);
                const chunkUserIds = chunkTargets.map(t => t.userId);
                const chunkAlertIds = chunkTargets.map(t => t.alertId);
                
                const pushResult = await sendPushNotification({
                    externalIds: chunkUserIds,
                    event: 'late_reg_closing',
                    notifyType: 'late_reg_closing',
                    heading: 'Late Registration Alert',
                    content: `${tournament.tournament_name} at ${tournament.venue_name} is in or approaching late registration.`,
                    url: `https://smarter.poker/hub/venues/${encodeURIComponent(tournament.venue_name)}`
                });

                if (pushResult.success) {
                    const { error: err_user_pwa_alerts_jkpw8 } = await supabase.from('user_pwa_alerts').update({ last_triggered_at: new Date().toISOString(), is_active: false })
                        .in('id', chunkAlertIds);
                    if (err_user_pwa_alerts_jkpw8) console.warn('[Supabase] Silent mutation failed in user_pwa_alerts:', err_user_pwa_alerts_jkpw8.message);
                    processedCount += chunkUserIds.length;
                } else {
                    errorsCount += chunkUserIds.length;
                }
                
                // Sleep 250ms natively between simultaneous bulk-drops to defend against API strict rate checks
                await sleep(250);
            }
        }

        return res.status(200).json({ 
            success: true, 
            processed: processedCount, 
            errors: errorsCount 
        });

    } catch (e) {
        try { reportApiError(e, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
        console.warn('[late-reg-cron] FAILED', e);
        return res.status(500).json({ success: false, error: 'Internal server error' });
    }
}

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        _supabase = createClient();
    }
    return _supabase;
}

export default async function routeHandler(req, res) {
    try {
        return await handler(req, res);
    } catch (error) {
        reportApiError(error, req);
        if (!res.headersSent) {
            res.status(500).json({
                error: 'Internal server error',
                ...(process.env.NODE_ENV === 'development' ? { message: error.message } : {}),
            });
        }
    }
}
