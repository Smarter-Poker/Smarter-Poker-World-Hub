/* GET /api/email/verify?t=<signed token>
   The link in the verification email (Dan, 2026-12-02). A valid, unexpired
   token issued for the account's CURRENT address stamps profiles.email_verified
   (a trust column the browser cannot write) and then asks the KingFish signup
   bonus door, public.fn_ca_kingfish_signup_bonus, which pays the 25 chips from
   the union promo wallet when the player qualifies and answers a replay as
   already claimed. The door decides who qualifies; this route never does.
   Since 2026-12-14 (Dan) the door pays only a player whose $1 first month of
   VIP is paid; everyone else is refused with 'vip_signup_required'. */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { verifyEmailVerifyToken, emailFingerprint } from '../../../src/lib/email/emailVerifyToken.mjs';

let _supabase = null;
function getSupabase() {
    if (!_supabase) {
        const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
        _supabase = createClient(url, requireServiceRoleKey('email/verify'));
    }
    return _supabase;
}

const DONE = '/hub/club-arena/?emailVerified=1';
const DONE_WITH_CHIPS = '/hub/club-arena/?emailVerified=1&welcome=chips';
const DONE_WITH_TICKET = '/hub/club-arena/clubs/a41434bb-8d0c-400a-8f0d-e8b3d65afed4/cashier?tab=tickets&emailVerified=1&welcome=ticket';
const FAILED = '/hub?emailVerify=expired';

export default async function handler(req, res) {
    try {
        if (req.method !== 'GET') return res.status(405).json({ success: false, error: 'Method not allowed' });
        if (!applyRateLimit(req, res, LIMITS.write)) return undefined;

        const check = verifyEmailVerifyToken(typeof req.query?.t === 'string' ? req.query.t : '');
        if (!check.valid) return res.redirect(302, FAILED);

        const supabase = getSupabase();
        const { data, error } = await supabase.auth.admin.getUserById(check.userId);
        const email = typeof data?.user?.email === 'string' ? data.user.email.trim() : '';
        // The token proves control of the address it was sent to, so it must
        // still be the account's address.
        if (error || !email || emailFingerprint(email) !== check.emailHash) return res.redirect(302, FAILED);

        const { data: updated, error: updateErr } = await supabase
            .from('profiles')
            .update({ email_verified: true })
            .eq('id', check.userId)
            .select('id');
        if (updateErr || !updated || updated.length === 0) {
            console.warn('[email-verify] profile update failed:', updateErr?.message || 'no row updated');
            return res.status(503).send('We Could Not Save Your Email Verification. Please Open The Link Again.');
        }

        // The mailbox is proven now. Accounts created by /api/reddit/start-signup
        // carry app_metadata.email_ownership = 'unproven' (2026-12-08, F2.1), and
        // accounts with null email_confirmed_at also need Auth confirmation synced.
        // profiles.email_verified above is the authority, so a failure here is
        // logged and never undoes it.
        if (data.user.app_metadata?.email_ownership === 'unproven' || !data.user.email_confirmed_at) {
            try {
                const { error: markErr } = await supabase.auth.admin.updateUserById(check.userId, {
                    email_confirm: true,
                    app_metadata: { ...(data.user.app_metadata || {}), email_ownership: 'proven' },
                });
                if (markErr) console.warn('[email-verify] email_ownership/confirm sync failed:', markErr.message);
            } catch (markThrow) {
                console.warn('[email-verify] email_ownership/confirm sync threw:', markThrow?.message || markThrow);
            }
        }

        try {
            await supabase
                .from('club_invite_promo_offers')
                .update({
                    email_code_hash: null,
                    email_code_expires_at: null,
                    email_code_attempts: 0,
                    email_bounce_reason: null,
                    updated_at: new Date().toISOString(),
                })
                .eq('user_id', check.userId);
        } catch { /* non-blocking code clear */ }

        let granted = false;
        let grantedTicket = false;
        let ticketRedirectPath = DONE_WITH_TICKET;
        try {
            const [{ attemptKingsClubAdOfferAutoPayout }, { readDeviceIdFromRequest }] = await Promise.all([
                import('../../../src/lib/acquisition/kingsClubAdOfferPayout.mjs'),
                import('../../../src/lib/acquisition/deviceIdCookie.mjs'),
            ]);
            const fwd = req.headers?.['x-forwarded-for'];
            const clientIp = typeof fwd === 'string' && fwd.trim()
                ? fwd.split(',')[0].trim()
                : String(req.socket?.remoteAddress || '').trim();
            const adOfferRes = await attemptKingsClubAdOfferAutoPayout(supabase, {
                userId: check.userId,
                email,
                deviceId: readDeviceIdFromRequest(req),
                clientIp,
            });
            if (adOfferRes?.success && (adOfferRes?.status === 'auto_issued' || adOfferRes?.status === 'already_issued')) {
                if (adOfferRes.offerType === 'ticket35') {
                    grantedTicket = true;
                    if (adOfferRes.nextTournament35?.path) {
                        ticketRedirectPath = `${adOfferRes.nextTournament35.path}?emailVerified=1&welcome=ticket`;
                    }
                } else if (adOfferRes.offerType === 'chips25') {
                    granted = true;
                }
            }
        } catch (adOfferThrow) {
            console.warn('[email-verify] Kings Club ad offer auto-payout threw:', adOfferThrow?.message || adOfferThrow);
        }
        if (!granted && !grantedTicket) {
            try {
                const { data: bonus, error: bonusErr } = await supabase.rpc('fn_ca_kingfish_signup_bonus', { p_user_id: check.userId });
                if (bonusErr) console.warn('[email-verify] fn_ca_kingfish_signup_bonus failed:', bonusErr.message);
                else granted = bonus?.success === true && bonus?.status === 'granted';
            } catch (bonusThrow) {
                console.warn('[email-verify] fn_ca_kingfish_signup_bonus threw:', bonusThrow?.message || bonusThrow);
            }
        }
        return res.redirect(302, grantedTicket ? ticketRedirectPath : granted ? DONE_WITH_CHIPS : DONE);
    } catch (err) {
        if (sendServiceKeyMissing(res, err)) return;
        try { reportApiError(err, req); } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
        if (!res.headersSent) return res.status(500).send('Something Went Wrong. Please Open The Link Again.');
        return undefined;
    }
}
