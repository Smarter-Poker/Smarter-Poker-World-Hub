/**
 * Fresh proof before an account is erased (2026-12-10 route audit).
 *
 * /api/auth/delete-account has asked for this since 2026-12-08 (review finding
 * F2.13): with a second factor on the account, a confirmation inside the
 * step-up window; without one, a sign-in inside RECENT_SIGN_IN_MAX_AGE_SEC. A
 * factor record that cannot be read is "could not check", never "no factor".
 *
 * /api/account/delete-gdpr erases the same account and asked for none of it:
 * a bearer token alone (a borrowed device, a copied token) was enough. Both
 * routes are meant to give the same answer, so the rule lives here for any
 * route that erases the caller's own account.
 *
 * @returns {{ ok: true } | { ok: false, status: number, body: object }}
 */
import { requireRecentMfa } from './mfaGate';
import { recentSignIn, bearerTokenOf } from './recentSignIn.mjs';

export async function requireAccountClosureProof(req, supabase, user) {
    if (!user?.id) return { ok: false, status: 401, body: { success: false, error: 'Not authenticated' } };

    const { data: factor, error: factorError } = await supabase
        .from('user_mfa_factors')
        .select('enabled')
        .eq('user_id', user.id)
        .maybeSingle();
    if (factorError) {
        return {
            ok: false,
            status: 503,
            body: {
                success: false,
                error: 'We could not confirm your sign-in right now. Nothing was changed. Please try again.',
            },
        };
    }

    if (factor?.enabled) {
        const gate = await requireRecentMfa(req, supabase, user);
        if (gate?.ok) return { ok: true };
        return {
            ok: false,
            status: gate?.status || 403,
            body: {
                success: false,
                error: gate?.reason || 'Step-up confirmation required',
                requiresMfa: true,
                requiresStepUp: gate?.requiresStepUp === true,
                maxAgeSec: gate?.maxAgeSec,
            },
        };
    }

    const recent = recentSignIn(bearerTokenOf(req), { userId: user.id });
    if (recent.ok) return { ok: true };
    return {
        ok: false,
        status: 403,
        body: {
            success: false,
            error: `For your safety, sign out and sign in again, then delete your account within ${Math.round(recent.maxAgeSec / 60)} minutes.`,
            requiresReauth: true,
            maxAgeSec: recent.maxAgeSec,
        },
    };
}
