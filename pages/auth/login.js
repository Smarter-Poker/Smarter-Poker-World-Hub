import { useSignInOpening } from '../../src/world/components/CinematicIntro';
import AuthEntryChoices from '../../src/components/auth/AuthEntryChoices';
import { beginOAuthAttribution, withAttributionNonce } from '../../src/lib/acquisition/firstTouch.mjs';
/* ═══════════════════════════════════════════════════════════════════════════
   ACCESS NODE — CANONICAL SIGN-IN PAGE
   URL: /auth/login  (this is the ONLY sign-in page)
   
   AGENTS: The Sign In Button URL Is /auth/login — Not /auth/signin
   A redirect exists at pages/auth/signin.js as a safety net, but the 
   canonical route is THIS FILE. Do NOT change the Sign In URL to /auth/signin.
   Vanguard Silver | Next.js Unified
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useCallback } from 'react';
import Head from 'next/head';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';
import { getAuthUser } from '../../src/lib/authUtils';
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
import { authSwitchHref, isSafeRelativePath, safeClubArenaPath } from '../../src/lib/clubInvite';
import { shouldOfferPhoneWelcome } from '../../src/lib/phoneWelcome';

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
    return shouldOfferPhoneWelcome(profile)
      ? `/hub/verify-phone?welcome=1&next=${encodeURIComponent(club)}`
      : destination;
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

export default function LoginPage() {
  const router = useRouter();
  const { beginOpening, cancelOpening, OpeningComponent } = useSignInOpening();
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

  // Honor ?redirect= (or ?next=) param from useRequireAuth() or SEO CTAs,
  // preserving internal query strings such as ?hand=<uuid>.
  const getRedirectUrl = useCallback(() => {
    const raw = router.query.redirect ?? router.query.next;
    const r = Array.isArray(raw) ? raw[0] : raw;
    // Only allow internal redirects (prevent open redirect attacks).
    // '//evil.com' is protocol-relative and WOULD leave the site — block it.
    if (r && typeof r === 'string' && isSafeRelativePath(r)) return r;
    return '/hub';
  }, [router.query.redirect, router.query.next]);

  // /auth/callback with ?next= when this page was given somewhere to return
  // to (a club invite join page, a protected page), so a magic link or OAuth
  // sign-in lands there too. getRedirectUrl() only ever returns a same-origin
  // relative path.
  const callbackUrl = useCallback(() => {
    const base = `${window.location.origin}/auth/callback`;
    if (!router.query.redirect && !router.query.next) return base;
    const target = getRedirectUrl();
    return `${base}?next=${encodeURIComponent(target)}`;
  }, [getRedirectUrl, router.query.redirect, router.query.next]);

  // ── [2026-08-04] Server-side error visibility ────────────────────────────
  // Local-only errors were invisible after the tab closed and looked
  // "silent". Lifted into src/lib/authErrors.js on 2026-08-25 so signup.js and
  // callback.js share it rather than each keeping a private copy; signup.js had
  // no copy at all, which is why a Facebook failure started from the signup
  // page was still completely unrecorded.

  // Load remembered email on mount
  useEffect(() => {
    try {
      const prefill = sessionStorage.getItem('login_email_prefill');
      if (prefill) { setEmail(prefill); sessionStorage.removeItem('login_email_prefill'); return; }
    } catch { /* storage may be unavailable */ }
    const savedEmail = localStorage.getItem('smarter-poker-remembered-email');
    const wasRemembered = localStorage.getItem('smarter-poker-remember-me') === 'true';
    if (savedEmail && wasRemembered) {
      setEmail(savedEmail);
      setRememberMe(true);
    }
  }, []);

  useEffect(() => {
    // Check for existing Supabase session
    async function checkSession() {
      const user = await getAuthUser();
      if (user) {
        // ONLY auto-redirect if user was bounced FROM a protected page (?redirect= or ?next= param)
        // If they explicitly navigated to /auth/login, let them see the form
        if (router.query.redirect || router.query.next) {
          sessionStorage.setItem('just_authenticated', 'true');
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
      const { data, error: authError } = await supabase.auth.signInWithPassword({
        email: safeEmail,
        password: safePassword,
      });

      if (authError) throw authError;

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
      if (rememberMe) {
        localStorage.setItem('smarter-poker-remembered-email', safeEmail);
        localStorage.setItem('smarter-poker-remember-me', 'true');
      } else {
        localStorage.removeItem('smarter-poker-remembered-email');
        localStorage.removeItem('smarter-poker-remember-me');
      }

      // ── Step 2: second factor, if this browser isn't already trusted ──
      if (await needsMfaChallenge(data?.session?.access_token)) {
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
      sessionStorage.setItem('just_authenticated', 'true');
      navigateWithFreshAuth(await withPhoneWelcome(getRedirectUrl(), data?.user), router);
    } catch (err) {
      cancelOpening();
      console.warn('Login error:', err);
      reportAuthError('login_form_submit', err);

      // ── [Phase 6.1.19] Account enumeration defense ──────────────────
      // Supabase normalises both "email not found" and "wrong password"
      // to a single `invalid login credentials` error, so the backend
      // itself is enumeration-safe. The legacy copy said "Invalid
      // Password" which implied the email was valid — we replace it
      // with neutral wording. For rate limit / server errors we still
      // show a generic message.
      const msg = (err?.message || '').toLowerCase();
      if (msg.includes('invalid login credentials') || msg.includes('invalid credentials')) {
        setError(
          "Email Or Password Doesn't Match. Use The Magic Link Below To Sign In Without A Password."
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

  // ─────────────────────────────────────────────────────────────────────────
  // OAUTH SIGN IN (Google, Facebook)
  // ─────────────────────────────────────────────────────────────────────────
  const handleOAuthSignIn = async (provider) => {
    if (isLoading || oauthLoading) return;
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
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: withAttributionNonce(callbackUrl(), attributionNonce),
          skipBrowserRedirect: true,
          queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
          // ASK FACEBOOK FOR A NAME AND A PICTURE, NOT JUST AN ADDRESS.
          // Supabase's Facebook default is `email` alone, so the session came
          // back with no `name` and no `picture` - which is why an OAuth
          // signup's username fell through to `Player<N>` and its avatar to
          // nothing. `public_profile` is granted to every Live app without
          // review; `email` is the one that needs Meta's approval.
          scopes: provider === 'facebook' ? 'email,public_profile' : undefined,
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

  return (
    <>
      {OpeningComponent}
      <AuthEntryChoices current="login" query={router.query} />
      <Head>
        <title>Sign In | Smarter.Poker</title>
        <meta name="description" content="Sign In To Continue To Smarter.Poker." />
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <div
      style={{
        position: 'relative',
        width: '100%',
        // minHeight 100dvh + auto overflow, NOT height 100vh + hidden:
        // 100vh on mobile includes the area under the browser chrome, and
        // with overflow hidden the bottom of the card (Magic Link, Sign Up,
        // copyright) was simply unreachable - reported cut off on desktop
        // too on short windows. dvh tracks the real visible viewport, and
        // a too-short window now scrolls instead of amputating the form.
        minHeight: '100dvh',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: '#060d1a',
        overflowY: 'auto',
        overflowX: 'hidden',
      }}
    >
      {/* Aspect-ratio locked container — image is 682×1024 (2:3) */}
      <div
        className="login-art-card"
        style={{
          position: 'relative',
          width: '100%',
          maxWidth: 'min(100vw, 66.6dvh)',
          aspectRatio: '682 / 1024',
          backgroundImage: `url('/images/dynamic-login-bg.webp')`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          backgroundRepeat: 'no-repeat',
          boxShadow: '0 0 50px rgba(0, 212, 255, 0.2)',
        }}
      >
        {/* The CSS is static and trusted. Render it as raw style content so React
            produces byte-identical server and client markup. A normal text child
            entity-escapes apostrophes and comparison symbols during SSR but not
            during client hydration, which previously replaced the entire page. */}
        <style
          dangerouslySetInnerHTML={{
            __html: `
          /* THE ACTUAL CAUSE of the oversized overlapping boxes, found by
             measurement: src/index.css line ~407 applies a global mobile
             touch-target rule - input, button, a { min-height: 44px } -
             imported site-wide by _app.js. On this page every control is
             positioned over baked artwork in slots the art dictates
             (~20px tall on a phone, ~25px apart), so a forced 44px minimum
             makes the two inputs OVERLAP each other (44px boxes on 25px
             spacing = the stacked 'extra boxes' in Dan's screenshots) and
             pushed the password box to within 2px of the Sign In overlay -
             on real devices it covered it, eating the tap: 'entered the
             correct data but its not allowing me to enter'. Measured before
             this fix: both inputs exactly 44px regardless of their inline
             height. The 44px rule is right for normal pages; this page's
             geometry is owned by the artwork, so it opts out. */
          .login-art-card input,
          .login-art-card button {
            min-height: 0 !important;
          }

                    input:-webkit-autofill,
                    input:-webkit-autofill:hover,
                    input:-webkit-autofill:focus,
                    input:-webkit-autofill:active {
                        transition: background-color 5000s ease-in-out 0s;
                        -webkit-text-fill-color: #fff !important;
                    }
                    /* The background image bakes in every control EXCEPT the
                       email/password fields - that band of the card is empty
                       art. These inputs are therefore the only field visuals
                       the user ever sees, so they must read as real fields on
                       every screen. Styled to match the baked buttons around
                       them (Send Magic Link's neutral border, same radius).

                       font-size MUST stay >= 16px: iOS Safari auto-zooms the
                       whole page when focusing any input below 16px, which is
                       exactly the "blue boxes everywhere, impossible to type"
                       mobile bug this replaced (the old boxes were 14px). */
                    .login-input-box {
                        /* -webkit-appearance none is THE fix for the giant
                           boxes on real iPhones. Without it, iOS Safari gives
                           text inputs NATIVE UITextField-style chrome - its
                           own minimum height, padding, and a Dynamic-Type
                           scaled font - overriding the CSS height entirely.
                           That native chrome IS the oversized serif-looking
                           box in Dan's screenshots. It also spilled over the
                           Sign In button and ate the tap: 'entered the
                           correct data but its not allowing me to enter' was
                           this box swallowing the Sign In press - the
                           credentials verify fine against the auth API
                           (HTTP 200, checked directly). Chromium's iPhone
                           emulation does not reproduce native appearance,
                           which is why the earlier Playwright pass looked
                           clean while real devices stayed broken. */
                        -webkit-appearance: none !important;
                        appearance: none !important;
                        /* Explicit stack so iOS cannot substitute its
                           Dynamic-Type rendering. */
                        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif !important;
                        -webkit-text-size-adjust: 100%;
                        text-size-adjust: 100%;
                        background: rgba(8, 16, 34, 0.92) !important;
                        border: 1px solid rgba(255, 255, 255, 0.22) !important;
                        border-radius: 8px !important;
                        color: #fff !important;
                        font-size: 16px !important;
                        line-height: 1.2 !important;
                        caret-color: #00d4ff;
                        overflow: hidden;
                        transition: border-color 0.2s, box-shadow 0.2s;
                    }
                    .login-input-box::placeholder {
                        color: rgba(255, 255, 255, 0.45);
                        font-size: 13px;
                        letter-spacing: 0.04em;
                    }
                    .login-input-box:focus {
                        border-color: rgba(0, 212, 255, 0.7) !important;
                        box-shadow: 0 0 10px rgba(0, 212, 255, 0.25) !important;
                        outline: none !important;
                    }
                `,
          }}
        />

        {/* The artwork contains the signed-in account card because it was
            generated as one flat image. Showing that card before auth has
            resolved tells a signed-out visitor that an account is active and
            advertises two buttons that do not exist in the DOM. Cover only
            that conditional region with real signed-out content. When a live
            session is confirmed, this cover comes down and the real Continue
            and Switch Account controls below become available. */}
        {!existingUser && (
          <div
            data-testid="signed-out-account-card"
            role="status"
            aria-label="Secure Sign In"
            style={{
              position: 'absolute',
              top: '39.7%',
              left: '24.5%',
              width: '51%',
              height: '11.8%',
              zIndex: 11,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '4%',
              padding: '2.2% 5%',
              border: '1px solid rgba(0, 212, 255, 0.58)',
              borderRadius: '10px',
              background:
                'radial-gradient(circle at 50% 0%, rgba(0, 111, 181, 0.24), transparent 58%), rgba(5, 13, 27, 0.98)',
              boxShadow: 'inset 0 0 20px rgba(0, 117, 197, 0.18)',
              color: '#fff',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <span
              aria-hidden="true"
              style={{
                width: '14%',
                aspectRatio: '1',
                border: '1px solid rgba(0, 212, 255, 0.72)',
                borderRadius: '50%',
                boxShadow: '0 0 14px rgba(0, 212, 255, 0.28)',
              }}
            />
            <strong style={{ fontSize: 'clamp(12px, 2.3vw, 17px)', lineHeight: 1.05 }}>
              Secure Sign In
            </strong>
            <span
              style={{
                color: 'rgba(221, 236, 252, 0.74)',
                fontSize: 'clamp(8px, 1.65vw, 12px)',
                lineHeight: 1.15,
              }}
            >
              Enter Your Account Details Below
            </span>
          </div>
        )}

        {/* ── Already-signed-in button row ── */}
        {existingUser && (
          <div
            style={{
              position: 'absolute',
              top: '47.2%',
              left: '22%',
              width: '56%',
              height: '3.4%',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              zIndex: 10,
            }}
          >
            {/* Continue To Hub — covers the blue button */}
            <button
              onClick={async () => {
                await beginOpening();
                sessionStorage.setItem('just_authenticated', 'true');
                router.push('/hub');
              }}
              style={{
                flex: '0 0 54%',
                height: '100%',
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                outline: 'none',
              }}
              title="Continue To Hub"
            />
            {/* Switch Account — covers the dark button */}
            <button
              onClick={handleSwitchAccount}
              disabled={isLoading}
              style={{
                flex: '0 0 40%',
                height: '100%',
                background: 'transparent',
                border: 'none',
                cursor: isLoading ? 'wait' : 'pointer',
                outline: 'none',
              }}
              title="Switch Account"
            />
          </div>
        )}

        {/* ── OAuth buttons ── */}
        {mode === 'login' && (
          <>
            <button
              type="button"
              onClick={() => handleOAuthSignIn('google')}
              disabled={!!oauthLoading}
              title="Continue With Google"
              style={{
                position: 'absolute',
                top: '52%',
                left: '25%',
                width: '50%',
                height: '4.4%',
                background: 'transparent',
                border: 'none',
                cursor: oauthLoading ? 'wait' : 'pointer',
                zIndex: 10,
                outline: 'none',
              }}
              onFocus={(e) => (e.target.style.boxShadow = '0 0 8px 2px rgba(255,255,255,0.4)')}
              onBlur={(e) => (e.target.style.boxShadow = 'none')}
            />
            <button
              type="button"
              onClick={() => handleOAuthSignIn('facebook')}
              disabled={!!oauthLoading}
              title="Continue With Facebook"
              style={{
                position: 'absolute',
                top: '57%',
                left: '25%',
                width: '50%',
                height: '4.4%',
                background: 'transparent',
                border: 'none',
                cursor: oauthLoading ? 'wait' : 'pointer',
                zIndex: 10,
                outline: 'none',
              }}
              onFocus={(e) => (e.target.style.boxShadow = '0 0 8px 2px rgba(24,119,242,0.7)')}
              onBlur={(e) => (e.target.style.boxShadow = 'none')}
            />
          </>
        )}

        {/* ── Main Auth Form ── */}
        <form
          onSubmit={mode === 'login' ? handleLogin : handleSignup}
          autoComplete="on"
          style={{ position: 'absolute', inset: 0, margin: 0, padding: 0 }}
        >
          {/* Error / Success banner.
                        pointer-events none on the container: the old banner sat
                        at zIndex 20 directly over the email field with no way
                        to dismiss it, so after one wrong password the form was
                        dead - "you can't X off or do anything after that". Only
                        the X re-enables pointer events for itself. Errors also
                        auto-expire and clear the moment the user types. */}
          {(error || message) && (
            <div
              role="alert"
              style={{
                position: 'absolute',
                top: '61.5%',
                left: '24%',
                width: '52%',
                padding: '6px 26px 6px 10px',
                background: error ? 'rgba(220,38,38,0.92)' : 'rgba(34,197,94,0.92)',
                border: `1px solid ${error ? '#f87171' : '#4ade80'}`,
                borderRadius: 8,
                color: '#fff',
                fontSize: '0.7rem',
                lineHeight: 1.35,
                textAlign: 'center',
                zIndex: 20,
                pointerEvents: 'none',
              }}
            >
              {error || message}
              {/* The provider's own words, when the callback had any. Never
                  from the URL - sessionStorage only - so this cannot be
                  planted by a link. Smaller and dimmer than the headline
                  because it is a technical detail, not an instruction. */}
              {error && errorDetail && (
                <div
                  style={{
                    marginTop: 4,
                    fontSize: '0.6rem',
                    lineHeight: 1.3,
                    opacity: 0.8,
                    wordBreak: 'break-word',
                  }}
                >
                  {errorDetail}
                </div>
              )}
              <button
                type="button"
                aria-label="Dismiss"
                onClick={() => {
                  setError(null);
                  setErrorDetail(null);
                  setMessage(null);
                }}
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 4,
                  width: 22,
                  height: 22,
                  lineHeight: '20px',
                  background: 'transparent',
                  border: 'none',
                  color: '#fff',
                  fontSize: 14,
                  fontWeight: 700,
                  cursor: 'pointer',
                  pointerEvents: 'auto',
                  padding: 0,
                }}
              >
                {'×'}
              </button>
            </div>
          )}

          {/* Email input — the background art has no field boxes in
                        this band, so this IS the visible field. Placeholder
                        replaces the old floating label, which collided with the
                        input at phone sizes. */}
          <input
            aria-label="Email Address"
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
            placeholder="Email Address"
            className="login-input-box"
            style={{
              position: 'absolute',
              top: '64.9%',
              left: '25%',
              width: '50%',
              height: '3.4%',
              padding: '0 14px',
              boxSizing: 'border-box',
              zIndex: 10,
            }}
          />

          {/* Password input */}
          <input
            aria-label="Password"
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
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            placeholder="Password"
            className="login-input-box"
            style={{
              position: 'absolute',
              top: '69.1%',
              left: '25%',
              width: '46%',
              height: '3.4%',
              padding: '0 14px',
              boxSizing: 'border-box',
              zIndex: 10,
            }}
          />

          {/* Show/hide password toggle */}
          <button
            type="button"
            aria-label={showPassword ? 'Hide Password' : 'Show Password'}
            onClick={() => setShowPassword(!showPassword)}
            style={{
              position: 'absolute',
              top: '69.1%',
              left: '71.5%',
              width: '3.5%',
              height: '3.4%',
              background: 'transparent',
              border: 'none',
              cursor: 'pointer',
              zIndex: 11,
              color: 'rgba(255,255,255,0.5)',
              fontSize: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            title={showPassword ? 'Hide Password' : 'Show Password'}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" />
              <circle cx="12" cy="12" r="2.5" />
              {showPassword && <path d="M4 4 20 20" />}
            </svg>
          </button>

          {mode === 'login' && (
            <>
              {/* Remember Me checkbox (invisible, over baked-in checkbox) */}
              <input
                aria-label="Remember Me"
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                style={{
                  position: 'absolute',
                  top: '73.3%',
                  left: '25%',
                  width: '2%',
                  height: '1.8%',
                  opacity: 0,
                  cursor: 'pointer',
                  zIndex: 10,
                }}
                title="Remember Me"
              />
              {/* Forgot Password link (invisible, over baked-in text) */}
              <button
                type="button"
                onClick={() => router.push('/auth/forgot-password')}
                style={{
                  position: 'absolute',
                  top: '73.3%',
                  left: '60%',
                  width: '14%',
                  height: '2%',
                  background: 'transparent',
                  border: 'none',
                  cursor: 'pointer',
                  zIndex: 10,
                }}
                title="Forgot Password"
              />
            </>
          )}

          {/* Sign In button. zIndex 12, ABOVE the inputs (10): on real iOS
              the natively-chromed password box grew past its CSS bounds and
              covered this button, so taps on 'Sign In' landed in the input
              and the form never submitted - reported as 'entered the correct
              data but its not allowing me to enter'. Even with
              appearance:none stopping the growth, the submit action must
              always win a tap where any overlap exists. */}
          <button
            type="submit"
            disabled={isLoading}
            title={mode === 'login' ? 'Sign In' : 'Create Account'}
            style={{
              position: 'absolute',
              top: '77%',
              left: '25%',
              width: '50%',
              height: '4.4%',
              background: 'transparent',
              border: 'none',
              cursor: isLoading ? 'wait' : 'pointer',
              zIndex: 12,
              outline: 'none',
            }}
            onFocus={(e) => (e.target.style.boxShadow = '0 0 10px 3px rgba(0,212,255,0.5)')}
            onBlur={(e) => (e.target.style.boxShadow = 'none')}
          />

          {/* Send Magic Link button */}
          {mode === 'login' && (
            <button
              type="button"
              onClick={handleMagicLink}
              disabled={isLoading}
              title="Send Magic Link"
              style={{
                position: 'absolute',
                top: '82.2%',
                left: '22%',
                width: '56%',
                height: '4.6%',
                background: 'transparent',
                border: 'none',
                cursor: isLoading ? 'wait' : 'pointer',
                zIndex: 10,
                outline: 'none',
              }}
              onFocus={(e) => (e.target.style.boxShadow = '0 0 10px 2px rgba(56,189,248,0.55)')}
              onBlur={(e) => (e.target.style.boxShadow = 'none')}
            />
          )}
        </form>

        {/* "Don't Have An Account? Sign Up" — covers the cyan "Sign Up" text in
            the image. MOBILE FIX (2026-10-07): this used to be a 2.2%-tall
            hotspot (13px on a phone) that only flipped an internal `mode`
            flag. The artwork is baked, so nothing visible changed and Dan
            reported "the sign up button doesn't work and isn't clickable".
            It now navigates straight to the real /auth/signup form, carries
            any email already typed, and is tall enough to actually tap. */}
        <button
          type="button"
          onClick={() => {
            const safeEmail = email ? email.trim().toLowerCase() : '';
            if (safeEmail) {
              try { sessionStorage.setItem('signup_email_prefill', safeEmail); } catch (_ssErr) { /* ignore */ }
            }
            router.push(authSwitchHref('/auth/signup', router.query));
          }}
          style={{
            position: 'absolute',
            // Starts where the Magic Link hotspot ends (82.2% + 4.6%) so the
            // two never overlap.
            top: '86.8%',
            left: '38%',
            width: '40%',
            height: '4.9%',
            background: 'transparent',
            border: 'none',
            cursor: 'pointer',
            zIndex: 10,
          }}
          title="Sign Up"
          aria-label="Don't Have An Account? Sign Up"
        />
      </div>
      </div>
    </>
  );
}
