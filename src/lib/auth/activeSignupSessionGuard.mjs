/**
 * BROWSER-SAFE SIGNUP DUPLICATE-SESSION GUARD & PHONE RECOVERY UI HELPERS
 *
 * Zero Node `crypto` / `stream` imports — safe for static import in prefetched
 * guest pages (`pages/auth/signup.js`, `pages/auth/login.js`, `pages/hub/verify-phone.js`).
 */

export const ACCOUNT_RECOVERY_HINT_STORAGE_KEY = 'sp_account_recovery_hint';

const PROVIDER_LABELS = Object.freeze({
    facebook: 'Facebook',
    google: 'Google',
    apple: 'Apple',
    email: 'Email',
});

export function isAuthenticatedNonAnonymousSession(session) {
    if (!session || typeof session !== 'object') return false;
    const user = session.user;
    if (!user || typeof user !== 'object' || typeof user.id !== 'string' || !user.id.trim()) {
        return false;
    }
    if (user.is_anonymous === true || user.app_metadata?.provider === 'anonymous') {
        return false;
    }
    if (typeof session.access_token === 'string' && !session.access_token.trim()) {
        return false;
    }
    return true;
}

export function formatSignedInAccountIdentity({ profileUsername = '', metadataAlias = '', email = '' } = {}) {
    const rawHandle = String(profileUsername || metadataAlias || '').trim().replace(/^@+/, '');
    const handle = rawHandle ? `@${rawHandle}` : null;
    const cleanEmail = typeof email === 'string' && email.trim().includes('@') ? email.trim() : null;
    return {
        handle,
        email: cleanEmail,
        displayIdentity: handle || cleanEmail || 'Your Account',
    };
}

function isSafeInternalDestination(path) {
    if (typeof path !== 'string') return false;
    const trimmed = path.trim();
    if (!trimmed.startsWith('/') || trimmed.startsWith('//')) return false;
    if (/[\u0000-\u0020\u007f\\]/.test(trimmed)) return false;
    return !/^\/[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && !trimmed.includes('://');
}

/**
 * Determine where "Continue As @username" on `/auth/signup` forwards an already
 * signed-in player while preserving pending club invites, `?next=` / `?redirect=`,
 * referral attribution, and phone-verification status.
 */
export function resolveActiveSessionContinueDestination({
    profileDetailsPending = false,
    phoneVerified = false,
    claimedJoinPath = null,
    queryRedirect = null,
    pendingJoinPath = null,
    clubReferralJoinPath = null,
    promoToken = null,
    inviteCode = null,
} = {}) {
    const candidates = [claimedJoinPath, queryRedirect, pendingJoinPath, clubReferralJoinPath];
    let targetDest = '/hub';
    for (const cand of candidates) {
        if (isSafeInternalDestination(cand) && !/^\/auth\/signup(?:\/|\?|$)/.test(cand.trim())) {
            targetDest = cand.trim();
            break;
        }
    }

    if (profileDetailsPending) {
        const params = new URLSearchParams();
        params.set('profile', 'social');
        if (targetDest && targetDest !== '/hub') params.set('next', targetDest);
        if (typeof inviteCode === 'string' && inviteCode.trim()) {
            params.set('signup_referral', inviteCode.trim());
        }
        return `/auth/signup?${params.toString()}`;
    }

    if (!phoneVerified) {
        if (targetDest.startsWith('/hub/verify-phone')) return targetDest;
        const params = new URLSearchParams();
        params.set('welcome', '1');
        params.set('next', targetDest);
        if (typeof promoToken === 'string' && promoToken.trim()) {
            params.set('pt', promoToken.trim());
        }
        return `/hub/verify-phone?${params.toString()}`;
    }

    return targetDest;
}

export function formatRecoveryPhoneForCard(rawPhone) {
    const raw = String(rawPhone || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('1')) {
        return `+1 ${digits.slice(1, 4)}-${digits.slice(4, 7)}-${digits.slice(7, 11)}`;
    }
    if (digits.length === 10) {
        return `+1 ${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6, 10)}`;
    }
    if (raw.startsWith('+')) return raw;
    return digits ? `+${digits}` : 'Your Number';
}

export function describeExistingAccountSignInCallout(existingAccount = {}) {
    const providers = Array.isArray(existingAccount?.providers)
        ? existingAccount.providers.map((p) => String(p || '').toLowerCase()).filter(Boolean)
        : [];
    const maskedEmail = typeof existingAccount?.maskedEmail === 'string' && existingAccount.maskedEmail.trim()
        ? existingAccount.maskedEmail.trim()
        : null;
    const socialLabels = providers
        .filter((p) => p === 'facebook' || p === 'google' || p === 'apple')
        .map((p) => PROVIDER_LABELS[p]);

    if (socialLabels.length > 0 && maskedEmail) {
        return `Tap Continue With ${socialLabels.join(' / ')} Or Sign In With ${maskedEmail}`;
    }
    if (socialLabels.length > 0) {
        return `Tap Continue With ${socialLabels.join(' / ')} On The Sign-In Screen`;
    }
    if (maskedEmail) {
        return `Sign In With ${maskedEmail}`;
    }
    return 'Sign In To Your Existing Smarter.Poker Account';
}

export function buildSwitchToExistingAccountLoginHref({ existingAccount = {}, nextPath = null } = {}) {
    const providers = Array.isArray(existingAccount?.providers)
        ? existingAccount.providers.map((p) => String(p || '').toLowerCase()).filter(Boolean)
        : [];
    const primaryProvider = providers.find((p) => ['facebook', 'google', 'apple', 'email'].includes(p)) || '';
    const params = new URLSearchParams();
    if (primaryProvider) {
        params.set('provider_hint', primaryProvider);
    }
    if (isSafeInternalDestination(nextPath) && !nextPath.trim().startsWith('/hub/verify-phone')) {
        params.set('redirect', nextPath.trim());
    }
    const qs = params.toString();
    return qs ? `/auth/login?${qs}` : '/auth/login';
}
