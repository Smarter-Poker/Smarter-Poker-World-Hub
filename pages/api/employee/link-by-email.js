import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Link by Email API: GET and POST /api/employee/link-by-email
 *
 * Offers (GET) and confirms (POST) a link between the signed-in account and a
 * Club Commander staff record that carries the same email address.
 *
 * SECURITY (2026-12-08, review finding F2.1). An email address on an account is
 * not proof that the person owns the mailbox: /api/reddit/start-signup creates
 * accounts that Supabase Auth reports as email-confirmed without any mail being
 * sent, so `user.email` and `email_confirmed_at` cannot authorize anything.
 * This route therefore requires all of:
 *   1. the account's CURRENT address, read from Supabase Auth with the service
 *      role (never the JWT claim, never the request);
 *   2. profiles.email_verified = true, a trust column only the mailed signed
 *      link (/api/email/verify) can set and no browser can write;
 *   3. a staff role that is safe to link by email alone. Owner and manager
 *      positions (and any role this file does not know) are linked only with
 *      the room's claim code (/api/employee/claim), which a manager issues.
 * Anything this route cannot read is a refusal, never a pass.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, applyDurableRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

// Roles that may be linked on a mailbox-proven email alone. An allowlist, so a
// role added later stays claim-code-only until someone decides otherwise.
export const EMAIL_LINKABLE_ROLES = Object.freeze(['dealer', 'floor', 'brush', 'cashier', 'security', 'dualrate']);

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        _supabase = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY);
    }
    return _supabase;
}

function emailLinkable(role) {
    return EMAIL_LINKABLE_ROLES.includes(String(role || '').toLowerCase());
}

/**
 * Who is asking, and is their email mailbox-proven?
 * Returns { ok:true, userId, email, verified } or { ok:false, status, error }.
 */
async function resolveCaller(req, supabase) {
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) return { ok: false, status: 401, error: 'Auth required' };

    const { user, error: authErr } = await getServerUserWithFallback(req, supabase);
    if (authErr || !user?.id) return { ok: false, status: 401, error: 'Invalid session' };

    // The authoritative address. A JWT keeps its email claim until it expires.
    const { data: authData, error: authReadErr } = await supabase.auth.admin.getUserById(user.id);
    if (authReadErr || !authData?.user) {
        console.warn('[link-by-email] auth user read failed:', authReadErr?.message || 'no user');
        return { ok: false, status: 503, error: 'Unable To Check Your Account Right Now. Please Try Again.' };
    }
    const email = typeof authData.user.email === 'string' ? authData.user.email.trim().toLowerCase() : '';

    const { data: profile, error: profileErr } = await supabase
        .from('profiles')
        .select('email_verified')
        .eq('id', user.id)
        .maybeSingle();
    if (profileErr) {
        console.warn('[link-by-email] profile read failed:', profileErr.message);
        return { ok: false, status: 503, error: 'Unable To Check Your Account Right Now. Please Try Again.' };
    }

    return { ok: true, userId: user.id, email, verified: Boolean(email) && profile?.email_verified === true };
}

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }
    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return res.status(500).json({ success: false, error: 'Server Configuration Error' });
    }

    if (req.method === 'GET') return await handleGet(req, res);
    return await handlePost(req, res);

  } catch (err) {
    try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}

// GET: staff records this account may link by email
async function handleGet(req, res) {
    const supabase = getSupabase();
    const caller = await resolveCaller(req, supabase);
    if (!caller.ok) return res.status(caller.status).json({ success: false, error: caller.error });

    // An unproven address is told nothing about which rooms hold it.
    if (!caller.verified) {
        return res.status(200).json({ success: true, data: { matches: [], email_verification_required: true } });
    }

    const { data: rows, error: matchErr } = await supabase
        .from('commander_staff')
        .select('id, display_name, role, venue_id, email')
        .eq('email', caller.email)
        .is('linked_user_id', null)
        .eq('is_active', true)
        .limit(100);
    if (matchErr) {
        console.warn('[link-by-email] staff match read failed:', matchErr.message);
        return res.status(503).json({ success: false, error: 'Unable To Check Staff Records Right Now. Please Try Again.' });
    }

    const matches = (rows || []).filter(m => emailLinkable(m.role));
    if (!matches.length) {
        return res.status(200).json({ success: true, data: { matches: [] } });
    }

    const venueIds = [...new Set(matches.map(m => m.venue_id))];
    const { data: venues } = await supabase
        .from('poker_venues')
        .select('id, name')
        .in('id', venueIds)
        .limit(100);
    const venueMap = Object.fromEntries((venues || []).map(v => [v.id, v.name]));

    return res.status(200).json({
        success: true,
        data: {
            matches: matches.map(m => ({
                staff_id: m.id,
                display_name: m.display_name,
                role: m.role,
                venue_id: m.venue_id,
                venue_name: venueMap[m.venue_id] || 'Unknown Venue',
            })),
        },
    });
}

// POST: confirm an email-based link
async function handlePost(req, res) {
    const supabase = getSupabase();
    const caller = await resolveCaller(req, supabase);
    if (!caller.ok) return res.status(caller.status).json({ success: false, error: caller.error });

    const staffId = typeof req.body?.staff_id === 'string' ? req.body.staff_id.trim() : '';
    if (!staffId) return res.status(400).json({ success: false, error: 'staff_id required' });

    if (!(await applyDurableRateLimit(supabase, res, { key: `staff-link-email:${caller.userId}`, max: 10, windowSeconds: 3600 }))) return undefined;

    if (!caller.verified) {
        return res.status(403).json({
            success: false,
            code: 'email_not_verified',
            error: 'Verify Your Email Address First. Open The Link We Emailed You, Then Try Again, Or Ask Your Manager For A Claim Code.',
        });
    }

    const { data: staff, error: staffErr } = await supabase
        .from('commander_staff')
        .select('id, display_name, role, venue_id, email, linked_user_id')
        .eq('id', staffId)
        .eq('email', caller.email)
        .eq('is_active', true)
        .maybeSingle();
    if (staffErr) {
        console.warn('[link-by-email] staff read failed:', staffErr.message);
        return res.status(503).json({ success: false, error: 'Unable To Check Staff Records Right Now. Please Try Again.' });
    }
    if (!staff || String(staff.email || '').trim().toLowerCase() !== caller.email) {
        return res.status(404).json({ success: false, error: 'No matching staff record found' });
    }

    if (!emailLinkable(staff.role)) {
        return res.status(403).json({
            success: false,
            code: 'claim_code_required',
            error: 'This Position Is Linked With A Claim Code From The Room. Ask The Room Owner Or A Manager For One.',
        });
    }

    if (staff.linked_user_id) {
        return res.status(400).json({ success: false, error: 'This staff position is already linked' });
    }

    // One conditional write: the row must still be unlinked, active and
    // carrying this address when the link lands.
    const { data: linked, error: updateErr } = await supabase
        .from('commander_staff')
        .update({ linked_user_id: caller.userId })
        .eq('id', staff.id)
        .eq('email', caller.email)
        .eq('is_active', true)
        .is('linked_user_id', null)
        .select('id');
    if (updateErr) {
        return res.status(500).json({ success: false, error: 'Failed to link account' });
    }
    if (!linked || linked.length === 0) {
        return res.status(409).json({ success: false, error: 'This staff position is already linked' });
    }

    const { data: venue } = await supabase
        .from('poker_venues')
        .select('name')
        .eq('id', staff.venue_id)
        .maybeSingle();

    return res.status(200).json({
        success: true,
        data: {
            staff_name: staff.display_name,
            venue_name: venue?.name || 'Unknown Venue',
            role: staff.role,
        },
    });
}
