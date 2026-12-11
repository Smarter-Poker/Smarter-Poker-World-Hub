import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
/**
 * Employee Claim API: POST /api/employee/claim
 * A signed-in hub user redeems a manager-issued claim code to link their
 * account to a venue staff record.
 *
 * SECURITY (2026-12-08, review finding F2.9). The code is short, so this route
 * is what stands between a guessing script and a staff position:
 *   - every redeem attempt is counted per account by the durable limiter
 *     (check_rate_limit_strict): 10 an hour, and a limiter that cannot be read
 *     refuses the attempt;
 *   - a code is spent in ONE conditional write (still unclaimed, still inside
 *     its expiry) before anything is linked, so two requests cannot both
 *     redeem it and a used code never links a second account;
 *   - the staff link is a second conditional write (still unlinked, still
 *     active). If it does not land the code stays spent and the manager
 *     issues a new one; nothing is linked on a maybe.
 */
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, applyDurableRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

export const CLAIM_ATTEMPTS_PER_HOUR = 10;
const CODE_RE = /^[A-Z0-9]{4,64}$/;

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        _supabase = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY);
    }
    return _supabase;
}

const unavailable = res => res.status(503).json({ success: false, error: 'Unable To Check That Code Right Now. Please Try Again.' });

export default async function handler(req, res) {
  try {
    if (['POST','PUT','PATCH','DELETE'].includes(req.method)) {
      if (!applyRateLimit(req, res, LIMITS.write)) return;
    }
    if (req.method !== 'POST') {
        return res.status(405).json({ success: false, error: 'Method not allowed' });
    }
    if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
        return res.status(500).json({ success: false, error: 'Server Configuration Error' });
    }

    const supabase = getSupabase();

    // Authenticate the hub user
    const token = (req.headers.authorization || '').replace('Bearer ', '');
    if (!token) {
        return res.status(401).json({ success: false, error: 'Authentication required' });
    }
    const { user, error: authErr } = await getServerUserWithFallback(req, supabase);
    if (authErr || !user?.id) {
        return res.status(401).json({ success: false, error: 'Invalid session' });
    }

    const code = typeof req.body?.code === 'string' ? req.body.code.toUpperCase().trim() : '';
    if (!CODE_RE.test(code)) {
        return res.status(400).json({ success: false, error: 'Valid claim code required' });
    }

    // Counted before the lookup, right or wrong, so guesses cannot be free.
    if (!(await applyDurableRateLimit(supabase, res, {
        key: `staff-claim:${user.id}`, max: CLAIM_ATTEMPTS_PER_HOUR, windowSeconds: 3600,
    }))) return undefined;

    const { data: claim, error: claimErr } = await supabase
        .from('staff_claim_tokens')
        .select('id, staff_id, venue_id, expires_at, claimed_by')
        .eq('token', code)
        .maybeSingle();
    if (claimErr) {
        console.warn('[employee/claim] token read failed:', claimErr.message);
        return unavailable(res);
    }
    if (!claim) {
        return res.status(404).json({ success: false, error: 'Invalid claim code' });
    }
    if (claim.claimed_by) {
        return res.status(400).json({ success: false, error: 'This code has already been used' });
    }
    const nowIso = new Date().toISOString();
    if (!claim.expires_at || new Date(claim.expires_at) <= new Date(nowIso)) {
        return res.status(400).json({ success: false, error: 'This code has expired. Ask your manager for a new one.' });
    }

    const { data: staff, error: staffErr } = await supabase
        .from('commander_staff')
        .select('id, display_name, role, linked_user_id, venue_id, is_active')
        .eq('id', claim.staff_id)
        .maybeSingle();
    if (staffErr) {
        console.warn('[employee/claim] staff read failed:', staffErr.message);
        return unavailable(res);
    }
    if (!staff || staff.is_active !== true || String(staff.venue_id) !== String(claim.venue_id)) {
        return res.status(404).json({ success: false, error: 'Staff record not found' });
    }
    if (staff.linked_user_id) {
        return res.status(400).json({
            success: false,
            error: staff.linked_user_id === user.id
                ? 'You are already linked to this venue'
                : 'This staff position is already linked to another account',
        });
    }

    // Check if this user is already linked as staff at this venue
    const { data: existingLink, error: existingErr } = await supabase
        .from('commander_staff')
        .select('id')
        .eq('venue_id', staff.venue_id)
        .eq('linked_user_id', user.id)
        .eq('is_active', true)
        .limit(1);
    if (existingErr) {
        console.warn('[employee/claim] existing link read failed:', existingErr.message);
        return unavailable(res);
    }
    if (existingLink?.length > 0) {
        return res.status(400).json({ success: false, error: 'You are already linked to this venue' });
    }

    // Spend the code: one write that only lands while it is unclaimed and unexpired.
    const { data: spent, error: spendErr } = await supabase
        .from('staff_claim_tokens')
        .update({ claimed_by: user.id, claimed_at: nowIso })
        .eq('id', claim.id)
        .is('claimed_by', null)
        .gte('expires_at', nowIso)
        .select('id');
    if (spendErr) {
        console.warn('[employee/claim] token spend failed:', spendErr.message);
        return unavailable(res);
    }
    if (!spent || spent.length === 0) {
        return res.status(400).json({ success: false, error: 'This code has already been used' });
    }

    // Link the account: only while the position is still unlinked and active.
    const { data: linked, error: updateErr } = await supabase
        .from('commander_staff')
        .update({ linked_user_id: user.id })
        .eq('id', staff.id)
        .eq('is_active', true)
        .is('linked_user_id', null)
        .select('id');
    if (updateErr || !linked || linked.length === 0) {
        console.warn('[employee/claim] staff link did not land:', updateErr?.message || 'no row updated');
        return res.status(409).json({
            success: false,
            error: 'We Could Not Link This Position. Ask Your Manager For A New Claim Code.',
        });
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
            message: `Account linked! You are now connected as ${staff.display_name} (${staff.role}) at ${venue?.name || 'this venue'}.`,
        },
    });

  } catch (err) {
    try { reportApiError(err, req); } catch (_reportError) { console.warn('[App] Handled exception:', _reportError?.message || _reportError); }
    console.warn('[API Error]', err);
    if (!res.headersSent) return res.status(500).json({ success: false, error: 'Internal server error' });
  }
}
