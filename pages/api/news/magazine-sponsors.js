/**
 * Magazine sponsor pages, admin side (/api/news/magazine-sponsors).
 *
 * Dan approved selling three pages of the monthly magazine (2026-12-22): the
 * inside front cover (p. 2), the inside back cover (p. 47) and the back cover
 * (p. 48). Until a page is sold it prints our own house ad.
 *
 * GET  ?period=YYYY-MM (admin session, CRON_SECRET or the operator key):
 *      every placement for that issue, with what (if anything) stops it printing.
 * POST (a signed-in platform admin ONLY):
 *      { action: 'create', issue_period, slot, sponsor_name, headline, body,
 *        cta_label, target_url, art_url }  saves a DRAFT. A draft never prints.
 *      { action: 'approve', id }   approves a draft that passes every print
 *        check; records approved_by (the admin) and approved_at. Only an
 *        approved placement prints, at the next compile of its issue.
 *      { action: 'withdraw', id }  takes a draft or approved placement out.
 * Nothing here sends, emails or publishes anything. The table is service-role
 * only (RLS on, no browser policy). Pinned by __tests__/magazine-sponsors.law.test.mjs.
 */
import { reportApiError } from '../../../src/lib/apiErrorHandler.js';
import { applyRateLimit } from '../../../src/lib/apiRateLimit.js';
import { refuseIfDecoy } from '../../../src/lib/security/decoyCredentials.mjs';
import { authorizeRoomAdmin } from './magazine-rooms.js';
import {
    SPONSOR_SLOTS,
    buildSponsorDraftRow,
    isSponsorUuid,
    validateSponsorPlacement,
} from '../../../src/lib/magazine/sponsorPlacements.mjs';

const PERIOD_RE = /^[0-9]{4}-(0[1-9]|1[0-2])$/;
const LIST_COLUMNS =
    'id, issue_period, slot, sponsor_name, headline, body, cta_label, target_url, art_url, status, clicks, approved_by, approved_at, created_at, updated_at';

let _supabase = null;
async function getSupabase(req) {
    if (req?._supabase) return req._supabase;
    if (!_supabase) {
        const { createClient } = await import('../../../src/lib/supabaseServerClient.js');
        _supabase = createClient();
    }
    return _supabase;
}

const READ_CAP = { max: 30, windowMs: 60_000, scope: 'magazine-sponsors' };
const WRITE_CAP = { max: 10, windowMs: 60_000, scope: 'magazine-sponsors' };

function rateLimited(req, res) {
    if (typeof req?._rateLimitFn === 'function') return !req._rateLimitFn(req, res);
    return !applyRateLimit(req, res, req.method === 'GET' ? READ_CAP : WRITE_CAP);
}

async function readOne(sb, id) {
    const { data, error } = await sb.from('magazine_sponsor_placements').select(LIST_COLUMNS).eq('id', id).limit(1);
    if (error) throw error;
    return Array.isArray(data) ? data[0] || null : null;
}

export default async function handler(req, res) {
    if (await refuseIfDecoy(req, res, '/api/news/magazine-sponsors')) return;
    res.setHeader('Cache-Control', 'private, no-store');
    if (!['GET', 'POST'].includes(req.method)) {
        res.setHeader('Allow', 'GET, POST');
        return res.status(405).json({ success: false, error: 'Method Not Allowed.' });
    }
    if (rateLimited(req, res)) return;

    const sb = await getSupabase(req);
    try {
        const auth = await authorizeRoomAdmin(req, sb);
        if (!auth) return res.status(401).json({ success: false, error: 'Administrator Access Required.' });

        if (req.method === 'GET') {
            const period = String(req.query?.period || '').trim();
            if (!PERIOD_RE.test(period)) return res.status(400).json({ success: false, error: 'Enter An Issue Period As YYYY-MM.' });
            const { data, error } = await sb
                .from('magazine_sponsor_placements')
                .select(LIST_COLUMNS)
                .eq('issue_period', period)
                .order('created_at', { ascending: false })
                .limit(100);
            if (error) throw error;
            const placements = (Array.isArray(data) ? data : []).map((row) => ({ ...row, printProblems: validateSponsorPlacement(row) }));
            return res.status(200).json({ success: true, period, slots: SPONSOR_SLOTS, placements });
        }

        // Every change is made by a signed-in admin, so approved_by is a real person.
        if (auth.kind !== 'admin' || !isSponsorUuid(auth.userId)) {
            return res.status(403).json({ success: false, error: 'Sign In As An Administrator To Change Sponsor Pages.' });
        }
        const body = req.body && typeof req.body === 'object' ? req.body : {};

        if (body.action === 'create') {
            const draft = buildSponsorDraftRow(body);
            const problems = validateSponsorPlacement(draft);
            if (problems.length) {
                return res.status(400).json({ success: false, error: 'This Sponsor Page Cannot Print As Written.', problems });
            }
            const { data, error } = await sb.from('magazine_sponsor_placements').insert(draft).select(LIST_COLUMNS).limit(1);
            if (error) {
                if (String(error.code) === '23505') {
                    return res.status(409).json({ success: false, error: 'That Page Already Has A Sponsor For This Issue.' });
                }
                throw error;
            }
            return res.status(200).json({ success: true, placement: Array.isArray(data) ? data[0] || null : null });
        }

        if (body.action === 'approve' || body.action === 'withdraw') {
            const id = String(body.id || '').trim().toLowerCase();
            if (!isSponsorUuid(id)) return res.status(400).json({ success: false, error: 'A Valid Placement ID Is Required.' });
            const row = await readOne(sb, id);
            if (!row) return res.status(404).json({ success: false, error: 'Placement Not Found.' });

            if (body.action === 'approve') {
                if (row.status !== 'draft') return res.status(409).json({ success: false, error: 'Only A Draft Can Be Approved.' });
                const problems = validateSponsorPlacement(row);
                if (problems.length) {
                    return res.status(400).json({ success: false, error: 'This Sponsor Page Cannot Print As Written.', problems });
                }
                const { data, error } = await sb
                    .from('magazine_sponsor_placements')
                    .update({ status: 'approved', approved_by: auth.userId, approved_at: new Date().toISOString() })
                    .eq('id', id)
                    .eq('status', 'draft')
                    .select(LIST_COLUMNS)
                    .limit(1);
                if (error) throw error;
                const saved = Array.isArray(data) ? data[0] || null : null;
                if (!saved) return res.status(409).json({ success: false, error: 'This Placement Changed. Reload And Try Again.' });
                return res.status(200).json({ success: true, placement: saved });
            }

            if (row.status === 'withdrawn') return res.status(409).json({ success: false, error: 'This Placement Is Already Withdrawn.' });
            const { data, error } = await sb
                .from('magazine_sponsor_placements')
                .update({ status: 'withdrawn' })
                .eq('id', id)
                .in('status', ['draft', 'approved'])
                .select(LIST_COLUMNS)
                .limit(1);
            if (error) throw error;
            const saved = Array.isArray(data) ? data[0] || null : null;
            if (!saved) return res.status(409).json({ success: false, error: 'This Placement Changed. Reload And Try Again.' });
            return res.status(200).json({ success: true, placement: saved });
        }

        return res.status(400).json({ success: false, error: 'Unknown Action.' });
    } catch (error) {
        try {
            reportApiError(error, req);
        } catch {
            /* ignore */
        }
        return res.status(500).json({ success: false, error: 'Magazine Sponsor Operation Failed.' });
    }
}
