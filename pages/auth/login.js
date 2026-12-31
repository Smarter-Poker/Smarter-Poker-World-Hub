import { useSignInOpening } from '../../src/world/components/CinematicIntro';
import AuthEntryChoices from '../../src/components/auth/AuthEntryChoices';
import BridgeAuthShell from '../../src/components/landing/BridgeAuthShell';
import { linkedSignupReferral } from '../../src/lib/signupReferralEntry.mjs';
import { beginOAuthAttribution, withAttributionNonce } from '../../src/lib/acquisition/firstTouch.mjs';
/* ═══════════════════════════════════════════════════════════════════════════
   ACCESS NODE — CANONICAL SIGN-IN PAGE
   URL: /auth/login  (this is the ONLY sign-in page)
   
   AGENTS: The Sign In Button URL Is /auth/login — Not /auth/signin
   A redirect exists at pages/auth/signin.js as a safety net, but the 
   canonical route is THIS FILE. Do NOT change the Sign In URL to /auth/signin.
   Vanguard Silver | Next.js Unified
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';
import { passFrontDoor, FrontDoorRefusal } from '../../src/lib/security/frontDoorClient';
import { getAccessToken, getAuthUser, getFreshAccessToken } from '../../src/lib/authUtils';
import { capture, identify, FunnelEvents } from '../../src/lib/analytics';
// [2026-05-03] Defense-in-depth: this page has a 'signup' mode that uses a
// stripped-down supabase.auth.signUp(). The canonical signup flow lives at
// /auth/signup.js with HIBP + entropy + state + age + alias-availability
// checks. Importing validatePassword here so the simple form can refuse
// weak passwords AND nudge users to the canonical form, instead of silently
// minting accounts that fail downstream provisioning.
import { validatePassword } from '../../src/lib/passwordStrength';
// The code -> message table the callback indexes into, the provider allowlist,
// and the shared server-side error reporter. See src/lib/authErrors.js for why
// the URL carries a code and never prose.
import {
  AUTH_ORIGIN_KEY,
  OAUTH_PROVIDERS,
  authErrorMessage,
  reportAuthError,
  takeAuthErrorDetail,
} from '../../src/lib/authErrors';
import {
  authSwitchHref,
  autoJoinInvitedClub,
  claimInvite,
  clearPendingInvite,
  isSafeRelativePath,
  normalizeInviteCode,
  readPendingInvite,
  rememberInvite,
  safeClubArenaPath,
} from '../../src/lib/clubInvite';
import {
  claimPendingCommanderInvite,
  readPendingCommanderInvite,
  safePostAuthInvitePath,
} from '../../src/lib/commanderMemberInvite';
import { safeRedirectPath } from '../../src/lib/security/safeRedirect.mjs';
import {
  FACEBOOK_OAUTH_SCOPES,
  detectInAppBrowser,
  googleBlockedInAppMessage,
  shouldPromoteFacebookAuth,
} from '../../src/lib/auth/inAppBrowser.mjs';
import { buildEscapeSignupUrl, buildAndroidChromeIntentUrl } from '../../src/lib/signupEscapeUrl.mjs';
import { firstTouchMetadata } from '../../src/lib/acquisition/firstTouch.mjs';
import { shouldOfferPhoneWelcome } from '../../src/lib/phoneWelcome';
import { prepareSignInFirstScreen } from '../../src/lib/firstStops.mjs';
import { readWelcomeSteps } from '../../src/lib/welcomeProgress.mjs';
import { reportSignInDevice } from '../../src/lib/security/reportSignInDevice';
import { readGuestQuizHandoffFromUrl } from '../../src/lib/trivia/guestQuizHandoff.mjs';
import { formatClubHostIdentity } from '../../src/lib/clubInvitePromo.mjs';
import {
  ACCOUNT_RECOVERY_HINT_STORAGE_KEY,
  describeExistingAccountSignInCallout,
} from '../../src/lib/auth/activeSignupSessionGuard.mjs';

// The first screen after signing in offers the welcome package (Verify or
// Skip) to a player who has not verified a phone and has not skipped it
// (2026-10-23). /hub makes that offer itself; a sign-in that returns straight
// to Club Arena (?redirect=/hub/club-arena/...) never passed through it, so it
// is wrapped here and continues to the same club afterwards. Fails open.
async function withPhoneWelcome(destination, user) {
  try {
    const club = safeClubArenaPath(destination);
    if (!club || !user?.id || user.user_metadata?.phone_prompt_dismissed_at) return destination;
    const { data: profile } = await supabase
      .from('profiles')
      .select('phone_verified, is_vip, vip_tier')
      .eq('id', user.id)
      .maybeSingle();
    if (!shouldOfferPhoneWelcome(profile)) return destination;
    const askFirstScreen = await prepareSignInFirstScreen({
      user,
      storage: window.localStorage,
      readSteps: () => readWelcomeSteps({ token: getAccessToken() }),
    });
    return askFirstScreen(club);
  } catch {
    return destination;
  }
}

// A successful Supabase sign-in updates the auth store before React finishes
// rendering this page. A Next.js client transition at that exact boundary can
// race the app-wide auth listeners and leave the browser stranded on /auth/login
// (or render a blank hydration fallback) even though the session was persisted.
// Reloading the destination as a document gives _app and every auth consumer one
// consistent session snapshot. Keep ordinary, pre-auth navigation on router.push.
function navigateWithFreshAuth(destination, router) {
  if (typeof window !== 'undefined') {
    window.location.assign(destination);
    return;
  }
  router.push(destination);
}

export async function getServerSideProps({ req, res, query }) {
  try {
    const binding = await import('../../src/lib/signupReferralBinding');
    let referral = await binding.readOrPromoteSignupReferral(req, res);
    // Every form a shared link takes, not only ?invite= (2026-12-22): Club
    // Arena sends a signed-out friend here with the shared path as ?redirect=.
    const linked = referral ? null : linkedSignupReferral(query);
    if (linked && !linked.maybePromo) {
      referral = await binding.bindSignupReferral(req, res, linked.code, linked.kind);
    }
    if (referral?.kind === 'club') {
      const enriched = typeof binding.enrichClubReferralHost === 'function'
        ? await binding.enrichClubReferralHost(referral)
        : referral;
      return { props: { initialClubReferral: enriched || referral } };
    }
  } catch {
    /* Non-blocking: ordinary login works unchanged. */
  }
  return { props: { initialClubReferral: null } };
}

export default function LoginPage({ initialClubReferral = null } = {}) {
  const router = useRouter();
  const { beginOpening, cancelOpening, OpeningComponent } = useSignInOpening();
  const loginClubReferral = initialClubReferral?.kind === 'club' ? initialClubReferral : null;
  const loginClubName = loginClubReferral?.clubName || '';
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [mode] = useState('login'); // always 'login': the Sign Up link now routes to /auth/signup
  const [message, setMessage] = useState(null);
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true); // Default to checked
  const [existingUser, setExistingUser] = useState(null); // Track if already signed in
  const [oauthLoading, setOauthLoading] = useState(''); // Google OAuth loading state
  const [recoveryHint, setRecoveryHint] = useState(null);
  const commanderClaimDestRef = useRef(null);
  const clubInviteDestRef = useRef(null);

  // The provider's own words, carried here in sessionStorage by /auth/callback.
  // Rendered under the headline message; never comes from the URL, so it cannot
  // be planted by a link. See src/lib/authErrors.js.
  const [errorDetail, setErrorDetail] = useState(null);

  // Error banners auto-expire. The old banner had no dismiss and sat on top
  // of the email field, so one wrong password left the form unusable until a
  // full page reload. Success messages (e.g. "magic link sent") stay - the
  // user may need to read those while switching to their inbox.
  //
  // EXCEPT the one the callback forwarded. A failed sign-in bounce is not
  // invalidated by anything the user types next, and 8 seconds on a 0.7rem
  // banner is not long enough to read "Facebook did not share an email
  // address" and act on it. `errorDetail` is set only on that path, so it is
  // the flag: sticky while it is present, ordinary once it is dismissed.
  useEffect(() => {
    if (!error || errorDetail) return undefined;
    const t = setTimeout(() => setError(null), 8000);
    return () => clearTimeout(t);
  }, [error, errorDetail]);

  // ── Show the reason the callback bounced us here (Dan 2026-08-25) ────────
  // /auth/callback used to flash a provider error for 1500ms and then land the
  // user on a CLEAN login page, so a failed Facebook sign-in was indistinguish-
  // able from a click that did nothing at all.
  //
  // THE URL CARRIES A CODE, NOT PROSE. Rendering forwarded free text inside a
  // first-party red role="alert" banner would let anyone send
  // /auth/login?authError=Account+locked,+call+1-800-… and have it read as
  // ours - and /auth/signin forwards arbitrary query params straight here, so
  // the link need not even look like this page. The code indexes a table we
  // own; the provider's actual words arrive out-of-band in sessionStorage,
  // which a link cannot write.
  //
  // ONE EFFECT, NOT TWO. This and the OAuth-resume effect below both keyed on
  // router.isReady and both called router.replace with a copy of router.query
  // snapshotted in the same commit - so whichever ran second wrote the other's
  // deleted param straight back into the URL, and a refresh resurrected the
  // very error this is supposed to clear. They strip both params in one pass.
  const hadAuthErrorRef = useRef(false);
  useEffect(() => {
    if (!router.isReady) return;

    const one = (v) => (Array.isArray(v) ? v[0] : v);
    const codeRaw = one(router.query.authError);
    const providerRaw = one(router.query.provider);
    const provider =
      typeof providerRaw === 'string' && OAUTH_PROVIDERS.includes(providerRaw)
        ? providerRaw
        : null;

    if (codeRaw) {
      hadAuthErrorRef.current = true;
      const code = String(codeRaw);
      setError(authErrorMessage(code));
      // Only shows when it adds something: takeAuthErrorDetail drops a detail
      // that is just the headline the table already renders.
      setErrorDetail(takeAuthErrorDetail(code));
    }

    if (codeRaw || providerRaw) {
      const cleanQuery = { ...router.query };
      delete cleanQuery.authError;
      delete cleanQuery.provider;
      router.replace({ pathname: router.pathname, query: cleanQuery }, undefined, {
        shallow: true,
      });
    }

    // ?provider= IS STRIPPED, NEVER ACTED ON.
    // It used to auto-launch the flow, on the theory that it was always this
    // page bouncing itself off www. It was not: /auth/signin forwards
    // arbitrary query params here, so any link to
    // /auth/login?provider=facebook threw whoever opened it straight at Meta's
    // consent dialog. The bounce that param existed for is middleware's job
    // now (see handleOAuthSignIn), so nothing legitimate arrives with it and
    // the only thing left to do with it is remove it from the URL - which the
    // block above already did.
    void provider;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  // Honor ?redirect= / ?next= / ?returnTo= / ?callbackUrl= param from
  // useRequireAuth() or SEO CTAs, preserving internal query strings such as ?hand=<uuid>.
  const getRedirectUrl = useCallback(() => {
    const raw =
      router.query.redirect ??
      router.query.next ??
      router.query.returnTo ??
      router.query.callbackUrl;
    const r = Array.isArray(raw) ? raw[0] : raw;
    // Only allow internal redirects (prevent open redirect attacks).
    // '//evil.com' is protocol-relative and WOULD leave the site — block it.
    if (r && typeof r === 'string' && isSafeRelativePath(r)) return r;
    const fallback = clubInviteDestRef.current || commanderClaimDestRef.current || '/hub';
    return typeof safeRedirectPath === 'function' ? safeRedirectPath(r, fallback) : fallback;
  }, [router.query.redirect, router.query.next, router.query.returnTo, router.query.callbackUrl]);

  // /auth/callback with ?next= when this page was given somewhere to return
  // to (a club invite join page, a protected page), so a magic link or OAuth
  // sign-in lands there too. Always includes signup_profile=1 (and active
  // signup_referral) so a brand-new user who accidentally signs up from
  // /auth/login is routed to Step 2 (Poker Alias + Avatar + 18+ confirmation);
  // returning users have isNewSocialSignup(user) === false and go straight in.
  const callbackUrl = useCallback(() => {
    const base = `${window.location.origin}/auth/callback`;
    const rawInvite = Array.isArray(router.query?.invite) ? router.query.invite[0] : router.query?.invite;
    const inviteCode = normalizeInviteCode(rawInvite || initialClubReferral?.code);
    const extra = inviteCode
      ? `signup_profile=1&signup_referral=${encodeURIComponent(inviteCode)}`
      : 'signup_profile=1';
    if (!router.query.redirect && !router.query.next && !router.query.returnTo && !router.query.callbackUrl) {
      return `${base}?${extra}`;
    }
    const target = getRedirectUrl();
    return `${base}?next=${encodeURIComponent(target)}&${extra}`;
  }, [getRedirectUrl, initialClubReferral?.code, router.query.redirect, router.query.next, router.query.returnTo, router.query.callbackUrl, router.query?.invite]);

  // ── [2026-08-04] Server-side error visibility ────────────────────────────
  // Local-only errors were invisible after the tab closed and looked
  // "silent". Lifted into src/lib/authErrors.js on 2026-08-25 so signup.js and
  // callback.js share it rather than each keeping a private copy; signup.js had
  // no copy at all, which is why a Facebook failure started from the signup
  // page was still completely unrecorded.

  // Load remembered email + optional post-OTP account recovery hint on mount
  useEffect(() => {
    try {
      const rawHint = sessionStorage.getItem(ACCOUNT_RECOVERY_HINT_STORAGE_KEY);
      if (rawHint) {
        sessionStorage.removeItem(ACCOUNT_RECOVERY_HINT_STORAGE_KEY);
        const parsedHint = JSON.parse(rawHint);
        if (parsedHint && typeof parsedHint === 'object') {
          setRecoveryHint(parsedHint);
        }
      }
    } catch { /* storage may be unavailable */ }
    try {
      const prefill = sessionStorage.getItem('login_email_prefill');
      if (prefill) { setEmail(prefill); sessionStorage.removeItem('login_email_prefill'); return; }
    } catch { /* storage may be unavailable */ }
    try {
      const savedEmail = localStorage.getItem('smarter-poker-remembered-email');
      const wasRemembered = localStorage.getItem('smarter-poker-remember-me') === 'true';
      if (savedEmail && wasRemembered) {
        setEmail(savedEmail);
        setRememberMe(true);
      }
    } catch { /* storage may be unavailable */ }
  }, []);

  useEffect(() => {
    // Check for existing Supabase session
    async function checkSession() {
      // Never auto-bounce a user who was sent here because their token expired
      // or was rejected (authError=no_session / session_expired) — even after
      // Effect 1 strips authError from router.query via shallow replace.
      if (router.query.authError) return;
      if (hadAuthErrorRef.current) return;
      const user = await getAuthUser();
      if (user) {
        // ONLY auto-redirect if user was bounced FROM a protected page (?redirect= or ?next= param)
        // AND has a verified non-expired access token.
        if (router.query.redirect || router.query.next || router.query.returnTo || router.query.callbackUrl) {
          if (typeof getFreshAccessToken === 'function') {
            const freshToken = await getFreshAccessToken().catch(() => null);
            if (!freshToken) return;
          }
          // Resuming a valid session is navigation, not another login.
          navigateWithFreshAuth(getRedirectUrl(), router);
        } else {
          // Show "already signed in" banner instead of auto-redirecting
          setExistingUser(user?.email || 'Your Account');
        }
      }
    }
    checkSession();
  }, [getRedirectUrl, router]);

  // Handle switching accounts
  const handleSwitchAccount = async () => {
    setIsLoading(true);
    await supabase.auth.signOut();
    setExistingUser(null);
    setIsLoading(false);
  };

  // ── [Phase 6.1.27] MFA step 2 ────────────────────────────
  // Nothing in the app routed to /auth/mfa, so an enrolled second factor was
  // never actually challenged at sign-in — the page existed and no code path
  // reached it. One POST answers both questions we have at this moment:
  //
  //   mfaEnabled — is there a factor on this account at all?
  //   trusted    — does this browser hold a live 30-day trusted device?
  //
  // Trusted also mints a fresh 12h `mfa_session` server-side, so a returning
  // user inside their 30 days goes straight through with no code. That is
  // the "one code every 30 days, good for everything" path.
  //
  // Fails OPEN: if this call errors we let the user into the hub. It only
  // decides whether to PROMPT — every sensitive route still enforces
  // independently via src/lib/mfaGate.js, so a skipped prompt cannot grant
  // access to anything. Failing closed would lock everyone out on a blip.
  const needsMfaChallenge = async (accessToken) => {
    if (!accessToken) return false;
    try {
      const res = await fetch('/api/auth/mfa/check-trusted', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (!res.ok) return false;
      const json = await res.json().catch(() => ({}));
      return json?.mfaEnabled === true && json?.trusted !== true;
    } catch (err) {
      console.warn('[login] MFA status check failed, continuing:', err?.message || err);
      return false;
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (isLoading || oauthLoading) return;
    const opening = beginOpening();
    setIsLoading(true);
    setError(null);

    // [HARDENED] Military-Grade sanitization to prevent accidental trailing spaces
    const safeEmail = email.trim().toLowerCase();
    const safePassword = password.trim();

    try {
      // The front door (BotID + durable caps) runs ALONGSIDE the password
      // check, not before it: Auth must start in the same tick as the opening
      // effects (__tests__/cinematic-intro-playback.test.mjs). Nothing goes
      // past this point until the door has answered; a refusal ends the
      // session Auth just made, on this device only.
      const doorCheck = passFrontDoor('sign-in');
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: safeEmail,
        password: safePassword,
      });
      const door = await doorCheck;
      if (!door.ok) {
        if (!authError) await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
        throw new FrontDoorRefusal(door.message);
      }

      if (authError) throw authError;

      // New-device sign-in notice (2026-12-11): fire-and-forget, never awaited.
      if (typeof reportSignInDevice === 'function') reportSignInDevice(data?.session?.access_token);

      console.log('✅ Login successful:', data.user?.email);

      // ── [Phase 5.1.2] PostHog activation-funnel instrumentation ─────
      // identify() on every login keeps person-properties fresh even if
      // the user has cleared cookies. We also fire the canonical
      // `first_login` funnel event when this login happens within 5
      // minutes of account creation — the signup API fires `signup`
      // server-side, so the pair signup → first_login wires up the
      // first two funnel steps without an extra DB round-trip.
      try {
        if (data?.user?.id) {
          identify(data.user.id, {
            email: data.user.email,
            created_at: data.user.created_at,
          });
          const createdMs = data.user.created_at ? new Date(data.user.created_at).getTime() : 0;
          if (createdMs && Date.now() - createdMs < 5 * 60 * 1000) {
            capture(FunnelEvents.FIRST_LOGIN, { source: 'password' });
          } else {
            capture('login', { source: 'password' });
          }
        }
      } catch (_analyticsErr) {
        console.warn('[App] Handled exception:', _analyticsErr?.message || _analyticsErr);
      }

      // Remember device if checkbox is checked
      try {
        if (rememberMe) {
          localStorage.setItem('smarter-poker-remembered-email', safeEmail);
          localStorage.setItem('smarter-poker-remember-me', 'true');
        } else {
          localStorage.removeItem('smarter-poker-remembered-email');
          localStorage.removeItem('smarter-poker-remember-me');
        }
      } catch {
        /* storage may be blocked in restricted Safari/WebViews */
      }

      // Reset any prior invite destination before MFA/redirect resolution.
      if (typeof commanderClaimDestRef !== 'undefined' && commanderClaimDestRef) {
        commanderClaimDestRef.current = null;
      }
      if (typeof clubInviteDestRef !== 'undefined' && clubInviteDestRef) {
        clubInviteDestRef.current = null;
      }

      // ── Step 2: second factor, if this browser isn't already trusted ──
      // Must run BEFORE claiming any pending Club Commander invite so an
      // MFA-protected account is never mutated with a pre-MFA (AAL1) session.
      let requireMfaRedirect = await needsMfaChallenge(data?.session?.access_token);

      // ── Step 2.5: Claim any pending Club Commander member invite ──
      // Non-blocking: a failure here must never interrupt sign-in.
      if (!requireMfaRedirect) {
        try {
          const accessToken = data?.session?.access_token;
          if (
            accessToken
            && typeof readPendingCommanderInvite === 'function'
            && typeof claimPendingCommanderInvite === 'function'
            && readPendingCommanderInvite()
          ) {
            const claimResult = await claimPendingCommanderInvite(accessToken);
            if (claimResult?.requiresMfa === true) {
              requireMfaRedirect = true;
            } else if (claimResult?.ok && typeof commanderClaimDestRef !== 'undefined' && commanderClaimDestRef) {
              const safeClaimDest = typeof safePostAuthInvitePath === 'function'
                ? safePostAuthInvitePath(claimResult.profile_edit_url)
                : null;
              commanderClaimDestRef.current = safeClaimDest || '/hub/profile-edit?welcome=club';
            }
          }
        } catch (_inviteErr) {
          /* non-blocking */
        }
      }

      // ── Step 2.6: Claim & join any active club invite on email/password sign-in ──
      // Never auto-join if the account still has Step 2 (Poker Alias + Avatar) pending.
      if (!requireMfaRedirect && data?.user?.app_metadata?.signup_profile_details_pending !== true) {
        try {
          const accessToken = data?.session?.access_token;
          const rawInvite = Array.isArray(router.query?.invite) ? router.query.invite[0] : router.query?.invite;
          const queryCode = normalizeInviteCode(rawInvite || initialClubReferral?.code);
          const pending = queryCode ? { code: queryCode, firstSeen: Date.now() } : (typeof readPendingInvite === 'function' ? readPendingInvite() : null);
          if (accessToken && pending?.code && typeof claimInvite === 'function') {
            const claimed = await claimInvite(accessToken, pending);
            if (claimed?.success && claimed?.status !== 'blocked') {
              if (typeof autoJoinInvitedClub === 'function' && (claimed.club?.club_id != null || claimed.club?.id)) {
                try {
                  await autoJoinInvitedClub(accessToken, {
                    clubId: claimed.club.id,
                    clubNumber: claimed.club.club_id,
                    userId: data.user.id,
                  });
                } catch { /* non-blocking: club join page retries idempotently */ }
              }
              const safeJoin = safeClubArenaPath(claimed.join_path);
              if (safeJoin && typeof clubInviteDestRef !== 'undefined' && clubInviteDestRef) {
                clubInviteDestRef.current = safeJoin;
              }
              if (typeof clearPendingInvite === 'function') clearPendingInvite();
            }
          }
        } catch (_clubInviteErr) {
          /* non-blocking */
        }
      }

      if (requireMfaRedirect) {
        const dest = getRedirectUrl();
        await opening;
        navigateWithFreshAuth(
          `/auth/mfa?next=${encodeURIComponent(dest)}&redirect=${encodeURIComponent(dest)}`,
          router
        );
        return;
      }

      await opening;
      // The gesture opening has already played before authenticated navigation.
      try { sessionStorage.setItem('just_authenticated', 'true'); } catch { /* storage blocked */ }
      navigateWithFreshAuth(await withPhoneWelcome(getRedirectUrl(), data?.user), router);
    } catch (err) {
      cancelOpening();
      console.warn('Login error:', err);
      if (err?.frontDoor) {
        setError(err.message);
        return;
      }
      // ── [Phase 6.1.19] Account enumeration defense ──────────────────
      // Supabase normalises both "email not found" and "wrong password"
      // to a single `invalid login credentials` error, so the backend
      // itself is enumeration-safe. Expected user credential entry typos
      // render inline validation only and are NOT logged to client_crash_log.
      const msg = (err?.message || '').toLowerCase();
      const isExpectedInvalidCredentials =
        err?.code === 'invalid_credentials' ||
        msg.includes('invalid login credentials') ||
        msg.includes('invalid credentials');
      if (!isExpectedInvalidCredentials) {
        reportAuthError('login_form_submit', err);
      }

      if (isExpectedInvalidCredentials) {
        setError(
          "Email Or Password Doesn't Match. Use The Magic Link, Google, Or Facebook Below To Sign In."
        );
      } else if (msg.includes('email not confirmed')) {
        setError(
          'Please Confirm Your Email Before Signing In. Check Your Inbox For The Confirmation Link.'
        );
      } else if (msg.includes('rate limit') || msg.includes('too many')) {
        setError('Too Many Sign-In Attempts. Please Wait A Minute And Try Again.');
      } else {
        setError('Unable To Sign In Right Now. Please Try Again In A Moment.');
      }
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setIsLoading(true);
    setError(null);
    setMessage(null);

    // [HARDENED] Military-Grade sanitization for signup flow
    const safeEmail = email.trim().toLowerCase();
    const safePassword = password.trim();

    // ── [2026-05-03] Parity with canonical /auth/signup ──────────────────
    // This simplified form historically allowed any 6+ char password and
    // captured no metadata, so users created here landed in auth.users
    // with no first/last name, no state, no age verification, no alias.
    // Downstream pages (the hub, the diamond store, prize-redemption
    // gates) assume those fields exist and crash without them. We now:
    //   1. Run the SAME validatePassword (HIBP + entropy) used on
    //      /auth/signup. Weak/breached passwords are rejected here too.
    //   2. If the user is missing fields the canonical flow requires
    //      (name, state, age, phone), redirect them to /auth/signup
    //      with email pre-filled instead of creating a half-built account.
    const pwCheck = await validatePassword(safePassword);
    if (!pwCheck.ok) {
      setError(pwCheck.reason || 'Please Choose A Stronger Password.');
      setIsLoading(false);
      return;
    }

    // Always route real signups through the full /auth/signup form so we
    // capture state/age/alias. Saves users from being blocked at the
    // diamond store later because their profile is incomplete.
    try {
      sessionStorage.setItem('signup_email_prefill', safeEmail);
    } catch (_ssErr) {
      /* ignore */
    }
    router.push(authSwitchHref('/auth/signup', router.query));
    setIsLoading(false);
  };

  const handleMagicLink = async () => {
    // Safe check
    const safeEmail = email ? email.trim().toLowerCase() : '';
    if (!safeEmail) {
      setError('Please Enter Your Email');
      return;
    }
    setIsLoading(true);
    setError(null);

    try {
      const door = await passFrontDoor('magic-link');
      if (!door.ok) throw new FrontDoorRefusal(door.message);
      const { error: authError } = await supabase.auth.signInWithOtp({
        email: safeEmail,
        options: {
          emailRedirectTo: callbackUrl(),
        },
      });

      if (authError) throw authError;

      setMessage('Magic Link Sent! Check Your Email.');
    } catch (err) {
      console.warn('Magic link error:', err);
      reportAuthError('magic_link_send', err);
      setError(err.message || 'Failed To Send Magic Link');
    } finally {
      setIsLoading(false);
    }
  };

  const [iabInfo, setIabInfo] = useState({
    isInAppBrowser: false,
    isMetaIAB: false,
    isFacebookIAB: false,
    isMessengerIAB: false,
    isInstagramIAB: false,
    isAndroid: false,
    isIOS: false,
    googleBlocked: false,
    appName: null,
  });
  const [promoteFacebook, setPromoteFacebook] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const resolveEscapeLoginUrl = () => {
    if (typeof window === 'undefined') return '';
    const rawInv = Array.isArray(router.query?.invite) ? router.query.invite[0] : router.query?.invite;
    const rawOffer = Array.isArray(router.query?.offer) ? router.query.offer[0] : router.query?.offer;
    return typeof buildEscapeSignupUrl === 'function'
      ? buildEscapeSignupUrl(window.location.href, {
          inviteCode: loginClubReferral?.code || (typeof rawInv === 'string' ? rawInv : '') || '',
          offer: typeof rawOffer === 'string' ? rawOffer : '',
        })
      : window.location.href;
  };

  const handleCopyLoginLink = async () => {
    if (typeof window === 'undefined') return;
    const href = resolveEscapeLoginUrl();
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(href);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined' && document.body) {
      try {
        const ta = document.createElement('textarea');
        ta.value = href;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        copied = document.execCommand('copy');
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 3500);
    }
  };

  useEffect(() => {
    if (typeof window === 'undefined' || typeof detectInAppBrowser !== 'function') return;
    const rawInv = Array.isArray(router.query?.invite) ? router.query.invite[0] : router.query?.invite;
    if (rawInv && typeof rememberInvite === 'function') rememberInvite(rawInv);
    const ua = window.navigator?.userAgent || '';
    const detected = detectInAppBrowser(ua);
    setIabInfo(detected);
    const hasClubInvite = Boolean(loginClubReferral || rawInv);
    setPromoteFacebook(
      hasClubInvite
        ? Boolean(detected?.googleBlocked)
        : shouldPromoteFacebookAuth({
            userAgent: ua,
            query: router.query,
            firstTouch: firstTouchMetadata(),
          })
    );
  }, [router.query, loginClubReferral]);

  // ─────────────────────────────────────────────────────────────────────────
  // OAUTH SIGN IN (Google, Facebook)
  // ─────────────────────────────────────────────────────────────────────────
  const handleOAuthSignIn = async (provider) => {
    if (isLoading || oauthLoading) return;
    if (provider === 'google' && typeof iabInfo !== 'undefined' && iabInfo?.googleBlocked) {
      setError(googleBlockedInAppMessage(iabInfo));
      setErrorDetail(null);
      return;
    }
    const opening = beginOpening();
    setError(null);
    setErrorDetail(null);
    setOauthLoading(provider);
    // Which page started this, so /auth/callback returns a failure to the page
    // the user was actually looking at rather than always to /auth/login.
    try {
      sessionStorage.setItem(AUTH_ORIGIN_KEY, '/auth/login');
    } catch (_e) {
      /* storage disabled - the callback falls back to /auth/login anyway */
    }
    // ── www -> apex / PKCE code_verifier scope ────────────────────────────
    // PKCE stores its code_verifier in localStorage on the ORIGIN that called
    // signInWithOAuth, and www.smarter.poker is a different origin from
    // smarter.poker — start the flow on www and the callback lands on apex
    // where the verifier is unreadable ("code verifier not found").
    //
    // This used to be handled HERE, by bouncing the browser to the apex with
    // ?provider= and resuming from that param on load. Both halves were wrong:
    //
    //   1. It was already dead. middleware.ts 301s every non-API route off www
    //      (matcher '/((?!api|_next/static|_next/image|favicon.ico).*)'), so
    //      the client can never observe a www hostname to begin with.
    //   2. Resuming from ?provider= meant ANY link to
    //      /auth/login?provider=facebook threw whoever opened it straight at
    //      Meta's consent dialog — and /auth/signin forwards arbitrary query
    //      params here for free. A one-shot sessionStorage marker cannot fix
    //      that, because sessionStorage is per-origin too: a marker written on
    //      www is unreadable on the apex, which is the only hop it existed to
    //      survive.
    //
    // So the redirect is middleware's job, exclusively, and this handler no
    // longer auto-launches anything it was not clicked for.

    try {
      // A new Google account can be created from this page too; bind any
      // campaign to this exact flow (src/lib/acquisition/firstTouch.mjs).
      const attributionNonce = beginOAuthAttribution();
      const loginDeepNext = router?.query?.redirect || router?.query?.next;
      const loginDeepNextStr = Array.isArray(loginDeepNext) ? loginDeepNext[0] : loginDeepNext;
      if (loginDeepNextStr && typeof document !== 'undefined') {
        void import('../../src/lib/meta/attributionCookie.mjs')
          .then((m) => m?.persistOAuthNextCookie?.(loginDeepNextStr))
          .catch(() => {});
      }
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: withAttributionNonce(callbackUrl(), attributionNonce),
          skipBrowserRedirect: true,
          queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
          // ASK FACEBOOK FOR A NAME AND A PICTURE, NOT JUST AN ADDRESS.
          // Supabase GoTrue automatically adds `email` as Facebook's base
          // scope; passing FACEBOOK_OAUTH_SCOPES ('public_profile') yields the
          // clean deduplicated `scope=email public_profile`.
          scopes: provider === 'facebook' ? FACEBOOK_OAUTH_SCOPES : undefined,
        },
      });
      if (error) throw error;
      if (!data?.url) throw new Error('Unable To Start Sign In.');
      await opening;
      window.location.assign(data.url);
    } catch (err) {
      cancelOpening();
      console.warn(`${provider} sign in error:`, err);
      reportAuthError('login_oauth_init', err);
      setError(err.message || `Failed To Sign In With ${provider}`);
      setOauthLoading('');
    }
  };

  const triviaHandoff = useMemo(() => {
    const rawRedirect = Array.isArray(router.query?.redirect)
      ? router.query.redirect[0]
      : router.query?.redirect;
    if (typeof rawRedirect !== 'string' || !isSafeRelativePath(rawRedirect)) return null;
    try {
      const parsed = new URL(rawRedirect, 'https://smarter.poker');
      if (parsed.pathname !== '/hub/trivia/daily') return null;
      return readGuestQuizHandoffFromUrl(parsed.searchParams);
    } catch {
      return null;
    }
  }, [router.query?.redirect]);

  return (
    <>
      {OpeningComponent}
      <Head>
        <title>Sign In | Smarter.Poker</title>
        <meta name="description" content="Sign In To Your Smarter.Poker Account For GTO Training, Private Poker Clubs, Live Venues And Bankroll Tracking." />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="Smarter.Poker" />
        <meta property="og:title" content="Sign In | Smarter.Poker" />
        <meta property="og:description" content="Sign In To Your Smarter.Poker Account For GTO Training, Private Poker Clubs, Live Venues And Bankroll Tracking." />
        <meta property="og:image" content="https://smarter.poker/images/og-card.jpg" />
        <meta property="og:image:alt" content="Sign In To Smarter.Poker" />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="Sign In | Smarter.Poker" />
        <meta name="twitter:description" content="Sign In To Your Smarter.Poker Account For GTO Training, Private Poker Clubs, Live Venues And Bankroll Tracking." />
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <BridgeAuthShell title={loginClubName ? `Sign In For ${loginClubName}` : 'Welcome Back'}>
        <AuthEntryChoices current="login" query={router.query} />
        {(() => {
          const rawProviderHint = Array.isArray(router.query?.provider_hint)
            ? router.query.provider_hint[0]
            : router.query?.provider_hint;
          const cleanProviderHint = typeof rawProviderHint === 'string'
            && ['facebook', 'google', 'apple', 'email'].includes(rawProviderHint.trim().toLowerCase())
            ? rawProviderHint.trim().toLowerCase()
            : '';
          if (!recoveryHint && !cleanProviderHint) return null;
          const hintAccount = recoveryHint || { providers: [cleanProviderHint] };
          const callout = typeof describeExistingAccountSignInCallout === 'function'
            ? describeExistingAccountSignInCallout(hintAccount)
            : 'Sign In To Your Existing Smarter.Poker Account';
          return (
            <div
              role="status"
              data-testid="login-provider-hint-banner"
              style={{
                marginBottom: 14,
                padding: '12px 14px',
                borderRadius: 10,
                background: 'rgba(14, 116, 144, 0.22)',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                color: '#e0f2fe',
                fontSize: 13.5,
                lineHeight: 1.45,
              }}
            >
              <strong style={{ display: 'block', color: '#7dd3fc', marginBottom: 4 }}>
                {hintAccount.handle ? `Sign In To ${hintAccount.handle}` : 'Sign In To Your Verified Account'}
              </strong>
              <span>{callout}</span>
            </div>
          );
        })()}
        {existingUser ? (
          <div key="existing-user" className="bridge-field" aria-label="Signed In Account">
            <p className="bridge-foot">Signed In As <strong>{existingUser}</strong></p>
            <button
              type="button"
              className="bridge-primary"
              title="Continue To Hub"
              onClick={() => router.push('/hub')}
              disabled={isLoading}
            >
              Continue To Hub
            </button>
            <button
              type="button"
              className="bridge-secondary"
              title="Switch Account"
              onClick={handleSwitchAccount}
              disabled={isLoading}
            >
              Switch Account
            </button>
          </div>
        ) : (
          <>
            {initialClubReferral?.kind === 'club' && (() => {
              const host = typeof formatClubHostIdentity === 'function'
                ? formatClubHostIdentity(initialClubReferral)
                : { clubDisplayName: initialClubReferral.clubName || 'Smarter.Poker Club', hostDisplayName: initialClubReferral.alias || 'Your Host' };
              return (
                <div
                  className="bridge-club-login-card"
                  data-testid="login-club-invite-banner"
                  role="status"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    marginBottom: '14px',
                    padding: '11px 13px',
                    borderRadius: '10px',
                    border: '1.5px solid rgba(79, 197, 255, 0.5)',
                    background: 'linear-gradient(155deg, rgba(79, 197, 255, 0.14), rgba(10, 24, 38, 0.94))',
                    color: '#eef6ff',
                  }}
                >
                  {initialClubReferral.clubLogoUrl ? (
                    <img
                      src={initialClubReferral.clubLogoUrl}
                      alt={`${host.clubDisplayName} Logo`}
                      style={{ width: 42, height: 42, borderRadius: 10, objectFit: 'cover', flex: 'none', border: '1px solid rgba(79, 197, 255, 0.6)' }}
                    />
                  ) : null}
                  <div style={{ display: 'grid', gap: 2, minWidth: 0, flex: 1 }}>
                    <strong style={{ fontSize: '0.94rem', color: '#ffffff' }}>
                      Sign In To Join {host.clubDisplayName}
                    </strong>
                    <span style={{ fontSize: '0.8rem', color: '#7fd4ff', fontWeight: 600 }}>
                      Invited By {host.hostDisplayName} · Your {host.clubDisplayName} Host &amp; Agent
                    </span>
                  </div>
                  {initialClubReferral.inviterAvatarUrl ? (
                    <img
                      src={initialClubReferral.inviterAvatarUrl}
                      alt={host.hostDisplayName}
                      className="bridge-club-login-avatar"
                    />
                  ) : null}
                </div>
              );
            })()}
            {triviaHandoff ? (
              <div
                data-trivia-login-handoff-callout="true"
                role="status"
                style={{
                  marginBottom: '14px',
                  padding: '10px 14px',
                  borderRadius: '8px',
                  border: '1px solid #86daff',
                  background: '#0a1829',
                  color: '#f2f7ff',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                  lineHeight: 1.45,
                }}
              >
                {`Sign In To Save Your ${triviaHandoff.score}/${triviaHandoff.total} Poker Quiz Score And Claim Today's Daily Challenge`}
              </div>
            ) : null}
            {iabInfo?.isMetaIAB && (() => {
              const escapeUrl = resolveEscapeLoginUrl();
              const androidChromeHref = iabInfo.isAndroid && typeof buildAndroidChromeIntentUrl === 'function'
                ? buildAndroidChromeIntentUrl(escapeUrl)
                : '';
              return (
                <div
                  className="bridge-feedback"
                  data-testid="login-iab-escape-banner"
                  role="status"
                  style={{ marginBottom: 14, display: 'grid', gap: 6 }}
                >
                  <span>
                    {iabInfo.isAndroid
                      ? `Inside ${iabInfo.appName || 'This App'}? Sign In Right Here With Email, Magic Link, Or Facebook Below. Prefer Google? Open In Chrome.`
                      : `Inside ${iabInfo.appName || 'This App'}? Sign In Right Here With Email, Magic Link, Or Facebook Below. Prefer Google? Tap (⋯) And Choose "Open In External Browser" (Safari).`}
                  </span>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                    {androidChromeHref && (
                      <a
                        href={androidChromeHref}
                        className="bridge-link"
                        data-testid="login-iab-open-chrome-btn"
                        style={{ fontWeight: 700 }}
                      >
                        Open In Chrome
                      </a>
                    )}
                    <button
                      type="button"
                      className="bridge-link"
                      data-testid="login-iab-copy-link-btn"
                      onClick={handleCopyLoginLink}
                    >
                      {linkCopied ? 'Link Copied' : 'Copy Sign-In Link'}
                    </button>
                  </div>
                </div>
              );
            })()}
            <form onSubmit={mode === 'login' ? handleLogin : handleSignup} autoComplete="on">
              {(error || message) && (
                <div className="bridge-feedback" role={error ? 'alert' : 'status'}>
                  <span>{error || message}</span>
                  {error && errorDetail && <div>{errorDetail}</div>}
                  {error && iabInfo?.googleBlocked && /Google Sign-In Is Blocked/i.test(String(error)) && (
                    <div>
                      <button
                        type="button"
                        className="bridge-link"
                        data-testid="copy-login-link-btn"
                        onClick={handleCopyLoginLink}
                      >
                        {linkCopied ? 'Link Copied - Paste In Safari Or Chrome' : 'Copy Sign-In Link To Open In Safari Or Chrome'}
                      </button>
                    </div>
                  )}
                  <button
                    type="button"
                    className="bridge-link"
                    aria-label="Dismiss"
                    onClick={() => {
                      setError(null);
                      setErrorDetail(null);
                      setMessage(null);
                    }}
                  >
                    Dismiss
                  </button>
                </div>
              )}
              <div className="bridge-field">
                <label htmlFor="login-email">Email Address</label>
                <input
                  id="login-email"
                  aria-label="Email Address"
                  name="email"
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (error) {
                      setError(null);
                      setErrorDetail(null);
                    }
                  }}
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </div>
              <div className="bridge-field">
                <label htmlFor="login-password">Password</label>
                <div className="bridge-password">
                  <input
                    id="login-password"
                    aria-label="Password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (error) {
                        setError(null);
                        setErrorDetail(null);
                      }
                    }}
                    required
                    minLength={6}
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide Password' : 'Show Password'}
                    aria-pressed={showPassword}
                    onClick={() => setShowPassword(!showPassword)}
                  >
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" focusable="false">
                      <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
                      <circle cx="12" cy="12" r="2.5" />
                      {showPassword && <path d="M4 4 20 20" />}
                    </svg>
                  </button>
                </div>
              </div>
              <div className="bridge-row">
                <label className="bridge-check">
                  <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                  Remember Me
                </label>
                <a className="bridge-link" href="/auth/forgot-password">Forgot Password?</a>
              </div>
              <button className="bridge-primary" type="submit" disabled={isLoading || !!oauthLoading}>
                Sign In
              </button>
              <button className="bridge-link" type="button" onClick={handleMagicLink} disabled={isLoading || !!oauthLoading}>
                Email Me A Magic Link
              </button>
            </form>
            <div className="bridge-divider"><span>Or</span></div>
            <div className="bridge-providers" data-facebook-first={promoteFacebook ? 'true' : 'false'}>
              {promoteFacebook ? (
                <>
                  <button
                    type="button"
                    className="bridge-provider bridge-facebook"
                    onClick={() => handleOAuthSignIn('facebook')}
                    disabled={!!oauthLoading || isLoading}
                  >
                    <span aria-hidden="true" className="bridge-provider-mark" />
                    {oauthLoading === 'facebook' ? 'Connecting To Facebook…' : 'Continue With Facebook'}
                  </button>
                  {!iabInfo?.googleBlocked ? (
                    <button
                      type="button"
                      className="bridge-provider bridge-google"
                      onClick={() => handleOAuthSignIn('google')}
                      disabled={!!oauthLoading || isLoading}
                    >
                      <span aria-hidden="true" className="bridge-provider-mark" />
                      {oauthLoading === 'google' ? 'Connecting To Google…' : 'Continue With Google'}
                    </button>
                  ) : (
                    <p
                      className="bridge-foot"
                      data-testid="login-iab-google-hidden"
                      style={{ margin: '4px 0 0', textAlign: 'left', fontSize: '0.82rem' }}
                    >
                      Google Sign-In Is Disabled Inside {iabInfo.appName || 'In-App'} Browsers. Use Email, Magic Link, Or Facebook Above, Or{' '}
                      <button
                        type="button"
                        className="bridge-link"
                        onClick={handleCopyLoginLink}
                      >
                        {linkCopied ? 'Link Copied For Safari / Chrome' : 'Copy Link For Safari Or Chrome'}
                      </button>
                    </p>
                  )}
                </>
              ) : (
                <>
                  {!iabInfo?.googleBlocked ? (
                    <button
                      type="button"
                      className="bridge-provider bridge-google"
                      onClick={() => handleOAuthSignIn('google')}
                      disabled={!!oauthLoading || isLoading}
                    >
                      <span aria-hidden="true" className="bridge-provider-mark" />
                      {oauthLoading === 'google' ? 'Connecting To Google…' : 'Continue With Google'}
                    </button>
                  ) : (
                    <p
                      className="bridge-foot"
                      data-testid="login-iab-google-hidden"
                      style={{ margin: '4px 0 0', textAlign: 'left', fontSize: '0.82rem' }}
                    >
                      Google Sign-In Is Disabled Inside {iabInfo.appName || 'In-App'} Browsers. Use Email, Magic Link, Or Facebook Above, Or{' '}
                      <button
                        type="button"
                        className="bridge-link"
                        onClick={handleCopyLoginLink}
                      >
                        {linkCopied ? 'Link Copied For Safari / Chrome' : 'Copy Link For Safari Or Chrome'}
                      </button>
                    </p>
                  )}
                  <button
                    type="button"
                    className="bridge-provider bridge-facebook"
                    onClick={() => handleOAuthSignIn('facebook')}
                    disabled={!!oauthLoading || isLoading}
                  >
                    <span aria-hidden="true" className="bridge-provider-mark" />
                    {oauthLoading === 'facebook' ? 'Connecting To Facebook…' : 'Continue With Facebook'}
                  </button>
                </>
              )}
            </div>
            <p className="bridge-foot">
              New Here?{' '}
              <a
                className="bridge-link"
                href={authSwitchHref('/auth/signup', router.query)}
                onClick={() => {
                  const safeEmail = email.trim().toLowerCase();
                  if (safeEmail) {
                    try { sessionStorage.setItem('signup_email_prefill', safeEmail); } catch { /* storage is optional */ }
                  }
                }}
              >
                Create Free Account
              </a>
            </p>
          </>
        )}
      </BridgeAuthShell>
    </>
  );
}
