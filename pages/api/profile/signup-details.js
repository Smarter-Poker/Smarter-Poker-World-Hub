import { getSupabaseAdmin } from '../../../lib/supabaseAdmin';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { isSafeRelativePath } from '../../../src/lib/clubInvite';
import { isNewSocialSignup, socialProfileValues } from '../../../src/lib/signupProfileDetails.mjs';

const PROFILE_COLUMNS = 'city,state,country,birth_year';

/** Complete the caller's month-precision profile. Pending enrollment is server-owned. */
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST') return res.status(405).json({ error: 'Method Not Allowed' });
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    try {
        const db = getSupabaseAdmin();
        const { user: caller, error: authError, status } = await getServerUserWithFallback(req, db);
        if (status === 503) return res.status(503).json({ error: 'Your Session Could Not Be Checked. Please Try Again.' });
        if (authError || !caller || caller.id !== req.body?.accountId) {
            return res.status(401).json({ error: 'Please Sign In To Finish Your Profile' });
        }
        const { data, error: lookupError } = await db.auth.admin.getUserById(caller.id);
        if (lookupError || !data?.user) throw new Error('Account Read Failed');
        const account = data.user;
        const membership = account.app_metadata || {};
        if (!['google', 'facebook'].includes(membership.provider)) {
            return res.status(403).json({ error: 'This Signup Step Is For A New Social Account' });
        }
        if (membership.signup_profile_details_completed === true) return res.status(200).json({ success: true, completed: true });
        if (membership.signup_profile_details_pending !== true && !isNewSocialSignup(account)) {
            return res.status(403).json({ error: 'Use Edit Profile To Change An Existing Account' });
        }
        if (req.body.action === 'begin') {
            if (membership.signup_profile_details_pending !== true) {
                const next = req.body.next;
                const safeNext = isSafeRelativePath(next) && !/^\/auth(?:\/|\?|$)/.test(next) ? next : '/hub';
                const { error } = await db.auth.admin.updateUserById(caller.id, {
                    app_metadata: { signup_profile_details_pending: true, signup_profile_next: safeNext },
                });
                if (error) throw new Error('Signup Could Not Be Resumed');
            }
            return res.status(200).json({ success: true });
        }
        const { error, profile, metadata } = socialProfileValues(req.body);
        if (error) return res.status(400).json({ error });
        // The signup trigger creates the profile with a null birth_year. Elect the first
        // submitted year/location in the existing row. A concurrent request may only finish
        // that same profile. The uncollected day is never part of either write.
        const { data: saved, error: profileError } = await db.from('profiles').update(profile)
            .eq('id', caller.id).is('birth_year', null).select(PROFILE_COLUMNS).maybeSingle();
        if (profileError) throw new Error('Profile Save Failed');
        if (!saved) {
            const { data: prior, error: priorError } = await db.from('profiles').select(PROFILE_COLUMNS).eq('id', caller.id).maybeSingle();
            if (priorError || !prior) throw new Error('Profile Read Failed');
            if (Object.keys(profile).some(key => profile[key] !== prior[key])) {
                return res.status(409).json({ error: 'Review The Details Already Saved For Your Account And Confirm Again.', prior });
            }
        }
        // Mark completion only when the matching profile exists. A retry after an auth
        // write failure can finish it. Simultaneous equivalent requests agree on all
        // shared values. Month precision exists only in Auth, so no second month can drift.
        const { error: metadataError } = await db.auth.admin.updateUserById(caller.id, {
            user_metadata: metadata,
            app_metadata: { signup_profile_details_completed: true, signup_profile_details_pending: false,
                signup_profile_next: null, signup_terms_confirmed_at: new Date().toISOString() },
        });
        if (metadataError) throw new Error('Signup Details Save Failed');
        return res.status(200).json({ success: true });
    } catch {
        return res.status(503).json({ error: 'Your Profile Could Not Be Saved. Please Try Again.' });
    }
}
