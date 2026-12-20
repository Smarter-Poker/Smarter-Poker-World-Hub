/**
 * emailVerifiedGate.js — helper for routes that require a verified email
 * ═════════════════════════════════════════════════════════════════════════
 * Phase 6.1.12 — Trust & Safety §1.3.4
 *
 * Supabase's auth.users row has `email_confirmed_at` (nullable). Any route
 * that takes real-value actions (purchases, transfers, account changes)
 * should block unverified users to kill a very common signup-spam /
 * chargeback-shield pattern: attacker opens 1000 accounts with fake emails,
 * burns the signup bonus, abandons. With this gate, signup-bonus diamonds
 * still land on the profile — but the moment the user tries to *do*
 * anything with them, we force email verification first.
 *
 * Usage:
 *   const { requireEmailVerified } = require of src/lib/emailVerifiedGate (relative to the route);
 *   // `user` is the object returned from the token check (auth getUser(token))
 *   const gate = requireEmailVerified(user);
 *   if (!gate.ok) return res.status(gate.status).json(gate.body);
 *
 * Or, for routes that have the Supabase client already:
 *   const gate = await requireEmailVerifiedByUserId(supabase, userId);
 *   if (!gate.ok) return res.status(gate.status).json(gate.body);
 *
 * Preferred (2026-12-08): one call that decides for any user object, the
 * fast local-JWT shape included:
 *   const gate = await requireEmailVerifiedFor(supabase, user);
 *   if (!gate.ok) return res.status(gate.status).json(gate.body);
 *
 * CONFIRMED IS NOT PROVEN (2026-12-08, review finding F2.1). This gate exists
 * to prove the address. `email_confirmed_at` proves it for an ordinary signup
 * (Supabase Auth mailed the confirmation link), but /api/reddit/start-signup
 * creates accounts with `email_confirm: true` and sends no mail. Those
 * accounts carry app_metadata.email_ownership = 'unproven' (server-owned; the
 * browser cannot write it) and pass this gate only once the mailed link,
 * /api/email/verify, has set profiles.email_verified = true. A record that
 * cannot be read is "could not tell": 503, never allowed.
 */

const UNVERIFIED_RESPONSE = {
    ok: false,
    status: 403,
    body: {
        success: false,
        error: 'Email verification required',
        code: 'email_not_verified',
        message:
            'Please verify your email address to complete this action. Check your inbox for the confirmation link we sent when you signed up, or request a new one from your account settings.',
    },
};

const UNAVAILABLE_RESPONSE = {
    ok: false,
    status: 503,
    body: {
        success: false,
        error: 'Email verification could not be checked',
        code: 'email_verification_unavailable',
        message: 'We Could Not Check Your Email Verification Right Now. Please Try Again.',
    },
};

const NOT_AUTHENTICATED = {
    ok: false,
    status: 401,
    body: { success: false, error: 'Not authenticated' },
};

/** Marked by a route that confirmed the address without mailing it. */
function ownershipUnproven(user) {
    return user?.app_metadata?.email_ownership === 'unproven';
}

/**
 * Has the account proven it controls its mailbox?
 *   true  - confirmed by Supabase Auth's mailed link, or an unproven-marked
 *           account whose profiles.email_verified was set by /api/email/verify
 *   false - not confirmed, or marked unproven and never verified by mail
 *   null  - a record could not be read (callers must refuse)
 *
 * `user` may be a full auth user (auth.getUser) or the fast local-JWT shape
 * { id, email, role, aud }, which carries no email_confirmed_at: that is "not
 * told", so the auth record is read with the service-role client.
 */
async function readMailboxProof(supabase, user) {
    if (!user || typeof user.id !== 'string' || !user.id) return null;
    let authUser = user;
    // Hydrate whenever email_confirmed_at OR app_metadata is omitted (partial
    // user objects or fast local-JWT shapes) so email_ownership='unproven'
    // can never be silently bypassed.
    if (typeof user.email_confirmed_at === 'undefined' || typeof user.app_metadata === 'undefined') {
        try {
            const { data, error } = await supabase.auth.admin.getUserById(user.id);
            if (error || !data?.user) return null;
            authUser = data.user;
        } catch (_error) {
            return null;
        }
    }
    if (authUser.email_confirmed_at && !ownershipUnproven(authUser)) return true;
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('email_verified')
            .eq('id', user.id)
            .maybeSingle();
        if (error) return null;
        return data?.email_verified === true;
    } catch (_error) {
        return null;
    }
}

/**
 * The gate every real-value route uses: 401 without a user, 403 when the
 * mailbox is not proven, 503 when it could not be told.
 */
async function requireEmailVerifiedFor(supabase, user) {
    if (!user || !user.id) return NOT_AUTHENTICATED;
    const proven = await readMailboxProof(supabase, user);
    if (proven === true) return { ok: true };
    if (proven === false) return UNVERIFIED_RESPONSE;
    return UNAVAILABLE_RESPONSE;
}

/**
 * Synchronous check against a user object already returned from
 * the token check (auth getUser(token)). It cannot read profiles, so an account marked
 * unproven is refused here; use requireEmailVerifiedFor to let a mailed proof
 * through.
 *
 * @param {object|null} user
 * @returns {{ok:boolean, status?:number, body?:object}}
 */
function requireEmailVerified(user) {
    if (!user) {
        return {
            ok: false,
            status: 401,
            body: { success: false, error: 'Not authenticated' },
        };
    }
    if (user.email_confirmed_at && !ownershipUnproven(user)) {
        return { ok: true };
    }
    return UNVERIFIED_RESPONSE;
}

/**
 * Async check using the service-role client to look up the auth.users row.
 * Use when the caller has a user id but not the full user object.
 *
 * @param {object} supabase - service-role client
 * @param {string} userId
 * @returns {Promise<{ok:boolean, status?:number, body?:object}>}
 */
async function requireEmailVerifiedByUserId(supabase, userId) {
    if (!userId) return NOT_AUTHENTICATED;
    // An id alone carries no email_confirmed_at, so the auth record is read.
    return requireEmailVerifiedFor(supabase, { id: userId });
}

module.exports = {
    readMailboxProof,
    requireEmailVerifiedFor,
    requireEmailVerified,
    requireEmailVerifiedByUserId,
};
