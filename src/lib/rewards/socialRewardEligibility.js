/**
 * Who may be paid a SOCIAL reward (share, post, comment, reaction, follow).
 *
 * The catalog says it in one line (src/config/diamondRewards.js): social
 * actions need an account at least 24 hours old AND a proven mailbox. Until
 * 2026-12-10 that second half lived only in pages/api/rewards/claim.js, a
 * door that no longer pays social actions at all. The five routes that DO pay
 * them checked the account age only, and skipped even that when the profile
 * row had no created_at. So an account made by /api/reddit/start-signup
 * (confirmed with no mail sent, app_metadata.email_ownership = 'unproven')
 * collected every social reward a day after it was created.
 *
 * This is the one rule, called by each paying route before award_diamonds_v2:
 *
 *   - the profile row could not be read           -> 503, nothing paid
 *   - no creation date, or younger than 24 hours  -> not_eligible
 *   - mailbox not proven                          -> not_eligible
 *
 * "Proven" is exactly what the store and gift gates mean
 * (src/lib/emailVerifiedGate.js, review finding F2.1): confirmed by Supabase
 * Auth's mailed link and not marked unproven, or profiles.email_verified set
 * by the mailed link at /api/email/verify.
 *
 * The proof is read by readMailboxProof, the function those gates use, so the
 * fast local-JWT user object the patched auth.getUser returns (no
 * email_confirmed_at on it) is checked against its auth record instead of
 * being guessed at. "Could not tell" is 503, never paid.
 */
import { readMailboxProof } from '../emailVerifiedGate';

export const SOCIAL_REWARD_MIN_ACCOUNT_AGE_MS = 24 * 60 * 60 * 1000;

function refusal(message) {
    return {
        ok: false,
        status: 200,
        body: { success: false, reason: 'not_eligible', awarded: 0, diamondsAwarded: 0, message },
    };
}

export async function socialRewardEligibility(supabase, authUser, now = new Date()) {
    if (!authUser || typeof authUser.id !== 'string' || !authUser.id) {
        return { ok: false, status: 401, body: { success: false, error: 'Auth required' } };
    }

    let profile = null;
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select('created_at')
            .eq('id', authUser.id)
            .maybeSingle();
        if (error) throw error;
        profile = data || null;
    } catch (error) {
        console.warn('[SocialRewardEligibility] profile lookup failed:', error?.message || error);
        return {
            ok: false,
            status: 503,
            body: { success: false, error: 'Eligibility could not be checked - please retry' },
        };
    }

    const createdAt = profile?.created_at || authUser.created_at || null;
    const createdMs = createdAt ? new Date(createdAt).getTime() : NaN;
    if (!Number.isFinite(createdMs) || (now.getTime() - createdMs) < SOCIAL_REWARD_MIN_ACCOUNT_AGE_MS) {
        return refusal('Account must be 24 hours old to earn social rewards');
    }

    const proven = await readMailboxProof(supabase, authUser);
    if (proven === null) {
        return {
            ok: false,
            status: 503,
            body: { success: false, error: 'Eligibility could not be checked - please retry' },
        };
    }
    if (proven !== true) {
        return refusal('Verify your email address to earn social rewards');
    }

    return { ok: true };
}
