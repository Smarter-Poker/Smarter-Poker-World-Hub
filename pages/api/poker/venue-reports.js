/**
 * POST /api/poker/venue-reports  (Report A Problem on a venue page)
 *
 * Body: { venue_id, field: time|closed|phone|address|website|other,
 *         details, tournament? }
 *
 * Anyone may report; a signed-in reporter is attributed. Each report is
 * stored in public.pnm_venue_reports and delivered to the owner's Messenger
 * Report A Bug inbox, with a phone push, by the same route every bug report
 * takes: pnm_submit_venue_report writes a [BUG] live_help_tickets row in the
 * same transaction, and that table's zz_bug_report_reaches_owner trigger
 * routes it (fn_route_bug_report_to_owner). There is no second delivery path
 * here, and no e-mail: the inbox is the review queue.
 *
 * Abuse limits: the shared in-memory limiter (per instance) and the durable
 * check_rate_limit_strict authority (across instances): anonymous callers 4
 * per hour per address, signed-in callers 12 per hour per account.
 */
import { sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { getServiceSupabase } from '../../../src/lib/apiSupabase';
import { applyRateLimit, applyDurableRateLimit } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { buildVenueReportTicket, validateVenueReport } from '../../../src/lib/poker-near-me/venueReports.mjs';

export const ANON_REPORTS_PER_HOUR = 4;
export const USER_REPORTS_PER_HOUR = 12;

function clientAddress(req) {
    const realIp = req.headers?.['x-real-ip'];
    if (realIp) return String(realIp).trim();
    const forwarded = req.headers?.['x-forwarded-for'];
    if (forwarded) {
        const parts = String(forwarded).split(',');
        return parts[parts.length - 1].trim();
    }
    return req.socket?.remoteAddress || 'unknown';
}

export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }
    if (!applyRateLimit(req, res, { max: 3, windowMs: 60_000, scope: 'pnm-venue-report' })) return;

    try {
        const checked = validateVenueReport(req.body || {});
        if (!checked.ok) return res.status(400).json({ success: false, error: checked.error });
        const { venueId, field, details, tournament } = checked.value;
        const db = getServiceSupabase();

        let userId = null;
        if (req.headers.authorization?.startsWith('Bearer ')) {
            const { user } = await getServerUserWithFallback(req, db);
            userId = user?.id || null;
        }

        const limited = await applyDurableRateLimit(db, res, userId
            ? { key: `pnm-venue-report:user:${userId}`, max: USER_REPORTS_PER_HOUR, windowSeconds: 3600 }
            : { key: `pnm-venue-report:ip:${clientAddress(req)}`, max: ANON_REPORTS_PER_HOUR, windowSeconds: 3600 });
        if (!limited) return;

        const { data: venue, error: venueError } = await db
            .from('poker_venues')
            .select('id, name, city, state')
            .eq('id', venueId)
            .maybeSingle();
        if (venueError) throw venueError;
        if (!venue) return res.status(404).json({ success: false, error: 'Unknown Venue' });

        const ticket = buildVenueReportTicket({
            venue, field, details, tournament, userAgent: req.headers['user-agent'] || '',
        });
        const { data, error } = await db.rpc('pnm_submit_venue_report', {
            p_venue_id: venue.id,
            p_field: field,
            p_details: details,
            p_tournament_ref: tournament,
            p_reporter_user_id: userId,
            p_subject: ticket.subject,
            p_description: ticket.description,
        });
        if (error) throw error;

        return res.status(201).json({
            success: true,
            reference: data?.reference || null,
            delivered: data?.delivery_status === 'delivered',
        });
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_e) { console.warn('[venue-reports] report failed:', _e?.message || _e); }
        console.warn('[venue-reports] submit failed:', err?.message || err);
        return res.status(500).json({ success: false, error: 'Report Could Not Be Sent. Please Try Again.' });
    }
}
