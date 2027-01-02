/* ═══════════════════════════════════════════════════════════════════════════
   AUTH CALLBACK — /auth/callback
   ───────────────────────────────────────────────────────────────────────────
   This route is the redirect target for ALL Supabase auth flows that leave
   the SPA and come back via the browser:

     1. Google OAuth                  →  ?code=<pkce-code>
     2. Email signup confirmation     →  ?token_hash=<hash>&type=signup
     3. Magic link                    →  ?token_hash=<hash>&type=magiclink
     4. Email change confirmation     →  ?token_hash=<hash>&type=email_change
     5. Password recovery             →  ?token_hash=<hash>&type=recovery
     6. OAuth/email error from server →  ?error=…&error_description=…
     7. Implicit-flow legacy hash     →  #access_token=…&refresh_token=…

   This file went MISSING which caused EVERY signup (regular + Google) to
   404 after the redirect. Restoration is part of the auth-protect commit;
   the file is now in PROTECTED_FILES and pages/auth/ is in SENSITIVE_PATHS
   in deploy-autofix.js so it cannot be deleted by autofix again.

   See e2e/07-auth.spec.ts and __tests__/auth-routes-exist.test.mjs for the
   regression tests that guard this route.
   ═══════════════════════════════════════════════════════════════════════════ */

import { useEffect, useState, useRef } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';
import { promotePendingSeoUnlock } from '../../src/components/seo/SmarterUnlockedWelcomeBanner';
import {
    autoJoinInvitedClub,
    claimInvite,
    clearPendingInvite,
    normalizeInviteCode,
    readPendingInvite,
    safeClubArenaPath, isSafeRelativePath } from '../../src/lib/clubInvite';
import {
    claimPendingCommanderInvite,
    safeCommanderClubPath,
    safePostAuthInvitePath,
} from '../../src/lib/commanderMemberInvite';
import {
    AUTH_DETAIL_KEY,
    AUTH_ORIGIN_KEY,
    AUTH_ORIGINS,
    AUTH_RETURN_SEARCH_KEY,
    isUserCancelledOAuth,
    reportAuthError,
} from '../../src/lib/authErrors';
import { PENDING_PROMO_KEY, PENDING_REFERRAL_KEY, redeemPendingSignupCodes } from '../../src/lib/pendingSignupCodes.mjs';
import {
    buildGrowthTableReturnHref,
    capturePendingGrowthFromQuery,
    clearPendingGrowthContext,
    readPendingGrowthContext,
} from '../../src/lib/auth/pendingSignupCodes.mjs';
import { readStoredDealerCode } from '../../src/components/growth/GrowthConversionBridge';
import { expectedAuthRejectionReason } from '../../src/lib/expectedAuthRejections.mjs';
import { reportSignInDevice } from '../../src/lib/security/reportSignInDevice';
import { safeRedirectPath } from '../../src/lib/security/safeRedirect.mjs';
import { redeemGrowthOffers } from '../../src/lib/growth/redeemGrowthOffers.mjs';
import { attributionForNewAccount } from '../../src/lib/acquisition/firstTouch.mjs';
import { reportSignupConversion } from '../../src/lib/meta/completeRegistration';
import { firstTouchMetadata, cleanTag } from '../../src/lib/acquisition/firstTouch.mjs';
import { getSeoFunnelSessionId, trackSeoFunnelEvent } from '../../src/lib/seo/seoFunnelTelemetry';
import { ACADEMY_SIGNUP_NEXT, defaultSignupNext, isBrandNewAccount, signupCameFromReferral } from '../../src/lib/signupExperience.mjs';
import { readWelcomeSteps } from '../../src/lib/welcomeProgress.mjs';
import { isInvitedDestination, newPlayerFirstScreen, playerHasReferral, prepareSignInFirstScreen } from '../../src/lib/firstStops.mjs';
import { firstTouchIsPaidTraining } from '../../src/lib/signupExperience.mjs';
import { isNewSocialSignup } from '../../src/lib/signupProfileDetails.mjs';
import {
    cleanPromoTokenShape,
    readPendingPromoSignupToken,
    rememberPromoSignupToken,
} from '../../src/lib/promoCampaigns/promoSignupStorage.mjs';
import { detectInAppBrowser } from '../../src/lib/auth/inAppBrowser.mjs';
import { buildOAuthRecoverySignupHref } from '../../src/lib/auth/oauthRecoveryReturn.mjs';
import {
    ATTACH_EMAIL_LOOK_MS, RESEND_WAIT_S, attachEmailError, attachedEmailConfirmed, attachEmailReturnUrl, heldSignupNext, holdSocialSignup,
} from '../../src/lib/auth/noEmailSignup.mjs';
import { readPrefillEmail } from '../../src/lib/signupPrefill.mjs';

// Email-link `type` values that Supabase produces.
// https://supabase.com/docs/reference/javascript/auth-verifyotp
// Claim statuses that still owe the player a visit to the club join page,
// and the ones that settle the invite with nowhere left to go.
const INVITE_ROUTE_STATUSES = ['signed_up', 'verified'];
const INVITE_SETTLED_STATUSES = ['already_member', 'joined', 'blocked'];

const EMAIL_VERIFY_TYPES = new Set([
    'signup',
    'invite',
    'magiclink',
    'email',
    'email_change',
    'recovery',
]);

const GROWTH_PARTNER_CODE_RE = /^(?:DEALER|CREATOR)-[A-Z0-9]{4,16}$/i;

function readStoredGrowthPartnerCode() {
    if (typeof window === 'undefined') return null;
    if (typeof readStoredDealerCode === 'function') {
        const viaBridge = readStoredDealerCode();
        if (viaBridge && GROWTH_PARTNER_CODE_RE.test(viaBridge)) return viaBridge;
    }
    try {
        const raw =
            (window.localStorage && window.localStorage.getItem('sp_growth_dealer_code')) ||
            (window.sessionStorage && window.sessionStorage.getItem('sp_growth_dealer_code')) ||
            '';
        const normalized = String(raw).trim().toUpperCase();
        if (GROWTH_PARTNER_CODE_RE.test(normalized)) return normalized;
    } catch {
        /* storage unavailable in private / sandboxed contexts */
    }
    return null;
}

export default function AuthCallback() {
    const router = useRouter();
    const [status, setStatus] = useState('Verifying…');
    const [error, setError] = useState('');
    const [oauthErrorRecovery, setOauthErrorRecovery] = useState(null);
    const [needsEmailProvider, setNeedsEmailProvider] = useState('');
    const [recoveryEmail, setRecoveryEmail] = useState('');
    const [recoveryBusy, setRecoveryBusy] = useState(false);
    const [recoveryNotice, setRecoveryNotice] = useState('');
    const [recoveryError, setRecoveryError] = useState('');
    const [recoveryWait, setRecoveryWait] = useState(0);
    // The signup held on the account while its email is collected.
    const heldSignupRef = useRef(null);
    // Guard against StrictMode double-invocation in dev and any router re-render
    // racing the in-flight exchange. Without this, exchangeCodeForSession can
    // be called twice and the second call fails with "code has already been used".
    const ranRef = useRef(false);

    useEffect(() => {
        if (ranRef.current) return;
        ranRef.current = true;

        // CARRY THE REASON BACK WITH THE USER (Dan 2026-08-25: "the facebook
        // login isn't working"). This used to bounce to a CLEAN /auth/login,
        // so whatever the provider actually said flashed for 1.5s on a screen
        // nobody reads and was then thrown away — every distinct failure
        // (app not live, redirect URI mismatch, email permission not granted,
        // user cancelled) looked identical from the outside: click the button,
        // round-trip, land back on sign-in with nothing to go on.
        //
        // A CODE IN THE URL, THE DETAIL IN SAME-ORIGIN STORAGE.
        // The first cut of this put the raw provider text in ?authError= and
        // rendered it verbatim in a first-party red role="alert" banner. That
        // is a ready-made phishing surface on a gambling domain: anyone can
        // send /auth/login?authError=Account+locked,+call+1-800-… and it reads
        // as ours. /auth/signin forwards arbitrary query params too, so the
        // link does not even have to look like the login page.
        //
        // So the URL now carries only a CODE from a fixed table that login.js
        // owns, and the provider's own words — which are the diagnostic value,
        // and the reason this exists — go into sessionStorage. Same origin,
        // same tab, not settable by a link someone was sent. login.js renders
        // it underneath the headline message and clears it on read.
        const goLogin = (msg, code = 'generic') => {
            setError(msg);
            // RETURN TO THE PAGE THAT STARTED THE FLOW. A user who clicked
            // Facebook on /auth/signup was landed on /auth/login to read the
            // reason, which reads as "the button logged me out" rather than
            // "here is what went wrong". Both pages render the same table, so
            // the only thing needed is to go back where they were. Allowlisted,
            // never a raw path from storage.
            let dest = '/auth/login';
            try {
                if (msg) sessionStorage.setItem(AUTH_DETAIL_KEY, String(msg).slice(0, 300));
                else sessionStorage.removeItem(AUTH_DETAIL_KEY);
                const origin = sessionStorage.getItem(AUTH_ORIGIN_KEY);
                sessionStorage.removeItem(AUTH_ORIGIN_KEY);
                if (AUTH_ORIGINS.includes(origin)) dest = origin;
            } catch (_e) {
                /* private mode / storage disabled - the code in the URL still lands */
            }
            const rawNext = Array.isArray(router.query.next) ? router.query.next[0] : router.query.next;
            const rawRedirect = Array.isArray(router.query.redirect)
                ? router.query.redirect[0]
                : router.query.redirect;
            const rawReturnTo = Array.isArray(router.query.returnTo)
                ? router.query.returnTo[0]
                : router.query.returnTo;
            const rawCallbackUrl = Array.isArray(router.query.callbackUrl)
                ? router.query.callbackUrl[0]
                : router.query.callbackUrl;
            const guardPath = (v) => (typeof safeRedirectPath === 'function'
                ? safeRedirectPath(v, null)
                : (isSafeRelativePath(v) ? v : null));
            const safeReturnPath = isSafeRelativePath(rawNext)
                ? rawNext
                : (guardPath(rawRedirect) || guardPath(rawReturnTo) || guardPath(rawCallbackUrl));
            const redirectSuffix = safeReturnPath
                ? `&redirect=${encodeURIComponent(safeReturnPath)}`
                : '';
            // 1500ms: still long enough to read the error; was 2500ms which caused
            // the e2e/07-auth.spec.ts 8000ms timeout to expire in CI.
            setTimeout(
                () => router.replace(`${dest}?authError=${encodeURIComponent(code)}${redirectSuffix}`),
                1500
            );
        };

        // so console.warn here was invisible in prod. Best-effort, never throws.
        // [2026-08-25] Now imported from src/lib/authErrors.js rather than
        // redeclared per page; the three copies had already drifted (this one
        // and login.js had it, signup.js did not).

        const handleCallback = async () => {
            try {
                // ── 0. Wait for router to be ready so query/hash are populated ──
                if (!router.isReady) {
                    // useEffect re-fires when isReady flips; bail and let it retry.
                    ranRef.current = false;
                    return;
                }

                const { code, token_hash, type, error: qError, error_code: qErrorCode, error_description } = router.query;
                const hash = typeof window !== 'undefined' ? window.location.hash : '';

                // ── 1. Surface OAuth/email-link server errors first ──
                //
                // BOTH PLACES, NOT JUST THE QUERY STRING (Dan 2026-08-25).
                // GoTrue reports a PKCE failure in the query, but an external
                // provider handshake that dies inside /auth/v1/callback comes
                // back in the URL FRAGMENT instead:
                //   #error=server_error&error_code=...&error_description=...
                // which is precisely the shape a mis-registered Meta app
                // produces ("Unable to exchange external code"). Reading only
                // router.query meant that case fell all the way through to
                // step 5 and reported "No active session found. Please sign in
                // again." — a message that describes the symptom and hides the
                // cause, on the one provider that is failing.
                const hashParams = new URLSearchParams(
                    (hash || '').replace(/^#/, '')
                );
                const hErrorCode = hashParams.get('error_code');
                const hError = hashParams.get('error') || hErrorCode;
                const hDesc = hashParams.get('error_description');
                const providerError = qError || hError;
                const providerErrorCode =
                    (Array.isArray(qErrorCode) ? qErrorCode[0] : qErrorCode) ||
                    hErrorCode ||
                    null;
                if (providerError) {
                    const rawDesc =
                        (Array.isArray(error_description) ? error_description[0] : error_description) ||
                        hDesc ||
                        providerError;
                    const desc = typeof rawDesc === 'string' ? rawDesc.replace(/\+/g, ' ') : '';
                    // User tapped Cancel / Deny on Facebook or Google: never flash a
                    // giant red "Permissions error" page. Return immediately to the
                    // originating signup/login page with its invite query preserved.
                    if (typeof isUserCancelledOAuth === 'function' && isUserCancelledOAuth(providerError, desc)) {
                        setStatus('Returning…');
                        let dest = '/auth/login';
                        let preservedSearch = '';
                        try {
                            sessionStorage.removeItem(AUTH_DETAIL_KEY);
                            const origin = sessionStorage.getItem(AUTH_ORIGIN_KEY);
                            sessionStorage.removeItem(AUTH_ORIGIN_KEY);
                            if (AUTH_ORIGINS.includes(origin)) dest = origin;
                            const rawSearch = sessionStorage.getItem(AUTH_RETURN_SEARCH_KEY) || '';
                            sessionStorage.removeItem(AUTH_RETURN_SEARCH_KEY);
                            if (rawSearch.startsWith('?')) {
                                const kept = new URLSearchParams(rawSearch.slice(1));
                                kept.delete('authError');
                                kept.delete('provider');
                                kept.set('authError', 'cancelled');
                                preservedSearch = `?${kept.toString()}`;
                            }
                        } catch (_e) {
                            /* storage unavailable */
                        }
                        if (!preservedSearch) {
                            const rawNext = Array.isArray(router.query.next) ? router.query.next[0] : router.query.next;
                            const rawRedir = Array.isArray(router.query.redirect) ? router.query.redirect[0] : router.query.redirect;
                            const safeBack = isSafeRelativePath(rawNext) ? rawNext : (isSafeRelativePath(rawRedir) ? rawRedir : null);
                            preservedSearch = `?authError=cancelled${safeBack ? `&redirect=${encodeURIComponent(safeBack)}` : ''}`;
                        }
                        router.replace(`${dest}${preservedSearch}`);
                        return;
                    }
                    const normalizedCode = String(providerError || 'provider').trim().toLowerCase().slice(0, 64);
                    const errorReason = String(
                        (Array.isArray(router.query.error_reason) ? router.query.error_reason[0] : router.query.error_reason)
                        || hashParams.get('error_reason')
                        || ''
                    ).trim().toLowerCase();
                    console.warn('[auth-callback] provider error:', normalizedCode, desc);
                    // User-cancelled OAuth (`access_denied`) and expired email links
                    // (`otp_expired`) show inline guidance without polluting client_crash_log;
                    // genuine provider/exchange failures (`server_error`, `unexpected_failure`)
                    // remain durably logged.
                    if (
                        !expectedAuthRejectionReason({
                            flow: 'oauth_provider_error',
                            code: String(providerError),
                            errorCode: providerErrorCode,
                            message: desc || String(providerError),
                        })
                    ) {
                        reportAuthError('oauth_provider_error', {
                            message: desc || String(providerError),
                            code: String(providerError),
                            error_code: providerErrorCode || undefined,
                        });
                    }
                    void Promise.all([
                        import('../../src/lib/analytics'),
                        import('../../src/lib/meta/completeRegistration'),
                    ]).then(([analyticsMod, metaMod]) => {
                        analyticsMod?.capture?.(analyticsMod?.FunnelEvents?.OAUTH_ERROR || 'oauth_error', {
                            error_code: normalizedCode,
                            error_reason: errorReason || undefined,
                            iab_source: metaMod?.resolveIabSource?.() || 'web',
                        });
                    }).catch(() => {});

                    const wasCanceled = normalizedCode === 'access_denied' || errorReason === 'user_denied';
                    const friendlyHeadline = wasCanceled
                        ? 'Sign-In Was Canceled'
                        : 'Sign-In Could Not Be Completed';
                    const friendlyDetail = wasCanceled
                        ? 'No Problem - You Can Tap Below To Try Again Or Continue With Email.'
                        : 'Please Try Again Or Continue With Email Below.';
                    let retryOrigin = '/auth/login';
                    let savedRecoverySearch = '';
                    try {
                        const savedOrigin = sessionStorage.getItem(AUTH_ORIGIN_KEY);
                        if (AUTH_ORIGINS.includes(savedOrigin)) retryOrigin = savedOrigin;
                        savedRecoverySearch = sessionStorage.getItem(AUTH_RETURN_SEARCH_KEY) || '';
                    } catch (_e) { /* private mode */ }
                    const recoverySignupHref = buildOAuthRecoverySignupHref(savedRecoverySearch, router.query);
                    const retryHref = retryOrigin === '/auth/signup' ? recoverySignupHref : retryOrigin;
                    setOauthErrorRecovery({
                        headline: friendlyHeadline,
                        detail: friendlyDetail,
                        retryHref,
                        emailHref: recoverySignupHref,
                    });
                    if (wasCanceled) {
                        return goLogin('Sign-in was canceled. Please try again.', 'canceled');
                    }
                    return goLogin(desc || 'Sign-in failed. Please try again.', 'provider');
                }

                // ── 2. PKCE OAuth code exchange (Google, etc.) ──
                if (code) {
                    setStatus('Completing sign-in…');
                    const codeStr = Array.isArray(code) ? code[0] : code;
                    const { error: exchErr } = await supabase.auth.exchangeCodeForSession(codeStr);
                    if (exchErr) {
                        console.warn('[auth-callback] exchangeCodeForSession failed:', exchErr);
                        reportAuthError('signup_oauth_callback', exchErr);
                        return goLogin(
                            exchErr?.message || 'Could not complete sign-in. Please try again.',
                            'exchange'
                        );
                    }
                }

                // ── 3. Email-link / magic-link verification ──
                else if (token_hash && type) {
                    setStatus('Verifying email…');
                    const tokenStr = Array.isArray(token_hash) ? token_hash[0] : token_hash;
                    const typeStr = Array.isArray(type) ? type[0] : type;
                    if (!EMAIL_VERIFY_TYPES.has(typeStr)) {
                        return goLogin('Unsupported verification type.', 'verify_type');
                    }
                    const { error: verifyErr } = await supabase.auth.verifyOtp({
                        token_hash: tokenStr,
                        type: typeStr,
                    });
                    if (verifyErr) {
                        console.warn('[auth-callback] verifyOtp failed:', verifyErr);
                        return goLogin(
                            verifyErr?.message ||
                                'Verification link is invalid or expired. Please request a new one.',
                            'verify'
                        );
                    }

                    // Recovery links go to the password-reset page, not the hub.
                    if (typeStr === 'recovery') {
                        // A recovery link signs this browser in: report it
                        // like any other sign-in (fire-and-forget).
                        try {
                            const { data: rec } = await supabase.auth.getSession();
                            if (typeof reportSignInDevice === 'function') reportSignInDevice(rec?.session?.access_token);
                        } catch (_e) { /* never blocks the reset */ }
                        setStatus('Redirecting to password reset…');
                        return await router.replace('/auth/reset-password');
                    }
                }

                // ── 4. Implicit-flow legacy: hash has #access_token=… ──
                // detectSessionInUrl in supabase-js v2 normally handles this on
                // page load, but it's a no-op for /auth/callback specifically
                // until getSession is called once. Calling getSession below
                // covers it.

                // ── 5. Resolve session, with a short retry to absorb the race
                //      between cookie set and SPA hydration on some browsers ──
                let session = null;
                for (let i = 0; i < 5; i++) {
                    const { data, error: sErr } = await supabase.auth.getSession();
                    if (sErr) {
                        console.warn('[auth-callback] getSession error:', sErr);
                        break;
                    }
                    if (data?.session) {
                        session = data.session;
                        break;
                    }
                    await new Promise((r) => setTimeout(r, 400));
                }

                if (!session?.user) {
                    return goLogin('No active session found. Please sign in again.', 'no_session');
                }

                // New-device sign-in notice (2026-12-11): every route through
                // this page (OAuth code, magic link, email link, recovery)
                // has a session here. Fire-and-forget, never awaited.
                if (typeof reportSignInDevice === 'function') reportSignInDevice(session.access_token);

                if (router.query.next === '/auth/reset-password' || hashParams.get('type') === 'recovery') {
                    return await router.replace('/auth/reset-password');
                }

                const user = session.user;

                // ── 5.5 A SESSION WITH NO EMAIL IS NOT A USABLE ACCOUNT ──────
                // Supabase's default Facebook scope is `email` alone, and Meta
                // only actually returns it once the app has been approved for
                // that permission. Until then the handshake SUCCEEDS and hands
                // back a user with `email === undefined`. Everything downstream
                // then degrades quietly: ensure-profile's username falls
                // through to `Player<N>` where <N> comes from a read-max, so
                // two such signups collide on the unique index, land in the
                // CREATED_MINIMAL branch, and that branch returns before the
                // diamond grant — a permanently hollow account, created by a
                // sign-in the user was told worked.
                //
                // Stop at the door instead, and say which door.
                if (!user.email) {
                    const provider =
                        user.app_metadata?.provider ||
                        user.identities?.[0]?.provider ||
                        'That provider';
                    const pretty = provider.charAt(0).toUpperCase() + provider.slice(1);
                    reportAuthError('oauth_no_email', {
                        message: `${provider} returned a session with no email address`,
                        code: provider,
                    });
                    // Phone-only / unshared-email recovery: instead of bouncing
                    // the user back to /auth/login with a hollow active session
                    // (and recommending Google inside Meta's in-app browser),
                    // prompt them right here to attach an email address or sign
                    // out cleanly into email signup.
                    setNeedsEmailProvider(pretty);
                    setStatus(`Add Your Email To Finish Your ${pretty} Signup`);
                    // If this paid-ad lead arrived with a prefilled email stashed during
                    // /auth/signup, pre-populate recoveryEmail so phone-only Facebook
                    // accounts can finish signup in one tap without re-typing.
                    const preEmail = readPrefillEmail();
                    if (preEmail) {
                        setRecoveryEmail((cur) => cur || preEmail);
                    }
                    // Held on the account before the player is asked anything:
                    // the emailed link may be opened in another browser, where
                    // this address, its cookies and its storage do not exist.
                    const one = (value) => (Array.isArray(value) ? value[0] : value);
                    const headed = [router.query.next, router.query.redirect].map(one).find((path) => isSafeRelativePath(path)) || null;
                    let carried = false;
                    try {
                        carried = Boolean(window.localStorage.getItem(PENDING_PROMO_KEY) || window.localStorage.getItem(PENDING_REFERRAL_KEY));
                    } catch { /* storage refused */ }
                    heldSignupRef.current = {
                        accountId: user.id,
                        referralExpected: one(router.query.signup_referral) || null,
                        next: heldSignupNext({
                            destination: headed,
                            referral: playerHasReferral({
                                signals: [one(router.query.signup_referral), carried, readPendingPromoSignupToken()],
                                metadata: user.user_metadata,
                            }),
                            paidTraining: firstTouchIsPaidTraining(firstTouchMetadata()),
                        }),
                        saved: false,
                    };
                    heldSignupRef.current.saved = await holdSocialSignup({ accessToken: session.access_token, ...heldSignupRef.current });
                    try {
                        const acquisition = attributionForNewAccount(user, window, Date.now(), one(router.query.attr) || null);
                        if (acquisition) await supabase.auth.updateUser({ data: acquisition });
                    } catch { /* attribution never blocks a signup */ }
                    return;
                }

                // ── 6. Ensure the profile exists. /api/auth/ensure-profile is
                //      the single source of truth for profile creation; it
                //      handles new users (CREATED), existing users (EXISTS),
                //      and same-email-different-provider linking (LINKED). ──
                setStatus('Setting up your account…');
                let newPlayerNeedsPhone = false;
                let ensuredBrandNew = false;
                try {
                    const meta = user.user_metadata || {};
                    const fullName =
                        meta.full_name ||
                        meta.name ||
                        [meta.given_name, meta.family_name].filter(Boolean).join(' ') ||
                        null;
                    // Only a handle the person chose. Never derived from their
                    // legal name or their email (ruling 25: both are theirs
                    // alone); ensure-profile gives everyone else a unique
                    // Player handle they can change in Edit Profile.
                    const username = meta.poker_alias || meta.preferred_username || null;
                    const storedDealerReferralCode = readStoredGrowthPartnerCode();
                    const pendingGrowth = typeof capturePendingGrowthFromQuery === 'function'
                        ? capturePendingGrowthFromQuery(router.query)
                        : {};

                    const resp = await fetch('/api/auth/ensure-profile', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${session.access_token}`,
                        },
                        body: JSON.stringify({
                            user_id: user.id,
                            email: user.email || null,
                            full_name: fullName,
                            username,
                            avatar_url: meta.avatar_url || meta.picture || null,
                            metadata: meta,
                            ...(storedDealerReferralCode ? { dealerReferralCode: storedDealerReferralCode } : {}),
                            ...(pendingGrowth.tableCode ? { tableCode: pendingGrowth.tableCode } : {}),
                            ...(pendingGrowth.sourceRefCode ? { sourceRefCode: pendingGrowth.sourceRefCode } : {}),
                            ...(pendingGrowth.playerName ? { playerName: pendingGrowth.playerName } : {}),
                            // Defer owner signup alert until Step 6.4 UTM attribution and
                            // Step 6.6 / signup-details club-invite settlement finish so
                            // club-invited OAuth signups never trigger a false "No Club Joined" alert.
                            defer_owner_alert: true,
                        }),
                    });

                    if (!resp.ok) {
                        // Non-blocking: surface a warning but still let the user in.
                        // A subsequent app load will retry ensure-profile.
                        const body = await resp.text().catch(() => '');
                        console.warn('[auth-callback] ensure-profile non-200:', resp.status, body);
                        // The profile could not be read, so ask: a new player whose
                        // profile was slow lost the opening and the offer altogether.
                        newPlayerNeedsPhone = isBrandNewAccount(user) && !user.user_metadata?.phone_prompt_dismissed_at;
                        reportAuthError('profile_provision', {
                            message: `ensure-profile ${resp.status}: ${String(body).slice(0, 300)}`,
                            status: resp.status,
                        });
                    } else {
                        // A young profile whose welcome package is waiting on a
                        // phone verification gets the welcome screen as its
                        // first screen (2026-10-07, Dan). Verified or older
                        // players go where they were going.
                        try {
                            const ensured = await resp.clone().json().catch(() => null);
                            if (ensured?.isBrandNew === true || ensured?.created === true) {
                                ensuredBrandNew = true;
                            }
                            // ensure-profile reports a young, unverified profile
                            // whether it created the row or the DB trigger did.
                            const dismissed = !!user.user_metadata?.phone_prompt_dismissed_at;
                            if (ensured?.welcomePackage?.withheldReason === 'phone_not_verified' && !dismissed) {
                                newPlayerNeedsPhone = true;
                            }
                        } catch (_jsonErr) { /* non-blocking */ }
                    }
                } catch (epErr) {
                    // Non-blocking
                    console.warn('[auth-callback] ensure-profile error (non-blocking):', epErr);
                    newPlayerNeedsPhone = isBrandNewAccount(user) && !user.user_metadata?.phone_prompt_dismissed_at;
                    reportAuthError('profile_provision', epErr);
                }

                // ── 6.4 First-touch attribution for a brand-new OAuth account.
                //      Email sign-up writes it at signUp; Google cannot, so a
                //      fresh account with none gets it here. Never re-attributes
                //      an existing player (src/lib/acquisition/firstTouch.mjs).
                let wroteAttribution = null;
                try {
                    const attrParam = Array.isArray(router.query.attr) ? router.query.attr[0] : router.query.attr;
                    const acquisition = attributionForNewAccount(user, window, Date.now(), attrParam || null);
                    if (acquisition) await supabase.auth.updateUser({ data: acquisition });
                    wroteAttribution = acquisition;
                } catch (_attrErr) { /* non-blocking */ }

                // ── 6.42 SEO unlock intent & dark-social landing path persistence
                //      for brand-new OAuth accounts (even when utm_source is absent
                //      on iOS Safari / Google App / direct organic landings).
                try {
                    const oauthProvider = (user.app_metadata && user.app_metadata.provider) || '';
                    const createdMs = Date.parse(user.created_at || '');
                    const signedInMs = Date.parse(user.last_sign_in_at || '');
                    const nowMs = Date.now();
                    const isBrandNewOAuth =
                        Boolean(oauthProvider) &&
                        oauthProvider !== 'email' &&
                        oauthProvider !== 'phone' &&
                        Number.isFinite(createdMs) &&
                        Number.isFinite(signedInMs) &&
                        Math.abs(signedInMs - createdMs) <= 60 * 1000 &&
                        nowMs - createdMs <= 10 * 60 * 1000 &&
                        createdMs - nowMs <= 60 * 1000;

                    if (isBrandNewOAuth) {
                        const oauthMeta = user.user_metadata || {};
                        const oauthFullName =
                            oauthMeta.full_name ||
                            oauthMeta.name ||
                            [oauthMeta.given_name, oauthMeta.family_name].filter(Boolean).join(' ') ||
                            undefined;
                        reportSignupConversion({
                            userId: user.id,
                            email: user.email,
                            firstName: oauthMeta.given_name || oauthMeta.first_name || undefined,
                            lastName: oauthMeta.family_name || oauthMeta.last_name || undefined,
                            fullName: oauthFullName,
                            authMethod: oauthProvider,
                            accessToken: session?.access_token,
                        }).catch(() => null);
                        const existingMeta = {
                            ...(user.user_metadata || {}),
                            ...(wroteAttribution || {}),
                        };
                        const ftMeta = firstTouchMetadata(window, nowMs) || {};
                        const seoFunnelSid = getSeoFunnelSessionId();
                        const rawUnlock = Array.isArray(router.query.unlock) ? router.query.unlock[0] : router.query.unlock;
                        const rawSrc = Array.isArray(router.query.src) ? router.query.src[0] : router.query.src;
                        let fallbackExpVariant = null;
                        if (!existingMeta.experiment_variant && !ftMeta.experiment_variant) {
                            try {
                                const expMod = await import('../../src/lib/seo/seoExperiment');
                                const expVal = expMod?.getSeoOfferExperiment?.();
                                fallbackExpVariant = (typeof expVal === 'string' ? expVal : expVal?.variant) || null;
                            } catch { /* non-blocking */ }
                        }
                        const resolvedUnlockKey = cleanTag(rawUnlock) || ftMeta.unlock_key || null;
                        const resolvedSeoSource = cleanTag(rawSrc) || ftMeta.seo_source || null;
                        const resolvedExpVariant = ftMeta.experiment_variant || fallbackExpVariant || null;
                        trackSeoFunnelEvent('seo_signup_completed', {
                            user_id: user.id,
                            auth_method: oauthProvider,
                            seo_funnel_sid: seoFunnelSid,
                            ...ftMeta,
                            ...(resolvedUnlockKey ? { unlock_key: resolvedUnlockKey } : {}),
                            ...(resolvedSeoSource ? { seo_source: resolvedSeoSource } : {}),
                            ...(resolvedExpVariant ? { experiment_variant: resolvedExpVariant } : {}),
                        });
                        const candidates = {
                            unlock_key: resolvedUnlockKey,
                            seo_source: resolvedSeoSource,
                            experiment_variant: resolvedExpVariant,
                            acquisition_ai_engine: ftMeta.acquisition_ai_engine || null,
                            acquisition_landing_path: ftMeta.acquisition_landing_path || null,
                        };
                        const seoAttrPatch = {};
                        for (const [k, v] of Object.entries(candidates)) {
                            if (v && !existingMeta[k]) {
                                seoAttrPatch[k] = v;
                            }
                        }
                        if (Object.keys(seoAttrPatch).length > 0) {
                            await supabase.auth.updateUser({ data: seoAttrPatch });
                        }
                    }
                } catch (_seoAttrErr) { /* non-blocking */ }

                // ── 6.45 Promotional signup token persistence (Dan 2026-11-23).
                //      Carry ?pt= into localStorage and new-account metadata so
                //      /hub/verify-phone -> /api/sms/verify-otp grants 25 chips
                //      for promotional signups only.
                try {
                    const rawQueryPt = Array.isArray(router.query.pt) ? router.query.pt[0] : router.query.pt;
                    if (rawQueryPt) rememberPromoSignupToken(rawQueryPt);
                    const pendingPt = cleanPromoTokenShape(rawQueryPt)
                        || cleanPromoTokenShape(user?.user_metadata?.promo_signup_token)
                        || readPendingPromoSignupToken();
                    const createdAgeMs = Date.now() - Date.parse(user.created_at || '');
                    if (pendingPt && Number.isFinite(createdAgeMs) && createdAgeMs < 30 * 24 * 60 * 60 * 1000 && !user?.user_metadata?.promo_signup_token) {
                        await supabase.auth.updateUser({ data: { promo_signup_token: pendingPt } });
                    }
                } catch (_ptErr) { /* non-blocking */ }

                // ── 6.5 Redeem pending promo code / referral code ──
                // One helper for both verification doors (link here, six-digit
                // code in signup.js): src/lib/pendingSignupCodes.mjs. Started
                // now and awaited before routing, so it runs beside the invite
                // claim instead of in front of it (it never throws).
                const bridgeSignup = user.app_metadata?.signup_profile_details_pending === true || (router.query.signup_profile === '1' && isNewSocialSignup(user));
                // Read before it is redeemed, which removes it: a promo code is an offer.
                let carriedCode = false;
                try {
                    carriedCode = Boolean(window.localStorage.getItem(PENDING_PROMO_KEY) || window.localStorage.getItem(PENDING_REFERRAL_KEY));
                } catch (_e) { /* storage refused */ }
                const redeemDone = session?.access_token
                    ? redeemPendingSignupCodes({
                        accessToken: session.access_token,
                        userId: user.id, skipReferral: bridgeSignup,
                    }).catch(() => null)
                    : Promise.resolve(null);
                // Gate redeemGrowthOffers behind !bridgeSignup (Dan, 2026-12-19):
                // reddit-welcome's ensurePromotionalClub must never auto-join a
                // placeholder Player... OAuth account into Kings Club before the
                // player chooses their Poker Alias and Avatar on Step 2.
                const callbackGrowthCtx =
                    typeof capturePendingGrowthFromQuery === 'function'
                        ? capturePendingGrowthFromQuery(router.query)
                        : {};
                const callbackDealerCode =
                    typeof readStoredGrowthPartnerCode === 'function'
                        ? readStoredGrowthPartnerCode()
                        : null;
                const callbackGrowthReturnHref =
                    callbackGrowthCtx?.tableCode && typeof buildGrowthTableReturnHref === 'function'
                        ? buildGrowthTableReturnHref(callbackGrowthCtx.tableCode, callbackGrowthCtx.playerName)
                        : '';
                let growthLinkDone = Promise.resolve(null);
                if (
                    !bridgeSignup &&
                    session?.access_token &&
                    (callbackDealerCode ||
                        callbackGrowthCtx?.tableCode ||
                        callbackGrowthCtx?.sourceRefCode ||
                        callbackGrowthCtx?.playerName)
                ) {
                    growthLinkDone = fetch('/api/growth/dealer-ambassador', {
                        method: 'POST',
                        keepalive: true,
                        credentials: 'include',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `Bearer ${session.access_token}`,
                        },
                        body: JSON.stringify({
                            action: 'link_conversion',
                            ...(callbackDealerCode
                                ? {
                                    dealer: callbackDealerCode,
                                    dealerCode: callbackDealerCode,
                                    dealer_code: callbackDealerCode,
                                    ...(callbackDealerCode.startsWith('CREATOR-')
                                        ? {
                                            creator: callbackDealerCode,
                                            creatorCode: callbackDealerCode,
                                            creator_code: callbackDealerCode,
                                        }
                                        : {}),
                                }
                                : {}),
                            ...(callbackGrowthCtx?.tableCode ? { tableCode: callbackGrowthCtx.tableCode } : {}),
                            ...(callbackGrowthCtx?.sourceRefCode ? { sourceRefCode: callbackGrowthCtx.sourceRefCode } : {}),
                            ...(callbackGrowthCtx?.playerName ? { playerName: callbackGrowthCtx.playerName } : {}),
                        }),
                    })
                        .then((res) => {
                            if (res && res.ok && typeof clearPendingGrowthContext === 'function') {
                                clearPendingGrowthContext();
                            }
                            return res;
                        })
                        .catch(() => null);
                }
                const growthDone = session?.access_token && !bridgeSignup
                    ? redeemGrowthOffers({ accessToken: session.access_token, skipArena: bridgeSignup }).catch(() => null)
                    : Promise.resolve(null);
                let commanderInviteDone = Promise.resolve(null);
                if (!bridgeSignup && session?.access_token && typeof claimPendingCommanderInvite === 'function') {
                    commanderInviteDone = claimPendingCommanderInvite(session.access_token).catch(() => null);
                }

                // ── 6.6 Claim the club invite this account came from ──
                // Share & Invite (Dan 2026-10-15): the code rides in the
                // account's metadata (written at signUp, so it crosses
                // devices) and in this browser's storage. The database is
                // first-wins, so claiming from either copy is safe. A claimed
                // invite decides where the player goes next: the phone step,
                // then that club's join page.
                let inviteJoinPath = null;
                // What the claim said, so the metadata fallback below never
                // overrides a claim that already settled where this player goes.
                let claimAttempted = false;
                let claimed = null;
                // Only a young account is routed by its signup invite: the
                // metadata stays on the account, and a sign-in months later
                // must go where it always went.
                const accountAgeMs = Date.now() - Date.parse(user.created_at || '');
                const youngAccount = Number.isFinite(accountAgeMs) && accountAgeMs < 30 * 24 * 60 * 60 * 1000;
                try {
                    const meta = user.user_metadata || {};
                    const metaCode = normalizeInviteCode(meta.club_invite_code);
                    const metaSeen = Date.parse(meta.club_invite_first_seen || '');
                    // The signup invite (metadata) belongs to a young account
                    // only; an older account claims what this browser holds now,
                    // so a new invite it just opened is never shadowed.
                    const pending = bridgeSignup ? null : readPendingInvite();
                    const invite = youngAccount && metaCode
                        ? { code: metaCode, firstSeen: Number.isFinite(metaSeen) ? metaSeen : Date.now() }
                        : pending;
                    // Only clear the stored invite when it is the one claimed.
                    const claimedStored = !!pending && !!invite && pending.code === invite.code;
                    if (invite) {
                        claimAttempted = true;
                        claimed = await claimInvite(session.access_token, invite);
                        if (claimed?.success) {
                            // Attach the player to the invited club immediately on signup/callback
                            // so they are already an active club member under their inviter even if
                            // they leave before opening the club join page.
                            if (claimed.status !== 'blocked' && typeof autoJoinInvitedClub === 'function'
                                && (claimed.club?.club_id != null || claimed.club?.id)) {
                                try {
                                    await autoJoinInvitedClub(session.access_token, {
                                        clubId: claimed.club.id,
                                        clubNumber: claimed.club.club_id,
                                        userId: user.id,
                                    });
                                } catch { /* non-blocking: club join page retries idempotently */ }
                            }
                            // Only a fresh signup or a just-verified claim still
                            // has a join page to visit; joined, already_member
                            // and blocked do not.
                            if (youngAccount && INVITE_ROUTE_STATUSES.includes(claimed.status)) {
                                inviteJoinPath = safeClubArenaPath(claimed.join_path);
                            }
                            if (claimedStored) clearPendingInvite();
                        } else if (claimedStored && claimed && ['self_referral', 'expired', 'invalid_code', 'club_unavailable'].includes(claimed.code)) {
                            clearPendingInvite();
                        }
                    }
                } catch (inviteErr) {
                    // Non-blocking: the club join page claims again from the code.
                    console.warn('[auth-callback] club invite claim failed (non-blocking):', inviteErr?.message || inviteErr);
                }
                // An older /invite/<club>?ref=<n> link carries no code, only the
                // way back to the club (kept in metadata at signup).
                // Not when the claim already answered (joined, member, blocked)
                // or refused the code as invalid or expired.
                // Any refusal the database explains (invalid, expired, self
                // referral, club gone) is settled too; only a claim that never
                // answered (claimed === null, a network failure) falls back.
                const claimSettled = !!claimed && (
                    INVITE_SETTLED_STATUSES.includes(claimed.status) ||
                    INVITE_SETTLED_STATUSES.includes(claimed.code) ||
                    (claimed.success === false && !!claimed.code)
                );
                if (!inviteJoinPath && youngAccount && (!claimAttempted || !claimSettled)) {
                    inviteJoinPath = safeClubArenaPath(user.user_metadata?.club_join_path) || null;
                }

                await redeemDone;
                await growthDone;
                await growthLinkDone;
                const commanderInviteResult = await commanderInviteDone;
                const commanderInviteDest = commanderInviteResult?.ok
                    ? (
                        (typeof safePostAuthInvitePath === 'function' && safePostAuthInvitePath(commanderInviteResult.profile_edit_url))
                        || (typeof safeCommanderClubPath === 'function' && safeCommanderClubPath(commanderInviteResult.club_url))
                        || null
                    )
                    : null;

                // ── 7. Decide where to send the user ──
                let isCommanderOrigin = false;
                try {
                    isCommanderOrigin =
                        typeof window !== 'undefined' &&
                        window.localStorage?.getItem('commander_login_origin') === 'true';
                    if (isCommanderOrigin) window.localStorage.removeItem('commander_login_origin');
                } catch (_lsErr) {
                    // localStorage unavailable (privacy mode) — default to /hub
                }

                // Honour an explicit ?next=/path (or ?redirect=/ ?returnTo=/ ?callbackUrl=) override if it's a same-origin path
                let nextPath = null;
                const rawNext = Array.isArray(router.query.next) ? router.query.next[0] : router.query.next;
                const rawRedirect = Array.isArray(router.query.redirect)
                    ? router.query.redirect[0]
                    : router.query.redirect;
                const rawReturnTo = Array.isArray(router.query.returnTo)
                    ? router.query.returnTo[0]
                    : router.query.returnTo;
                const rawCallbackUrl = Array.isArray(router.query.callbackUrl)
                    ? router.query.callbackUrl[0]
                    : router.query.callbackUrl;
                const pickSafe = (v) => (
                    (typeof safePostAuthInvitePath === 'function' && safePostAuthInvitePath(v))
                    || (typeof safeRedirectPath === 'function'
                        ? safeRedirectPath(v, null)
                        : (isSafeRelativePath(v) ? v : null))
                );
                if (isSafeRelativePath(rawNext)) {
                    nextPath = rawNext;
                } else if (isSafeRelativePath(rawRedirect)) {
                    nextPath = rawRedirect;
                } else {
                    nextPath = pickSafe(rawReturnTo) || pickSafe(rawCallbackUrl);
                }
                if (!nextPath && typeof document !== 'undefined') {
                    try {
                        const cookieMod = await import('../../src/lib/meta/attributionCookie.mjs');
                        const cookieNext = cookieMod?.readAndClearOAuthNextCookie?.();
                        if (cookieNext && isSafeRelativePath(cookieNext)) {
                            nextPath = cookieNext;
                        }
                    } catch (_cookieErr) { /* best-effort cookie fallback */ }
                }
                if (!nextPath && user?.user_metadata?.club_join_path && isSafeRelativePath(user.user_metadata.club_join_path)) {
                    nextPath = user.user_metadata.club_join_path;
                }
                if (
                    !nextPath &&
                    callbackGrowthReturnHref &&
                    callbackGrowthReturnHref !== '/start/hub' &&
                    isSafeRelativePath(callbackGrowthReturnHref)
                ) {
                    nextPath = callbackGrowthReturnHref;
                }

                // The World Hub's own answer for an unverified player, on every door.
                const askFirstScreen = newPlayerNeedsPhone
                    ? await prepareSignInFirstScreen({
                        user,
                        storage: window.localStorage,
                        readSteps: () => readWelcomeSteps({ token: session?.access_token }),
                    })
                    : null;
                const carriedOffer = carriedCode || readPendingPromoSignupToken();
                const inviteDest = inviteJoinPath;


                // A Club Commander sign-in returns to Commander even when the
                // account also carries a club invite. Paid first touch, with no
                // invite and no explicit next, continues to training. The typeof
                // checks keep an isolated snippet on /hub when the helpers are
                // not in scope.
                // A brand-new account (created in the last half hour) with no
                // referral flow starts the Poker Academy (2026-12-10); a
                // returning player still lands on /hub.
                const brandNewAcademyStart = typeof isBrandNewAccount === 'function'
                    && typeof signupCameFromReferral === 'function'
                    && isBrandNewAccount(user)
                    && !signupCameFromReferral({
                        signals: [router.query.signup_referral, user.app_metadata?.signup_referral?.code, carriedOffer],
                        metadata: user.user_metadata,
                    });
                const destination = nextPath
                    || (isCommanderOrigin ? '/commander/dashboard' : null)
                    || inviteDest
                    || (typeof commanderInviteDest !== 'undefined' ? commanderInviteDest : null)
                    // A brand-new, unreferred account whose first touch was a
                    // paid training or learn campaign starts the Academy
                    // (2026-12-11), ahead of the Training hub rule below.
                    || ((typeof brandNewAcademyStart !== 'undefined' && brandNewAcademyStart
                        && typeof firstTouchIsPaidTraining === 'function'
                        && typeof firstTouchMetadata === 'function'
                        && firstTouchIsPaidTraining(firstTouchMetadata()))
                        ? ACADEMY_SIGNUP_NEXT
                        : null)
                    || ((typeof defaultSignupNext === 'function'
                        && defaultSignupNext({
                            firstTouch: typeof firstTouchMetadata === 'function' ? firstTouchMetadata() : null,
                            referral: true,
                        }) === '/hub/training')
                        ? '/hub/training'
                        : null)
                    || ((typeof brandNewAcademyStart !== 'undefined' && brandNewAcademyStart) ? ACADEMY_SIGNUP_NEXT : null)
                    || '/hub';
                const canForwardNext = destination !== '/hub' && (
                    (typeof safePostAuthInvitePath === 'function' && Boolean(safePostAuthInvitePath(destination)))
                    || (typeof isSafeRelativePath === 'function'
                        ? isSafeRelativePath(destination)
                        : Boolean(nextPath || safeClubArenaPath(destination)))
                );
                // NO REFERRAL CODE (Dan, 2026-12-25): a brand-new, unreferred account
                // goes to the tutorial and the Welcome Aboard card, wherever it was
                // headed. firstStops.mjs owns the rule for every door.
                const welcomeFirst = typeof newPlayerFirstScreen === 'function'
                    && isBrandNewAccount(user)
                    && !isCommanderOrigin
                    && !(typeof commanderInviteDest !== 'undefined' && commanderInviteDest)
                    ? newPlayerFirstScreen({
                        referral: isInvitedDestination(inviteDest) || playerHasReferral({
                            signals: [router.query.signup_referral, user.app_metadata?.signup_referral?.code, carriedOffer],
                            metadata: user.user_metadata,
                        }),
                        destination,
                        paidTraining: typeof firstTouchIsPaidTraining === 'function' && firstTouchIsPaidTraining(firstTouchMetadata()),
                    })
                    : null;
                const dest = welcomeFirst
                    ? welcomeFirst
                    : newPlayerNeedsPhone && !isCommanderOrigin
                        ? askFirstScreen(canForwardNext ? destination : '/hub')
                        : destination;



                try {
                    if (typeof window !== 'undefined') {
                        window.sessionStorage.setItem('just_authenticated', 'true');
                        const rawUnlock = Array.isArray(router.query.unlock) ? router.query.unlock[0] : router.query.unlock;
                        if (typeof promotePendingSeoUnlock === 'function') {
                            promotePendingSeoUnlock(rawUnlock);
                        }
                    }
                } catch (_ssErr) { /* ignore */ }

                setStatus('Redirecting…');
                // Only a new Signup request can begin enrollment. An account that left
                // Step 2 may resume on its next provider sign-in with the original destination.
                const pendingSignup = user.app_metadata?.signup_profile_details_pending === true;
                if ((pendingSignup || (router.query.signup_profile === '1' && isNewSocialSignup(user)))
                    && user.app_metadata?.signup_profile_details_completed !== true) {
                    const savedNext = user.app_metadata?.signup_profile_next;
                    const next = pendingSignup && isSafeRelativePath(savedNext) ? savedNext : dest;
                    if (!pendingSignup) {
                        // The form retries this same idempotent begin if the network drops here.
                        try {
                            await fetch('/api/profile/signup-details', { method: 'POST',
                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
                                body: JSON.stringify({ action: 'begin', accountId: user.id, next, referralExpected: router.query.signup_referral || null }),
                            });
                        } catch { /* Continue to Profile Details for a visible retry. */ }
                    }
                    const params = new URLSearchParams({ profile: 'social', next });
                    const expectedReferral = user.app_metadata?.signup_referral?.code || router.query.signup_referral;
                    if (typeof expectedReferral === 'string') params.set('signup_referral', expectedReferral);
                    if (typeof ensuredBrandNew !== 'undefined' && ensuredBrandNew && !expectedReferral && session?.access_token) {
                        const storedDealerReferralCode = readStoredGrowthPartnerCode();
                        const pendingGrowth = typeof readPendingGrowthContext === 'function' ? readPendingGrowthContext() : {};
                        fetch('/api/auth/ensure-profile', {
                            method: 'POST',
                            keepalive: true,
                            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
                            body: JSON.stringify({
                                user_id: user.id,
                                ...(storedDealerReferralCode ? { dealerReferralCode: storedDealerReferralCode } : {}),
                                ...(pendingGrowth.tableCode ? { tableCode: pendingGrowth.tableCode } : {}),
                                ...(pendingGrowth.sourceRefCode ? { sourceRefCode: pendingGrowth.sourceRefCode } : {}),
                                ...(pendingGrowth.playerName ? { playerName: pendingGrowth.playerName } : {}),
                            }),
                        }).catch(() => null);
                    }
                    await router.replace(`/auth/signup?${params}`);
                    return;
                }
                if (typeof ensuredBrandNew !== 'undefined' && ensuredBrandNew && !claimAttempted && session?.access_token) {
                    const storedDealerReferralCode = readStoredGrowthPartnerCode();
                    const pendingGrowth = typeof readPendingGrowthContext === 'function' ? readPendingGrowthContext() : {};
                    fetch('/api/auth/ensure-profile', {
                        method: 'POST',
                        keepalive: true,
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
                        body: JSON.stringify({
                            user_id: user.id,
                            ...(storedDealerReferralCode ? { dealerReferralCode: storedDealerReferralCode } : {}),
                            ...(pendingGrowth.tableCode ? { tableCode: pendingGrowth.tableCode } : {}),
                            ...(pendingGrowth.sourceRefCode ? { sourceRefCode: pendingGrowth.sourceRefCode } : {}),
                            ...(pendingGrowth.playerName ? { playerName: pendingGrowth.playerName } : {}),
                        }),
                    }).catch(() => null);
                }
                const safeDest = typeof safeRedirectPath === 'function'
                    ? safeRedirectPath(dest, '/hub')
                    : (isSafeRelativePath(dest) ? dest : '/hub');
                if (typeof commanderInviteResult !== 'undefined' && commanderInviteResult?.requiresMfa === true) {
                    const mfaTarget = safeDest && safeDest !== '/auth/mfa' ? safeDest : '/hub';
                    if (typeof setStatus === 'function') setStatus('Redirecting to verification…');
                    await router.replace(`/auth/mfa?redirect=${encodeURIComponent(mfaTarget)}`);
                    return;
                }
                if (safeClubArenaPath(safeDest)) window.location.replace(safeDest);
                else router.replace(safeDest);
            } catch (err) {
                console.warn('[auth-callback] unexpected error:', err);
                goLogin(err?.message || 'Something went wrong. Please try signing in.', 'generic');
            }
        };

        handleCallback();
    }, [router, router.isReady]);

    useEffect(() => {
        if (recoveryWait <= 0) return undefined;
        const timer = setTimeout(() => setRecoveryWait((left) => left - 1), 1000);
        return () => clearTimeout(timer);
    }, [recoveryWait]);

    // The link usually opens in another browser (a Facebook signup is inside the
    // Facebook app, the mail app is not), and this page then waited forever: of 43
    // Facebook players who shared no email, 5 never finished, 3 of them with a link
    // already sent. The address belongs to the ACCOUNT, so this page asks for it
    // and goes on by itself, wherever the link was opened.
    const waitingForEmail = Boolean(needsEmailProvider && recoveryNotice);
    useEffect(() => {
        if (!waitingForEmail) return undefined;
        let stopped = false;
        let asking = false;
        const look = async () => {
            if (stopped || asking || document.visibilityState === 'hidden') return;
            asking = true;
            try {
                // Renewed, not read: this browser's session was made before the address was.
                const { data } = await supabase.auth.refreshSession();
                if (stopped || !attachedEmailConfirmed(data?.session?.user)) return;
                stopped = true;
                window.location.replace(attachEmailReturnUrl(window.location.origin));
            } catch { /* offline: asked again */ } finally { asking = false; }
        };
        const timer = setInterval(look, ATTACH_EMAIL_LOOK_MS);
        document.addEventListener('visibilitychange', look);
        return () => { stopped = true; clearInterval(timer); document.removeEventListener('visibilitychange', look); };
    }, [waitingForEmail]);

    const handleAttachRecoveryEmail = async (e) => {
        e.preventDefault();
        if (recoveryBusy || recoveryWait > 0) return;
        const clean = recoveryEmail.trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
            setRecoveryError('Please Enter A Valid Email Address.');
            return;
        }
        setRecoveryBusy(true);
        setRecoveryError('');
        setRecoveryNotice('');
        try {
            // No link goes out until the signup it returns to is on the account.
            const held = heldSignupRef.current;
            if (held && !held.saved) {
                const { data: live } = await supabase.auth.getSession();
                held.saved = await holdSocialSignup({ accessToken: live?.session?.access_token, ...held });
                if (!held.saved) {
                    setRecoveryError('We Could Not Save Your Signup. Please Check Your Connection And Try Again.');
                    return;
                }
            }
            const { error: updErr } = await supabase.auth.updateUser(
                { email: clean },
                { emailRedirectTo: attachEmailReturnUrl(window.location.origin) }
            );
            if (updErr) throw updErr;
            setRecoveryWait(RESEND_WAIT_S);
            setRecoveryNotice(
                `We Sent A Link To ${clean}. Open It And This Page Goes On By Itself. Check Your Spam Folder If You Do Not See It.`
            );
        } catch (err) {
            setRecoveryError(attachEmailError(err));
        } finally {
            setRecoveryBusy(false);
        }
    };

    const handleCancelNoEmailSession = async () => {
        setRecoveryBusy(true);
        let savedRecoverySearch = '';
        try {
            savedRecoverySearch = sessionStorage.getItem(AUTH_RETURN_SEARCH_KEY) || '';
        } catch {
            /* storage unavailable */
        }
        try {
            await supabase.auth.signOut({ scope: 'local' });
        } catch {
            /* best effort */
        }
        const target = buildOAuthRecoverySignupHref(savedRecoverySearch, router.query);
        router.replace(target);
    };

    return (
        <div
            style={{
                minHeight: '100vh',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'linear-gradient(180deg, #0a1628 0%, #0d1f35 100%)',
                color: '#ffffff',
                fontFamily: 'Inter, -apple-system, sans-serif',
                padding: '24px',
                textAlign: 'center',
            }}
        >
            <div
                style={{
                    width: 64,
                    height: 64,
                    borderRadius: '12px',
                    background: 'linear-gradient(135deg, #0a1628, #1a2a4a)',
                    border: '2px solid #00D4FF',
                    boxShadow: '0 0 40px rgba(0, 212, 255, 0.5)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    marginBottom: '24px',
                }}
            >
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2">
                    <path d="M12 2a4 4 0 014 4c0 1.5-.8 2.8-2 3.5V12h2a4 4 0 110 8h-8a4 4 0 110-8h2V9.5A4 4 0 018 6a4 4 0 014-4z" />
                </svg>
            </div>

            <h1
                style={{
                    fontFamily: 'Orbitron, sans-serif',
                    fontSize: '24px',
                    fontWeight: 600,
                    color: error ? '#ff4d4d' : '#00D4FF',
                    marginBottom: '12px',
                    maxWidth: 520,
                }}
            >
                {error || status}
            </h1>

            {oauthErrorRecovery && !needsEmailProvider ? (
                <div
                    data-testid="oauth-error-recovery"
                    style={{
                        width: '100%',
                        maxWidth: 420,
                        marginTop: 12,
                        padding: '20px',
                        borderRadius: '12px',
                        background: 'rgba(13, 31, 53, 0.92)',
                        border: '1px solid rgba(255, 77, 77, 0.4)',
                        textAlign: 'left',
                    }}
                >
                    <p style={{ fontSize: 15, fontWeight: 700, color: '#ffffff', margin: '0 0 8px' }}>
                        {oauthErrorRecovery.headline}
                    </p>
                    <p style={{ fontSize: 14, lineHeight: 1.5, color: '#d8e6f5', margin: '0 0 14px' }}>
                        {oauthErrorRecovery.detail}
                    </p>
                    <div style={{ display: 'grid', gap: 10 }}>
                        <a
                            href={oauthErrorRecovery.retryHref}
                            style={{
                                display: 'block',
                                textAlign: 'center',
                                padding: '12px 14px',
                                borderRadius: 8,
                                background: '#00D4FF',
                                color: '#071222',
                                fontWeight: 700,
                                fontSize: 15,
                                textDecoration: 'none',
                            }}
                        >
                            Try Again
                        </a>
                        <a
                            href={oauthErrorRecovery.emailHref || '/auth/signup'}
                            style={{
                                display: 'block',
                                textAlign: 'center',
                                padding: '10px 14px',
                                borderRadius: 8,
                                border: '1px solid rgba(255,255,255,0.25)',
                                color: '#cfe2f7',
                                fontSize: 14,
                                textDecoration: 'none',
                            }}
                        >
                            Continue With Email
                        </a>
                    </div>
                </div>
            ) : needsEmailProvider ? (
                <div
                    data-testid="oauth-no-email-recovery"
                    style={{
                        width: '100%',
                        maxWidth: 420,
                        marginTop: 12,
                        padding: '20px',
                        borderRadius: '12px',
                        background: 'rgba(13, 31, 53, 0.92)',
                        border: '1px solid rgba(0, 212, 255, 0.35)',
                        textAlign: 'left',
                    }}
                >
                    <p style={{ fontSize: 14, lineHeight: 1.5, color: '#d8e6f5', marginBottom: 14 }}>
                        {needsEmailProvider} Did Not Share An Email Address (Common On Phone-Only Accounts). Enter An Email Below To Finish Creating Your Smarter.Poker Account:
                    </p>
                    <form onSubmit={handleAttachRecoveryEmail} style={{ display: 'grid', gap: 10 }}>
                        <input
                            type="email"
                            required
                            value={recoveryEmail}
                            onChange={(ev) => setRecoveryEmail(ev.target.value)}
                            placeholder="you@example.com"
                            aria-label="Email Address"
                            disabled={recoveryBusy}
                            style={{
                                width: '100%',
                                padding: '12px 14px',
                                borderRadius: 8,
                                border: '1px solid rgba(255,255,255,0.2)',
                                background: '#071222',
                                color: '#fff',
                                fontSize: 16,
                            }}
                        />
                        {recoveryError && (
                            <p role="alert" style={{ color: '#ff8a8a', fontSize: 13, margin: 0 }}>{recoveryError}</p>
                        )}
                        {recoveryNotice && (
                            <p role="status" style={{ color: '#86daff', fontSize: 13, margin: 0 }}>{recoveryNotice}</p>
                        )}
                        <button
                            type="submit"
                            disabled={recoveryBusy || recoveryWait > 0}
                            style={{
                                width: '100%',
                                minHeight: 44,
                                borderRadius: 8,
                                border: 'none',
                                background: '#00D4FF',
                                color: '#071222',
                                fontWeight: 700,
                                fontSize: 15,
                                cursor: recoveryWait > 0 ? 'default' : 'pointer',
                                opacity: recoveryWait > 0 ? 0.55 : 1,
                            }}
                        >
                            {recoveryBusy ? 'Sending Confirmation…' : recoveryWait > 0 ? `Send Again In ${recoveryWait}s` : 'Send Confirmation Link'}
                        </button>
                    </form>
                    <button
                        type="button"
                        onClick={handleCancelNoEmailSession}
                        disabled={recoveryBusy}
                        style={{
                            width: '100%',
                            marginTop: 10,
                            minHeight: 40,
                            background: 'transparent',
                            border: '1px solid rgba(255,255,255,0.25)',
                            borderRadius: 8,
                            color: '#cfe2f7',
                            fontSize: 14,
                            cursor: 'pointer',
                        }}
                    >
                        Use Email Signup Instead
                    </button>
                </div>
            ) : !error && (
                <div style={{ display: 'flex', gap: '8px', marginTop: '16px' }}>
                    {[0, 1, 2].map((i) => (
                        <div
                            key={i}
                            style={{
                                width: '12px',
                                height: '12px',
                                borderRadius: '50%',
                                background: '#00D4FF',
                                animation: `pulse 1.5s ease-in-out ${i * 0.2}s infinite`,
                            }}
                        />
                    ))}
                </div>
            )}

            <style jsx>{`
                @keyframes pulse {
                    0%, 100% { opacity: 0.3; transform: scale(0.8); }
                    50% { opacity: 1; transform: scale(1.2); }
                }
            `}</style>
        </div>
    );
}
