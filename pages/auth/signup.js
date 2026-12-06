import { useSignInOpening } from '../../src/world/components/CinematicIntro';
/* ═══════════════════════════════════════════════════════════════════════════
   SMARTER.POKER — SIGN UP REGISTRATION NODE
   Email/Password Registration with Supabase OTP Email Verification
   Cyan/Electric Blue Aesthetic | Deep Navy Background
   Last Deploy: 2026-01-12 01:18:00 - OTP Code Input Active
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useRef } from 'react';
import ExistingAccountDialog from '../../src/components/auth/ExistingAccountDialog';
import BridgeAuthShell from '../../src/components/landing/BridgeAuthShell';
import { isExistingSignup, isAbortedAuthRequest, signUpWithRecovery } from '../../src/lib/signupOutcome.mjs';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import { supabase } from '../../src/lib/supabase';
import { promotePendingSeoUnlock } from '../../src/components/seo/SmarterUnlockedWelcomeBanner';
import { isEmailVerificationCode, defaultSignupNext, suggestSignupAlias } from '../../src/lib/signupExperience.mjs';
import {
  PENDING_PROMO_KEY,
  PENDING_REFERRAL_KEY,
  RESEND_COOLDOWN_SECONDS,
  isReferralInput,
  redeemPendingSignupCodes,
  referralMetadata,
  refFromRedirect,
} from '../../src/lib/pendingSignupCodes.mjs';
import { firstTouchMetadata, beginOAuthAttribution, withAttributionNonce } from '../../src/lib/acquisition/firstTouch.mjs';
import { isRedditOfferToken, redditOfferApplies, redditWelcomeMetadata } from '../../src/lib/growth/redditWelcome.mjs';
import { arenaInviteFromQuery, isArenaInviteCode, readArenaInvite, rememberArenaInvite } from '../../src/lib/growth/arenaReferral.mjs';
import { redeemGrowthOffers } from '../../src/lib/growth/redeemGrowthOffers.mjs';
import RedditWelcomeBanner from '../../src/components/growth/RedditWelcomeBanner';
import ArenaInviteBanner from '../../src/components/growth/ArenaInviteBanner';
import { Eye, EyeOff, Mail } from 'lucide-react';
import { ensureAuthReady, getAccessToken, getFreshAccessToken } from '../../src/lib/authUtils';
import SignupWelcome from '../../src/components/auth/SignupWelcome';
import { capture, identify, FunnelEvents } from '../../src/lib/analytics';
import { reportSignupConversion } from '../../src/lib/meta/completeRegistration';
import {
  authSwitchHref,
  isSafeRelativePath,
  readPendingInvite,
  rememberInvite,
  safeClubArenaPath,
  resolveSignupClubPath,
} from '../../src/lib/clubInvite';
import {
  cleanPromoTokenShape,
  readPendingPromoSignupToken,
  rememberPromoSignupToken,
} from '../../src/lib/promoCampaigns/promoSignupStorage.mjs';
// [Phase 6.1.20] Password strength + HIBP breach-list check
import {
  validatePassword,
  validatePasswordLocal,
  MIN_LENGTH as PW_MIN_LENGTH,
} from '../../src/lib/passwordStrength';
// Shared with /auth/login and /auth/callback: the code -> message table the
// callback indexes into, the provider allowlist, and the server-side error
// reporter this page previously did not have at all.
import {
  AUTH_ORIGIN_KEY,
  OAUTH_PROVIDERS,
  authErrorMessage,
  reportAuthError,
  takeAuthErrorDetail,
} from '../../src/lib/authErrors';
import { US_COUNTRY, NON_US_COUNTRIES } from '../../src/lib/countries';

import { signupBirthMonthError, socialProfileValues, US_STATES } from '../../src/lib/signupProfileDetails.mjs';

// Where a player with no club invite continues after the welcome package offer.
const CLUB_LOBBY_PATH = '/hub/club-arena/';

// Password policy messages are first-party copy. Leave external provider details verbatim.
function titleCasePasswordFeedback(reason) {
  return (reason || 'Please Choose A Stronger Password').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function cleanAttributionTag(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase().slice(0, 64);
  return /^[a-z0-9][a-z0-9._-]*$/.test(v) ? v : null;
}

function formatUnlockPromise(rawUnlock) {
  const key = String(rawUnlock || '').trim().toLowerCase();
  if (!key) return 'Free Account Unlock Ready: Complete Below To Continue Immediately';
  if (key.includes('solver') || key.includes('hand') || key.includes('preflop') || key.includes('range')) {
    return 'Unlocking Free: Full Multi-Position GTO Solver Matrix & 107 Drills';
  }
  if (key.includes('venue') || key.includes('pnm') || key.includes('room') || key.includes('series') || key.includes('tour') || key.includes('calendar') || key.includes('weekend')) {
    return 'Unlocking Free: Live Waitlists, Peak Hours & Tournament Seat Alerts';
  }
  if (key.includes('tool') || key.includes('calc') || key.includes('icm') || key.includes('odds')) {
    return 'Unlocking Free: Cloud Scenario Saves, CSV Exports & GTO Drills';
  }
  if (key.includes('video') || key.includes('watch') || key.includes('channel')) {
    return 'Unlocking Free: Interactive Video Hand Quizzes & Pro Bookmarks';
  }
  if (key.includes('research') || key.includes('press') || key.includes('compare') || key.includes('dataset') || key.includes('facts')) {
    return 'Unlocking Free: Full Interactive Filter Matrix & Cloud Dataset Exports';
  }
  if (key.includes('wire') || key.includes('magazine') || key.includes('news') || key.includes('article')) {
    return 'Unlocking Free: Interactive Weekly GTO Polls, Archives & Pro Alerts';
  }
  if (key.includes('masthead')) {
    return 'Unlocking Free: Full Smarter.Poker Pro Console, GTO Games & Live Intel';
  }
  return 'Unlocking Free: Study Deck Bookmarks, Cheat Sheets & 107 GTO Games';
}

const months = [
  { value: '01', label: 'January' },
  { value: '02', label: 'February' },
  { value: '03', label: 'March' },
  { value: '04', label: 'April' },
  { value: '05', label: 'May' },
  { value: '06', label: 'June' },
  { value: '07', label: 'July' },
  { value: '08', label: 'August' },
  { value: '09', label: 'September' },
  { value: '10', label: 'October' },
  { value: '11', label: 'November' },
  { value: '12', label: 'December' },
];
const currentYear = new Date().getFullYear();
const years = Array.from({ length: 100 }, (_, i) => String(currentYear - 18 - i));
const NON_US_ISO_TO_COUNTRY = Object.freeze({
  AR: 'Argentina',
  AT: 'Austria',
  AU: 'Australia',
  BE: 'Belgium',
  BR: 'Brazil',
  CA: 'Canada',
  CH: 'Switzerland',
  CL: 'Chile',
  CN: 'China',
  CO: 'Colombia',
  CZ: 'Czech Republic',
  DE: 'Germany',
  DK: 'Denmark',
  ES: 'Spain',
  FI: 'Finland',
  FR: 'France',
  GB: 'United Kingdom',
  GR: 'Greece',
  HK: 'Hong Kong',
  HU: 'Hungary',
  ID: 'Indonesia',
  IE: 'Ireland',
  IL: 'Israel',
  IN: 'India',
  IT: 'Italy',
  JP: 'Japan',
  KR: 'South Korea',
  MX: 'Mexico',
  MY: 'Malaysia',
  NG: 'Nigeria',
  NL: 'Netherlands',
  NO: 'Norway',
  NZ: 'New Zealand',
  PE: 'Peru',
  PH: 'Philippines',
  PL: 'Poland',
  PT: 'Portugal',
  RO: 'Romania',
  RU: 'Russia',
  SE: 'Sweden',
  SG: 'Singapore',
  TH: 'Thailand',
  TR: 'Turkey',
  TW: 'Taiwan',
  UA: 'Ukraine',
  UK: 'United Kingdom',
  VN: 'Vietnam',
  ZA: 'South Africa',
  AE: 'United Arab Emirates',
});

const TIMEZONE_TO_NON_US_COUNTRY = Object.freeze({
  'America/Toronto': 'Canada',
  'America/Vancouver': 'Canada',
  'America/Montreal': 'Canada',
  'America/Edmonton': 'Canada',
  'America/Winnipeg': 'Canada',
  'America/Halifax': 'Canada',
  'America/St_Johns': 'Canada',
  'America/Regina': 'Canada',
  'America/Moncton': 'Canada',
  'America/Whitehorse': 'Canada',
  'America/Yellowknife': 'Canada',
  'America/Dawson': 'Canada',
  'America/Iqaluit': 'Canada',
  'America/Mexico_City': 'Mexico',
  'America/Monterrey': 'Mexico',
  'America/Tijuana': 'Mexico',
  'America/Cancun': 'Mexico',
  'America/Merida': 'Mexico',
  'America/Chihuahua': 'Mexico',
  'America/Mazatlan': 'Mexico',
  'America/Hermosillo': 'Mexico',
  'America/Sao_Paulo': 'Brazil',
  'America/Fortaleza': 'Brazil',
  'America/Recife': 'Brazil',
  'America/Belem': 'Brazil',
  'America/Manaus': 'Brazil',
  'America/Bahia': 'Brazil',
  'America/Cuiaba': 'Brazil',
  'America/Campo_Grande': 'Brazil',
  'America/Porto_Velho': 'Brazil',
  'America/Rio_Branco': 'Brazil',
  'America/Buenos_Aires': 'Argentina',
  'America/Bogota': 'Colombia',
  'America/Santiago': 'Chile',
  'America/Lima': 'Peru',
  'Europe/London': 'United Kingdom',
  'Europe/Belfast': 'United Kingdom',
  'Europe/Dublin': 'Ireland',
  'Europe/Berlin': 'Germany',
  'Europe/Busingen': 'Germany',
  'Europe/Paris': 'France',
  'Europe/Madrid': 'Spain',
  'Atlantic/Canary': 'Spain',
  'Europe/Rome': 'Italy',
  'Europe/Amsterdam': 'Netherlands',
  'Europe/Stockholm': 'Sweden',
  'Europe/Oslo': 'Norway',
  'Europe/Copenhagen': 'Denmark',
  'Europe/Helsinki': 'Finland',
  'Europe/Zurich': 'Switzerland',
  'Europe/Vienna': 'Austria',
  'Europe/Brussels': 'Belgium',
  'Europe/Lisbon': 'Portugal',
  'Europe/Warsaw': 'Poland',
  'Europe/Prague': 'Czech Republic',
  'Europe/Athens': 'Greece',
  'Europe/Bucharest': 'Romania',
  'Europe/Budapest': 'Hungary',
  'Europe/Kyiv': 'Ukraine',
  'Europe/Kiev': 'Ukraine',
  'Europe/Moscow': 'Russia',
  'Europe/Istanbul': 'Turkey',
  'Asia/Jerusalem': 'Israel',
  'Asia/Dubai': 'United Arab Emirates',
  'Asia/Kolkata': 'India',
  'Asia/Calcutta': 'India',
  'Asia/Tokyo': 'Japan',
  'Asia/Seoul': 'South Korea',
  'Asia/Singapore': 'Singapore',
  'Asia/Manila': 'Philippines',
  'Asia/Hong_Kong': 'Hong Kong',
  'Asia/Taipei': 'Taiwan',
  'Asia/Bangkok': 'Thailand',
  'Asia/Ho_Chi_Minh': 'Vietnam',
  'Asia/Saigon': 'Vietnam',
  'Asia/Jakarta': 'Indonesia',
  'Asia/Kuala_Lumpur': 'Malaysia',
  'Asia/Shanghai': 'China',
  'Pacific/Auckland': 'New Zealand',
  'Pacific/Chatham': 'New Zealand',
  'Africa/Johannesburg': 'South Africa',
  'Africa/Lagos': 'Nigeria',
});

export function inferNonUsCountryFromTimezone(timeZone, validCountries = NON_US_COUNTRIES) {
  const tz = String(timeZone || '').trim();
  if (!tz) return null;
  let candidate = TIMEZONE_TO_NON_US_COUNTRY[tz] || null;
  if (!candidate) {
    if (tz.startsWith('Australia/')) candidate = 'Australia';
    else if (tz.startsWith('Canada/')) candidate = 'Canada';
    else if (tz.startsWith('America/Argentina/')) candidate = 'Argentina';
    else if (tz === 'GB' || tz === 'GB-Eire') candidate = 'United Kingdom';
  }
  if (!candidate) return null;
  if (Array.isArray(validCountries) && !validCountries.includes(candidate)) return null;
  return candidate;
}

function resolveNonUsCountryQuery(rawCountry, validCountries = NON_US_COUNTRIES) {
  const clean = String(rawCountry || '').trim();
  if (!clean) return null;
  const upper = clean.toUpperCase();
  if (upper === 'US' || upper === 'USA' || upper === 'UNITED STATES') return 'US';
  if (NON_US_ISO_TO_COUNTRY[upper]) {
    const mapped = NON_US_ISO_TO_COUNTRY[upper];
    if (!Array.isArray(validCountries) || validCountries.includes(mapped)) return mapped;
  }
  if (Array.isArray(validCountries)) {
    const lower = clean.toLowerCase();
    const matched = validCountries.find((c) => c.toLowerCase() === lower);
    if (matched) return matched;
  }
  return null;
}

export default function SignUpPage() {
  const router = useRouter();
  const { beginOpening, cancelOpening, OpeningComponent } = useSignInOpening();

  // Step: 'info' → 'email_pending' → 'success' → redirect
  const [step, setStep] = useState('info');
  const [emailStep, setFormStep] = useState(1);
  const socialStep = router.query?.profile === 'social';
  const formStep = socialStep ? 2 : emailStep;
  const [socialUserId, setSocialUserId] = useState(null);
  const [socialLookupError, setSocialLookupError] = useState(false);
  const [socialLookupAttempt, setSocialLookupAttempt] = useState(0);
  const focusStepRef = useRef(false);

  // Form data
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    password: '',
    birthMonth: '',
    birthYear: '',
    city: '',
    state: '',
    // Everyone defaults to the US. "Outside The US" reveals the country
    // dropdown, which replaces the State dropdown (2026-10-22, Dan).
    outsideUs: false,
    country: '',
    pokerAlias: '',
    promoCode: '',
  });

  // Track whether the player manually interacted with location fields so smart
  // geo-defaulting never overrides an explicit choice.
  const locationTouchedRef = useRef(false);
  const aliasEditedRef = useRef(false);
  const [fieldBlur, setFieldBlur] = useState({ email: false, password: false });

  // UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  // The provider's own words, handed over by /auth/callback in sessionStorage.
  // Never read from the URL - a red first-party banner that renders whatever a
  // link says is a phishing surface. See src/lib/authErrors.js.
  const [errorDetail, setErrorDetail] = useState(null);
  const [aliasError, setAliasError] = useState('');
  const [aliasChecking, setAliasChecking] = useState(false);
  const [aliasAvailable, setAliasAvailable] = useState(null);

  const [oauthLoading, setOauthLoading] = useState('');

  // Password visibility toggles
  const [showPassword, setShowPassword] = useState(false);

  // 18+ Age Verification (2026 AB 831 Compliance)
  const [ageConfirmed, setAgeConfirmed] = useState(false);

  // Player number assigned after successful registration
  const [assignedPlayerNumber, setAssignedPlayerNumber] = useState(null);

  // Email verification code state
  const [verificationCode, setVerificationCode] = useState('');
  const [verifying, setVerifying] = useState(false);
  // A real resend (2026-10-17). The only way to get a fresh code used to be
  // "Try Again", which threw the player back to the whole sign-up form.
  const [resendIn, setResendIn] = useState(0);
  const [resending, setResending] = useState(false);
  const [resendNote, setResendNote] = useState('');
  const [signupClubPath, setSignupClubPath] = useState(null);
  const [existingAccount, setExistingAccount] = useState(false);
  const signInToExistingAccount = () => {
    try { sessionStorage.setItem('login_email_prefill', formData.email.trim().toLowerCase()); } catch { /* storage may be unavailable */ }
    router.push(authSwitchHref('/auth/login', router.query));
  };

  // PHONE VERIFICATION MOVED OUT OF SIGNUP (2026-10-07, Dan). The number is
  // no longer collected here. A new player verifies it on /hub/verify-phone
  // after email confirmation and first login, which is what pays out the
  // welcome package (30-day VIP card + 500 diamonds); it can be skipped and
  // reached later from the hub hamburger menu.

  // Promo Code Validation State
  const [promoValid, setPromoValid] = useState(null); // null = not checked, true = valid, false = invalid
  const [promoChecking, setPromoChecking] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [promoDetails, setPromoDetails] = useState(null);

  // Referral Code State (player_number)
  const [referralValid, setReferralValid] = useState(null);
  const [referralDetails, setReferralDetails] = useState(null); // { referrerId, playerNumber, referrerName }
  const [isReferralCode, setIsReferralCode] = useState(false); // true if input looks like a referral code
  const [promoOpen, setPromoOpen] = useState(false);
  const [redditOffer, setRedditOffer] = useState(false);
  const [arenaInviteOffer, setArenaInviteOffer] = useState(false);

  // Safe same-origin redirect helper (?redirect= or ?next=), preserving clean
  // return paths like /tools/preflop-ranges/btn or /hub/series/5001355.
  const getSafeRedirect = () => {
    const fromRouter = Array.isArray(router.query?.redirect)
      ? router.query.redirect[0]
      : router.query?.redirect || (Array.isArray(router.query?.next) ? router.query.next[0] : router.query?.next);
    let raw = fromRouter;
    if (!raw && typeof window !== 'undefined' && window.location?.search) {
      try {
        const params = new URLSearchParams(window.location.search);
        raw = params.get('redirect') || params.get('next');
      } catch {
        /* ignore malformed search */
      }
    }
    if (typeof raw !== 'string' || !raw) return null;
    if (typeof isSafeRelativePath === 'function') {
      return isSafeRelativePath(raw) ? raw : null;
    }
    if (!raw.startsWith('/') || raw.startsWith('//') || /[\u0000-\u0020\u007f\\]/.test(raw)) return null;
    return raw;
  };

  const rawSocialNext = Array.isArray(router.query?.next) ? router.query.next[0] : router.query?.next;
  const socialNext = socialStep && isSafeRelativePath(rawSocialNext) && !/^\/auth(?:\/|\?|$)/.test(rawSocialNext) ? rawSocialNext : '/hub';
  useEffect(() => {
    if (!socialStep || !router.isReady) return;
    let current = true;
    setSocialLookupError(false);
    ensureAuthReady(supabase).then(async (account) => {
      if (!current) return;
      if (!account?.id) { router.replace(authSwitchHref('/auth/login', { next: socialNext })); return; }
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Session Unavailable');
      // Server-managed enrollment may be newer than the browser's cached user metadata.
      const started = await fetch('/api/profile/signup-details', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'begin', accountId: account.id, next: socialNext }),
      });
      if (!current) return;
      if (started.status === 403) { window.location.replace(socialNext); return; }
      if (!started.ok) throw new Error('Signup Could Not Be Resumed');
      const enrollment = await started.json();
      if (!current) return;
      if (enrollment.completed) { window.location.replace(socialNext); return; }
      if (current) setSocialUserId(account.id);
    }).catch(() => { if (current) setSocialLookupError(true); });
    return () => { current = false; };
  }, [router.isReady, socialStep, socialNext, socialLookupAttempt]);

  const finishSocialProfile = async (event) => {
    event.preventDefault();
    if (loading || !socialUserId) return;
    const details = { birthMonth: formData.birthMonth, birthYear: formData.birthYear, city: formData.city,
      outsideUs: formData.outsideUs, state: formData.state, country: formData.country, ageConfirmed };
    const { error: validationError } = socialProfileValues(details);
    if (validationError) { setError(validationError); return; }
    setLoading(true);
    setError('');
    try {
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Please Sign In To Finish Your Profile');
      const response = await fetch('/api/profile/signup-details', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...details, accountId: socialUserId }) });
      const result = await response.json();
      if (response.status === 409 && result.prior) {
        const prior = result.prior;
        setFormData((prev) => ({ ...prev, birthYear: String(prior.birth_year), city: prior.city,
          outsideUs: prior.country !== US_COUNTRY, state: prior.state || '', country: prior.country || '' }));
        setAgeConfirmed(false);
      }
      if (!response.ok || !result.success) throw new Error(result.error || 'Your Profile Could Not Be Saved. Please Try Again.');
      window.location.replace(socialNext);
    } catch (failure) {
      setError(failure.message || 'Your Profile Could Not Be Saved. Please Try Again.');
      setLoading(false);
    }
  };

  const signupContinueNext = (invitePath) => defaultSignupNext({
    firstTouch: firstTouchMetadata(),
    invitePath: invitePath || null,
    redirect: getSafeRedirect(),
  });

  const buildCallbackUrl = () => {
    const base = `${window.location.origin}/auth/callback`;
    const parts = [];
    const target = getSafeRedirect();
    if (target) parts.push(`next=${encodeURIComponent(target)}`);
    const rawUnlock = Array.isArray(router.query?.unlock) ? router.query.unlock[0] : router.query?.unlock;
    const rawSrc = Array.isArray(router.query?.src) ? router.query.src[0] : router.query?.src;
    const cleanUnlock = cleanAttributionTag(rawUnlock);
    const cleanSrc = cleanAttributionTag(rawSrc);
    if (cleanUnlock) parts.push(`unlock=${encodeURIComponent(cleanUnlock)}`);
    if (cleanSrc) parts.push(`src=${encodeURIComponent(cleanSrc)}`);
    return parts.length > 0 ? `${base}?${parts.join('&')}` : base;
  };

  // Auto-fill promo/referral code from ?ref=, ?promo=, or ?code= query parameter
  useEffect(() => {
    if (router.isReady) {
      const { ref, promo, code, invite, pt } = router.query;
      // A Share & Invite link (/i/<code>) sends the player here first. Keep
      // the code (first link wins) so it survives email confirmation.
      // An Arena friend code is 8 characters and is stored separately.
      const rawInvite = Array.isArray(invite) ? invite[0] : invite;
      if (rawInvite && isArenaInviteCode(rawInvite)) rememberArenaInvite(String(rawInvite));
      else if (invite) rememberInvite(String(invite));
      const rawRef = Array.isArray(ref) ? ref[0] : ref;
      const rawPromo = Array.isArray(promo) ? promo[0] : promo;
      const rawCode = Array.isArray(code) ? code[0] : code;
      const redditToken = isRedditOfferToken(rawRef) || isRedditOfferToken(rawPromo) || isRedditOfferToken(rawCode);
      if (pt && typeof rememberPromoSignupToken === 'function') {
        rememberPromoSignupToken(Array.isArray(pt) ? pt[0] : pt);
      }
      // A Club Arena invite (/invite/<club>?ref=<player number>) arrives with
      // its ref inside ?redirect=, not at the top level. Read it there too,
      // so the referral is shown and recorded (2026-10-17).
      const nestedRef = !ref ? (refFromRedirect(router.query.redirect) || refFromRedirect(router.query.next)) : null;
      if (!redditToken && nestedRef && !formData.promoCode) {
        setFormData((prev) => ({ ...prev, promoCode: nestedRef }));
        setPromoOpen(true);
      } else if (!redditToken && ref && !formData.promoCode) {
        setFormData((prev) => ({ ...prev, promoCode: String(ref).toUpperCase() }));
        setPromoOpen(true);
      } else if (!redditToken && promo && !formData.promoCode) {
        setFormData((prev) => ({ ...prev, promoCode: String(promo).toUpperCase() }));
        setPromoOpen(true);
      } else if (!redditToken && code && !formData.promoCode) {
        setFormData((prev) => ({ ...prev, promoCode: String(code).toUpperCase() }));
        setPromoOpen(true);
      }
    }
  }, [router.isReady]);

  useEffect(() => {
    if (!router.isReady) return;
    setRedditOffer(redditOfferApplies({
      query: router.query,
      firstTouch: firstTouchMetadata(),
      promoCode: formData.promoCode,
    }));
    setArenaInviteOffer(Boolean(arenaInviteFromQuery(router.query) || readArenaInvite()));
  }, [router.isReady, router.query, formData.promoCode]);

  // [2026-05-03] Pick up email pre-fill from /auth/login (the simple form
  // there now redirects here so users don't end up with under-provisioned
  // accounts). sessionStorage is read once and cleared so refresh doesn't
  // re-overwrite a field the user has since edited.
  useEffect(() => {
    try {
      const prefill =
        typeof window !== 'undefined' && window.sessionStorage?.getItem('signup_email_prefill');
      if (prefill && typeof prefill === 'string' && prefill.includes('@')) {
        setFormData((prev) => (prev.email ? prev : { ...prev, email: prefill }));
        window.sessionStorage.removeItem('signup_email_prefill');
      }
    } catch (_ssErr) {
      /* sessionStorage unavailable (privacy mode) */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Smart client-side geo-defaulting: preserves US default for US visitors and
  // respects explicit ?state= / ?country= query overrides, while pre-selecting
  // Outside The US + matching country for clear international timezones before
  // the player interacts with any location control.
  useEffect(() => {
    if (!router.isReady || locationTouchedRef.current) return;
    const one = (v) => (Array.isArray(v) ? v[0] : v);
    let stateParam = one(router.query?.state);
    let countryParam = one(router.query?.country);
    if ((!stateParam || !countryParam) && typeof window !== 'undefined' && window.location?.search) {
      try {
        const sp = new URLSearchParams(window.location.search);
        if (!stateParam) stateParam = sp.get('state') || '';
        if (!countryParam) countryParam = sp.get('country') || '';
      } catch {
        /* ignore malformed search */
      }
    }

    const cleanState = String(stateParam || '').trim().toUpperCase();
    if (cleanState && US_STATES.includes(cleanState)) {
      setFormData((prev) =>
        locationTouchedRef.current || prev.state || prev.country
          ? prev
          : { ...prev, outsideUs: false, state: cleanState, country: '' }
      );
      return;
    }

    if (countryParam) {
      const resolvedCountry = resolveNonUsCountryQuery(countryParam);
      if (resolvedCountry === 'US') {
        setFormData((prev) =>
          locationTouchedRef.current ? prev : { ...prev, outsideUs: false, country: '' }
        );
        return;
      }
      if (resolvedCountry) {
        setFormData((prev) =>
          locationTouchedRef.current || prev.state || prev.country
            ? prev
            : { ...prev, outsideUs: true, country: resolvedCountry, state: '' }
        );
        return;
      }
    }

    try {
      const detectedTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const inferredCountry = inferNonUsCountryFromTimezone(detectedTimeZone);
      if (inferredCountry) {
        setFormData((prev) =>
          locationTouchedRef.current || prev.state || prev.country
            ? prev
            : { ...prev, outsideUs: true, country: inferredCountry, state: '' }
        );
      }
    } catch {
      /* Intl timezone lookup unavailable */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  // Check alias availability with debounce (3-20 characters allowed)
  useEffect(() => {
    setAliasAvailable(null);
    setAliasChecking(false);
    setAliasError('');
    let current = true;
    // Must be 3-20 characters
    if (formData.pokerAlias.length < 3) {
      setAliasAvailable(null);
      setAliasError('');
      return;
    }

    if (formData.pokerAlias.length > 20) {
      setAliasAvailable(false);
      setAliasError('Alias Must Be 20 Characters Or Less');
      return;
    }

    const timeout = setTimeout(async () => {
      setAliasChecking(true);
      setAliasError('');

      try {
        // Use RPC function that bypasses RLS for unauthenticated users
        const { data, error } = await supabase.rpc('check_username_available', {
          p_username: formData.pokerAlias,
        });

        if (!current) return;
        if (error) {
          console.warn('Alias check RPC error:', error);
          // Fallback to direct query if RPC doesn't exist
          const { data: fallbackData, error: fallbackError } = await supabase
            .from('profiles')
            .select('username')
            .ilike('username', formData.pokerAlias)
            .limit(1);

          if (!current) return;
          if (fallbackError) throw fallbackError;

          if (fallbackData && fallbackData.length > 0) {
            setAliasAvailable(false);
            setAliasError('This Alias Is Already Taken');
          } else {
            setAliasAvailable(true);
            setAliasError('');
          }
        } else {
          // RPC returns true if available, false if taken
          if (data === true) {
            setAliasAvailable(true);
            setAliasError('');
          } else {
            setAliasAvailable(false);
            setAliasError('This Alias Is Already Taken');
          }
        }
      } catch (err) {
        if (!current) return;
        console.warn('Alias check error:', err);
        setAliasAvailable(null);
      } finally {
        if (current) setAliasChecking(false);
      }
    }, 500);

    return () => { current = false; clearTimeout(timeout); };
  }, [formData.pokerAlias]);


  // Check promo or referral code validity with debounce
  useEffect(() => {
    // Reset all states when input changes
    setPromoValid(null);
    setPromoError('');
    setPromoDetails(null);
    setReferralValid(null);
    setReferralDetails(null);

    // A player number can be one digit (kingfish is player 1); only a promo
    // code needs three characters before it is worth checking.
    if (!formData.promoCode || (formData.promoCode.length < 3 && !isReferralInput(formData.promoCode))) {
      setIsReferralCode(false);
      return;
    }

    // A referral is a player number (all digits) or a Referral Crew code
    // (SP-56737B: always carries a dash, which no promo code does).
    const isReferral = isReferralInput(formData.promoCode);
    setIsReferralCode(isReferral);

    const timeout = setTimeout(async () => {
      setPromoChecking(true);
      setPromoError('');
      try {
        if (isReferral) {
          // Validate as referral code (player number)
          const res = await fetch('/api/promo/validate-referral-code', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: formData.promoCode }),
          });
          // A 4xx carries the reason ("No player found...", "expired"): show it.
          if (res.status >= 500) throw new Error(`Request failed (${res.status})`);
          const data = await res.json();
          if (res.ok && data.valid) {
            setReferralValid(true);
            setReferralDetails(data);
            setPromoValid(true); // Shared valid state for border color
            setPromoError('');
          } else {
            setReferralValid(false);
            setPromoValid(false);
            setPromoError(data.error || 'Invalid Referral Code');
          }
        } else {
          // Validate as promo code
          const res = await fetch('/api/promo/validate-promo-code', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: formData.promoCode }),
          });
          // A 4xx carries the reason ("No player found...", "expired"): show it.
          if (res.status >= 500) throw new Error(`Request failed (${res.status})`);
          const data = await res.json();
          if (res.ok && data.valid) {
            setPromoValid(true);
            setPromoDetails(data);
            setPromoError('');
          } else {
            setPromoValid(false);
            setPromoDetails(null);
            setPromoError(data.error || 'Invalid Promo Code');
          }
        }
      } catch (err) {
        console.warn('Promo/referral validation error:', err);
        setPromoValid(null);
      } finally {
        setPromoChecking(false);
      }
    }, 600);

    return () => clearTimeout(timeout);
  }, [formData.promoCode]);

  // Validate email format
  const isValidEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  };

  // Handle OAuth sign in (Google, Apple, SmarterPoker)
  // [2026-05-03] Apex-domain hardening. PKCE stores code_verifier in
  // localStorage on the origin where signInWithOAuth is called. If the
  // user is on www.smarter.poker, Supabase redirects to Google which
  // returns to /auth/callback — but the www→apex middleware redirect
  // strips the user to apex, where the verifier is unreadable, and
  // exchangeCodeForSession fails with "code verifier not found".
  const handleOAuthSignIn = async (provider) => {
    if (loading || oauthLoading) return;
    /* ── www -> apex, and the PKCE code_verifier scope ─────────────────────
       PKCE stores its code_verifier in localStorage on the ORIGIN that called
       signInWithOAuth, and www.smarter.poker is a different origin from
       smarter.poker: start the flow on www and the callback lands on the apex
       where the verifier is unreadable ("code verifier not found").

       Handled by middleware.ts, not here. It 301s every non-API route off www
       (matcher '/((?!api|_next/static|_next/image|favicon.ico).*)'), so the
       client never observes a www hostname and the client-side pre-bounce that
       used to sit in this function was unreachable. It was also harmful: it
       resumed the flow from ?provider= on page load, so any link to
       /auth/signup?provider=facebook auto-launched Meta's consent dialog for
       whoever opened it. A one-shot sessionStorage marker cannot rescue that
       either - sessionStorage is per-origin too, so a marker written on www is
       unreadable on the apex, which is the single hop it existed to survive. */
    const opening = beginOpening();
    setError('');
    setOauthLoading(provider);
    /* Remember which page started the flow. /auth/callback always bounced a
       failure to /auth/login, so a user who clicked Facebook HERE was
       teleported to a different page to read the reason - which reads as "the
       button logged me out", not "here is what went wrong". */
    try {
      sessionStorage.setItem(AUTH_ORIGIN_KEY, '/auth/signup');
    } catch (_e) {
      /* storage disabled - the error still lands, just on /auth/login */
    }

    try {
      // Bind any campaign to THIS flow: a single-use nonce the callback must
      // echo back (src/lib/acquisition/firstTouch.mjs).
      const attributionNonce = beginOAuthAttribution();
      const callbackBase =
        typeof buildCallbackUrl === 'function'
          ? buildCallbackUrl()
          : `${window.location.origin}/auth/callback`;
      const callback = new URL(callbackBase);
      callback.searchParams.set('signup_profile', '1');
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: withAttributionNonce(callback.toString(), attributionNonce),
          skipBrowserRedirect: true,
          queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
          // Supabase's Facebook default is `email` alone - no name, no avatar,
          // which is why an OAuth signup's username fell through to Player<N>.
          // public_profile needs no App Review; email does.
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
      // PARITY WITH login.js (2026-08-25). This page had no server-side error
      // reporting, so a provider failure was invisible. This closes the
      // exact bug the callback fix was written to close.
      reportAuthError('signup_oauth_init', err);
      setError(err.message || `Failed To Sign In With ${provider}`);
      setOauthLoading('');
    }
  };

  // [2026-05-03] Resume OAuth after the www→apex bounce above, and surface
  // anything /auth/callback bounced back at us. One effect, one router.replace:
  // two effects each writing a copy of router.query snapshotted in the same
  // commit put back whichever param the other had just deleted.
  useEffect(() => {
    if (!router.isReady) return;

    const one = (v) => (Array.isArray(v) ? v[0] : v);
    const emailParam = one(router.query.email);
    if (typeof emailParam === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailParam.trim())) {
      setFormData((prev) => (prev.email && prev.email.trim() ? prev : { ...prev, email: emailParam.trim().toLowerCase() }));
    }
    const codeRaw = one(router.query.authError);
    const providerRaw = one(router.query.provider);
    const provider =
      typeof providerRaw === 'string' && OAUTH_PROVIDERS.includes(providerRaw)
        ? providerRaw
        : null;

    if (codeRaw) {
      const code = String(codeRaw);
      setError(authErrorMessage(code));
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

    // ?provider= is stripped, never acted on - see handleOAuthSignIn above.
    // Auto-launching OAuth from a URL param is a drive-by consent dialog for
    // anyone who clicks a link, and the bounce it was written for is
    // middleware's job now.
    void provider;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady]);

  // ─────────────────────────────────────────────────────────────────────────
  // SUBMIT: Create account with email/password
  // ─────────────────────────────────────────────────────────────────────────
  const handleSignUp = async (e) => {
    e.preventDefault();
    // [2026-08-04] Guard against double-submit: the HIBP password check
    // below is an up-to-3s network call. Previously `loading` stayed
    // false until AFTER it resolved, so a second click launched a
    // concurrent signUp — the loser saw "already registered" and got
    // dumped into the email_pending dead-end mid-flow.
    if (loading || oauthLoading) return;
    setLoading(true);
    setError('');

    // Validate first and last name
    if (!formData.firstName.trim()) {
      setError('Please Enter Your First Name');
      setLoading(false);
      return;
    }
    if (!formData.lastName.trim()) {
      setError('Please Enter Your Last Name');
      setLoading(false);
      return;
    }

    // Validate alias availability
    if (aliasAvailable === false) {
      setError('Please Choose A Different Poker Alias');
      setLoading(false);
      return;
    }

    if (formData.pokerAlias.length < 3) {
      setError('Poker Alias Must Be At Least 3 Characters');
      setLoading(false);
      return;
    }

    if (formData.pokerAlias.length > 20) {
      setError('Poker Alias Must Be 20 Characters Or Less');
      setLoading(false);
      return;
    }

    if (!isValidEmail(formData.email.trim())) {
      setError('Please Enter A Valid Email Address');
      setLoading(false);
      return;
    }

    // ── [Phase 6.1.20] Password strength + HIBP breach-list ─────────
    // Replaces the old 6-char rule with an entropy check + pwned-
    // passwords API lookup. Network call to HIBP is fail-open (we
    // don't block signup if HIBP is down), but the entropy check is
    // fully local.
    const pwCheck = await validatePassword(formData.password);
    if (!pwCheck.ok) {
      setError(titleCasePasswordFeedback(pwCheck.reason));
      setFormStep(1);
      setLoading(false);
      return;
    }

    // Location: a US player needs a state; a player outside the US needs a country.
    if (formData.outsideUs ? !formData.country : !formData.state) {
      setError(formData.outsideUs ? 'Please Select Your Country' : 'Please Select Your State');
      setLoading(false);
      return;
    }

    if (!formData.city.trim()) {
      setError('Please Enter Your City');
      setLoading(false);
      return;
    }
    const ageError = signupBirthMonthError(formData.birthMonth, formData.birthYear, ageConfirmed);
    if (ageError) {
      setError(ageError);
      setLoading(false);
      return;
    }

    setLoading(true);

    // Sanitize: trim whitespace from names before any DB write
    const cleanFirstName = formData.firstName.trim();
    const cleanLastName = formData.lastName.trim();
    const cleanFullName = `${cleanFirstName} ${cleanLastName}`.trim();

    try {
      // The club invite this signup came from, if any. Written into the
      // account's metadata so /auth/callback can claim it even when the
      // confirmation email is opened on another device (2026-10-15).
      const pendingInvite = readPendingInvite();
      const rawQueryPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
      const promoSignupToken =
        (typeof cleanPromoTokenShape === 'function' ? cleanPromoTokenShape(rawQueryPt) : null) ||
        (typeof readPendingPromoSignupToken === 'function' ? readPendingPromoSignupToken() : null);
      // An older /invite/<club>?ref=<n> link has no code; it sends the way
      // back to the club as ?redirect=, kept the same way.
      const rawRedirect = Array.isArray(router.query?.redirect)
        ? router.query.redirect[0]
        : router.query?.redirect || (Array.isArray(router.query?.next) ? router.query.next[0] : router.query?.next);
      const clubJoinPath = typeof safeClubArenaPath === 'function' ? safeClubArenaPath(rawRedirect) : null;
      let rawUnlockParam = Array.isArray(router.query?.unlock) ? router.query.unlock[0] : router.query?.unlock;
      let rawSrcParam = Array.isArray(router.query?.src) ? router.query.src[0] : router.query?.src;
      if ((!rawUnlockParam || !rawSrcParam) && typeof window !== 'undefined' && window.location?.search) {
        try {
          const sp = new URLSearchParams(window.location.search);
          if (!rawUnlockParam) rawUnlockParam = sp.get('unlock') || '';
          if (!rawSrcParam) rawSrcParam = sp.get('src') || '';
        } catch {
          /* ignore malformed search */
        }
      }
      const queryUnlockKey = cleanAttributionTag(rawUnlockParam);
      const querySeoSource = cleanAttributionTag(rawSrcParam);

      // Step 1: Create auth user with email/password
      // [2026-08-04] Normalize the email the same way login.js does —
      // "Dan@X.com " and "dan@x.com" must be the same account.
      const { data: authData, error: signUpError } = await signUpWithRecovery(supabase.auth, {
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        options: {
          data: {
            full_name: cleanFullName,
            first_name: cleanFirstName,
            last_name: cleanLastName,
            poker_alias: formData.pokerAlias,
            city: formData.city.trim(),
            state: formData.outsideUs ? null : formData.state,
            country: formData.outsideUs ? formData.country : US_COUNTRY,
            birth_year: Number(formData.birthYear),
            birth_month: Number(formData.birthMonth),
            age_18_confirmed: ageConfirmed,
            // Phone is verified AFTER first login on /hub/verify-phone
            // (2026-10-07); ensure-profile reads phone_verified from the
            // server-side receipt, never from this client metadata.
            phone: null,
            phone_verified: false,
            ...(pendingInvite
              ? {
                  club_invite_code: pendingInvite.code,
                  club_invite_first_seen: new Date(pendingInvite.firstSeen).toISOString(),
                }
              : {}),
            ...(clubJoinPath ? { club_join_path: clubJoinPath } : {}),
            ...(promoSignupToken ? { promo_signup_token: promoSignupToken } : {}),
            // The referrer, by player number. The database records the
            // referral and pays both players when this account's email is
            // confirmed, on whatever device (fn_settle_signup_referral).
            // Written whether or not the debounced check has answered yet, so
            // a fast tap on Create Account cannot drop it; the database
            // resolves it and ignores anything that names nobody.
            ...referralMetadata(formData.promoCode, referralDetails),
            // First UTM-tagged landing (LinkedIn, Reddit, ...), plus dark-social
            // landing path and SEO unlock intent metadata kept on
            // auth.users.raw_user_meta_data. src/lib/acquisition/firstTouch.mjs
            ...firstTouchMetadata(),
            ...redditWelcomeMetadata({
              query: router.query,
              firstTouch: firstTouchMetadata(),
              promoCode: formData.promoCode,
            }),
            ...(readArenaInvite() ? { arena_invite_code: readArenaInvite() } : {}),
            ...(queryUnlockKey ? { unlock_key: queryUnlockKey } : {}),
            ...(querySeoSource ? { seo_source: querySeoSource } : {}),
          },
          // Enable email confirmation - redirect to /auth/callback after verification
          emailRedirectTo: buildCallbackUrl(),
        },
      });

      if (isExistingSignup(authData, signUpError)) {
        setExistingAccount(true);
        return;
      }
      if (signUpError) throw signUpError;

      console.log('Auth user created:', authData);

      // ── Save pending promo/referral for after email verification ──
      if (formData.promoCode && promoValid && !isReferralCode && !isRedditOfferToken(formData.promoCode)) {
        localStorage.setItem(PENDING_PROMO_KEY, formData.promoCode);
      }
      if (isReferralCode && referralValid && referralDetails) {
        localStorage.setItem(PENDING_REFERRAL_KEY, JSON.stringify(referralDetails));
      }

      // ── [Phase 5.1.2] PostHog activation-funnel: signup event ───────
      // Fire client-side so the SDK can auto-populate the UTM / referrer
      // properties it has already captured from window.location. The
      // signup API route also fires a server-side capture as a
      // double-write in case ad-blockers drop the client event — the
      // two dedupe on the same distinctId + event name in PostHog.
      try {
        if (authData?.user?.id) {
          identify(authData.user.id, {
            email: formData.email,
            signup_source: isReferralCode ? 'referral' : formData.promoCode ? 'promo' : 'organic',
            state: formData.outsideUs ? null : formData.state,
            country: formData.outsideUs ? formData.country : US_COUNTRY,
            ...firstTouchMetadata(),
          });
          // [2026-05-03] Deferred — fired only after profile provision.
          // capture(FunnelEvents.SIGNUP, …) — see end of try{} block below.
        }
      } catch (_analyticsErr) {
        console.warn('[App] Handled exception:', _analyticsErr?.message || _analyticsErr);
      }

      // [2026-05-03] Deferred SIGNUP funnel event. Fire AFTER the
      // full provisioning attempt so orphaned auth.users rows (no
      // profile) are tracked separately and don't inflate the funnel.
      try {
        if (authData?.user?.id) {
          capture(FunnelEvents.SIGNUP, {
            has_referral: !!isReferralCode,
            has_promo: !!formData.promoCode && !isReferralCode,
            phone_verified: false,
            ...firstTouchMetadata(),
          });
          reportSignupConversion({
            userId: authData.user.id,
            email: formData.email,
            posthog: false,
          });
        }
      } catch (_pcErr) {
        console.warn('[App] Handled exception:', _pcErr?.message || _pcErr);
      }

      // Check if email confirmation is required
      if (authData.user && !authData.session) {
        // Email confirmation required - show pending screen
        setStep('email_pending');
      } else {
        // Auto-confirmed signups (email confirmation off, Dan 2026-10-22) get
        // everything code confirmation gives: promo/referral codes redeemed,
        // player number shown, and the same invitation path.
        const session = authData.session;
        const fetchPlayerNumber = async () => {
          if (!authData?.user) return;
          try {
            const { data: profile } = await supabase
              .from('profiles')
              .select('player_number')
              .eq('id', authData.user.id)
              .maybeSingle();
            if (profile?.player_number) setAssignedPlayerNumber(profile.player_number);
          } catch (err) {
            console.log('Could not fetch player number:', err);
          }
        };
        const redeemCodes = session?.access_token && authData?.user?.id
          ? Promise.all([
              redeemPendingSignupCodes({ accessToken: session.access_token, userId: authData.user.id }),
              redeemGrowthOffers({ accessToken: session.access_token }),
            ])
          : Promise.resolve();
        const [, , clubNext] = await Promise.all([
          fetchPlayerNumber(),
          redeemCodes,
          resolveSignupClubPath(session, rawRedirect),
        ]);
        const next = signupContinueNext(clubNext);
        setSignupClubPath(next);
        setStep('success');
        const rawAutoUnlock = Array.isArray(router.query?.unlock) ? router.query.unlock[0] : router.query?.unlock;
        if (typeof promotePendingSeoUnlock === 'function') {
          promotePendingSeoUnlock(rawAutoUnlock);
        }
        // The first screen after signing in is the welcome package offer
        // (Verify or Skip), with or without a club invite (2026-10-23): an
        // uninvited player used to stop here on a screen whose main button
        // went straight to the lobby, and never saw the offer.
        window.location.replace(`/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}`);
      }
    } catch (err) {
      console.warn('Signup error:', err);
      // Only Auth's explicit duplicate result opens recovery; no email lookup.
      if (isExistingSignup(null, err)) {
        setExistingAccount(true);
      } else {
        reportAuthError('signup_form_submit', err);
        setError(isAbortedAuthRequest(err)
          ? 'Your Connection Dropped Before We Could Create Your Account. Please Check Your Signal And Tap Create Account Again.'
          : 'Failed To Create Account. Please Check Your Details And Try Again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────────────────────
  // Count down the resend cooldown once a code has been (re)sent.
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((n) => Math.max(0, n - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  // The first code goes out with signUp, so the cooldown starts on arrival here.
  useEffect(() => {
    if (step === 'email_pending') setResendIn(RESEND_COOLDOWN_SECONDS);
  }, [step]);

  const handleResendCode = async () => {
    if (resending || resendIn > 0) return;
    setResending(true);
    setResendNote('');
    setError('');
    try {
      const { error: resendError } = await supabase.auth.resend({
        type: 'signup',
        email: formData.email.trim().toLowerCase(),
        options: { emailRedirectTo: buildCallbackUrl() },
      });
      if (resendError) throw resendError;
      setVerificationCode('');
      setResendNote('A New Code Is On Its Way. If You Do Not See It In Your Inbox, Check Your Spam Or Junk Folder. Use The Newest Email.');
      setResendIn(RESEND_COOLDOWN_SECONDS);
    } catch (err) {
      const msg = String(err?.message || '').toLowerCase();
      // Supabase answers a too-soon resend with a 429 "security purposes" message.
      setError(
        msg.includes('security') || msg.includes('rate') || err?.status === 429
          ? 'Please Wait A Moment Before Requesting Another Code.'
          : 'Could Not Send A New Code. Please Try Again.'
      );
      setResendIn(RESEND_COOLDOWN_SECONDS);
    } finally {
      setResending(false);
    }
  };

  // VERIFY: Submit email OTP verification code
  // ─────────────────────────────────────────────────────────────────────────
  const handleVerifyCode = async (e) => {
    e.preventDefault();
    setError('');

    if (!isEmailVerificationCode(verificationCode)) {
      setError('Enter The Six-Digit Verification Code From Your Email.');
      return;
    }

    setVerifying(true);

    try {
      // Verify the OTP code with Supabase
      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        email: formData.email.trim().toLowerCase(),
        token: verificationCode,
        type: 'signup',
      });

      if (verifyError) throw verifyError;

      console.log('Email verified:', data);

      // Everything after the code is independent, so it runs at once: the
      // player waited for each of these in turn before reaching Club Arena.
      const fetchPlayerNumber = async () => {
        if (!data?.user) return;
        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('player_number')
            .eq('id', data.user.id)
            .maybeSingle();
          if (profile?.player_number) setAssignedPlayerNumber(profile.player_number);
        } catch (err) {
          console.log('Could not fetch player number:', err);
        }
      };
      // The six-digit code never visits /auth/callback, which is the only
      // place a pending promo or referral code used to be redeemed (2026-10-17).
      const redeemCodes = data?.session?.access_token && data?.user?.id
        ? Promise.all([
            redeemPendingSignupCodes({ accessToken: data.session.access_token, userId: data.user.id }),
            redeemGrowthOffers({ accessToken: data.session.access_token }),
          ])
        : Promise.resolve();
      const rawVerifyRedirect = Array.isArray(router.query?.redirect)
        ? router.query.redirect[0]
        : router.query?.redirect || (Array.isArray(router.query?.next) ? router.query.next[0] : router.query?.next);
      if (typeof rememberPromoSignupToken === 'function') {
        const rawVerifyPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
        rememberPromoSignupToken(rawVerifyPt || data?.user?.user_metadata?.promo_signup_token);
      }
      const [, , clubNext] = await Promise.all([
        fetchPlayerNumber(),
        redeemCodes,
        resolveSignupClubPath(data?.session, rawVerifyRedirect),
      ]);
      const next = signupContinueNext(clubNext);
      setSignupClubPath(next);
      setStep('success');
      const rawOtpUnlock = Array.isArray(router.query?.unlock) ? router.query.unlock[0] : router.query?.unlock;
      if (typeof promotePendingSeoUnlock === 'function') {
        promotePendingSeoUnlock(rawOtpUnlock);
      }
      // Offer the earned welcome package before entering Club Arena, invited
      // or not. Verification and Skip For Now both continue to the club.
      window.location.replace(`/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}`);
    } catch (err) {
      console.warn('Verification error:', err);
      setError(err.message || 'Invalid Verification Code. Please Try Again.');
    } finally {
      setVerifying(false);
    }
  };

  const promoPlayThroughTerms = 'Promo Winnings Require Qualifying Fees Equal To Twice The Original Promo Grant Before Cashout Or Agent Claim-Back. The Remaining Original Promo Chips Require Four Times The Original Grant. The Same Fees Count Toward Both Milestones. Your Own Deposits And Rakeback Stay Separate From These Promo Locks. Tickets Must Use Cashable Player Or Agent Wallet Chips; Promo Chips Can Fund Tournament Entry Directly.';

  const hasQueryPromoOrRef = Boolean(
    router.query?.ref ||
    router.query?.promo ||
    router.query?.code ||
    (typeof refFromRedirect === 'function' && (refFromRedirect(router.query?.redirect) || refFromRedirect(router.query?.next)))
  );
  const isPromoExpanded = promoOpen || Boolean(formData.promoCode) || hasQueryPromoOrRef;

  const accountMissing = [];
  if (!formData.firstName.trim()) accountMissing.push('First Name');
  if (!formData.lastName.trim()) accountMissing.push('Last Name');
  if (!isValidEmail(formData.email.trim())) accountMissing.push('Valid Email');
  const passwordPolicy = validatePasswordLocal(formData.password);
  if (!passwordPolicy.ok) accountMissing.push('Password');

  const profileMissing = [];
  if (!formData.birthMonth) profileMissing.push('Birth Month');
  if (!formData.birthYear) profileMissing.push('Birth Year');
  if (!formData.city.trim()) profileMissing.push('City');
  if (formData.outsideUs ? !formData.country : !formData.state) profileMissing.push(formData.outsideUs ? 'Country' : 'State');
  if (!socialStep && (formData.pokerAlias.length < 3 || aliasAvailable === false)) profileMissing.push('Available Poker Alias');
  if (!ageConfirmed) profileMissing.push('18+ Confirmation');

  const firstFieldRef = useRef(null);
  useEffect(() => {
    if (focusStepRef.current) {
      firstFieldRef.current?.focus();
      focusStepRef.current = false;
    }
  }, [formStep]);

  const goToFormStep = (nextStep) => {
    setError('');
    setErrorDetail(null);
    focusStepRef.current = true;
    setFormStep(nextStep);
  };
  const continueToProfile = (event) => {
    event.preventDefault();
    if (loading || oauthLoading) return;
    setFieldBlur({ email: true, password: true });
    if (accountMissing.length) {
      setError(`Still Needed: ${accountMissing.join(', ')}`);
      return;
    }
    if (!formData.pokerAlias && !aliasEditedRef.current) {
      const alias = suggestSignupAlias(formData.firstName) || suggestSignupAlias('Player');
      setFormData((prev) => ({ ...prev, pokerAlias: alias }));
    }
    goToFormStep(2);
  };

  const emailFieldError = fieldBlur.email && formData.email && !isValidEmail(formData.email.trim());
  const passwordFieldError = fieldBlur.password && formData.password && !passwordPolicy.ok;
  const changeField = (name) => (event) => {
    const value = event.target.value;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };
  const fid = (name) => `signup-${name}`;
  const renderSignupFields = () => formStep === 1 ? (
    <>
      <div className="bridge-fields">
        <div className="bridge-field">
          <label htmlFor={fid('first-name')}>First Name</label>
          <input id={fid('first-name')} name="firstName" type="text" autoComplete="given-name" required ref={firstFieldRef}
            value={formData.firstName} onChange={changeField('firstName')} />
        </div>
        <div className="bridge-field">
          <label htmlFor={fid('last-name')}>Last Name</label>
          <input id={fid('last-name')} name="lastName" type="text" autoComplete="family-name" required
            value={formData.lastName} onChange={changeField('lastName')} />
        </div>
      </div>
      <div className="bridge-field">
        <label htmlFor={fid('email')}>Email Address</label>
        <input id={fid('email')} name="email" type="email" autoComplete="email" inputMode="email" autoCapitalize="none"
          autoCorrect="off" spellCheck={false} required value={formData.email} onChange={changeField('email')}
          aria-invalid={Boolean(emailFieldError)} aria-describedby={emailFieldError ? fid('email-error') : undefined}
          onBlur={() => setFieldBlur((prev) => ({ ...prev, email: true }))} />
        {emailFieldError && <p id={fid('email-error')} className="bridge-feedback" role="alert">Enter A Valid Email Address</p>}
      </div>
      <div className="bridge-field">
        <label htmlFor={fid('password')}>Password</label>
        <div className="bridge-password">
          <input id={fid('password')} name="password" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
            required minLength={PW_MIN_LENGTH} value={formData.password} onChange={changeField('password')}
            aria-invalid={Boolean(passwordFieldError)} aria-describedby={fid('password-hint')}
            onBlur={() => setFieldBlur((prev) => ({ ...prev, password: true }))} />
          <button type="button" aria-label={showPassword ? 'Hide Password' : 'Show Password'}
            onClick={() => setShowPassword((prev) => !prev)}>
            {showPassword ? <EyeOff aria-hidden="true" size={18} /> : <Eye aria-hidden="true" size={18} />}
          </button>
        </div>
        <small id={fid('password-hint')}>{passwordFieldError ? titleCasePasswordFeedback(passwordPolicy.reason) : `Use At Least ${PW_MIN_LENGTH} Characters`}</small>
      </div>
    </>
  ) : (
    <>
      <fieldset className="bridge-signup-group">
        <legend>Date Of Birth</legend>
        <div className="bridge-fields">
          <div className="bridge-field">
            <label className="bridge-signup-sr" htmlFor={fid('birth-month')}>Birth Month</label>
            <select id={fid('birth-month')} name="birthMonth" autoComplete="bday-month" required
              ref={firstFieldRef} value={formData.birthMonth} onChange={changeField('birthMonth')}>
              <option value="" disabled>Month</option>
              {months.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="bridge-field">
            <label className="bridge-signup-sr" htmlFor={fid('birth-year')}>Birth Year</label>
            <select id={fid('birth-year')} name="birthYear" autoComplete="bday-year" required
              value={formData.birthYear} onChange={changeField('birthYear')}>
              <option value="" disabled>Year</option>
              {years.map((year) => <option key={year} value={year}>{year}</option>)}
            </select>
          </div>
        </div>
      </fieldset>
      <fieldset className="bridge-signup-group">
        <legend>Where Do You Live?</legend>
        <div className="bridge-fields">
          {[{ value: false, label: 'United States' }, { value: true, label: 'Outside The US' }].map(({ value, label }) => (
            <label key={label} htmlFor={fid(value ? 'outside-us' : 'us')} className="bridge-signup-country">
              <input id={fid(value ? 'outside-us' : 'us')} type="radio" name="region" checked={formData.outsideUs === value}
                onChange={() => {
                  locationTouchedRef.current = true;
                  setFormData((prev) => ({ ...prev, outsideUs: value }));
                }} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="bridge-fields">
        <div className="bridge-field">
          <label htmlFor={fid('city')}>City</label>
          <input id={fid('city')} name="city" autoComplete="address-level2" required
            value={formData.city} onChange={changeField('city')} />
        </div>
        {formData.outsideUs ? (
          <div className="bridge-field">
            <label htmlFor={fid('country')}>Country</label>
            <select id={fid('country')} name="country" autoComplete="country-name" required value={formData.country}
              onChange={(event) => { locationTouchedRef.current = true; changeField('country')(event); }}>
              <option value="" disabled>Select</option>
              {NON_US_COUNTRIES.map((country) => <option key={country}>{country}</option>)}
            </select>
          </div>
        ) : (
          <div className="bridge-field">
            <label htmlFor={fid('state')}>State</label>
            <select id={fid('state')} name="state" autoComplete="address-level1" required value={formData.state}
              onChange={(event) => { locationTouchedRef.current = true; changeField('state')(event); }}>
              <option value="" disabled>Select</option>
              {US_STATES.map((state) => <option key={state}>{state}</option>)}
            </select>
          </div>
        )}
      </div>
      {!socialStep && <>
      <details className="bridge-signup-options" open={aliasAvailable === false || !formData.pokerAlias ? true : undefined}>
        <summary>Your Poker Alias{formData.pokerAlias ? ` · ${formData.pokerAlias}` : ''}</summary>
        <div className="bridge-field">
          <label htmlFor={fid('alias')}>Poker Alias</label>
          <input id={fid('alias')} name="username" type="text" autoComplete="username" autoCapitalize="none" minLength={3} maxLength={20}
            value={formData.pokerAlias} aria-invalid={aliasAvailable === false} aria-describedby={fid('alias-status')}
            onChange={(event) => {
              aliasEditedRef.current = true;
              const alias = event.target.value.replace(/[^a-zA-Z0-9_]/g, '');
              setFormData((prev) => ({ ...prev, pokerAlias: alias }));
            }} />
          <small id={fid('alias-status')} role="status">{aliasError || (aliasChecking ? 'Checking Availability…' : 'Use 3 To 20 Letters, Numbers, Or Underscores.')}</small>
        </div>
      </details>
      <div className="bridge-signup-options">
        <button type="button" className="bridge-link" aria-expanded={isPromoExpanded} aria-controls={fid('promo-options')}
          onClick={() => setPromoOpen((prev) => !prev)}>Have A Promo Or Referral Code?</button>
        {isPromoExpanded && <div id={fid('promo-options')} className="bridge-field">
          <label htmlFor={fid('promo')}>Promo Or Referral Code (Optional)</label>
          <input id={fid('promo')} name="promoCode" autoComplete="off" value={formData.promoCode} maxLength={20}
            onChange={(event) => {
              const code = event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '');
              setFormData((prev) => ({ ...prev, promoCode: code }));
            }} />
          <small role="status">{promoChecking ? 'Checking Code…' : promoError || (promoValid ?
            (isReferralCode ? `Referral Code Accepted${referralDetails?.username ? ` · ${referralDetails.username}` : ''}` : `Promo Code Accepted${promoDetails?.description ? ` · ${promoDetails.description}` : ''}`) : '')}</small>
          <small>{promoPlayThroughTerms}</small>
        </div>}
      </div>
      </>}
      <div className="bridge-check">
        <input id={fid('terms')} type="checkbox" required checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} />
        <label htmlFor={fid('terms')}>I Am 18 Or Older And Agree To The <a className="bridge-link" href="/terms" target="_blank" rel="noopener noreferrer">Terms Of Service</a>.</label>
      </div>
      <a className="bridge-link bridge-signup-privacy" href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
    </>
  );

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  return (
    <>
      {OpeningComponent}
      <SEOHead
        title="Create Account - Smarter.Poker"
        description="Create A Free Smarter.Poker Account: GTO Training, Private Poker Clubs In Poker Arena, Live Poker Room Waitlists, Home Games, Trivia And A Bankroll Manager. Free To Play, No Real-Money Gambling."
        canonical="/auth/signup"
        noindex
      />
      <RedditWelcomeBanner show={redditOffer} />
      <ArenaInviteBanner show={arenaInviteOffer} />

      <ExistingAccountDialog open={existingAccount} onClose={() => setExistingAccount(false)} onSignIn={signInToExistingAccount} />
      {step === 'info' ? (
        <BridgeAuthShell title={formStep === 1 ? 'Create Free Account' : 'Profile Details'} step={formStep}>
          {router.query?.unlock && <p className="bridge-feedback" data-testid="signup-unlock-context">{formatUnlockPromise(router.query.unlock)}</p>}
          {formStep === 1 && <>
            <button type="button" className="bridge-provider bridge-google" disabled={Boolean(oauthLoading) || loading}
              onClick={() => handleOAuthSignIn('google')}>
              <span className="bridge-provider-mark" aria-hidden="true" />
              {oauthLoading === 'google' ? 'Connecting To Google…' : 'Continue With Google'}
            </button>
            <button type="button" className="bridge-provider bridge-facebook" data-testid="signup-mobile-facebook-cta" disabled={Boolean(oauthLoading) || loading}
              onClick={() => handleOAuthSignIn('facebook')}>
              <span className="bridge-provider-mark" aria-hidden="true" />
              {oauthLoading === 'facebook' ? 'Connecting To Facebook…' : 'Continue With Facebook'}
            </button>
            <div className="bridge-divider">Or Use Email</div>
          </>}
          {socialStep && !socialUserId ? <div className="bridge-feedback" role="status">
            {socialLookupError ? <>Your Session Could Not Be Loaded. <button type="button" className="bridge-link" onClick={() => setSocialLookupAttempt((attempt) => attempt + 1)}>Try Again</button> <a className="bridge-link" href={authSwitchHref('/auth/login', { next: socialNext })}>Sign In</a></> : 'Loading Your Profile…'}
          </div> : <form className="bridge-signup-form" onSubmit={formStep === 1 ? continueToProfile : socialStep ? finishSocialProfile : handleSignUp}>
            {renderSignupFields()}
            {error && <div className="bridge-feedback" role="alert">{error}{errorDetail && <small>{errorDetail}</small>}</div>}
            <button type="submit" className="bridge-primary" disabled={loading || Boolean(oauthLoading) || (formStep === 2 && (!ageConfirmed || aliasAvailable === false))}>
              {formStep === 1 ? 'Continue' : loading ? 'Saving…' : socialStep ? 'Complete Signup' : 'Create Free Account'}
            </button>
            {formStep === 2 && !ageConfirmed && profileMissing.length > 0 && (
              <small role="status" className="bridge-signup-hint">Still Needed: {profileMissing.join(', ')}</small>
            )}
          </form>}
          {formStep === 1 ? (
            <p className="bridge-foot">Already Have An Account? <a className="bridge-link" href={authSwitchHref('/auth/login', router.query)}>Sign In</a></p>
          ) : !socialStep && (
            <button type="button" className="bridge-link bridge-signup-back" disabled={loading} onClick={() => goToFormStep(1)}>Back To Account Details</button>
          )}
          <style jsx global>{`
            .bridge-signup-form { display: grid; gap: 13px; margin: 0; }
            .bridge-signup-form .bridge-field, .bridge-signup-form .bridge-fields { min-width: 0; }
            .bridge-signup-form select { width: 100%; min-width: 0; font-size: 16px; }
            .bridge-signup-form fieldset { padding: 0; margin: 0; border: 0; min-width: 0; }
            .bridge-signup-group legend { color: #e3ebf4; font-size: 14px; font-weight: 650; padding: 0; margin: 0 0 6px; }
            .bridge-signup-sr { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
            .bridge-signup-country { display: flex; gap: 8px; align-items: center; justify-content: center; min-height: 44px; border: 1px solid #40546b; border-radius: 6px; color: #d8e1ec; cursor: pointer; font-size: 14px; }
            .bridge-signup-country:has(input:checked) { border-color: #50c4fc; background: #112b3d; color: #f1faff; }
            .bridge-signup-country input { accent-color: #4fc5ff; width: 15px; height: 15px; margin: 0; }
            .bridge-signup-options { color: #b4c6d8; font-size: 13px; }
            .bridge-signup-options summary { cursor: pointer; overflow-wrap: anywhere; color: #98d6f8; padding: 5px 0; }
            .bridge-signup-options button { padding: 5px 0; }
            .bridge-signup-options .bridge-field { margin-top: 6px; }
            .bridge-signup-hint, .bridge-signup-form small { color: #aabed0; font-size: 12px; }
            .bridge-signup-form .bridge-feedback small { display: block; overflow-wrap: anywhere; }
            .bridge-signup-privacy { justify-self: start; }
            .bridge-signup-back { align-self: center; }
          `}</style>
        </BridgeAuthShell>
      ) : (
        <>
          <style>{`
            .signup-verification-page * { box-sizing: border-box; min-width: 0; }
            .signup-verification-page input:focus-visible { outline: 2px solid #8bd7ff; outline-offset: 3px; }
            .signup-verification-page button:focus-visible { outline: 2px solid #c3edff; outline-offset: 3px; }
          `}</style>
          <div className="signup-verification-page" style={styles.container}>
            {/* ═══════════════════════════════════════════════════════════════
                        EMAIL PENDING — ENTER VERIFICATION CODE
                        ═══════════════════════════════════════════════════════════════ */}
            {step === 'email_pending' && (
              <div style={styles.successContainer}>
                <div style={styles.verificationIcon} aria-hidden="true"><Mail size={36} strokeWidth={1.5} /></div>

                <h2 style={styles.successTitle}>Verify Your Email</h2>

                <p style={styles.emailPendingText}>Enter The Six-Digit Verification Code Sent To:</p>
                <p style={styles.emailHighlight}>{formData.email}</p>
                <p style={styles.emailHint}>If You Do Not See The Code In Your Inbox, Check Your Spam Or Junk Folder.</p>

                {/* THE OTP STEP HAD NO ERROR SURFACE AT ALL (fixed 2026-08-25).
                    handleVerifyCode runs only here and sets errors for an
                    incomplete code and for a rejected one, but the page's only
                    `{error && ...}` render lives inside the `info` branch —
                    so a wrong verification code produced NOTHING: the button
                    stopped spinning and that was the entire feedback. */}
                {error && (
                  <div style={styles.errorBox} role="alert">
                    {error}
                    {errorDetail && (
                      <div style={{ marginTop: 6, fontSize: '12px', opacity: 0.85 }}>
                        {errorDetail}
                      </div>
                    )}
                  </div>
                )}

                <p style={styles.emailHint}>Already Have An Account?{' '}<button type="button" onClick={signInToExistingAccount} style={styles.resendLink}>Sign In</button></p>
                <p id="signup-code-help" style={styles.emailHint}>Use Every Digit In Your Latest Email. You Can Paste The Full Code.</p>
                <form onSubmit={handleVerifyCode} style={styles.otpForm}>
                  <div style={styles.inputGroup}>
                    <label htmlFor="signup-email-code" style={styles.label}>Email Verification Code</label>
                    <input
                      id="signup-email-code"
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]{6}"
                      aria-describedby="signup-code-help"
                      value={verificationCode}
                      onChange={(e) =>
                        setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))
                      }
                      placeholder="Enter Code"
                      style={{
                        ...styles.inputSingle,
                        textAlign: 'center',
                        width: '100%',
                        minWidth: 0,
                        boxSizing: 'border-box',
                        fontSize: 'clamp(20px, 5vw, 28px)',
                        fontFamily: 'Inter, sans-serif',
                        fontVariantNumeric: 'tabular-nums',
                        letterSpacing: verificationCode ? '0.18em' : '0.02em',
                        background: 'linear-gradient(180deg, #02060b, #111f2c)',
                        border: '1px solid #4b6c88',
                        borderRadius: 12,
                        boxShadow: 'inset 0 3px 8px #000, 0 1px 0 #657c90',
                      }}
                      maxLength={6}
                      autoComplete="one-time-code"
                      autoFocus
                    />
                  </div>

                  <button
                    type="submit"
                    style={{
                      ...styles.submitButton,
                      opacity: verifying || !isEmailVerificationCode(verificationCode) ? 0.7 : 1,
                    }}
                    disabled={verifying || !isEmailVerificationCode(verificationCode)}
                  >
                    {verifying ? 'Verifying...' : 'Verify Email'}
                  </button>
                </form>

                <div style={styles.profileSummary}>
                  <div style={styles.profileRow}>
                    <span style={styles.profileLabel}>Alias Reserved</span>
                    <span style={styles.profileValue}>{formData.pokerAlias}</span>
                  </div>
                  <div style={styles.profileRow}>
                    <span style={styles.profileLabel}>Location</span>
                    <span style={styles.profileValue}>
                      {formData.city}, {formData.outsideUs ? formData.country : formData.state}
                    </span>
                  </div>
                </div>

                {resendNote && (
                  <p style={styles.emailHint} role="status">
                    {resendNote}
                  </p>
                )}
                <p style={styles.emailHint}>
                  Didn't Receive It? Check Your Spam Folder, Or{' '}
                  <button
                    type="button"
                    onClick={handleResendCode}
                    disabled={resending || resendIn > 0}
                    style={{
                      ...styles.resendLink,
                      opacity: resending || resendIn > 0 ? 0.6 : 1,
                    }}
                  >
                    {resending
                      ? 'Sending...'
                      : resendIn > 0
                        ? `Resend Code In ${resendIn}s`
                        : 'Resend Code'}
                  </button>
                  {' '}Or{' '}
                  <button type="button" onClick={() => { goToFormStep(1); setStep('info'); }} style={styles.resendLink}>
                    Change Email
                  </button>
                </p>
              </div>
            )}

            {/* ═══════════════════════════════════════════════════════════════
                        SUCCESS — ACCOUNT CREATED
                        ═══════════════════════════════════════════════════════════════ */}
            {step === 'success' && (
              <SignupWelcome
                playerNumber={assignedPlayerNumber}
                alias={formData.pokerAlias}
                city={formData.city}
                state={formData.outsideUs ? formData.country : formData.state}
                onContinue={() => window.location.assign(signupClubPath || signupContinueNext(null))}
                onVerifyPhone={async () => {
                  const rawBtnRedirect = Array.isArray(router.query?.redirect)
                    ? router.query.redirect[0]
                    : router.query?.redirect || (Array.isArray(router.query?.next) ? router.query.next[0] : router.query?.next);
                  const rawBtnPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
                  const btnPt =
                    (typeof cleanPromoTokenShape === 'function' ? cleanPromoTokenShape(rawBtnPt) : null) ||
                    (typeof readPendingPromoSignupToken === 'function' ? readPendingPromoSignupToken() : null);
                  const clubNext = signupClubPath || await resolveSignupClubPath(
                    { access_token: getAccessToken() },
                    rawBtnRedirect
                  );
                  const next = signupContinueNext(clubNext);
                  router.push(`/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}${btnPt ? `&pt=${encodeURIComponent(btnPt)}` : ''}`);
                }}
              />
            )}


          </div>

        </>
      )}
    </>
  );
}

const styles = {
  container: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    background: 'radial-gradient(ellipse at 50% 0%, #17324b 0%, #03080e 55%, #010306 100%)',
    width: '100%',
    boxSizing: 'border-box',
    minWidth: 0,
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    position: 'relative',
    padding: 'max(32px, env(safe-area-inset-top)) 16px max(96px, env(safe-area-inset-bottom))',
  },
  errorBox: {
    padding: '12px 16px',
    background: 'rgba(240, 40, 73, 0.15)',
    border: '1px solid rgba(240, 40, 73, 0.3)',
    borderRadius: '8px',
    color: '#F02849',
    fontSize: '13px',
    marginBottom: '20px',
    textAlign: 'center',
  },
  otpForm: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    width: '100%',
    marginTop: '12px',
    marginBottom: '20px',
  },
  inputGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  label: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '13px',
    fontWeight: 500,
    color: '#B0B3B8',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  inputSingle: {
    padding: '12px 14px',
    background: '#3A3B3C',
    border: '1px solid #3E4042',
    borderRadius: '6px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '15px',
    color: '#E4E6EB',
    outline: 'none',
    transition: 'border-color 0.2s ease',
  },
  submitButton: {
    padding: '14px',
    background: 'linear-gradient(180deg, #38a4ff, #1465ce)',
    border: '1px solid #70c8ff',
    boxShadow: 'inset 0 1px 0 #c1e9ff, inset 0 -3px 0 #084288, 0 8px 20px #000',
    borderRadius: '12px',
    color: '#FFFFFF',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '15px',
    fontWeight: 600,
    cursor: 'pointer',
    transition: 'background 0.2s ease',
    marginTop: '8px',
  },
  successContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '16px',
    width: '100%',
    maxWidth: 460,
    minWidth: 0,
    boxSizing: 'border-box',
    padding: '28px clamp(18px, 5vw, 30px)',
    borderRadius: 22,
    border: '1px solid #586f83',
    background: 'linear-gradient(145deg, #283b4c 0%, #0c1620 19%, #04090f 72%, #152536 100%)',
    boxShadow: 'inset 0 1px 0 #93aabb, inset 0 -2px 0 #020508, 0 24px 64px #000',
  },
  verificationIcon: {
    width: 76, height: 76, display: 'grid', placeItems: 'center',
    borderRadius: 20, color: '#bceaff', border: '1px solid #6c95b3',
    background: 'linear-gradient(145deg, #49677d, #112433 55%, #06101a)',
    boxShadow: 'inset 0 1px 0 #c8e6f7, inset 0 -2px 0 #02070c, 0 12px 24px #000',
  },
  successTitle: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '24px',
    fontWeight: 700,
    color: '#E4E6EB',
    textAlign: 'center',
    marginBottom: '8px',
  },
  profileSummary: {
    width: '100%',
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: '16px',
    background: 'linear-gradient(180deg, #182937, #0a121c)',
    borderRadius: '12px',
    border: '1px solid #3f586d',
    boxShadow: 'inset 0 1px 0 #4b6376',
  },
  profileRow: {
    gap: 12,
    flexWrap: 'wrap',
    overflowWrap: 'anywhere',
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  profileLabel: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '12px',
    color: '#B0B3B8',
  },
  profileValue: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '13px',
    fontWeight: 600,
    color: '#E4E6EB',
  },
  // ─────────────────────────────────────────────────────────────────────────
  // RESTRICTED STATE NOTICE STYLES
  // ─────────────────────────────────────────────────────────────────────────
  emailPendingText: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '14px',
    color: '#B0B3B8',
    textAlign: 'center',
    marginBottom: '8px',
  },
  emailHighlight: {
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    fontSize: '16px',
    fontWeight: 600,
    textAlign: 'center',
    marginBottom: '4px',
    maxWidth: '100%',
    overflowWrap: 'anywhere',
    color: '#8bd7ff',
  },
  emailHint: {
    marginTop: '16px',
    fontSize: '12px',
    color: '#B0B3B8',
    textAlign: 'center',
  },
  resendLink: {
    background: 'none',
    border: 'none',
    color: '#1877F2',
    fontSize: '12px',
    cursor: 'pointer',
    textDecoration: 'underline',
    padding: 0,
  },
  // ─────────────────────────────────────────────────────────────────────────
  // SOCIAL SIGN-IN STYLES
  // ─────────────────────────────────────────────────────────────────────────
};
