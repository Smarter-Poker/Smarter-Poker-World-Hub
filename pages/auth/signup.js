import { OPENING_Z_INDEX, useSignInOpening } from '../../src/world/components/CinematicIntro';
import { browserFirstSignInOpeningDue, browserRecordFirstSignInOpening } from '../../src/lib/firstSignInOpening.mjs';
import { isInvitedDestination, newPlayerFirstScreen, referralMetadata } from '../../src/lib/firstStops.mjs';
import { recordWelcomeStep } from '../../src/lib/welcomeProgress.mjs';
/* ═══════════════════════════════════════════════════════════════════════════
   SMARTER.POKER — SIGN UP REGISTRATION NODE
   Email/Password Registration with Supabase OTP Email Verification
   Cyan/Electric Blue Aesthetic | Deep Navy Background
   Last Deploy: 2026-01-12 01:18:00 - OTP Code Input Active
   ═══════════════════════════════════════════════════════════════════════════ */

import { useState, useEffect, useRef } from 'react';
import Head from 'next/head';
import useSignupReferral from '../../src/components/auth/useSignupReferral';
import { HOME_GAME_CREATE, HOME_GAME_HOST, HOME_GAME_PRICE, homeGameDestination } from '../../src/lib/home-games/signupIntent.mjs';
import { linkedSignupReferral } from '../../src/lib/signupReferralEntry.mjs';
import ExistingAccountDialog from '../../src/components/auth/ExistingAccountDialog';
import BridgeAuthShell from '../../src/components/landing/BridgeAuthShell';
import { isExistingSignup, isAbortedAuthRequest, signUpWithRecovery } from '../../src/lib/signupOutcome.mjs';
import { passFrontDoor, FrontDoorRefusal } from '../../src/lib/security/frontDoorClient';
import { isFrontDoorHookRefusal } from '../../src/lib/security/frontDoor.mjs';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import { supabase } from '../../src/lib/supabase';
import { promotePendingSeoUnlock } from '../../src/components/seo/SmarterUnlockedWelcomeBanner';
import { isEmailVerificationCode, defaultSignupNext, firstTouchIsPaidTraining, signupCameFromReferral, suggestSignupAlias } from '../../src/lib/signupExperience.mjs';
import {
  PENDING_PROMO_KEY,
  RESEND_COOLDOWN_SECONDS,
  isReferralInput,
  redeemPendingSignupCodes,
} from '../../src/lib/pendingSignupCodes.mjs';
import {
  buildGrowthTableReturnHref,
  capturePendingGrowthFromQuery,
  clearPendingGrowthContext,
  normalizePendingGrowthPlayer,
  normalizePendingGrowthRef,
  normalizePendingGrowthTable,
  readPendingGrowthContext,
} from '../../src/lib/auth/pendingSignupCodes.mjs';
import { readStoredDealerCode } from '../../src/components/growth/GrowthConversionBridge';
import { firstTouchMetadata, beginOAuthAttribution, withAttributionNonce } from '../../src/lib/acquisition/firstTouch.mjs';
import {
  writeRecentSignupHint,
  readRecentSignupHint,
  clearRecentSignupHint,
} from '../../src/lib/acquisition/recentSignupHint.mjs';
import { getSeoFunnelSessionId, trackSeoFunnelEvent } from '../../src/lib/seo/seoFunnelTelemetry';
import { validateSignupEmail, needsEmailRepair } from '../../src/lib/acquisition/emailValidation.mjs';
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
import { trackMetaOnce, trackMetaActivation } from '../../src/lib/meta/pixel';
import { hasPrefillParams, readPrefillPhone, rememberPrefillEmail, rememberPrefillPhone, searchWithoutPrefill, takePrefillCookie, writePrefillCookie } from '../../src/lib/signupPrefill.mjs';
import { resolveClubInvitePromo } from '../../src/lib/clubInvitePromo.mjs';
import { PROMO_CHIP_RULES } from '../../src/lib/promo/promoChipRules.mjs';
import { inferKingsClubAdOfferFromCampaign, normalizeKingsClubAdOffer } from '../../src/lib/acquisition/kingsClubAdOffers.mjs';
import { SIGNUP_AVATAR_OPTIONS } from '../../src/lib/signupAvatars.mjs';
import { buildPokerAliasSuggestions } from '../../src/lib/pokerAliasSuggestions.mjs';
import { buildEscapeSignupUrl, buildAndroidChromeIntentUrl } from '../../src/lib/signupEscapeUrl.mjs';
import {
  FACEBOOK_OAUTH_SCOPES,
  detectInAppBrowser,
  googleBlockedInAppMessage,
  resolveCampaignSignupCopy,
  shouldPromoteFacebookAuth,
} from '../../src/lib/auth/inAppBrowser.mjs';
import {
  authSwitchHref,
  autoJoinInvitedClub,
  claimInvite,
  clearPendingInvite,
  fetchPendingJoinPath,
  isSafeRelativePath,
  normalizeInviteCode,
  readPendingInvite,
  rememberInvite,
  safeClubArenaPath,
  resolveSignupClubPath,
} from '../../src/lib/clubInvite';
import {
  formatSignedInAccountIdentity,
  isAuthenticatedNonAnonymousSession,
  resolveActiveSessionContinueDestination,
} from '../../src/lib/auth/activeSignupSessionGuard.mjs';
import { claimPendingCommanderInvite, safePostAuthInvitePath } from '../../src/lib/commanderMemberInvite';
import { safeRedirectPath } from '../../src/lib/security/safeRedirect.mjs';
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
  AUTH_RETURN_SEARCH_KEY,
  OAUTH_PROVIDERS,
  authErrorMessage,
  reportAuthError,
  takeAuthErrorDetail,
} from '../../src/lib/authErrors';
import { US_COUNTRY, NON_US_COUNTRIES } from '../../src/lib/countries';

import { SIGNUP_ALIAS_PATTERN, SIGNUP_ALIAS_HINT } from '../../src/lib/signupAlias.mjs';
import { signupBirthMonthError, socialProfileValues, US_STATES, renewFinishedSignup } from '../../src/lib/signupProfileDetails.mjs';
import { reportSignInDevice } from '../../src/lib/security/reportSignInDevice';
import { PROMO_CODE_CHECK, SIGNUP_ALIAS_CHECK, pacedTimeout } from '../../src/lib/requestPace/pacedRouteBudget.mjs';
import { createPromoCheckLockout } from '../../src/lib/promo/promoCheckLockout.mjs';

// Where a player with no club invite continues after the welcome package offer.
const CLUB_LOBBY_PATH = '/hub/club-arena/';
const CLUB_WELCOME_PROFILE_EDIT_PATH = '/hub/profile-edit?welcome=club';

function resolveCommanderClaimProfileDest(claimResult) {
  if (!claimResult?.ok) return null;
  if (typeof safePostAuthInvitePath === 'function') {
    const safe = safePostAuthInvitePath(claimResult.profile_edit_url);
    if (safe) return safe;
  }
  return CLUB_WELCOME_PROFILE_EDIT_PATH;
}

function applyCommanderClaimSocialDest(fallbackDest, claimResult) {
  const profileDest = resolveCommanderClaimProfileDest(claimResult);
  if (!profileDest) return fallbackDest;
  if (typeof fallbackDest === 'string' && fallbackDest.startsWith('/hub/verify-phone')) {
    try {
      const parsed = new URL(fallbackDest, 'https://smarter.poker');
      parsed.searchParams.set('next', profileDest);
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch {
      return `/hub/verify-phone?welcome=1&next=${encodeURIComponent(profileDest)}`;
    }
  }
  return profileDest;
}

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

async function checkPokerAlias(alias, account, signal) {
  const headers = { 'Content-Type': 'application/json' };
  if (account) {
    const token = await getFreshAccessToken();
    if (!token) throw new Error('Session Unavailable');
    headers.Authorization = `Bearer ${token}`;
  }
  const response = await fetch('/api/profile/signup-alias', { method: 'POST', headers,
    body: JSON.stringify({ pokerAlias: alias }), signal: signal || AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error('Alias Lookup Unavailable');
  const payload = await response.json();
  if (typeof payload?.available !== 'boolean') throw new Error('Alias Lookup Unavailable');
  const suggestions = Array.isArray(payload.suggestions)
    ? payload.suggestions.filter((s) => typeof s === 'string' && SIGNUP_ALIAS_PATTERN.test(s))
    : [];
  return { available: payload.available, suggestions };
}

function extractServerGeo(req) {
  try {
    const headers = req?.headers || {};
    const countryIso = String(headers['x-vercel-ip-country'] || '').trim().toUpperCase();
    const rawRegion = String(headers['x-vercel-ip-country-region'] || '').trim().toUpperCase();
    const rawCity = String(headers['x-vercel-ip-city'] || '').trim();
    let city = '';
    if (rawCity) {
      try {
        city = decodeURIComponent(rawCity).replace(/[^\p{L}\p{M}' .-]/gu, '').trim().slice(0, 60);
      } catch {
        city = rawCity.replace(/[^\p{L}\p{M}' .-]/gu, '').trim().slice(0, 60);
      }
    }
    if (countryIso === 'US' && US_STATES.includes(rawRegion)) {
      return { outsideUs: false, state: rawRegion, country: '', city };
    }
    if (countryIso && countryIso !== 'US') {
      const mapped = resolveNonUsCountryQuery(countryIso);
      if (mapped && mapped !== 'US') return { outsideUs: true, state: '', country: mapped, city };
    }
  } catch {
    /* Geo headers are optional */
  }
  return null;
}

export async function getServerSideProps({ req, res, query }) {
  // Route A: a lead's details never render in a page address (Meta pixel, PostHog
  // and the PageView beacon read it). Move them to the cookie, then reload clean.
  if (hasPrefillParams(query || {})) {
    let decrypted = null;
    const rawP = Array.isArray(query?.p) ? query.p[0] : query?.p;
    if (typeof rawP === 'string' && rawP.trim()) {
      try {
        const tokenMod = await import('../../src/lib/signupPrefillToken');
        decrypted = tokenMod.openPrefillToken(rawP);
      } catch {
        decrypted = null;
      }
    }
    writePrefillCookie(res, query, undefined, decrypted);
    res.setHeader('Cache-Control', 'private, no-store');
    return { redirect: { destination: `/auth/signup${searchWithoutPrefill(query)}`, permanent: false } };
  }
  const initialPrefill = takePrefillCookie(req, res);
  const initialGeo = extractServerGeo(req);
  try {
    const { ensureDeviceIdCookie } = await import('../../src/lib/acquisition/deviceIdCookie.mjs');
    ensureDeviceIdCookie(req, res);
  } catch { /* non-blocking device cookie */ }
  try {
    const binding = await import('../../src/lib/signupReferralBinding');
    let resolvedOffer = null;
    try {
      const [offerMod, adminMod] = await Promise.all([
        import('../../src/lib/acquisition/kingsClubAdOffers.mjs').catch(() => null),
        import('../../lib/supabaseAdmin').catch(() => null),
      ]);
      const adminDbForOffer = typeof adminMod?.getSupabaseAdmin === 'function' ? adminMod.getSupabaseAdmin() : null;
      if (typeof offerMod?.resolveKingsClubAdOfferWithMap === 'function') {
        resolvedOffer = await Promise.race([
          offerMod.resolveKingsClubAdOfferWithMap(adminDbForOffer, {
            offer: query?.offer || initialPrefill?.offer,
            adId: initialPrefill?.adId || query?.ad_id,
            utmCampaign: query?.utm_campaign,
            utmContent: query?.utm_content,
            utmSource: query?.utm_source,
            fbclid: query?.fbclid,
          }),
          new Promise((resolve) => setTimeout(() => resolve({
            offerType: inferKingsClubAdOfferFromCampaign({
              offer: query?.offer || initialPrefill?.offer,
              utmCampaign: query?.utm_campaign,
              utmContent: query?.utm_content,
              utmSource: query?.utm_source,
              fbclid: query?.fbclid,
            }),
            adId: offerMod.extractMetaAdIdFromParams({
              adId: initialPrefill?.adId || query?.ad_id,
              utmContent: query?.utm_content,
            }),
          }), 1200)),
        ]);
      }
    } catch {
      resolvedOffer = null;
    }
    const requestedOffer = resolvedOffer?.offerType || inferKingsClubAdOfferFromCampaign({
      offer: query?.offer || initialPrefill?.offer,
      utmCampaign: query?.utm_campaign,
      utmContent: query?.utm_content,
      utmSource: query?.utm_source,
      fbclid: query?.fbclid,
    });
    const requestedAdId = initialPrefill?.adId || resolvedOffer?.adId || null;
    let referral = await binding.readOrPromoteSignupReferral(req, res);
    // The server binds every form a shared link takes, so a referral no longer
    // depends on the browser's follow-up request finishing (2026-12-22).
    const linked = referral ? null : linkedSignupReferral(query);
    if (linked && !linked.maybePromo) {
      referral = await binding.bindSignupReferral(req, res, linked.code, linked.kind);
    }
    if (referral?.kind === 'club' && (requestedOffer || requestedAdId || initialPrefill?.formId) && typeof binding.upgradeSignupReferralOffer === 'function') {
      referral = binding.upgradeSignupReferralOffer(req, res, {
        adOffer: requestedOffer,
        adId: initialPrefill?.adId || resolvedOffer?.adId || null,
        formId: initialPrefill?.formId || null,
      }) || referral;
    }
    if (referral?.kind === 'club') {
      const enriched = typeof binding.enrichClubReferralHost === 'function'
        ? await binding.enrichClubReferralHost(referral)
        : referral;
      let initialNextTournament = null;
      let initialClubPulse = null;
      try {
        const [{ getSupabaseAdmin }, { loadNextClubTournament }, { fetchClubInvitePulse }] = await Promise.all([
          import('../../lib/supabaseAdmin'),
          import('../../src/lib/acquisition/hostInviteTicketAlert.mjs'),
          import('../../src/lib/clubInvitePulse.mjs'),
        ]);
        const adminDb = typeof getSupabaseAdmin === 'function' ? getSupabaseAdmin() : null;
        if (adminDb) {
          const targetClubId = (enriched || referral)?.clubId || undefined;
          const [tourneyRes, pulseRes] = await Promise.race([
            Promise.all([
              typeof loadNextClubTournament === 'function' ? loadNextClubTournament(adminDb, targetClubId).catch(() => null) : Promise.resolve(null),
              typeof fetchClubInvitePulse === 'function'
                ? fetchClubInvitePulse(adminDb, { clubUuid: targetClubId || '', clubNumber: (enriched || referral)?.clubNumber || '' }).catch(() => null)
                : Promise.resolve(null),
            ]),
            new Promise((resolve) => setTimeout(() => resolve([null, null]), 1800)),
          ]);
          initialNextTournament = tourneyRes;
          initialClubPulse = pulseRes;
        }
      } catch {
        /* non-blocking tournament countdown & club pulse */
      }
      return { props: { initialClubReferral: enriched || referral, initialPrefill, initialGeo, initialNextTournament, initialClubPulse } };
    }
  } catch {
    /* Non-blocking: client useSignupReferral will still resolve normally. */
  }
  return { props: { initialClubReferral: null, initialPrefill, initialGeo } };
}

export default function SignUpPage({ initialClubReferral = null, initialPrefill = null, initialGeo = null, initialNextTournament = null, initialClubPulse = null } = {}) {
  const router = useRouter();
  const referralEntry = useSignupReferral(router, initialClubReferral);
  const { beginOpening, cancelOpening, OpeningComponent } = useSignInOpening();
  // THE SPADE BOOM IS FIRST (Dan, 2026-12-25; CLAUDE.md 10.73). The opening
  // plays before the first screen a brand-new player is shown, whichever
  // screen that is (the club welcome card, the welcome gift). An email signup
  // ignores the sign-in flag: no button opening can have covered it, so a
  // stale flag in this tab never hides it. Never throws, never blocks signup.
  // From the moment the account is signed in until its first screen, this page
  // shows nothing of its own: no form, no success card behind or after the opening.
  const [handingOff, setHandingOff] = useState(false);
  const playFirstSignInOpening = async (userId, { honorSignInFlag = false } = {}) => {
    try {
      if (!userId) return;
      setHandingOff(true);
      if (browserFirstSignInOpeningDue(userId, { honorSignInFlag })) await beginOpening();
      browserRecordFirstSignInOpening(userId);
      // Counted where it plays: a player who left at the club card was never seen.
      if (typeof recordWelcomeStep === 'function') recordWelcomeStep('opening', { token: getAccessToken() });
    } catch { /* presentation never blocks signup */ }
  };

  // Step: 'info' → 'email_pending' → 'success' → redirect
  const [step, setStep] = useState('info');
  const [emailStep, setFormStep] = useState(1);
  const socialStep = router.query?.profile === 'social';
  const formStep = socialStep ? 2 : emailStep;
  const [socialUserId, setSocialUserId] = useState(null);
  const [keepsAvatar, setKeepsAvatar] = useState(false);
  const [socialCompletion, setSocialCompletion] = useState(null);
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
    avatarUrl: Array.isArray(SIGNUP_AVATAR_OPTIONS) && SIGNUP_AVATAR_OPTIONS[0]?.url
      ? SIGNUP_AVATAR_OPTIONS[0].url
      : '',
    promoCode: '',
  });
  const [locationExpanded, setLocationExpanded] = useState(
    () => !(
      initialGeo && (
        (!initialGeo.outsideUs && initialGeo.city && initialGeo.state)
        || (initialGeo.outsideUs && initialGeo.city && initialGeo.country)
      )
    )
  );
  const lastAutoSubmittedCodeRef = useRef('');

  // Track whether the player manually interacted with location fields so smart
  // geo-defaulting never overrides an explicit choice.
  const locationTouchedRef = useRef(false);
  const aliasEditedRef = useRef(false);
  const [fieldBlur, setFieldBlur] = useState({ email: false, password: false });

  // UI state
  const [loading, setLoading] = useState(false);
  const [continuing, setContinuing] = useState(false);
  const [step1Attempted, setStep1Attempted] = useState(false);
  const [error, setError] = useState('');
  const [infoNotice, setInfoNotice] = useState('');
  const [prefillApplied, setPrefillApplied] = useState(false);
  const [prefillPhoneSaved, setPrefillPhoneSaved] = useState(false);
  const [clubCompletion, setClubCompletion] = useState(null);
  const [copiedAlias, setCopiedAlias] = useState(false);
  const [failedHostAvatar, setFailedHostAvatar] = useState(false);
  const [failedClubLogo, setFailedClubLogo] = useState(false);
  // The provider's own words, handed over by /auth/callback in sessionStorage.
  // Never read from the URL - a red first-party banner that renders whatever a
  // link says is a phishing surface. See src/lib/authErrors.js.
  const [errorDetail, setErrorDetail] = useState(null);
  const [matchedRouteBOffer, setMatchedRouteBOffer] = useState(null);
  const [pendingGrowth, setPendingGrowth] = useState(() => ({
    tableCode: typeof normalizePendingGrowthTable === 'function'
      ? normalizePendingGrowthTable(router.query?.table ?? router.query?.tableCode)
      : '',
    playerName: typeof normalizePendingGrowthPlayer === 'function'
      ? normalizePendingGrowthPlayer(router.query?.player ?? router.query?.playerName)
      : '',
    sourceRefCode: typeof normalizePendingGrowthRef === 'function'
      ? normalizePendingGrowthRef(router.query?.ref ?? router.query?.sourceRefCode)
      : '',
  }));
  useEffect(() => {
    if (typeof capturePendingGrowthFromQuery !== 'function') return;
    const captured = capturePendingGrowthFromQuery(router.query);
    if (!captured) return;
    setPendingGrowth((prev) => {
      const nextTable = captured.tableCode || prev.tableCode;
      const nextPlayer = captured.playerName || (nextTable === prev.tableCode ? prev.playerName : '');
      const nextRef = captured.sourceRefCode || prev.sourceRefCode;
      if (
        prev.tableCode === nextTable &&
        prev.playerName === nextPlayer &&
        prev.sourceRefCode === nextRef
      ) {
        return prev;
      }
      return { tableCode: nextTable, playerName: nextPlayer, sourceRefCode: nextRef };
    });
  }, [router.isReady, router.query]);
  const pendingGrowthTable = pendingGrowth.tableCode;
  const pendingGrowthPlayer = pendingGrowth.playerName;
  const pendingGrowthRef = pendingGrowth.sourceRefCode;
  const pendingGrowthReturnHref = pendingGrowthTable
    ? (typeof buildGrowthTableReturnHref === 'function'
        ? buildGrowthTableReturnHref(pendingGrowthTable, pendingGrowthPlayer)
        : `/table-scan/${encodeURIComponent(pendingGrowthTable)}`)
    : '';
  const forwardPendingGrowthConversion = (accessToken) => {
    if (!accessToken || typeof fetch !== 'function') return Promise.resolve(null);
    const stored = typeof readPendingGrowthContext === 'function' ? readPendingGrowthContext() : {};
    const dealerCode = typeof readStoredDealerCode === 'function' ? readStoredDealerCode() : '';
    const tableCode = pendingGrowthTable || stored?.tableCode || '';
    const sourceRefCode = pendingGrowthRef || stored?.sourceRefCode || '';
    const playerName = pendingGrowthPlayer || stored?.playerName || '';
    if (!dealerCode && !tableCode && !sourceRefCode && !playerName) return Promise.resolve(null);
    return fetch('/api/growth/dealer-ambassador', {
      method: 'POST',
      keepalive: true,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: 'link_conversion',
        ...(dealerCode
          ? {
              dealer: dealerCode,
              dealerCode,
              dealer_code: dealerCode,
              ...(dealerCode.startsWith('CREATOR-')
                ? {
                    creator: dealerCode,
                    creatorCode: dealerCode,
                    creator_code: dealerCode,
                  }
                : {}),
            }
          : {}),
        ...(tableCode ? { tableCode } : {}),
        ...(sourceRefCode ? { sourceRefCode } : {}),
        ...(playerName ? { playerName } : {}),
      }),
    })
      .then((res) => {
        if (res && res.ok && typeof clearPendingGrowthContext === 'function') {
          clearPendingGrowthContext();
        }
        return res;
      })
      .catch(() => null);
  };
  // A referral retained from another visit still gets credited by referralEntry.
  // Only a fresh referral link takes over the Home Games signup and return.
  const signupReturn = router.query?.redirect || router.query?.next;
  const requestedGame = typeof signupReturn === 'string' && signupReturn.includes('home-games')
    ? homeGameDestination(signupReturn)
    : null;
  const homeGameIntent = requestedGame && !linkedSignupReferral(router.query) ? requestedGame : null;
  const wantsToHost = homeGameIntent === HOME_GAME_HOST || !!homeGameIntent?.startsWith(HOME_GAME_CREATE);
  const rawClubReferral = referralEntry?.referral?.kind === 'club' ? referralEntry.referral : null;
  const resolvedOfferFromQuery = normalizeKingsClubAdOffer(
    Array.isArray(router.query?.offer) ? router.query.offer[0] : router.query?.offer,
  );
  const clubReferral = rawClubReferral && !homeGameIntent
    ? {
        ...rawClubReferral,
        adOffer: normalizeKingsClubAdOffer(rawClubReferral.adOffer) || matchedRouteBOffer || resolvedOfferFromQuery || null,
      }
    : null;
  const rawUtmContent = Array.isArray(router.query?.utm_content) ? router.query.utm_content[0] : router.query?.utm_content;
  const rawUtmCampaign = Array.isArray(router.query?.utm_campaign) ? router.query.utm_campaign[0] : router.query?.utm_campaign;
  const clubPromo = clubReferral && typeof resolveClubInvitePromo === 'function'
    ? resolveClubInvitePromo(clubReferral, {
        utmContent: typeof rawUtmContent === 'string' ? rawUtmContent : '',
        utmCampaign: typeof rawUtmCampaign === 'string' ? rawUtmCampaign : '',
      })
    : null;
  const clubDisplayName = clubPromo?.clubDisplayName || clubReferral?.clubName || 'Kings Club';
  const clubInitials = (clubDisplayName || 'KC')
    .split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'KC';
  const hostDisplayName = clubPromo?.hostDisplayName || '';
  const hostInitials = clubPromo?.hostInitials || 'H';
  const hostShortName = clubPromo?.hostShortName || 'Your Host';
  const isKingsClubInvite = Boolean(
    clubReferral && (
      clubReferral.clubId === 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4'
      || String(clubReferral.code || '').toUpperCase() === 'ZG9YGMZ'
      || /kings\s*club/i.test(String(clubDisplayName || ''))
    )
  );
  const hostDmRecipientId = String(
    clubReferral?.inviterId
    || clubReferral?.hostUserId
    || (isKingsClubInvite ? '47965354-0e56-43ef-931c-ddaab82af765' : '')
  ).trim();
  const copyTimerRef = useRef(null);
  useEffect(() => () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }, []);
  const sendInviteFunnelBeacon = (stepName, providerName) => {
    if (!clubReferral?.code || typeof fetch !== 'function') return;
    try {
      const touch = typeof firstTouchMetadata === 'function' ? firstTouchMetadata() : {};
      fetch('/api/analytics/invite-funnel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteCode: clubReferral.code,
          step: stepName,
          provider: providerName || undefined,
          utmSource: touch?.acquisition_utm_source || undefined,
          utmMedium: touch?.acquisition_utm_medium || undefined,
          utmCampaign: touch?.acquisition_utm_campaign || undefined,
          utmContent: touch?.acquisition_utm_content || undefined,
        }),
        keepalive: true,
      }).catch(() => {});
    } catch { /* non-blocking funnel telemetry */ }
  };
  const inviteFunnelFiredRef = useRef(new Set());

  // Step-by-step invite funnel tracking + Meta Pixel ViewContent retargeting
  // audience ("opened invite signup, did not finish"). Deduped per session.
  useEffect(() => {
    if (!clubReferral?.code) return;
    const fired = inviteFunnelFiredRef.current;
    const baseProps = {
      invite_code: clubReferral.code,
      club_name: clubDisplayName,
      host_player_number: clubReferral.playerNumber || null,
    };
    if (clubCompletion && !fired.has('completed')) {
      fired.add('completed');
      try {
        writeRecentSignupHint(window.localStorage, { provider: 'account', alias: clubCompletion.alias || '' });
      } catch { /* storage unavailable */ }
      try {
        if (typeof capture === 'function') capture('invite_signup_completed', { ...baseProps, alias: clubCompletion.alias });
      } catch { /* analytics never blocks signup */ }
      return;
    }
    if (formStep === 1 && !fired.has('step1')) {
      fired.add('step1');
      sendInviteFunnelBeacon('view_step1');
      try {
        if (typeof trackMetaOnce === 'function') {
          trackMetaOnce(`vc:club-invite:${clubReferral.code}`, 'ViewContent', {
            content_ids: [clubReferral.code],
            content_type: 'club_invite',
            content_category: clubDisplayName,
            content_name: 'Club Invite Signup',
          });
        }
        if (typeof trackMetaActivation === 'function') {
          trackMetaActivation('InviteSignupViewed', {
            invite_code: clubReferral.code,
            club_name: clubDisplayName,
          });
          if (clubReferral.adOffer) {
            trackMetaActivation('OfferViewed', {
              offer_type: clubReferral.adOffer,
              invite_code: clubReferral.code,
              club_name: clubDisplayName,
            });
          }
        }
        if (typeof capture === 'function') capture('invite_signup_viewed', baseProps);
      } catch { /* analytics never blocks signup */ }
    } else if (formStep === 2 && !fired.has('step2')) {
      fired.add('step2');
      sendInviteFunnelBeacon('step2_reached', socialStep ? 'oauth' : 'email');
      try {
        if (typeof trackMetaActivation === 'function') {
          trackMetaActivation('InviteStep2Started', {
            invite_code: clubReferral.code,
            club_name: clubDisplayName,
            is_social: Boolean(socialStep),
          });
        }
        if (typeof capture === 'function') capture('invite_signup_step2_reached', { ...baseProps, is_social: Boolean(socialStep) });
      } catch { /* analytics never blocks signup */ }
    }
  }, [clubReferral?.code, clubReferral?.playerNumber, clubDisplayName, formStep, socialStep, clubCompletion]);
  const [aliasResult, setAliasResult] = useState(null);
  const [aliasAttempt, setAliasAttempt] = useState(0);
  const pokerAlias = formData.pokerAlias;
  const aliasStatus = !SIGNUP_ALIAS_PATTERN.test(pokerAlias) ? 'format'
    : aliasResult?.alias === pokerAlias && aliasResult.account === socialUserId ? aliasResult.status : 'checking';

  const [oauthLoading, setOauthLoading] = useState('');
  const [linkCopied, setLinkCopied] = useState(false);
  // Route B Phone Number Match (Dan Dec 19, 2026 Addendum): lets leads arriving
  // from Facebook's Thank You button enter their phone once to autofill Name & Email.
  const [routeBPhone, setRouteBPhone] = useState('');
  const [routeBBusy, setRouteBBusy] = useState(false);
  const [routeBStatus, setRouteBStatus] = useState(''); // '' | 'matched' | 'not_found' | 'error'
  const handleRouteBMatch = async () => {
    const cleanDigits = routeBPhone.replace(/\D/g, '');
    if (cleanDigits.length < 7) {
      setRouteBStatus('error');
      return;
    }
    setRouteBBusy(true);
    setRouteBStatus('');
    try {
      const resp = await fetch('/api/auth/lead-phone-match', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: routeBPhone, inviteCode: clubReferral?.code || '' }),
      });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data?.matched) {
        setFormData((prev) => ({
          ...prev,
          firstName: prev.firstName || data.firstName || '',
          lastName: prev.lastName || data.lastName || '',
          email: prev.email || data.email || '',
        }));
        if (data.email && typeof rememberPrefillEmail === 'function') {
          rememberPrefillEmail(data.email);
        }
        if (data.phone && typeof rememberPrefillPhone === 'function') {
          rememberPrefillPhone(data.phone);
          setPrefillPhoneSaved(true);
        }
        if (data.offerType) {
          setMatchedRouteBOffer(normalizeKingsClubAdOffer(data.offerType));
        }
        setPrefillApplied(true);
        setRouteBStatus('matched');
        if (typeof document !== 'undefined') {
          setTimeout(() => {
            const pwEl = document.getElementById('signup-password');
            if (pwEl && typeof pwEl.focus === 'function') {
              try { pwEl.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch { /* optional */ }
              pwEl.focus();
            }
          }, 80);
        }
      } else {
        setRouteBStatus('not_found');
      }
    } catch {
      setRouteBStatus('error');
    } finally {
      setRouteBBusy(false);
    }
  };

  const resolveEscapeSignupUrl = () => {
    if (typeof window === 'undefined') return '';
    const offerParam = matchedRouteBOffer
      || (Array.isArray(router.query?.offer) ? router.query.offer[0] : router.query?.offer)
      || '';
    return typeof buildEscapeSignupUrl === 'function'
      ? buildEscapeSignupUrl(window.location.href, {
          inviteCode: clubReferral?.code || '',
          offer: typeof offerParam === 'string' ? offerParam : '',
        })
      : window.location.href;
  };

  const handleCopySignupLink = async () => {
    if (typeof window === 'undefined') return;
    const escapeUrl = resolveEscapeSignupUrl();
    let copied = false;
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(escapeUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== 'undefined' && document.body) {
      try {
        const ta = document.createElement('textarea');
        ta.value = escapeUrl;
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
      if (typeof sendInviteFunnelBeacon === 'function') {
        sendInviteFunnelBeacon('iab_copy_link_tap', iabInfo?.appName || 'iab');
      }
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 3500);
    }
  };

  // Inside Facebook/Instagram/Messenger in-app browsers, Google OAuth is
  // hard-blocked with 403 disallowed_useragent. Route visitors directly to
  // Phone Autofill (when available) or the Email/Password form right below.
  const handleFocusEmailOrPhoneSignup = ({ skipBeacon = false } = {}) => {
    if (!skipBeacon && typeof sendInviteFunnelBeacon === 'function') {
      sendInviteFunnelBeacon('oauth_tap', 'email');
    }
    if (typeof document === 'undefined') return;
    const preferredIds = [];
    if (clubReferral && !prefillApplied) preferredIds.push('signup-route-b-phone');
    if (prefillApplied && formData.firstName && formData.email) preferredIds.push('signup-password');
    preferredIds.push('signup-first-name', 'signup-email');
    for (const targetId of preferredIds) {
      const el = document.getElementById(targetId);
      if (el && typeof el.focus === 'function') {
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {
          /* scrollIntoView optional */
        }
        el.focus();
        return;
      }
    }
    if (firstFieldRef?.current && typeof firstFieldRef.current.focus === 'function') {
      firstFieldRef.current.focus();
    }
  };

  useEffect(() => {
    if (!router.isReady) return;
    const rawEmail = Array.isArray(router.query?.email) ? router.query.email[0] : router.query?.email;
    if (typeof rawEmail === 'string' && rawEmail.includes('@')) {
      const cleaned = rawEmail.trim().slice(0, 254);
      setFormData((prev) => (prev.email ? prev : { ...prev, email: cleaned }));
    }
  }, [router.isReady, router.query?.email]);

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
  const [recentSignupHint, setRecentSignupHint] = useState(null);
  const [activeSessionAccount, setActiveSessionAccount] = useState(null);
  const [activeSessionBusy, setActiveSessionBusy] = useState(false);
  const selfCreatedAccountRef = useRef(false);

  // Accidental duplicate-account guard (2026-12-31): when a browser opens
  // /auth/signup while already signed into a non-anonymous session (e.g. 90s
  // after tapping Continue With Facebook/Google), surface their active account
  // prominently and refuse silent second-account submission unless they
  // explicitly sign out first. Uses AbortError-safe ensureAuthReady + getFreshAccessToken.
  useEffect(() => {
    if (socialStep || step !== 'info') return undefined;
    let active = true;
    (async () => {
      try {
        const userObj = typeof ensureAuthReady === 'function'
          ? await ensureAuthReady(supabase)
          : null;
        if (!active || selfCreatedAccountRef.current || !userObj?.id) return;
        const token = typeof getFreshAccessToken === 'function'
          ? await getFreshAccessToken().catch(() => null)
          : getAccessToken();
        if (!active || selfCreatedAccountRef.current || !token) return;
        const session = { user: userObj, access_token: token };
        if (!isAuthenticatedNonAnonymousSession(session)) return;
        let profileUsername = '';
        let phoneVerified = false;
        let profileEmail = '';
        try {
          const { data: prof } = await supabase
            .from('profiles')
            .select('username, phone_verified, email')
            .eq('id', userObj.id)
            .maybeSingle();
          if (prof) {
            profileUsername = prof.username || '';
            phoneVerified = prof.phone_verified === true;
            profileEmail = prof.email || '';
          }
        } catch {
          /* fallback to auth session metadata if profile query fails */
        }
        if (!active || selfCreatedAccountRef.current) return;
        const identity = formatSignedInAccountIdentity({
          profileUsername,
          metadataAlias: userObj.user_metadata?.poker_alias || userObj.user_metadata?.username || '',
          email: userObj.email || profileEmail || '',
        });
        setActiveSessionAccount({
          userId: userObj.id,
          handle: identity.handle,
          email: identity.email,
          displayIdentity: identity.displayIdentity,
          phoneVerified,
          profileDetailsPending: userObj.app_metadata?.signup_profile_details_pending === true,
          accessToken: token,
        });
      } catch {
        /* non-blocking session check */
      }
    })();
    return () => { active = false; };
  }, [socialStep, step]);
  useEffect(() => {
    try {
      const hint = readRecentSignupHint(window.localStorage);
      if (hint) setRecentSignupHint(hint);
    } catch { /* storage may be unavailable */ }
  }, []);
  const dismissRecentSignupHint = () => {
    setRecentSignupHint(null);
    try { clearRecentSignupHint(window.localStorage); } catch { /* storage may be unavailable */ }
  };
  const signInToExistingAccount = () => {
    try { sessionStorage.setItem('login_email_prefill', formData.email.trim().toLowerCase()); } catch { /* storage may be unavailable */ }
    router.push(authSwitchHref('/auth/login', router.query));
  };

  const handleContinueAsActiveSession = async () => {
    if (!activeSessionAccount || activeSessionBusy) return;
    setActiveSessionBusy(true);
    setError('');
    try {
      const fresh = typeof getFreshAccessToken === 'function'
        ? await getFreshAccessToken().catch(() => null)
        : null;
      const token = fresh || activeSessionAccount.accessToken || getAccessToken();
      const rawInviteParam = Array.isArray(router.query?.invite)
        ? router.query.invite[0]
        : (router.query?.invite || (Array.isArray(router.query?.i) ? router.query.i[0] : router.query?.i));
      const explicitCode = normalizeInviteCode(rawInviteParam || clubReferral?.code);
      if (explicitCode) rememberInvite(explicitCode);
      const pendingInv = explicitCode ? { code: explicitCode, firstSeen: Date.now() } : readPendingInvite();
      let claimedJoinPath = null;
      if (token && pendingInv?.code && !activeSessionAccount.profileDetailsPending) {
        try {
          const claimed = await claimInvite(token, pendingInv);
          claimedJoinPath = safeClubArenaPath(claimed?.join_path);
          if (claimed?.success && claimed?.status !== 'blocked' && (claimed?.club?.club_id != null || claimed?.club?.id)) {
            await autoJoinInvitedClub(token, {
              clubId: claimed.club.id,
              clubNumber: claimed.club.club_id,
              userId: activeSessionAccount.userId,
            }).catch(() => {});
          }
        } catch {
          /* destination join page retries claim idempotently */
        }
      }
      if (token) {
        if (typeof claimPendingCommanderInvite === 'function') {
          await claimPendingCommanderInvite(token).catch(() => null);
        }
        void forwardPendingGrowthConversion(token);
      }
      const rawPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
      const promoToken =
        (typeof cleanPromoTokenShape === 'function' ? cleanPromoTokenShape(rawPt) : null) ||
        (typeof readPendingPromoSignupToken === 'function' ? readPendingPromoSignupToken() : null);
      if (promoToken && typeof rememberPromoSignupToken === 'function') {
        rememberPromoSignupToken(promoToken);
      }
      const pendingJoinPath = token ? await fetchPendingJoinPath(token).catch(() => null) : null;
      const dest = resolveActiveSessionContinueDestination({
        profileDetailsPending: activeSessionAccount.profileDetailsPending,
        phoneVerified: activeSessionAccount.phoneVerified,
        claimedJoinPath,
        queryRedirect: getSafeRedirect(),
        pendingJoinPath,
        clubReferralJoinPath: clubReferral?.joinPath || null,
        promoToken,
        inviteCode: explicitCode || pendingInv?.code || null,
      });
      if (typeof window !== 'undefined') {
        window.location.assign(dest);
      } else {
        router.push(dest);
      }
    } finally {
      setActiveSessionBusy(false);
    }
  };

  const handleSignOutForSeparateAccount = async () => {
    if (activeSessionBusy) return;
    setActiveSessionBusy(true);
    setError('');
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      /* best-effort local sign-out */
    }
    setActiveSessionAccount(null);
    setActiveSessionBusy(false);
  };

  // PHONE VERIFICATION MOVED OUT OF SIGNUP (2026-10-07, Dan). The number is
  // no longer collected here. A new player verifies it on /hub/verify-phone
  // after email confirmation and first login, which is what pays out the
  // 500 phone-verification Diamonds (never VIP since 2026-12-17; VIP comes with the paid one-dollar signup); it can be skipped and
  // reached later from the hub hamburger menu.

  // Promo Code Validation State
  const [promoValid, setPromoValid] = useState(null); // null = not checked, true = valid, false = invalid
  const [promoChecking, setPromoChecking] = useState(false);
  const [promoError, setPromoError] = useState('');
  const [promoDetails, setPromoDetails] = useState(null);
  // PROMO-CHECK-LOCKOUT-1: a refused check (429) holds every further check for the
  // wait the server named; `promoRecheck` checks the current code once it ends.
  const promoLockoutRef = useRef(null);
  if (!promoLockoutRef.current) promoLockoutRef.current = createPromoCheckLockout();
  const [promoRecheck, setPromoRecheck] = useState(0);

  const [redditOffer, setRedditOffer] = useState(false);
  const [arenaInviteOffer, setArenaInviteOffer] = useState(false);

  // Safe same-origin redirect helper (?redirect= / ?next= / ?returnTo= / ?callbackUrl=),
  // preserving clean return paths like /tools/preflop-ranges/btn or /hub/series/5001355.
  const getSafeRedirect = () => {
    const firstQuery = (v) => (Array.isArray(v) ? v[0] : v);
    const fromRouter =
      firstQuery(router.query?.redirect) ||
      firstQuery(router.query?.next) ||
      firstQuery(router.query?.returnTo) ||
      firstQuery(router.query?.callbackUrl);
    let raw = fromRouter;
    if (!raw && typeof window !== 'undefined' && window.location?.search) {
      try {
        const params = new URLSearchParams(window.location.search);
        raw = params.get('redirect') || params.get('next') || params.get('returnTo') || params.get('callbackUrl');
      } catch {
        /* ignore malformed search */
      }
    }
    if (typeof raw !== 'string' || !raw) return null;
    if (typeof safeRedirectPath === 'function') {
      return safeRedirectPath(raw, null);
    }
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
      if (!account?.id) {
        const rawRef = Array.isArray(router.query?.signup_referral) ? router.query.signup_referral[0] : router.query?.signup_referral;
        router.replace(authSwitchHref('/auth/login', { next: socialNext, ...(rawRef ? { invite: rawRef } : {}) }));
        return;
      }
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Session Unavailable');
      // Server-managed enrollment may be newer than the browser's cached user metadata.
      const begin = (referralExpected) => fetch('/api/profile/signup-details', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'begin', accountId: account.id, next: socialNext, referralExpected }),
      });
      let started = await begin(router.query?.signup_referral || null);
      // This link's code is not the referral on the account (the first link wins).
      // Every retry said the same, so the player could never leave this screen.
      // The account's own referral is shown on the form, where it can be read.
      if (started.status === 409) started = await begin(null);
      if (!current) return;
      if (started.status === 403) { window.location.replace(socialNext); return; }
      if (!started.ok) throw new Error('Signup Could Not Be Resumed');
      const enrollment = await started.json();
      if (!current) return;
      if (enrollment.referral) {
        referralEntry.showAccountReferral(enrollment.referral);
        if (enrollment.referral.kind === 'club') clearPendingInvite();
      }
      if (enrollment.completed && typeof renewFinishedSignup === 'function') await renewFinishedSignup(supabase.auth);
      if (!current) return;
      if (enrollment.completed) {
        // A Google or Facebook button plays the opening as its sign-in
        // gesture; it plays here only when that one did not.
        await playFirstSignInOpening(account.id, { honorSignInFlag: true });
        if (!current) return;
        const completedClubRef = enrollment.referral?.kind === 'club' ? enrollment.referral : clubReferral;
        const completedDest = enrollment.next && typeof isSafeRelativePath === 'function' && isSafeRelativePath(enrollment.next)
          ? enrollment.next
          : socialNext;
        if (completedClubRef && !homeGameIntent) {
          const completedClubTitle = completedClubRef.clubName || clubDisplayName || 'Kings Club';
          const completedHostLabel = completedClubRef.inviterName && completedClubRef.alias && completedClubRef.inviterName.toLowerCase() !== completedClubRef.alias.toLowerCase()
            ? `${completedClubRef.inviterName} (${completedClubRef.alias})`
            : (completedClubRef.inviterName || completedClubRef.alias || hostDisplayName || 'Your Host');
          setClubCompletion({
            alias: enrollment.username || formData.pokerAlias || 'Your Account',
            next: completedDest,
            clubName: completedClubTitle,
            hostName: completedHostLabel,
            notice: enrollment.referralNotice || null,
          });
        } else if (enrollment.referralNotice) {
          setSocialCompletion({ notice: enrollment.referralNotice, next: completedDest });
        } else {
          window.location.replace(completedDest);
        }
        return;
      }
      if (current) {
        const meta = account.user_metadata || {};
        const fullMetaName = String(meta.full_name || meta.name || '').trim();
        const nameParts = fullMetaName ? fullMetaName.split(/\s+/) : [];
        const metaFirst = String(meta.given_name || meta.first_name || nameParts[0] || '').trim();
        const metaLast = String(meta.family_name || meta.last_name || nameParts.slice(1).join(' ') || '').trim();
        // The Poker Avatar is always library art, never the sign-in picture.
        const defaultAvatar = (Array.isArray(SIGNUP_AVATAR_OPTIONS) && SIGNUP_AVATAR_OPTIONS[0]?.url) || '';
        const seedName = metaFirst || 'Player';
        // A player who already plays under a name starts from it, not a new one.
        const chosen = enrollment.chosen || null;
        const suggested = chosen?.username || suggestSignupAlias(seedName) || suggestSignupAlias('Player');
        setKeepsAvatar(chosen?.keepsAvatar === true);
        setFormData((prev) => ({
          ...prev,
          firstName: prev.firstName || metaFirst,
          lastName: prev.lastName || metaLast,
          pokerAlias: (!aliasEditedRef.current && !prev.pokerAlias && suggested) ? suggested : prev.pokerAlias,
          avatarUrl: chosen?.keepsAvatar ? '' : (prev.avatarUrl || defaultAvatar),
        }));
        // THE SPADE BOOM IS FIRST: a sign-in sheet or Google One Tap plays no
        // opening of its own, so it plays here, before the first field is drawn.
        await playFirstSignInOpening(account.id, { honorSignInFlag: true });
        if (!current) return;
        setSocialUserId(account.id);
        setHandingOff(false);
      }
    }).catch(() => { if (current) setSocialLookupError(true); });
    return () => { current = false; };
  }, [router.isReady, socialStep, socialNext, socialLookupAttempt]);

  const avatarOptions = Array.isArray(SIGNUP_AVATAR_OPTIONS) ? SIGNUP_AVATAR_OPTIONS : [];
  // The portrait they already hold stays unless they pick another.
  const requireAvatarChoice = avatarOptions.length > 0 && !keepsAvatar;
  const finishSocialProfile = async (event) => {
    event.preventDefault();
    if (loading || !socialUserId || aliasStatus !== 'available') return;
    if (requireAvatarChoice && !formData.avatarUrl) {
      setError('Please Choose Your Poker Avatar');
      return;
    }
    const details = { birthMonth: formData.birthMonth, birthYear: formData.birthYear, city: formData.city,
      outsideUs: formData.outsideUs, state: formData.state, country: formData.country, pokerAlias, avatarUrl: formData.avatarUrl, ageConfirmed };
    const { error: validationError } = socialProfileValues(details);
    if (validationError) { setError(validationError); return; }
    setLoading(true);
    setError('');
    try {
      const socialReferral = referralEntry.hasInput ? await referralEntry.verify(true) : null;
      const token = await getFreshAccessToken();
      if (!token) throw new Error('Please Sign In To Finish Your Profile');
      const response = await fetch('/api/profile/signup-details', { method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ ...details, accountId: socialUserId, referralExpected: socialReferral?.code || null }) });
      const result = await response.json();
      if (response.status === 409 && result.code === 'alias_taken') {
        setAliasResult({ alias: pokerAlias, account: socialUserId, status: 'taken' });
        setLoading(false);
        return;
      }
      if (response.status === 409 && result.prior) {
        const prior = result.prior;
        setFormData((prev) => ({ ...prev, birthYear: String(prior.birth_year), city: prior.city, pokerAlias: prior.username || '',
          outsideUs: prior.country !== US_COUNTRY, state: prior.state || '', country: prior.country || '' }));
        setAgeConfirmed(false);
      }
      if (!response.ok || !result.success) {
        if (typeof sendInviteFunnelBeacon === 'function') sendInviteFunnelBeacon('step2_error', 'oauth');
        throw new Error(result.error || 'Your Profile Could Not Be Saved. Please Try Again.');
      }
      referralEntry.clearDraft();
      const commanderClaim = typeof claimPendingCommanderInvite === 'function'
        ? await claimPendingCommanderInvite(token)
        : null;
      const baseSocialDest = typeof safeRedirectPath === 'function'
        ? safeRedirectPath(result.next, socialNext)
        : (result.next && typeof isSafeRelativePath === 'function' && isSafeRelativePath(result.next) ? result.next : socialNext);
      const safeSocialDest = applyCommanderClaimSocialDest(baseSocialDest, commanderClaim);
      try {
        if (typeof reportSignupConversion === 'function') {
          reportSignupConversion({
            userId: socialUserId,
            firstName: formData.firstName || undefined,
            lastName: formData.lastName || undefined,
            city: formData.city || undefined,
            state: formData.outsideUs ? undefined : (formData.state || undefined),
            country: formData.outsideUs ? (formData.country || undefined) : 'US',
            phone: initialPrefill?.phone || (typeof readPrefillPhone === 'function' ? readPrefillPhone() : '') || undefined,
            leadId: initialPrefill?.leadgenId || undefined,
            authMethod: 'oauth',
            accessToken: token,
            posthog: false,
          });
        }
      } catch { /* conversion telemetry never blocks signup */ }
      void forwardPendingGrowthConversion(token);
      if (typeof renewFinishedSignup === 'function') await renewFinishedSignup(supabase.auth);
      await playFirstSignInOpening(socialUserId, { honorSignInFlag: true });
      if (clubReferral) {
        setClubCompletion({
          alias: pokerAlias,
          next: safeSocialDest,
          clubName: clubDisplayName,
          hostName: hostDisplayName,
          notice: result.referralNotice || null,
        });
        setLoading(false);
      } else if (pendingGrowthTable) {
        setSocialCompletion({
          notice:
            result.referralNotice ||
            (pendingGrowthPlayer
              ? `Career Stats & Standings Claimed For ${pendingGrowthPlayer} On Table ${pendingGrowthTable}.`
              : `Your Seat & Live Blind Alerts Are Ready For Table ${pendingGrowthTable}.`),
          next: safeSocialDest,
          growthTableCode: pendingGrowthTable,
          growthReturnHref: pendingGrowthReturnHref,
        });
        setLoading(false);
      } else if (result.referralNotice) {
        setSocialCompletion({ notice: result.referralNotice, next: safeSocialDest });
      } else {
        window.location.replace(safeSocialDest);
      }
    } catch (failure) {
      setError(failure.message || 'Your Profile Could Not Be Saved. Please Try Again.');
      setHandingOff(false);
      setLoading(false);
    }
  };

  // A referral flow (a code typed or linked, an arena invite, a promo token
  // or code, a Reddit offer) keeps the club lobby; every other brand-new
  // player starts the Poker Academy (signupExperience.mjs defaultSignupNext).
  const signupHasReferral = (metadata = null) => {
    const rawPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
    return typeof signupCameFromReferral === 'function' && signupCameFromReferral({
      signals: [
        referralEntry?.hasInput,
        arenaInviteOffer,
        redditOffer,
        formData.promoCode && String(formData.promoCode).trim(),
        typeof cleanPromoTokenShape === 'function' ? cleanPromoTokenShape(rawPt) : rawPt,
        typeof readPendingPromoSignupToken === 'function' ? readPendingPromoSignupToken() : null,
      ],
      metadata,
    });
  };
  // NO REFERRAL CODE (Dan, 2026-12-25): straight to the tutorial, then the
  // Welcome Aboard card, wherever they were headed. firstStops.mjs owns the rule.
  const firstScreenAfterSignup = (next, invitePath, metadata = null) => (
    newPlayerFirstScreen({
      referral: signupHasReferral(referralMetadata(metadata)) || isInvitedDestination(invitePath),
      destination: next || null,
      paidTraining: firstTouchIsPaidTraining(firstTouchMetadata()),
    }) || `/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}`
  );
  const signupContinueNext = (invitePath, metadata = null) => {
    if (homeGameIntent && getSafeRedirect() === homeGameIntent) return homeGameIntent;
    const referral = signupHasReferral(metadata);
    return defaultSignupNext({
      firstTouch: firstTouchMetadata(),
      invitePath: invitePath || null,
      redirect: getSafeRedirect(),
      referral,
    });
  };

  const buildCallbackUrl = () => {
    const base = `${window.location.origin}/auth/callback`;
    const parts = [];
    const target = requestedGame && !homeGameIntent && rawClubReferral ? null : getSafeRedirect();
    if (target) parts.push(`next=${encodeURIComponent(target)}`);
    const rawUnlock = Array.isArray(router.query?.unlock) ? router.query.unlock[0] : router.query?.unlock;
    const rawSrc = Array.isArray(router.query?.src) ? router.query.src[0] : router.query?.src;
    const cleanUnlock = cleanAttributionTag(rawUnlock);
    const cleanSrc = cleanAttributionTag(rawSrc);
    if (cleanUnlock) parts.push(`unlock=${encodeURIComponent(cleanUnlock)}`);
    if (cleanSrc) parts.push(`src=${encodeURIComponent(cleanSrc)}`);
    return parts.length > 0 ? `${base}?${parts.join('&')}` : base;
  };

  useEffect(() => {
    if (!referralEntry.promoFallback) return;
    setFormData((prev) => prev.promoCode ? prev : { ...prev, promoCode: referralEntry.promoFallback });
  }, [referralEntry.promoFallback]);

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
      // The signed first-touch endpoint resolves referrals, including nested club links.
      // Keep only a linked campaign offer in the separate promo metadata.
      const candidate = rawPromo || rawCode || (redditToken ? rawRef : null);
      if (candidate && !linkedSignupReferral({ promo: candidate }) && !formData.promoCode) {
        setFormData((prev) => ({ ...prev, promoCode: String(candidate).toUpperCase() }));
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

    if (initialGeo && !locationTouchedRef.current) {
      setFormData((prev) => {
        if (locationTouchedRef.current || prev.state || prev.country) return prev;
        return {
          ...prev,
          outsideUs: Boolean(initialGeo.outsideUs),
          state: initialGeo.outsideUs ? '' : (initialGeo.state || prev.state),
          country: initialGeo.outsideUs ? (initialGeo.country || prev.country) : '',
          city: prev.city ? prev.city : (initialGeo.city || prev.city),
        };
      });
      return;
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

  // Bind each lookup result to its exact input and account, including on retries.
  useEffect(function checkAliasAfterEdit() {
    if (formStep !== 2 || !SIGNUP_ALIAS_PATTERN.test(pokerAlias) || (socialStep && !socialUserId)) return;
    if (aliasResult?.alias === pokerAlias && aliasResult.account === socialUserId && aliasResult.status === 'available') return;
    const controller = new AbortController();
    let active = true;
    const timer = pacedTimeout(SIGNUP_ALIAS_CHECK, async () => {
      const deadline = setTimeout(() => controller.abort(), 8000);
      try {
        const { available, suggestions } = await checkPokerAlias(pokerAlias, socialUserId, controller.signal);
        if (!active) return;
        if (!available && !aliasEditedRef.current && suggestions.length > 0) {
          const picked = suggestions[0];
          setFormData((prev) => (prev.pokerAlias === pokerAlias ? { ...prev, pokerAlias: picked } : prev));
          setAliasResult({ alias: picked, account: socialUserId, status: 'available', suggestions: suggestions.slice(1) });
          return;
        }
        setAliasResult({
          alias: pokerAlias,
          account: socialUserId,
          status: available ? 'available' : 'taken',
          suggestions,
        });
      } catch {
        if (active) setAliasResult({ alias: pokerAlias, account: socialUserId, status: 'error', suggestions: [] });
      } finally { clearTimeout(deadline); }
    }, 350);
    return () => { active = false; clearTimeout(timer); controller.abort(); };
  }, [pokerAlias, socialStep, socialUserId, formStep, aliasAttempt]);

  useEffect(() => {
    let active = true;
    setPromoValid(null);
    setPromoError('');
    setPromoDetails(null);
    setPromoChecking(false);
    if (!formData.promoCode) return;
    if (isReferralInput(formData.promoCode)) {
      setPromoError('Enter Player And Crew Codes In The Referral Code Field');
      return;
    }
    if (formData.promoCode.length < 3) return;
    const lockout = promoLockoutRef.current;
    let reopen = null;
    // Check the code in the field once the refusal ends; never while it holds.
    const reopenWhenAllowed = () => {
      reopen = setTimeout(() => { if (active) setPromoRecheck((n) => n + 1); }, lockout.remainingMs());
    };
    if (lockout.isLocked()) {
      setPromoError(lockout.message());
      reopenWhenAllowed();
      return () => { active = false; clearTimeout(reopen); };
    }
    const timeout = pacedTimeout(PROMO_CODE_CHECK, async () => {
      setPromoChecking(true);
      try {
        const res = await fetch('/api/promo/validate-promo-code', { method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: formData.promoCode }) });
        if (res.status >= 500) throw new Error('Promo Lookup Unavailable');
        const result = await res.json();
        if (!active) return;
        if (res.status === 429) {
          // Not a verdict on the code: say how long to wait and hold further checks.
          setPromoError(lockout.refuse(res, result));
          reopenWhenAllowed();
          return;
        }
        setPromoValid(Boolean(res.ok && result.valid));
        if (res.ok && result.valid) setPromoDetails(result);
        else setPromoError(result.error || 'Invalid Promo Code');
      } catch { if (active) setPromoError('Your Promo Code Could Not Be Checked. Please Try Again.'); }
      finally { if (active) setPromoChecking(false); }
    }, 600);
    return () => { active = false; clearTimeout(timeout); clearTimeout(reopen); };
  }, [formData.promoCode, promoRecheck]);

  // Validate email format
  const isValidEmail = (email) => {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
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
  const [campaignCopy, setCampaignCopy] = useState(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof detectInAppBrowser !== 'function') return;
    const ua = window.navigator?.userAgent || '';
    const detected = detectInAppBrowser(ua);
    const touch = firstTouchMetadata();
    setIabInfo(detected);
    setPromoteFacebook(
      shouldPromoteFacebookAuth({
        userAgent: ua,
        query: router.query,
        firstTouch: touch,
      })
    );
    setCampaignCopy(
      resolveCampaignSignupCopy({
        query: router.query,
        firstTouch: touch,
        isMetaIAB: detected.isMetaIAB,
      })
    );
  }, [router.query]);

  // Handle OAuth sign in (Google, Apple, SmarterPoker)
  // [2026-05-03] Apex-domain hardening. PKCE stores code_verifier in
  // localStorage on the origin where signInWithOAuth is called. If the
  // user is on www.smarter.poker, Supabase redirects to Google which
  // returns to /auth/callback — but the www→apex middleware redirect
  // strips the user to apex, where the verifier is unreadable, and
  // exchangeCodeForSession fails with "code verifier not found".
  const handleOAuthSignIn = async (provider) => {
    const isActiveSessionBusy = typeof activeSessionBusy !== 'undefined' && Boolean(activeSessionBusy);
    const currentActiveSession = typeof activeSessionAccount !== 'undefined' ? activeSessionAccount : null;
    const isSocialProfileStep = typeof socialStep !== 'undefined' && Boolean(socialStep);
    if (loading || oauthLoading || referralEntry.initializing || isActiveSessionBusy) return;
    if (currentActiveSession && !isSocialProfileStep) {
      setError(`You Are Already Signed In As ${currentActiveSession.displayIdentity}. Tap "Continue As ${currentActiveSession.displayIdentity}" Above, Or Sign Out First.`);
      if (typeof document !== 'undefined') {
        document.getElementById('signup-active-session-guard')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      }
      return;
    }
    if (provider === 'google' && typeof iabInfo !== 'undefined' && iabInfo?.googleBlocked) {
      if (typeof sendInviteFunnelBeacon === 'function') sendInviteFunnelBeacon('oauth_blocked_iab', 'google');
      setError(googleBlockedInAppMessage(iabInfo));
      setErrorDetail('');
      handleFocusEmailOrPhoneSignup({ skipBeacon: true });
      return;
    }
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
    if (typeof setInfoNotice === 'function') setInfoNotice('');
    setOauthLoading(provider);
    /* Remember which page started the flow. /auth/callback always bounced a
       failure to /auth/login, so a user who clicked Facebook HERE was
       teleported to a different page to read the reason - which reads as "the
       button logged me out", not "here is what went wrong". */
    try {
      sessionStorage.setItem(AUTH_ORIGIN_KEY, '/auth/signup');
      if (typeof window !== 'undefined' && typeof AUTH_RETURN_SEARCH_KEY === 'string') {
        sessionStorage.setItem(AUTH_RETURN_SEARCH_KEY, window.location.search || '');
      }
    } catch (_e) {
      /* storage disabled - the error still lands, just on /auth/login */
    }

    try {
      // Bind any campaign to THIS flow: a single-use nonce the callback must
      // echo back (src/lib/acquisition/firstTouch.mjs).
      // Reuse an already-verified locked referral instead of risking a redundant
      // network round-trip on mobile Safari before OAuth redirect.
      const selectedReferral = referralEntry.locked && referralEntry.referral
        ? referralEntry.referral
        : (referralEntry.hasInput ? await referralEntry.verify(true) : null);
      const attributionNonce = beginOAuthAttribution();
      // The email form keeps a promo code for later; this button dropped it.
      if (formData.promoCode && promoValid && !isRedditOfferToken(formData.promoCode)) {
        try { localStorage.setItem(PENDING_PROMO_KEY, formData.promoCode); } catch { /* storage refused */ }
      }
      const callbackBase =
        typeof buildCallbackUrl === 'function'
          ? buildCallbackUrl()
          : `${window.location.origin}/auth/callback`;
      const callback = new URL(callbackBase);
      callback.searchParams.set('signup_profile', '1');
      if (selectedReferral) callback.searchParams.set('signup_referral', selectedReferral.code);
      const deepLinkNext = callback.searchParams.get('next') || callback.searchParams.get('redirect');
      if (deepLinkNext && typeof document !== 'undefined') {
        void import('../../src/lib/meta/attributionCookie.mjs')
          .then((m) => m?.persistOAuthNextCookie?.(deepLinkNext))
          .catch(() => {});
      }
      const oauthOptions = {
        redirectTo: withAttributionNonce(callback.toString(), attributionNonce),
        skipBrowserRedirect: true,
        queryParams: provider === 'google' ? { prompt: 'select_account' } : undefined,
        // Supabase GoTrue automatically appends `email` as Facebook's base
        // scope; passing FACEBOOK_OAUTH_SCOPES ('public_profile') yields the
        // clean deduplicated `scope=email public_profile`.
        scopes: provider === 'facebook' ? FACEBOOK_OAUTH_SCOPES : undefined,
      };
      let oauthResp;
      try {
        oauthResp = await supabase.auth.signInWithOAuth({ provider, options: oauthOptions });
      } catch (firstErr) {
        const firstMsg = String(firstErr?.message || firstErr || '').toLowerCase();
        if (firstMsg.includes('load failed') || firstMsg.includes('failed to fetch') || firstErr?.name === 'AbortError') {
          await new Promise((r) => setTimeout(r, 350));
          oauthResp = await supabase.auth.signInWithOAuth({ provider, options: oauthOptions });
        } else {
          throw firstErr;
        }
      }
      const { data, error } = oauthResp || {};
      if (error) throw error;
      if (!data?.url) throw new Error('Unable To Start Sign In.');
      try {
        writeRecentSignupHint(window.localStorage, { provider, alias: formData?.email || '' });
      } catch { /* storage unavailable */ }
      await opening;
      window.location.assign(data.url);
    } catch (err) {
      cancelOpening();
      console.warn(`${provider} sign in error:`, err);
      if (typeof sendInviteFunnelBeacon === 'function') sendInviteFunnelBeacon('oauth_error', provider);
      // PARITY WITH login.js (2026-08-25). This page had no server-side error
      // reporting, so a provider failure was invisible. This closes the
      // exact bug the callback fix was written to close.
      reportAuthError(
        'signup_oauth_init',
        err,
        typeof clubReferral !== 'undefined' && clubReferral
          ? { inviteCode: clubReferral.code, clubName: clubReferral.clubName }
          : null
      );
      const rawMsg = String(err?.message || '').toLowerCase();
      const providerLabel = provider === 'facebook' ? 'Facebook' : provider === 'google' ? 'Google' : provider;
      const isLoadFail = rawMsg.includes('load failed') || rawMsg.includes('failed to fetch') || err?.name === 'AbortError' || err?.name === 'TimeoutError';
      setError(
        isLoadFail
          ? `Could Not Reach ${providerLabel} Right Now. Please Tap Again, Or Use ${provider === 'facebook' ? 'Google' : 'Facebook'} Or Email Below.`
          : (err.message || `Failed To Sign In With ${providerLabel}`)
      );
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
    // Route A personal links (src/lib/signupPrefill.mjs), read once from the
    // server cookie; the details are never in this page's address.
    const prefill = initialPrefill || { firstName: '', lastName: '', email: '', phone: '' };
    const safeFirst = prefill.firstName;
    const safeLast = prefill.lastName;
    const safeEmail = prefill.email;
    // Signup collects no phone; the verify-phone step prefills it from here.
    if (safeEmail) rememberPrefillEmail(safeEmail);
    if (prefill.phone) rememberPrefillPhone(prefill.phone);
    if (prefill.phone) setPrefillPhoneSaved(true);
    if (safeEmail || safeFirst || safeLast) {
      setPrefillApplied(true);
      setFormData((prev) => ({
        ...prev,
        email: prev.email && prev.email.trim() ? prev.email : (safeEmail || prev.email),
        firstName: prev.firstName && prev.firstName.trim() ? prev.firstName : (safeFirst || prev.firstName),
        lastName: prev.lastName && prev.lastName.trim() ? prev.lastName : (safeLast || prev.lastName),
      }));
      if (safeFirst && safeEmail && typeof document !== 'undefined') {
        setTimeout(() => {
          const pwEl = document.getElementById('signup-password');
          if (pwEl && typeof pwEl.focus === 'function') pwEl.focus();
        }, 120);
      }
    }
    const codeRaw = one(router.query.authError);
    const providerRaw = one(router.query.provider);
    const provider =
      typeof providerRaw === 'string' && OAUTH_PROVIDERS.includes(providerRaw)
        ? providerRaw
        : null;

    if (codeRaw) {
      const code = String(codeRaw);
      if (code === 'cancelled') {
        setInfoNotice(authErrorMessage('cancelled'));
        setError('');
        setErrorDetail(null);
      } else {
        setError(authErrorMessage(code));
        setErrorDetail(takeAuthErrorDetail(code));
      }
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
    const currentActiveSession = typeof activeSessionAccount !== 'undefined' ? activeSessionAccount : null;
    const isSocialProfileStep = typeof socialStep !== 'undefined' && Boolean(socialStep);
    if (currentActiveSession && !isSocialProfileStep) {
      setError(`You Are Already Signed In As ${currentActiveSession.displayIdentity}. Tap "Continue As ${currentActiveSession.displayIdentity}" Above, Or Sign Out First.`);
      if (typeof document !== 'undefined') {
        document.getElementById('signup-active-session-guard')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      }
      return;
    }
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

    if (aliasStatus !== 'available') {
      setError('Choose An Available Poker Alias');
      setLoading(false);
      return;
    }
    if (requireAvatarChoice && !formData.avatarUrl) {
      setError('Please Choose Your Poker Avatar');
      setLoading(false);
      return;
    }

    const emailCheck = validateSignupEmail(formData.email.trim());
    if (!emailCheck.valid || !isValidEmail(formData.email.trim())) {
      setError(emailCheck.error || 'Please Enter A Valid Email Address');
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
      const selectedReferral = referralEntry.hasInput ? await referralEntry.verify(true) : null;
      const pendingInvite = selectedReferral?.kind === 'club' ? { code: selectedReferral.code, firstSeen: selectedReferral.firstSeen || Date.now() } : null;
      const rawQueryPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
      const promoSignupToken =
        (typeof cleanPromoTokenShape === 'function' ? cleanPromoTokenShape(rawQueryPt) : null) ||
        (typeof readPendingPromoSignupToken === 'function' ? readPendingPromoSignupToken() : null);
      // An older /invite/<club>?ref=<n> link has no code; it sends the way
      // back to the club as ?redirect=, kept the same way.
      const rawRedirect = Array.isArray(router.query?.redirect)
        ? router.query.redirect[0]
        : router.query?.redirect || (Array.isArray(router.query?.next) ? router.query.next[0] : router.query?.next);
      const clubJoinPath = selectedReferral?.joinPath || (typeof safeClubArenaPath === 'function' ? safeClubArenaPath(rawRedirect) : null);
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

      // Step 0: the front door (BotID + durable caps + signup pass), before
      // anything reaches Supabase Auth. src/lib/security/frontDoor.mjs
      const door = await passFrontDoor('signup', formData.email.trim().toLowerCase());
      if (!door.ok) throw new FrontDoorRefusal(door.message);

      const ftSnapshot = firstTouchMetadata();
      let signupExpVariant = ftSnapshot?.experiment_variant || null;
      if (!signupExpVariant) {
        try {
          const expMod = await import('../../src/lib/seo/seoExperiment');
          const expVal = expMod?.getSeoOfferExperiment?.();
          signupExpVariant = (typeof expVal === 'string' ? expVal : expVal?.variant) || null;
        } catch { /* non-blocking */ }
      }

      // Step 1: Create auth user with email/password
      // [2026-08-04] Normalize the email the same way login.js does —
      // "Dan@X.com " and "dan@x.com" must be the same account.
      selfCreatedAccountRef.current = true;
      const { data: authData, error: signUpError } = await signUpWithRecovery(supabase.auth, {
        email: formData.email.trim().toLowerCase(),
        password: formData.password,
        options: {
          data: {
            full_name: cleanFullName,
            first_name: cleanFirstName,
            last_name: cleanLastName,
            poker_alias: formData.pokerAlias,
            ...(formData.avatarUrl ? { avatar_url: formData.avatarUrl, arena_avatar_url: formData.avatarUrl } : {}),
            signup_exact_alias: true,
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
            ...(selectedReferral ? { signup_referral_expected: selectedReferral.code } : {}),
            // First UTM-tagged landing (LinkedIn, Reddit, ...), plus dark-social
            // landing path and SEO unlock intent metadata kept on
            // auth.users.raw_user_meta_data. src/lib/acquisition/firstTouch.mjs
            ...ftSnapshot,
            ...(signupExpVariant ? { experiment_variant: signupExpVariant } : {}),
            ...redditWelcomeMetadata({
              query: router.query,
              firstTouch: ftSnapshot,
              promoCode: formData.promoCode,
            }),
            ...(selectedReferral?.kind === 'arena' ? { arena_invite_code: selectedReferral.code.toLowerCase() } : {}),
            ...(queryUnlockKey ? { unlock_key: queryUnlockKey } : {}),
            ...(querySeoSource ? { seo_source: querySeoSource } : {}),
            ...(pendingGrowthTable ? { table_code: pendingGrowthTable } : {}),
            ...(pendingGrowthRef ? { source_ref_code: pendingGrowthRef } : {}),
            ...(pendingGrowthPlayer ? { player_name: pendingGrowthPlayer } : {}),
          },
          // Enable email confirmation - redirect to /auth/callback after verification
          emailRedirectTo: buildCallbackUrl(),
        },
      });

      if (isExistingSignup(authData, signUpError)) {
        setExistingAccount(true);
        return;
      }
      if (signUpError) {
        // Auth can mask a unique-index collision as a database error. Recheck
        // only a definite server rejection, never a lost signup response.
        if (signUpError.status >= 500 && !isAbortedAuthRequest(signUpError)) {
          const recheck = await checkPokerAlias(pokerAlias, null).catch(() => null);
          if (recheck && recheck.available === false) {
            setAliasResult({
              alias: pokerAlias,
              account: null,
              status: 'taken',
              suggestions: Array.isArray(recheck.suggestions) ? recheck.suggestions : [],
            });
            return;
          }
        }
        throw signUpError;
      }

      console.log('Auth user created:', authData);

      referralEntry.clearDraft();
      if (selectedReferral?.kind === 'club' && authData?.user?.user_metadata?.club_invite_code === selectedReferral.code) clearPendingInvite();
      // ── Save pending promo/referral for after email verification ──
      if (formData.promoCode && promoValid && !isRedditOfferToken(formData.promoCode)) {
        localStorage.setItem(PENDING_PROMO_KEY, formData.promoCode);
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
            signup_source: selectedReferral ? 'referral' : formData.promoCode ? 'promo' : 'organic',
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
          const seoFunnelSid = getSeoFunnelSessionId();
          const ftProps = firstTouchMetadata();
          const queryAttrProps = {
            ...(queryUnlockKey ? { unlock_key: queryUnlockKey } : {}),
            ...(querySeoSource ? { seo_source: querySeoSource } : {}),
            ...(signupExpVariant ? { experiment_variant: signupExpVariant } : {}),
          };
          capture(FunnelEvents.SIGNUP, {
            has_referral: Boolean(selectedReferral),
            has_promo: Boolean(formData.promoCode),
            phone_verified: false,
            seo_funnel_sid: seoFunnelSid,
            ...ftProps,
            ...queryAttrProps,
          });
          trackSeoFunnelEvent('seo_signup_completed', {
            user_id: authData.user.id,
            auth_method: 'email',
            seo_funnel_sid: seoFunnelSid,
            ...ftProps,
            ...queryAttrProps,
          });
          try {
            writeRecentSignupHint(window.localStorage, { provider: 'email', alias: formData.pokerAlias || formData.email });
          } catch { /* storage unavailable */ }
          // For auto-confirmed signups (session present), defer reportSignupConversion
          // until AFTER resolveSignupClubPath claims & joins the club so
          // /api/meta/complete-registration sees club_invite_attributions + club_members.
          if (!authData.session) {
            reportSignupConversion({
              userId: authData.user.id,
              email: formData.email,
              firstName: formData.firstName,
              lastName: formData.lastName,
              city: formData.city || undefined,
              state: formData.outsideUs ? undefined : (formData.state || undefined),
              country: formData.outsideUs ? (formData.country || undefined) : 'US',
              phone: initialPrefill?.phone || (typeof readPrefillPhone === 'function' ? readPrefillPhone() : '') || undefined,
              leadId: initialPrefill?.leadgenId || undefined,
              authMethod: 'email',
              accessToken: authData?.session?.access_token,
              posthog: false,
            });
          }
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
        // Starts now, alongside the redemptions below, and is awaited before
        // any first screen is drawn.
        const firstOpening = playFirstSignInOpening(authData?.user?.id);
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
              redeemPendingSignupCodes({ accessToken: session.access_token, userId: authData.user.id, skipReferral: Boolean(selectedReferral) }),
              redeemGrowthOffers({ accessToken: session.access_token, ...(selectedReferral ? { storage: null } : {}) }),
              typeof claimPendingCommanderInvite === 'function'
                ? claimPendingCommanderInvite(session.access_token)
                : Promise.resolve(null),
              forwardPendingGrowthConversion(session.access_token),
            ])
          : Promise.resolve([null, null, null, null]);
        const [, redeemResults, clubNext] = await Promise.all([
          fetchPlayerNumber(),
          redeemCodes,
          resolveSignupClubPath(session, rawRedirect),
        ]);
        // Now that club invite claim + club join have completed, report the
        // conversion so complete-registration queues the ticket with
        // club_joined=true and fires CAPI CompleteRegistration + KingsClubJoined.
        try {
          if (authData?.user?.id && typeof reportSignupConversion === 'function') {
            reportSignupConversion({
              userId: authData.user.id,
              email: formData.email,
              firstName: formData.firstName,
              lastName: formData.lastName,
              city: formData.city || undefined,
              state: formData.outsideUs ? undefined : (formData.state || undefined),
              country: formData.outsideUs ? (formData.country || undefined) : 'US',
              phone: initialPrefill?.phone || (typeof readPrefillPhone === 'function' ? readPrefillPhone() : '') || undefined,
              leadId: initialPrefill?.leadgenId || undefined,
              authMethod: 'email',
              accessToken: session?.access_token,
              posthog: false,
            });
          }
        } catch { /* conversion telemetry never blocks signup */ }
        const commanderClaimDest = resolveCommanderClaimProfileDest(Array.isArray(redeemResults) ? redeemResults[2] : null);
        const next = commanderClaimDest || signupContinueNext(clubNext, authData?.user?.user_metadata);
        await firstOpening;
        setSignupClubPath(next);
        setStep('success');
        const rawAutoUnlock = Array.isArray(router.query?.unlock) ? router.query.unlock[0] : router.query?.unlock;
        if (typeof promotePendingSeoUnlock === 'function') {
          promotePendingSeoUnlock(rawAutoUnlock);
        }
        if (clubReferral) {
          const autoPt = typeof readPendingPromoSignupToken === 'function' ? readPendingPromoSignupToken() : '';
          setClubCompletion({
            alias: formData.pokerAlias,
            next: `/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}${autoPt ? `&pt=${encodeURIComponent(autoPt)}` : ''}`,
            clubName: clubDisplayName,
            hostName: hostDisplayName,
            notice: null,
          });
        } else if (pendingGrowthTable) {
          setSocialCompletion({
            notice: pendingGrowthPlayer
              ? `Career Stats & Standings Claimed For ${pendingGrowthPlayer} On Table ${pendingGrowthTable}.`
              : `Your Seat & Live Blind Alerts Are Ready For Table ${pendingGrowthTable}.`,
            next: commanderClaimDest
              ? `/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}`
              : firstScreenAfterSignup(next, clubNext),
            growthTableCode: pendingGrowthTable,
            growthReturnHref: pendingGrowthReturnHref,
          });
        } else {
          // The first screen after signing in is the welcome package offer
          // (Verify or Skip), with or without a club invite (2026-10-23): an
          // uninvited player used to stop here on a screen whose main button
          // went straight to the lobby, and never saw the offer.
          window.location.replace(commanderClaimDest
            ? `/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}`
            : firstScreenAfterSignup(next, clubNext, authData?.user?.user_metadata));
        }
      }
    } catch (err) {
      console.warn('Signup error:', err);
      setHandingOff(false);
      // Only Auth's explicit duplicate result opens recovery; no email lookup.
      if (isExistingSignup(null, err)) {
        setExistingAccount(true);
      } else if (err?.frontDoor || isFrontDoorHookRefusal(err)) {
        setError(err.message);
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
      const door = await passFrontDoor('email-code');
      if (!door.ok) {
        setError(door.message);
        return;
      }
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
  const emitOtpSignupConversion = (verifyData) => {
    try {
      if (verifyData?.session?.access_token) {
        void forwardPendingGrowthConversion(verifyData.session.access_token);
      }
      if (verifyData?.user?.id && typeof reportSignupConversion === 'function') {
        reportSignupConversion({
          userId: verifyData.user.id,
          email: verifyData.user.email || formData.email,
          firstName: formData.firstName,
          lastName: formData.lastName,
          city: formData.city || undefined,
          state: formData.outsideUs ? undefined : (formData.state || undefined),
          country: formData.outsideUs ? (formData.country || undefined) : 'US',
          phone: initialPrefill?.phone || (typeof readPrefillPhone === 'function' ? readPrefillPhone() : '') || undefined,
          leadId: initialPrefill?.leadgenId || undefined,
          authMethod: 'email',
          accessToken: verifyData?.session?.access_token,
          posthog: false,
        });
      }
    } catch { /* conversion telemetry never blocks verification */ }
  };

  const buildClubVerifyCompletion = (nextPath) => {
    const otpPt = typeof readPendingPromoSignupToken === 'function' ? readPendingPromoSignupToken() : '';
    return {
      alias: formData.pokerAlias,
      next: `/hub/verify-phone?welcome=1&next=${encodeURIComponent(nextPath || CLUB_LOBBY_PATH)}${otpPt ? `&pt=${encodeURIComponent(otpPt)}` : ''}`,
      clubName: clubDisplayName,
      hostName: hostDisplayName,
      notice: null,
    };
  };

  const buildGrowthVerifyCompletion = (cmdDest, nextPath, clubPath) => ({
    notice: pendingGrowthPlayer
      ? `Career Stats & Standings Claimed For ${pendingGrowthPlayer} On Table ${pendingGrowthTable}.`
      : `Your Seat & Live Blind Alerts Are Ready For Table ${pendingGrowthTable}.`,
    next: cmdDest
      ? `/hub/verify-phone?welcome=1&next=${encodeURIComponent(nextPath || CLUB_LOBBY_PATH)}`
      : firstScreenAfterSignup(nextPath, clubPath),
    growthTableCode: pendingGrowthTable,
    growthReturnHref: pendingGrowthReturnHref,
  });

  const handleVerifyCode = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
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
      // The code signs this browser in: the opening starts now and is awaited
      // before any first screen is drawn.
      const firstOpening = playFirstSignInOpening(data?.user?.id);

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
      if (typeof reportSignInDevice === 'function') reportSignInDevice(data?.session?.access_token);
      const redeemCodes = data?.session?.access_token && data?.user?.id
        ? Promise.all([
            redeemPendingSignupCodes({ accessToken: data.session.access_token, userId: data.user.id }),
            redeemGrowthOffers({ accessToken: data.session.access_token, ...((data.user?.user_metadata?.referral_player_number || data.user?.user_metadata?.arena_invite_code) ? { storage: null } : {}) }),
            typeof claimPendingCommanderInvite === 'function'
              ? claimPendingCommanderInvite(data.session.access_token)
              : Promise.resolve(null),
          ])
        : Promise.resolve([null, null, null]);
      const rawVerifyRedirect = Array.isArray(router.query?.redirect)
        ? router.query.redirect[0]
        : router.query?.redirect || (Array.isArray(router.query?.next) ? router.query.next[0] : router.query?.next);
      if (typeof rememberPromoSignupToken === 'function') {
        const rawVerifyPt = Array.isArray(router.query?.pt) ? router.query.pt[0] : router.query?.pt;
        rememberPromoSignupToken(rawVerifyPt || data?.user?.user_metadata?.promo_signup_token);
      }
      const [, redeemResults, clubNext] = await Promise.all([
        fetchPlayerNumber(),
        redeemCodes,
        resolveSignupClubPath(data?.session, rawVerifyRedirect),
      ]);
      const commanderClaimDest = resolveCommanderClaimProfileDest(Array.isArray(redeemResults) ? redeemResults[2] : null);
      const next = commanderClaimDest || signupContinueNext(clubNext, data?.user?.user_metadata);
      await firstOpening;
      setSignupClubPath(next);
      setStep('success');
      const rawOtpUnlock = Array.isArray(router.query?.unlock) ? router.query.unlock[0] : router.query?.unlock;
      if (typeof promotePendingSeoUnlock === 'function') {
        promotePendingSeoUnlock(rawOtpUnlock);
      }
      emitOtpSignupConversion(data);
      if (clubReferral) {
        setClubCompletion(buildClubVerifyCompletion(next));
      } else if (pendingGrowthTable) {
        setSocialCompletion(buildGrowthVerifyCompletion(commanderClaimDest, next, clubNext));
      } else {
        window.location.replace(commanderClaimDest
          ? `/hub/verify-phone?welcome=1&next=${encodeURIComponent(next || CLUB_LOBBY_PATH)}`
          : firstScreenAfterSignup(next, clubNext, data?.user?.user_metadata));
      }
    } catch (err) {
      console.warn('Verification error:', err);
      setHandingOff(false);
      setError(err.message || 'Invalid Verification Code. Please Try Again.');
    } finally {
      setVerifying(false);
    }
  };

  useEffect(() => {
    if (step !== 'email_pending') {
      lastAutoSubmittedCodeRef.current = '';
      return;
    }
    if (!verifying && isEmailVerificationCode(verificationCode) && lastAutoSubmittedCodeRef.current !== verificationCode) {
      lastAutoSubmittedCodeRef.current = verificationCode;
      handleVerifyCode();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, verificationCode, verifying]);

  const promoPlayThroughTerms = PROMO_CHIP_RULES;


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
  if (aliasStatus !== 'available') profileMissing.push('Available Poker Alias');
  if (requireAvatarChoice && !formData.avatarUrl) profileMissing.push('Poker Avatar');
  if (!ageConfirmed) profileMissing.push('18+ Confirmation');

  const firstFieldRef = useRef(null);
  useEffect(() => {
    if (focusStepRef.current) {
      firstFieldRef.current?.focus();
      focusStepRef.current = false;
    }
  }, [formStep]);

  const goToFormStep = (nextStep) => {
    setAliasResult(null);
    setError('');
    setErrorDetail(null);
    focusStepRef.current = true;
    setFormStep(nextStep);
  };
  const continueToProfile = async (event) => {
    event.preventDefault();
    const isActiveSessionBusy = typeof activeSessionBusy !== 'undefined' && Boolean(activeSessionBusy);
    const currentActiveSession = typeof activeSessionAccount !== 'undefined' ? activeSessionAccount : null;
    const isSocialProfileStep = typeof socialStep !== 'undefined' && Boolean(socialStep);
    if (loading || continuing || oauthLoading || referralEntry.initializing || isActiveSessionBusy) return;
    if (currentActiveSession && !isSocialProfileStep) {
      setError(`You Are Already Signed In As ${currentActiveSession.displayIdentity}. Tap "Continue As ${currentActiveSession.displayIdentity}" Above, Or Sign Out First.`);
      if (typeof document !== 'undefined') {
        document.getElementById('signup-active-session-guard')?.scrollIntoView?.({ behavior: 'smooth', block: 'nearest' });
      }
      return;
    }
    setStep1Attempted(true);
    setInfoNotice('');
    setFieldBlur({ email: true, password: true });
    if (accountMissing.length) {
      setError(`Still Needed: ${accountMissing.join(', ')}`);
      if (typeof document !== 'undefined') {
        const firstMissingId = !formData.firstName.trim() ? fid('first-name')
          : !formData.lastName.trim() ? fid('last-name')
            : !isValidEmail(formData.email.trim()) ? fid('email')
              : fid('password');
        const el = document.getElementById(firstMissingId);
        if (el && typeof el.focus === 'function') el.focus();
      }
      return;
    }
    if (referralEntry.hasInput && !(referralEntry.locked && referralEntry.referral)) {
      setContinuing(true);
      try {
        await referralEntry.verify();
      } catch (failure) {
        setError(failure.message);
        return;
      } finally {
        setContinuing(false);
      }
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
        {(() => {
          const repair = typeof needsEmailRepair === 'function' && formData.email.trim().includes('@')
            ? needsEmailRepair(formData.email)
            : null;
          if (repair?.needsRepair && repair?.suggestion) {
            return (
              <p id={fid('email-error')} className="bridge-feedback signup-email-typo-pill" role="alert" data-testid="signup-email-typo-pill">
                Did You Mean{' '}
                <button
                  type="button"
                  className="bridge-link"
                  data-testid="signup-email-typo-fix-btn"
                  onClick={() => {
                    setFormData((prev) => ({ ...prev, email: repair.suggestion }));
                    setError('');
                    if (typeof sendInviteFunnelBeacon === 'function') sendInviteFunnelBeacon('typo_autofix', 'email');
                  }}
                >
                  Use {repair.suggestion} Instead
                </button>
              </p>
            );
          }
          return emailFieldError ? <p id={fid('email-error')} className="bridge-feedback" role="alert">Enter A Valid Email Address</p> : null;
        })()}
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
      {!locationExpanded && formData.city.trim() && ((!formData.outsideUs && formData.state) || (formData.outsideUs && formData.country)) ? (
        <div className="step2-geo-chip" data-testid="step2-geo-chip">
          <span>
            Location: <strong>{formData.city}, {formData.outsideUs ? formData.country : formData.state}</strong>
            {formData.outsideUs ? '' : ' (US)'}
          </span>
          <button
            type="button"
            className="bridge-link"
            data-testid="step2-geo-change-btn"
            onClick={() => { locationTouchedRef.current = true; setLocationExpanded(true); }}
          >
            Change
          </button>
        </div>
      ) : (
        <>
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
        </>
      )}
      <div className="bridge-field">
        <label htmlFor={fid('alias')}>Poker Alias</label>
        <input id={fid('alias')} name="username" type="text" autoComplete="username" autoCapitalize="none"
          spellCheck={false} autoCorrect="off" required minLength={3} maxLength={20} pattern="[A-Za-z0-9_]{3,20}"
          disabled={loading} value={pokerAlias} aria-invalid={aliasStatus === 'taken' || (Boolean(pokerAlias) && aliasStatus === 'format')}
          aria-describedby={fid('alias-status')} onChange={(event) => {
            aliasEditedRef.current = true;
            setAliasResult(null);
            changeField('pokerAlias')(event);
          }} />
        <small id={fid('alias-status')} className="bridge-alias-status" data-status={aliasStatus} role="status" aria-live="polite">
          {aliasStatus === 'available' ? 'Available' : aliasStatus === 'taken' ? 'Not Available'
            : aliasStatus === 'checking' ? 'Checking Availability…' : aliasStatus === 'error'
              ? <>Availability Could Not Be Checked. <button className="bridge-link" type="button"
                onClick={() => { setAliasResult(null); setAliasAttempt((attempt) => attempt + 1); }}>Try Again</button></> : SIGNUP_ALIAS_HINT}
        </small>
        {(() => {
          const verifiedSet = new Set(
            aliasStatus === 'taken' && Array.isArray(aliasResult?.suggestions) ? aliasResult.suggestions : [],
          );
          const clientPicks = typeof buildPokerAliasSuggestions === 'function'
            ? buildPokerAliasSuggestions({
                firstName: formData.firstName,
                lastName: formData.lastName,
                takenAlias: aliasStatus === 'taken' ? pokerAlias : '',
              })
            : [];
          const suggestions = [...verifiedSet];
          for (const alt of clientPicks) {
            if (!verifiedSet.has(alt) && suggestions.length < 4) suggestions.push(alt);
          }
          if (!suggestions.length || (aliasStatus === 'available' && pokerAlias)) return null;
          return (
            <div className="signup-alias-suggestions" data-testid="signup-alias-suggestions">
              <span className="signup-alias-suggestions-label">Quick Picks:</span>
              {suggestions.map((alt) => (
                <button
                  key={alt}
                  type="button"
                  className="signup-alias-pill"
                  data-testid={`signup-alias-pill-${alt}`}
                  onClick={() => {
                    aliasEditedRef.current = true;
                    setAliasResult(verifiedSet.has(alt) ? { alias: alt, account: socialUserId, status: 'available', suggestions: [] } : null);
                    setError('');
                    setFormData((prev) => ({ ...prev, pokerAlias: alt }));
                  }}
                >
                  {alt}
                </button>
              ))}
            </div>
          );
        })()}
      </div>
      <fieldset className="bridge-signup-group signup-avatar-fieldset" data-testid="signup-avatar-picker">
        <legend>{keepsAvatar ? 'Keep Your Poker Avatar, Or Pick A New One' : 'Choose Your Poker Avatar'}</legend>
        <div className="signup-avatar-grid" role="radiogroup" aria-label="Choose Your Poker Avatar">
          {avatarOptions.map((opt) => {
            const selected = formData.avatarUrl === opt.url;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`signup-avatar-btn${selected ? ' is-selected' : ''}`}
                data-testid={`signup-avatar-${opt.id}`}
                onClick={() => { setError(''); setFormData((prev) => ({ ...prev, avatarUrl: opt.url })); }}
              >
                <img src={opt.url} alt={opt.label} className="signup-avatar-img" loading="lazy" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>
      </fieldset>
      {!socialStep && Boolean(formData.promoCode) && <div className="bridge-field">
        <small role="status">{promoChecking ? 'Checking Your Offer…' : promoError || (promoValid ?
          `Promo Code Accepted${promoDetails?.description ? ` · ${promoDetails.description}` : ''}` : '')}</small>
        {promoValid && <small>{promoPlayThroughTerms}</small>}
      </div>}
      <div className="bridge-check">
        <input id={fid('terms')} type="checkbox" required checked={ageConfirmed} onChange={(event) => setAgeConfirmed(event.target.checked)} />
        <label htmlFor={fid('terms')}>I Am 18 Or Older And Agree To The <a className="bridge-link" href="/terms" target="_blank" rel="noopener noreferrer">Terms Of Service</a>.</label>
      </div>
    </>
  );

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────
  const signupOgDescription = 'Create A Free Smarter.Poker Account For GTO Training, Private Poker Clubs, Live Venues & Bankroll Tools. Free To Play, No Real-Money Gambling.';
  const signupOgAlt = 'Create Your Free Smarter.Poker Account';

  // Signed in and on the way to the first screen: the opening, then a plain
  // cover. The form and the old success card are not drawn at all, so neither
  // can show behind, between or after them. The form's values are state, so a
  // failed signup brings it back filled in.
  // Until Step 2 knows its account it draws nothing either: the opening may be due.
  const findingAccount = socialStep && !socialUserId && !socialLookupError;
  if ((handingOff || findingAccount) && !clubCompletion && !socialCompletion) {
    return (
      <>
        {OpeningComponent}
        <div data-testid="signup-handoff-cover" aria-busy="true" style={{ position: 'fixed', inset: 0, zIndex: OPENING_Z_INDEX - 1, background: '#020306' }} />
      </>
    );
  }

  return (
    <>
      {OpeningComponent}
      {typeof Head === 'function' && (
        <Head>
          <link rel="preconnect" href="https://www.facebook.com" />
          <link rel="preconnect" href="https://graph.facebook.com" />
          <link rel="preconnect" href="https://kuklfnapbkmacvwxktbh.supabase.co" />
        </Head>
      )}
      <SEOHead
        title="Create Account - Smarter.Poker"
        description="Create A Free Smarter.Poker Account: GTO Training, Private Poker Clubs In Poker Arena, Live Poker Room Waitlists, Home Games, Trivia And A Bankroll Manager. Free To Play, No Real-Money Gambling."
        noindex
        ogDescription={signupOgDescription}
        ogImageAlt={signupOgAlt}
        canonical="/auth/signup"
      />
      <ArenaInviteBanner show={arenaInviteOffer} />

      <ExistingAccountDialog open={existingAccount} onClose={() => setExistingAccount(false)} onSignIn={signInToExistingAccount} clubName={clubReferral ? clubDisplayName : ''} adOffer={clubReferral?.adOffer || null} />
      {clubCompletion ? (
        <BridgeAuthShell title={`Welcome To ${clubCompletion.clubName}!`}>
          <div className="club-invite-complete" data-testid="club-invite-complete">
            <p className="club-invite-complete-eyebrow">Smarter.Poker · {clubCompletion.clubName}</p>
            <p className="club-invite-complete-sub">Your Smarter.Poker Account Is Ready. Here Is Your Username:</p>
            <div className="club-invite-status-strip" data-testid="club-invite-status-strip">
              <span>1. Account Ready</span>
              <span>2. {clubCompletion.clubName} Linked</span>
              <span>3. Host {hostShortName} Notified</span>
            </div>
            <div className="club-invite-username-box">
              <span className="club-invite-username-label">Your Poker Username</span>
              <strong className="club-invite-username" data-testid="club-invite-username">{clubCompletion.alias}</strong>
              <div className="club-invite-username-actions">
                <button
                  type="button"
                  className="club-invite-copy-btn"
                  onClick={() => {
                    try {
                      const writePromise = navigator.clipboard?.writeText(clubCompletion.alias);
                      if (writePromise && typeof writePromise.then === 'function') {
                        writePromise.then(() => {
                          setCopiedAlias(true);
                          if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                          copyTimerRef.current = setTimeout(() => setCopiedAlias(false), 2500);
                        }).catch(() => { /* clipboard permission denied */ });
                      }
                    } catch {
                      /* clipboard unavailable */
                    }
                  }}
                >
                  {copiedAlias ? 'Copied!' : 'Copy Username'}
                </button>
                {(() => {
                  const hostMessageText = clubPromo
                    ? clubPromo.smsBody(clubCompletion.alias)
                    : `Hey ${hostShortName}, my Smarter.Poker username is ${clubCompletion.alias}!`;
                  return hostDmRecipientId ? (
                    <a
                      className="club-invite-dm-btn"
                      data-testid="club-invite-dm-btn"
                      href={`/hub/messenger?recipientId=${encodeURIComponent(hostDmRecipientId)}&recipientName=${encodeURIComponent(hostDisplayName || hostShortName)}&draft=${encodeURIComponent(hostMessageText)}`}
                    >
                      Message {hostShortName} On Smarter.Poker
                    </a>
                  ) : null;
                })()}
              </div>
            </div>
            <p className="club-invite-ticket-line" data-testid="club-invite-ticket-line">
              {clubPromo ? clubPromo.completionTicketLine : `Share This Username With ${clubCompletion.hostName}.`}
            </p>
            {clubCompletion.notice && <p className="bridge-feedback" role="status">{clubCompletion.notice}</p>}
            <a className="bridge-primary club-invite-continue" href={clubCompletion.next}>
              Continue To {clubCompletion.clubName}
            </a>
          </div>
          <style jsx>{`
            .club-invite-complete { display: grid; gap: 16px; text-align: center; }
            .club-invite-complete-eyebrow { margin: 0; font-size: 12px; font-weight: 700; letter-spacing: .12em; text-transform: uppercase; color: #7fd4ff; }
            .club-invite-complete-sub { margin: 0; color: #d8e5f2; font-size: 15px; }
            .club-invite-status-strip {
              display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 10px;
              font-size: 12px; font-weight: 700; color: #b7ebff;
            }
            .club-invite-status-strip span {
              padding: 4px 10px; border-radius: 999px;
              background: rgba(56, 189, 248, 0.14); border: 1px solid rgba(56, 189, 248, 0.35);
            }
            .club-invite-username-box {
              display: grid; gap: 8px; padding: 18px 16px; border-radius: 12px;
              background: linear-gradient(155deg, rgba(79, 197, 255, 0.14), rgba(10, 24, 38, 0.92));
              border: 1.5px solid rgba(79, 197, 255, 0.55);
              box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
            }
            .club-invite-username-label { font-size: 12px; text-transform: uppercase; letter-spacing: .1em; color: #7fd4ff; font-weight: 700; }
            .club-invite-username { font-size: clamp(26px, 7vw, 38px); line-height: 1.1; color: #ffffff; letter-spacing: -.01em; overflow-wrap: anywhere; }
            .club-invite-username-actions {
              display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 4px;
            }
            .club-invite-copy-btn, .club-invite-sms-btn, .club-invite-dm-btn {
              display: inline-flex; align-items: center; justify-content: center;
              padding: 10px 18px; min-height: 44px; border-radius: 999px;
              font-weight: 700; font-size: 13.5px; cursor: pointer; text-decoration: none;
            }
            .club-invite-copy-btn {
              border: 1px solid rgba(79, 197, 255, 0.6);
              background: rgba(79, 197, 255, 0.16); color: #dff4ff;
            }
            .club-invite-dm-btn {
              border: 1px solid rgba(52, 211, 153, 0.7);
              background: rgba(16, 185, 129, 0.24); color: #ecfdf5;
            }
            .club-invite-sms-btn {
              border: 1px solid rgba(79, 197, 255, 0.65);
              background: rgba(18, 158, 210, 0.24); color: #e8f8ff;
            }
            .club-invite-ticket-line {
              margin: 0; padding: 12px 14px; border-radius: 8px;
              background: rgba(255, 255, 255, 0.05); border: 1px solid rgba(139, 215, 255, 0.25);
              color: #eef6ff; font-size: 15px; font-weight: 600; line-height: 1.45;
            }
            .club-invite-continue { text-align: center; text-decoration: none; }
          `}</style>
        </BridgeAuthShell>
      ) : socialCompletion ? (
        <BridgeAuthShell title={socialCompletion.growthTableCode ? `Table ${socialCompletion.growthTableCode} Linked` : 'Profile Complete'}>
          <p className="bridge-feedback" role="status">{socialCompletion.notice}</p>
          {socialCompletion.growthTableCode && socialCompletion.growthReturnHref ? (
            <div style={{ display: 'grid', gap: 10 }}>
              <a
                className="bridge-primary"
                data-testid="growth-table-return-cta"
                href={socialCompletion.growthReturnHref}
                style={{ textAlign: 'center', textDecoration: 'none' }}
              >
                Return To Live Table {socialCompletion.growthTableCode}
              </a>
              <a
                className="bridge-link"
                href={socialCompletion.next}
                style={{ textAlign: 'center', fontSize: 13.5 }}
              >
                Continue To Smarter.Poker Hub
              </a>
            </div>
          ) : (
            <a className="bridge-primary" href={socialCompletion.next}>Continue</a>
          )}
        </BridgeAuthShell>
      ) : step === 'info' ? (
        <BridgeAuthShell
          title={
            clubReferral
              ? (formStep === 1 ? `Join ${clubDisplayName} On Smarter.Poker` : `Step 2: Join ${clubDisplayName}`)
              : (formStep === 1 ? ((!homeGameIntent && campaignCopy?.headline) || 'Create Free Account') : 'Profile Details')
          }
          step={formStep}
        >
          {!socialStep && activeSessionAccount && (
            <div
              id="signup-active-session-guard"
              role="region"
              aria-label="Already Signed In Account Guard"
              data-testid="signup-active-session-guard"
              style={{
                marginBottom: 16,
                padding: '15px 16px',
                borderRadius: 12,
                background: 'linear-gradient(145deg, rgba(14, 116, 144, 0.28) 0%, rgba(15, 23, 42, 0.96) 100%)',
                border: '1.5px solid #38bdf8',
                boxShadow: '0 10px 26px rgba(2, 6, 23, 0.45)',
                display: 'grid',
                gap: 10,
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#7dd3fc' }}>
                Already Signed In
              </div>
              <div style={{ fontSize: 15, fontWeight: 800, color: '#ffffff', lineHeight: 1.35 }}>
                {`Signed In As ${activeSessionAccount.displayIdentity}`}
              </div>
              {activeSessionAccount.handle && activeSessionAccount.email && (
                <div style={{ fontSize: 12.5, color: '#bae6fd', fontWeight: 600 }}>
                  {activeSessionAccount.email}
                </div>
              )}
              <p style={{ margin: 0, fontSize: 13, color: '#cbd5e1', lineHeight: 1.45 }}>
                {activeSessionAccount.phoneVerified
                  ? 'Continue With Your Current Account To Keep Your Club Invite, Chips, And Diamonds In One Place.'
                  : 'Continue With Your Current Account To Verify Your Phone And Claim Your Free Welcome Rewards.'}
              </p>
              <button
                type="button"
                data-testid="signup-continue-as-existing"
                disabled={activeSessionBusy}
                onClick={handleContinueAsActiveSession}
                style={{
                  width: '100%',
                  minHeight: 46,
                  padding: '11px 16px',
                  borderRadius: 9,
                  border: 0,
                  background: '#38bdf8',
                  color: '#06121f',
                  fontWeight: 800,
                  fontSize: 14.5,
                  cursor: activeSessionBusy ? 'wait' : 'pointer',
                }}
              >
                {activeSessionBusy ? 'Continuing...' : `Continue As ${activeSessionAccount.displayIdentity}`}
              </button>
              <button
                type="button"
                data-testid="signup-signout-for-separate-account"
                disabled={activeSessionBusy}
                onClick={handleSignOutForSeparateAccount}
                style={{
                  width: '100%',
                  minHeight: 40,
                  padding: '8px 12px',
                  borderRadius: 9,
                  border: '1px solid rgba(148, 163, 184, 0.45)',
                  background: 'transparent',
                  color: '#cbd5e1',
                  fontWeight: 600,
                  fontSize: 12.5,
                  cursor: activeSessionBusy ? 'not-allowed' : 'pointer',
                }}
              >
                Sign Out To Create A Separate Account
              </button>
            </div>
          )}
          {homeGameIntent && rawClubReferral && (
            <p className="bridge-feedback">Your {rawClubReferral.clubName || 'Club'} Referral Remains Linked. You Will Return To Home Games.</p>
          )}
          <RedditWelcomeBanner show={redditOffer} />
          {!clubReferral && pendingGrowthTable && (
            <div
              data-testid="growth-table-signup-banner"
              style={{
                marginBottom: 14,
                padding: '13px 15px',
                borderRadius: 10,
                background: 'linear-gradient(145deg, rgba(8, 17, 33, 0.96) 0%, rgba(16, 185, 129, 0.14) 52%, rgba(29, 78, 216, 0.2) 100%)',
                border: '1px solid rgba(52, 211, 153, 0.45)',
                boxShadow: 'inset 0 1px 0 rgba(203, 213, 225, 0.14), 0 8px 20px rgba(2, 6, 23, 0.32)',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#34d399', marginBottom: 4 }}>
                Live Table &amp; Season Standings Pass
              </div>
              <div style={{ fontSize: 14.5, fontWeight: 800, color: '#f8fafc', lineHeight: 1.35, marginBottom: 6 }}>
                {pendingGrowthPlayer
                  ? `Claim Career Stats & Standings For ${pendingGrowthPlayer} On Table ${pendingGrowthTable}`
                  : `Save Your Seat, Live Blind Alerts & Standings For Table ${pendingGrowthTable}`}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 12, color: '#cbd5e1' }}>
                  Finish Your Free Account Below To Link Your Seat Automatically.
                </span>
                <a
                  href={pendingGrowthReturnHref}
                  data-testid="growth-table-banner-return-link"
                  style={{ fontSize: 12.5, fontWeight: 700, color: '#38bdf8', textDecoration: 'none' }}
                >
                  Return To Table {pendingGrowthTable}
                </a>
              </div>
            </div>
          )}
          {!clubReferral && !redditOffer && !socialStep && formStep === 1 && (() => {
            const rawSrc = String(Array.isArray(router.query?.src) ? router.query.src[0] : (router.query?.src || '')).toLowerCase();
            const rawUnlock = String(Array.isArray(router.query?.unlock) ? router.query.unlock[0] : (router.query?.unlock || '')).toLowerCase();
            const key = rawUnlock || rawSrc;
            if (!key && !homeGameIntent) return null;
            let badge = 'Free Smarter.Poker Account';
            let headline = 'Unlock Your Free Poker Tools & 500 Free Diamonds';
            let subline = 'Free To Join. Live Venues, Free Training Levels & KINGS CLUB.';
            if (homeGameIntent) {
              badge = 'Club Commander Home Games';
              headline = wantsToHost ? 'Host A Home Game' : 'Continue To Home Games';
              subline = wantsToHost ? HOME_GAME_PRICE : 'Maps Show A General Area Only. Contact The Host Directly For The Address.';
            } else if (key.includes('kings-club')) {
              badge = 'KINGS CLUB Access';
              headline = 'Join KINGS CLUB Free & Unlock 500 Free Diamonds';
              subline = 'Finish Your Free Account Below To Enter Live Cash & Tournament Tables.';
            } else if (key.includes('poker-rooms') || key.includes('live-venue') || key.includes('geo-near-you')) {
              badge = 'Live Poker Rooms';
              headline = 'Save Favorite Poker Rooms & Live Schedules Free';
              subline = 'Track Listed U.S. Cardrooms, Nightly Guarantees & Claim 500 Free Diamonds.';
            } else if (key.includes('series') || key.includes('tournament')) {
              badge = 'Tournament Schedules';
              headline = 'Unlock Free 2027 Series & Nightly Tournament Alerts';
              subline = 'Save Custom Schedules, Sync Calendar Feeds & Claim 500 Free Diamonds.';
            } else if (key.includes('tool') || key.includes('calc') || key.includes('solver') || key.includes('spot')) {
              badge = 'GTO & Poker Tools';
              headline = 'Save Your Poker Odds, ICM & Daily GTO Spots Free';
              subline = 'Save Your Hands, Play The Free Training Levels & Claim 500 Free Diamonds.';
            } else if (key.includes('freeroll')) {
              badge = 'Free Poker Access';
              headline = 'Unlock Free Poker Freerolls & 500 Free Diamonds';
              subline = 'Join Daily Freerolls, Play KINGS CLUB & Track Your Progress Free.';
            }
            return (
              <div
                data-testid="signup-organic-unlock-context"
                style={{
                  marginBottom: 14,
                  padding: '12px 14px',
                  borderRadius: 8,
                  background: 'linear-gradient(135deg, rgba(14, 116, 144, 0.2), rgba(15, 23, 42, 0.92))',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                }}
              >
                <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.07em', textTransform: 'uppercase', color: '#38bdf8', marginBottom: 4 }}>
                  {badge}
                </div>
                <div style={{ fontSize: 15, fontWeight: 800, color: '#f8fafc', marginBottom: 3 }}>
                  {headline}
                </div>
                <div style={{ fontSize: 12.5, color: '#cbd5e1', lineHeight: 1.4 }}>
                  {subline}
                </div>
              </div>
            );
          })()}
          {clubReferral && (
            <div className="club-invite-brand" data-testid="club-invite-brand-card">
              <div className="club-invite-brand-top">
                {clubReferral.clubLogoUrl && !failedClubLogo ? (
                  <img
                    src={clubReferral.clubLogoUrl}
                    alt={`${clubDisplayName} Logo`}
                    className="club-invite-logo"
                    onError={() => setFailedClubLogo(true)}
                  />
                ) : (
                  <div className="club-invite-logo club-invite-logo--fallback" aria-hidden="true">{clubInitials}</div>
                )}
                <div className="club-invite-brand-copy">
                  <span className="club-invite-eyebrow">Smarter.Poker · {clubDisplayName}</span>
                  {clubPromo?.offerBadge && (
                    <span className="club-invite-offer-badge" data-testid="club-invite-offer-badge">
                      {clubPromo.offerBadge}
                    </span>
                  )}
                  <p className="club-invite-promise">
                    {clubPromo?.step1Promise || `Finish Your Free Smarter.Poker Account Below To Join ${clubDisplayName}.`}
                  </p>
                </div>
              </div>
              {(clubPromo?.figureLines?.length > 0 || initialClubPulse?.memberCount > 0) && (
                <div className="club-invite-figures" data-testid="club-invite-social-proof">
                  {(clubPromo?.figureLines || []).map((line) => (
                    <span key={line} className="club-invite-figure-chip">{line}</span>
                  ))}
                  {initialClubPulse?.memberCount > 0 && !(clubPromo?.figureLines || []).some((l) => /member/i.test(l)) && (
                    <span className="club-invite-figure-chip" data-testid="club-invite-live-members">
                      {initialClubPulse.memberCount.toLocaleString()} Club Members
                    </span>
                  )}
                </div>
              )}
              <div className="club-invite-host" data-testid="club-invite-host">
                {clubReferral.inviterAvatarUrl && !failedHostAvatar ? (
                  <img
                    src={clubReferral.inviterAvatarUrl}
                    alt={hostDisplayName}
                    className="club-invite-host-avatar"
                    onError={() => setFailedHostAvatar(true)}
                  />
                ) : (
                  <div className="club-invite-host-avatar club-invite-host-avatar--fallback" aria-hidden="true">{hostInitials}</div>
                )}
                <div className="club-invite-host-meta">
                  <strong>Invited By {hostDisplayName}</strong>
                  <span>Your {clubDisplayName} Host &amp; Agent</span>
                </div>
              </div>
              {initialNextTournament?.name && (
                <p className="club-invite-next-tournament" data-testid="club-invite-next-tournament">
                  Next Featured Tournament: <strong>{initialNextTournament.name}</strong>
                  {initialNextTournament.guaranteedPrize > 0 ? ` (${initialNextTournament.guaranteedPrize.toLocaleString()} GTD)` : ''}
                </p>
              )}
              <p className="club-invite-step-note" data-testid="club-invite-step-note">
                {formStep === 1 ? clubPromo?.step1Subline : clubPromo?.step2Subline}
              </p>
              <p className="club-invite-trust-strip" data-testid="signup-trust-strip">
                {clubPromo?.trustLine || 'Free Account · No Card Needed · 18+ · No Real-Money Gambling'}
              </p>
            </div>
          )}
          {formStep === 1 && !clubReferral && !homeGameIntent && campaignCopy && !router.query?.unlock && (
            <p className="bridge-feedback" data-testid="signup-campaign-context">
              <strong>{campaignCopy.eyebrow}:</strong> {campaignCopy.detail}
            </p>
          )}
          {!homeGameIntent && router.query?.unlock && <p className="bridge-feedback" data-testid="signup-unlock-context">{formatUnlockPromise(router.query.unlock)}</p>}
          {infoNotice && <p className="bridge-feedback club-invite-info-notice" role="status" data-testid="signup-info-notice">{infoNotice}</p>}
          {prefillApplied && formStep === 1 && (
            <div className="bridge-feedback club-invite-info-notice" role="status" data-testid="signup-prefill-notice">
              <strong>
                Almost Done{formData.firstName ? `, ${formData.firstName.trim()}` : ''}! Your Facebook Details Are Already Filled In.
              </strong>
              <p style={{ margin: '4px 0 6px' }}>
                We Pre-Filled Your Name{formData.email ? ', Email' : ''}{prefillPhoneSaved ? ' & Phone' : ''} From Facebook - No Re-Typing Needed. Tap{' '}
                <strong>Continue With Facebook</strong> Below For 1-Click Account Creation, Or{' '}
                <button
                  type="button"
                  className="bridge-link"
                  data-testid="signup-prefill-jump-password"
                  onClick={() => handleFocusEmailOrPhoneSignup({ skipBeacon: true })}
                >
                  Choose A Password Below
                </button>{' '}
                To Finish Creating Your Account.
              </p>
            </div>
          )}
          {formStep === 1 && recentSignupHint && (
            <div className="bridge-feedback club-invite-info-notice" role="status" data-testid="signup-returning-device-hint">
              <strong>Already Created An Account On This Device?</strong>{' '}
              <span>
                You Recently Started Signing Up With {recentSignupHint.providerLabel}
                {recentSignupHint.maskedAlias ? ` (${recentSignupHint.maskedAlias})` : ''}. Sign In Instead So You Keep Your Free Bonus Eligibility.
              </span>{' '}
              <button type="button" className="bridge-link" data-testid="signup-returning-device-signin" onClick={signInToExistingAccount}>
                Sign In To Your Account
              </button>{' '}
              ·{' '}
              <button type="button" className="bridge-link" data-testid="signup-returning-device-dismiss" onClick={dismissRecentSignupHint}>
                Dismiss
              </button>
            </div>
          )}
          {formStep === 1 && (() => {
            const facebookFirst = clubReferral ? Boolean(iabInfo.googleBlocked) : promoteFacebook;
            return (
              <>
                <div className="bridge-providers" data-facebook-first={facebookFirst ? 'true' : 'false'}>
                  {facebookFirst ? (
                    <>
                      <button type="button" className="bridge-provider bridge-facebook" data-testid="signup-mobile-facebook-cta" disabled={Boolean(oauthLoading) || loading || referralEntry.initializing}
                        onClick={() => { sendInviteFunnelBeacon('oauth_tap', 'facebook'); handleOAuthSignIn('facebook'); }}>
                        <span className="bridge-provider-mark" aria-hidden="true" />
                        {oauthLoading === 'facebook'
                          ? 'Connecting To Facebook…'
                          : iabInfo?.googleBlocked
                            ? `Continue With Facebook (1-Click - Fastest In ${iabInfo.appName || 'App'})`
                            : 'Continue With Facebook - 1-Click Account'}
                      </button>
                      {(iabInfo?.isMetaIAB || promoteFacebook) && (
                        <p className="signup-iab-google-note" data-testid="signup-facebook-oneclick-note" style={{ marginTop: 2, marginBottom: 6 }}>
                          Uses Your Facebook Name &amp; Email Automatically - 1 Click, No Form To Re-Enter.
                        </p>
                      )}
                      {!iabInfo?.googleBlocked ? (
                        <button
                          type="button"
                          className="bridge-provider bridge-google"
                          disabled={Boolean(oauthLoading) || loading || referralEntry.initializing}
                          onClick={() => { sendInviteFunnelBeacon('oauth_tap', 'google'); handleOAuthSignIn('google'); }}
                        >
                          <span className="bridge-provider-mark" aria-hidden="true" />
                          {oauthLoading === 'google' ? 'Connecting To Google…' : 'Continue With Google'}
                        </button>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="bridge-provider bridge-email-fast"
                            data-testid="signup-iab-email-phone-cta"
                            disabled={Boolean(oauthLoading) || loading || referralEntry.initializing}
                            onClick={() => handleFocusEmailOrPhoneSignup()}
                          >
                            {clubReferral && !prefillApplied
                              ? 'Continue With Phone Or Email (Fastest Here)'
                              : 'Continue With Email (Works Right Here)'}
                          </button>
                          <p className="signup-iab-google-note" data-testid="signup-iab-google-demoted">
                            Google Sign-In (Requires Safari / Chrome) Is Disabled Inside {iabInfo.appName || 'In-App'} Browsers. Use Facebook Or Email/Phone Above, Or{' '}
                            <button
                              type="button"
                              className="bridge-link"
                              data-testid="signup-iab-google-copy-fallback"
                              onClick={handleCopySignupLink}
                            >
                              {linkCopied ? 'Link Copied For Safari / Chrome' : 'Copy Link For Safari Or Chrome'}
                            </button>
                          </p>
                        </>
                      )}
                    </>
                  ) : (
                    <>
                      {!iabInfo?.googleBlocked ? (
                        <button type="button" className="bridge-provider bridge-google" disabled={Boolean(oauthLoading) || loading || referralEntry.initializing}
                          onClick={() => { sendInviteFunnelBeacon('oauth_tap', 'google'); handleOAuthSignIn('google'); }}>
                          <span className="bridge-provider-mark" aria-hidden="true" />
                          {oauthLoading === 'google' ? 'Connecting To Google…' : 'Continue With Google'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="bridge-provider bridge-email-fast"
                          data-testid="signup-iab-email-phone-cta"
                          disabled={Boolean(oauthLoading) || loading || referralEntry.initializing}
                          onClick={() => handleFocusEmailOrPhoneSignup()}
                        >
                          Continue With Email (Works Right Here)
                        </button>
                      )}
                      <button type="button" className="bridge-provider bridge-facebook" data-testid="signup-mobile-facebook-cta" disabled={Boolean(oauthLoading) || loading || referralEntry.initializing}
                        onClick={() => { sendInviteFunnelBeacon('oauth_tap', 'facebook'); handleOAuthSignIn('facebook'); }}>
                        <span className="bridge-provider-mark" aria-hidden="true" />
                        {oauthLoading === 'facebook'
                          ? 'Connecting To Facebook…'
                          : promoteFacebook
                            ? 'Continue With Facebook - 1-Click Account'
                            : 'Continue With Facebook'}
                      </button>
                      {promoteFacebook && (
                        <p className="signup-iab-google-note" data-testid="signup-facebook-oneclick-note" style={{ marginTop: 2, marginBottom: 6 }}>
                          Uses Your Facebook Name &amp; Email Automatically - 1 Click, No Form To Re-Enter.
                        </p>
                      )}
                    </>
                  )}
                </div>
                {iabInfo?.isMetaIAB && (() => {
                  const escapeUrl = resolveEscapeSignupUrl();
                  const androidChromeHref = iabInfo.isAndroid && typeof buildAndroidChromeIntentUrl === 'function'
                    ? buildAndroidChromeIntentUrl(escapeUrl)
                    : '';
                  return (
                    <>
                      <p className="bridge-foot" data-testid="signup-iab-returning-shortcut" style={{ marginTop: 4, marginBottom: 8 }}>
                        Already Have An Account?{' '}
                        <button
                          type="button"
                          className="bridge-link"
                          disabled={Boolean(oauthLoading) || loading}
                          onClick={() => handleOAuthSignIn('facebook')}
                        >
                          Sign In With Facebook In One Tap
                        </button>
                      </p>
                      <div className="club-invite-iab-banner" data-testid="signup-iab-escape-banner" role="status">
                        <span>
                          {iabInfo.isAndroid
                            ? `Inside ${iabInfo.appName || 'This App'}? Sign Up Above With 1-Click Facebook Or Email Below. Prefer Google? Open In Chrome.`
                            : `Inside ${iabInfo.appName || 'This App'}? Sign Up Above With 1-Click Facebook Or Email Below. Prefer Google? Tap (⋯) And Choose "Open In External Browser" (Safari).`}
                        </span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center' }}>
                          {androidChromeHref && (
                            <a
                              href={androidChromeHref}
                              className="bridge-link"
                              data-testid="signup-iab-open-chrome-btn"
                              style={{ fontWeight: 700 }}
                              onClick={() => {
                                if (typeof sendInviteFunnelBeacon === 'function') {
                                  sendInviteFunnelBeacon('iab_open_chrome_tap', iabInfo.appName || 'android_iab');
                                }
                              }}
                            >
                              Open In Chrome
                            </a>
                          )}
                          <button
                            type="button"
                            className="bridge-link"
                            data-testid="signup-iab-copy-link-btn"
                            onClick={handleCopySignupLink}
                          >
                            {linkCopied ? 'Link Copied' : 'Copy Signup Link'}
                          </button>
                        </div>
                      </div>
                    </>
                  );
                })()}
                {iabInfo?.isInAppBrowser && !iabInfo?.isMetaIAB && (
                  <p className="bridge-foot" data-testid="signup-iab-copy-link" style={{ marginTop: 4, marginBottom: 8 }}>
                    Prefer Safari Or Chrome?{' '}
                    <button
                      type="button"
                      className="bridge-link"
                      data-testid="copy-invite-link-proactive"
                      onClick={handleCopySignupLink}
                    >
                      {linkCopied ? 'Link Copied' : 'Copy Invite Link'}
                    </button>
                  </p>
                )}
                {clubReferral && !prefillApplied && iabInfo?.isMetaIAB && (
                  <div className="signup-route-b-box" data-testid="signup-route-b-phone-match" style={{ marginTop: 10, marginBottom: 6 }}>
                    {routeBStatus === 'matched' ? (
                      <p className="signup-route-b-success" role="status" data-testid="signup-route-b-matched">
                        Found Your Facebook Info. We Filled In Your Name And Email Below - Just Pick A Password.
                      </p>
                    ) : (
                      <>
                        <label className="signup-route-b-label" htmlFor={fid('route-b-phone')}>
                          Just Filled Out Our Facebook Form? Enter Your Phone Number To Pull In Your Name &amp; Email Automatically
                        </label>
                        <div className="signup-route-b-row">
                          <input
                            id={fid('route-b-phone')}
                            type="text"
                            inputMode="tel"
                            autoComplete="tel"
                            placeholder="(555) 123-4567"
                            value={routeBPhone}
                            disabled={routeBBusy}
                            onChange={(e) => { setRouteBPhone(e.target.value); if (routeBStatus) setRouteBStatus(''); }}
                          />
                          <button
                            type="button"
                            className="signup-route-b-btn"
                            data-testid="signup-route-b-submit"
                            disabled={routeBBusy || routeBPhone.replace(/\D/g, '').length < 7}
                            onClick={handleRouteBMatch}
                          >
                            {routeBBusy ? 'Checking…' : 'Autofill'}
                          </button>
                        </div>
                        {routeBStatus === 'not_found' && (
                          <small className="signup-route-b-note" role="status">
                            No Recent Facebook Form Match Found For That Number. Tap Continue With Facebook Above Or Enter Your Details Below.
                          </small>
                        )}
                        {routeBStatus === 'error' && (
                          <small className="signup-route-b-note" role="alert">
                            Enter A Valid 10-Digit Phone Number Or Continue Below.
                          </small>
                        )}
                      </>
                    )}
                  </div>
                )}
                <div className="bridge-divider">Or Use Email</div>
                {clubReferral && !prefillApplied && !iabInfo?.isMetaIAB && (
                  <div className="signup-route-b-box" data-testid="signup-route-b-phone-match">
                    {routeBStatus === 'matched' ? (
                      <p className="signup-route-b-success" role="status" data-testid="signup-route-b-matched">
                        Found Your Facebook Info. We Filled In Your Name And Email Below.
                      </p>
                    ) : (
                      <>
                        <label className="signup-route-b-label" htmlFor={fid('route-b-phone')}>
                          Came From Facebook? Enter Your Phone Number To Autofill Your Name And Email
                        </label>
                        <div className="signup-route-b-row">
                          <input
                            id={fid('route-b-phone')}
                            type="text"
                            inputMode="tel"
                            autoComplete="tel"
                            placeholder="(555) 123-4567"
                            value={routeBPhone}
                            disabled={routeBBusy}
                            onChange={(e) => { setRouteBPhone(e.target.value); if (routeBStatus) setRouteBStatus(''); }}
                          />
                          <button
                            type="button"
                            className="signup-route-b-btn"
                            data-testid="signup-route-b-submit"
                            disabled={routeBBusy || routeBPhone.replace(/\D/g, '').length < 7}
                            onClick={handleRouteBMatch}
                          >
                            {routeBBusy ? 'Checking…' : 'Autofill'}
                          </button>
                        </div>
                        {routeBStatus === 'not_found' && (
                          <small className="signup-route-b-note" role="status">
                            No Recent Facebook Form Match Found For That Number. Just Enter Your Details Below.
                          </small>
                        )}
                        {routeBStatus === 'error' && (
                          <small className="signup-route-b-note" role="alert">
                            Enter A Valid 10-Digit Phone Number Or Continue Below.
                          </small>
                        )}
                      </>
                    )}
                  </div>
                )}
              </>
            );
          })()}
          {socialStep && !socialUserId ? <div className="bridge-feedback" role="status">
            {socialLookupError ? <>Your Session Could Not Be Loaded. <button type="button" className="bridge-link" onClick={() => setSocialLookupAttempt((attempt) => attempt + 1)}>Try Again</button> <a className="bridge-link" href={authSwitchHref('/auth/login', { next: socialNext })}>Sign In</a></> : 'Loading Your Profile…'}
          </div> : <form className="bridge-signup-form" noValidate onSubmit={formStep === 1 ? continueToProfile : socialStep ? finishSocialProfile : handleSignUp}>
            {renderSignupFields()}
            {referralEntry.field}
            {error && (
              <div className="bridge-feedback" role="alert">
                {error}
                {errorDetail && <small>{errorDetail}</small>}
                {iabInfo?.googleBlocked && /Google Sign-In Is Blocked/i.test(String(error)) && (
                  <div style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="bridge-link"
                      data-testid="copy-signup-link-btn"
                      onClick={handleCopySignupLink}
                    >
                      {linkCopied ? 'Link Copied - Paste In Safari Or Chrome' : 'Copy Signup Link To Open In Safari Or Chrome'}
                    </button>
                  </div>
                )}
              </div>
            )}
            <button type="submit" className="bridge-primary" disabled={loading || continuing || Boolean(oauthLoading) || referralEntry.initializing || (formStep === 2 && (!ageConfirmed || aliasStatus !== 'available' || (requireAvatarChoice && !formData.avatarUrl)))}>
              {formStep === 1 ? (continuing ? 'Checking…' : 'Continue') : loading ? 'Saving…' : socialStep ? 'Complete Signup' : 'Create Free Account'}
            </button>
            {formStep === 1 && step1Attempted && accountMissing.length > 0 && !error && (
              <small role="status" className="bridge-signup-hint">Still Needed: {accountMissing.join(', ')}</small>
            )}
            {formStep === 2 && profileMissing.length > 0 && (
              <small role="status" className="bridge-signup-hint">Still Needed: {profileMissing.join(', ')}</small>
            )}
          </form>}
          {formStep === 1 ? (
            <p className="bridge-foot">Already Have An Account? <a className="bridge-link" href={authSwitchHref('/auth/login', router.query)}>Sign In</a></p>
          ) : (
            <div className="bridge-signup-footer">
              {!socialStep && <button type="button" className="bridge-link" disabled={loading} onClick={() => goToFormStep(1)}>Back To Account Details</button>}
              {socialStep && (
                <button
                  type="button"
                  className="bridge-link"
                  data-testid="signup-social-switch-account"
                  disabled={loading}
                  onClick={async () => {
                    try { await supabase.auth.signOut({ scope: 'local' }); } catch { /* best-effort sign-out */ }
                    window.location.assign(authSwitchHref('/auth/login', router.query));
                  }}
                >
                  Already Have An Account Under Another Email? Sign In Instead
                </button>
              )}
              <a className="bridge-link" href="/privacy" target="_blank" rel="noopener noreferrer">Privacy Policy</a>
            </div>
          )}
          <style jsx global>{`
            .club-invite-brand {
              display: grid; gap: 12px; margin: 0 0 16px; padding: 14px 15px; border-radius: 12px;
              background: linear-gradient(155deg, rgba(79, 197, 255, 0.14) 0%, rgba(11, 27, 42, 0.94) 58%, rgba(18, 42, 66, 0.92) 100%);
              border: 1.5px solid rgba(79, 197, 255, 0.48);
              box-shadow: inset 0 1px 0 rgba(214, 240, 255, 0.2), 0 8px 20px rgba(0, 0, 0, 0.28);
            }
            .club-invite-brand-top { display: flex; align-items: center; gap: 12px; }
            .club-invite-logo {
              width: 52px; height: 52px; border-radius: 12px; object-fit: cover; flex: none;
              border: 1.5px solid rgba(79, 197, 255, 0.65); background: #07131f;
            }
            .club-invite-logo--fallback {
              display: flex; align-items: center; justify-content: center;
              font-weight: 800; font-size: 18px; color: #7fd4ff;
              background: linear-gradient(145deg, #1b2d42, #091522);
            }
            .club-invite-brand-copy { display: grid; gap: 4px; min-width: 0; }
            .club-invite-eyebrow {
              font-size: 11px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; color: #7fd4ff;
            }
            .club-invite-promise { margin: 0; font-size: 14px; line-height: 1.4; color: #eef6ff; font-weight: 600; }
            .club-invite-host {
              display: flex; align-items: center; gap: 11px; padding: 10px 12px; border-radius: 9px;
              background: rgba(6, 16, 26, 0.72); border: 1px solid rgba(79, 197, 255, 0.28);
            }
            .club-invite-host-avatar {
              width: 44px; height: 44px; border-radius: 50%; object-fit: cover; flex: none;
              border: 2px solid #7fd4ff; background: #0c1d2e;
            }
            .club-invite-host-avatar--fallback {
              display: flex; align-items: center; justify-content: center;
              font-weight: 800; font-size: 15px; color: #7fd4ff;
            }
            .club-invite-host-meta { display: grid; gap: 2px; min-width: 0; }
            .club-invite-host-meta strong { color: #ffffff; font-size: 14px; line-height: 1.25; }
            .club-invite-host-meta span { color: #7fd4ff; font-size: 12px; font-weight: 600; }
            .club-invite-next-tournament {
              margin: 0; padding: 7px 10px; border-radius: 7px; font-size: 12.5px; line-height: 1.35;
              background: rgba(56, 189, 248, 0.12); border: 1px solid rgba(56, 189, 248, 0.3); color: #dff4ff;
            }
            .club-invite-step-note {
              margin: 0; font-size: 12.5px; line-height: 1.45; color: #c7d9ea;
              padding-top: 8px; border-top: 1px solid rgba(255, 255, 255, 0.1);
            }
            .club-invite-figures {
              display: flex; flex-wrap: wrap; gap: 6px;
            }
            .club-invite-figure-chip {
              font-size: 11.5px; font-weight: 650; color: #dff4ff;
              padding: 4px 9px; border-radius: 999px;
              background: rgba(18, 158, 210, 0.18); border: 1px solid rgba(79, 197, 255, 0.35);
            }
            .club-invite-trust-strip {
              margin: 0; font-size: 11.5px; font-weight: 600; color: #9ec0d8;
              text-align: center; letter-spacing: .01em;
            }
            .club-invite-iab-banner {
              display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px 12px;
              margin: 0 0 12px; padding: 9px 12px; border-radius: 8px;
              background: rgba(18, 42, 66, 0.85); border: 1px solid rgba(79, 197, 255, 0.35);
              color: #d8ebfa; font-size: 12.5px; line-height: 1.4;
            }
            @media (max-width: 520px) {
              .club-invite-brand { gap: 7px; margin: 0 0 10px; padding: 10px 11px; }
              .club-invite-logo { width: 40px; height: 40px; }
              .club-invite-host { padding: 6px 9px; gap: 8px; }
              .club-invite-host-avatar { width: 34px; height: 34px; }
              .club-invite-promise { font-size: 12.5px; line-height: 1.3; }
              .club-invite-figure-chip { font-size: 10.5px; padding: 3px 8px; line-height: 1.25; }
              .club-invite-step-note { font-size: 11.5px; padding-top: 5px; }
            }
            .step2-geo-chip {
              display: flex; align-items: center; justify-content: space-between; gap: 10px;
              padding: 9px 12px; border-radius: 8px; font-size: 13.5px; color: #dcebf8;
              background: rgba(17, 43, 61, 0.72); border: 1px solid rgba(79, 197, 255, 0.35);
            }
            .signup-avatar-grid {
              display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px;
            }
            @media (max-width: 360px) {
              .signup-avatar-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
            }
            .signup-avatar-btn {
              display: flex; flex-direction: column; align-items: center; gap: 4px;
              padding: 6px 4px; min-height: 44px; border-radius: 10px; cursor: pointer;
              background: rgba(10, 22, 36, 0.78); border: 1.5px solid rgba(112, 146, 178, 0.32);
              color: #d4e3f2; font-size: 11px; font-weight: 650; transition: border-color 120ms ease, background 120ms ease;
            }
            .signup-avatar-btn.is-selected {
              border-color: #7fd4ff; background: rgba(79, 197, 255, 0.16); color: #e8f8ff;
              box-shadow: 0 0 0 2px rgba(79, 197, 255, 0.32);
            }
            .signup-avatar-img {
              width: 44px; height: 44px; border-radius: 50%; object-fit: cover; background: #07131f;
            }
            .club-invite-info-notice {
              padding: 10px 12px; border-radius: 8px; background: rgba(79, 197, 255, 0.12);
              border: 1px solid rgba(79, 197, 255, 0.35); color: #dff4ff; font-size: 13.5px;
            }
            .club-invite-offer-badge {
              display: inline-block; margin: 4px 0 2px; padding: 3px 9px; border-radius: 999px;
              font-size: 11px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase;
              color: #bfeaff; background: rgba(79, 197, 255, 0.18); border: 1px solid rgba(79, 197, 255, 0.48);
            }
            .bridge-signup-form { display: grid; gap: 13px; margin: 0; }
            .bridge-signup-form .bridge-field, .bridge-signup-form .bridge-fields { min-width: 0; }
            .bridge-signup-form select { width: 100%; min-width: 0; font-size: 16px; }
            .bridge-signup-form fieldset { padding: 0; margin: 0; border: 0; min-width: 0; }
            .bridge-signup-group legend { color: #e3ebf4; font-size: 14px; font-weight: 650; padding: 0; margin: 0 0 6px; }
            .bridge-signup-sr { position: absolute; width: 1px; height: 1px; padding: 0; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
            .bridge-signup-country { display: flex; gap: 8px; align-items: center; justify-content: center; min-height: 44px; border: 1px solid #40546b; border-radius: 6px; color: #d8e1ec; cursor: pointer; font-size: 14px; }
            .bridge-signup-country:has(input:checked) { border-color: #50c4fc; background: #112b3d; color: #f1faff; }
            .bridge-signup-country input { accent-color: #4fc5ff; width: 15px; height: 15px; margin: 0; }
            .bridge-signup-hint, .bridge-signup-form small { color: #aabed0; font-size: 12px; }
            .bridge-signup-form .bridge-feedback small { display: block; overflow-wrap: anywhere; }
            .bridge-signup-form .bridge-alias-status { min-height: 18px; }
            .bridge-signup-form .bridge-alias-status[data-status="available"] { color: #75eda7; font-weight: 700; }
            .bridge-signup-form .bridge-alias-status[data-status="taken"] { color: #ff979e; font-weight: 700; }
            .bridge-signup-footer { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 0 14px; }
            .bridge-signup-footer .bridge-link { display: inline-flex; align-items: center; min-height: 44px; font-size: 14px; }
            .signup-alias-suggestions {
              display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 6px;
            }
            .signup-alias-suggestions-label {
              font-size: 11px; font-weight: 700; color: #9db7d0; letter-spacing: .04em;
            }
            .signup-alias-pill {
              padding: 4px 10px; border-radius: 999px; font-size: 12px; font-weight: 700;
              color: #d6f5ff; background: rgba(0, 212, 255, 0.12);
              border: 1px solid rgba(0, 212, 255, 0.36); cursor: pointer;
            }
            .signup-alias-pill:hover { background: rgba(0, 212, 255, 0.24); }
            .bridge-email-fast {
              background: linear-gradient(180deg, rgba(16, 48, 78, 0.96), rgba(9, 28, 48, 0.96));
              border: 1px solid rgba(56, 189, 248, 0.55);
              color: #e6f6ff;
            }
            .bridge-email-fast:hover {
              border-color: rgba(125, 211, 252, 0.85);
            }
            .bridge-google.is-iab-demoted { opacity: 0.65; }
            .signup-iab-google-note {
              margin: 4px 0 0; padding: 8px 10px; border-radius: 8px; font-size: 12px; line-height: 1.4;
              color: #b7d0e8; background: rgba(9, 23, 38, 0.72); border: 1px solid rgba(122, 162, 198, 0.24);
            }
            .signup-route-b-box {
              display: grid; gap: 8px; margin: 0 0 12px; padding: 11px 12px; border-radius: 10px;
              background: rgba(8, 22, 36, 0.82); border: 1px solid rgba(0, 212, 255, 0.32);
            }
            .signup-route-b-label { font-size: 12px; font-weight: 700; color: #d8ecff; line-height: 1.35; }
            .signup-route-b-row { display: flex; gap: 8px; }
            .signup-route-b-row input {
              flex: 1; min-width: 0; padding: 8px 10px; border-radius: 8px;
              background: #071320; color: #f2f7fc; border: 1px solid rgba(126, 174, 214, 0.35); font-size: 14px;
            }
            .signup-route-b-btn {
              padding: 8px 14px; border-radius: 8px; font-size: 13px; font-weight: 700; cursor: pointer;
              background: rgba(0, 212, 255, 0.18); color: #d6f5ff; border: 1px solid rgba(0, 212, 255, 0.55);
              white-space: nowrap;
            }
            .signup-route-b-btn:disabled { opacity: 0.5; cursor: not-allowed; }
            .signup-route-b-success {
              margin: 0; font-size: 13px; font-weight: 700; color: #7ef4b8; line-height: 1.4;
            }
            .signup-route-b-note { font-size: 12px; color: #b7cde2; line-height: 1.35; }
          `}</style>
        </BridgeAuthShell>
      ) : (
        <BridgeAuthShell title={step === 'success' ? 'Welcome To Smarter.Poker!' : 'Verify Your Email'}>
          {step === 'email_pending' && (
            <div className="bridge-verification">
              {clubReferral && (
                <p className="bridge-feedback" role="status" data-testid="email-pending-club-context">
                  Finishing Your <strong>{clubDisplayName}</strong> Account (Invited By {hostDisplayName}).
                </p>
              )}
              {!clubReferral && pendingGrowthTable && (
                <div
                  role="status"
                  data-testid="email-pending-growth-table-context"
                  style={{
                    marginBottom: 14,
                    padding: '12px 14px',
                    borderRadius: 10,
                    background: 'linear-gradient(145deg, rgba(8, 17, 33, 0.96), rgba(16, 185, 129, 0.14), rgba(29, 78, 216, 0.2))',
                    border: '1px solid rgba(52, 211, 153, 0.45)',
                    display: 'grid',
                    gap: 8,
                  }}
                >
                  <span style={{ fontSize: 13.5, fontWeight: 700, color: '#f8fafc' }}>
                    {pendingGrowthPlayer
                      ? `Account Created For ${pendingGrowthPlayer} On Table ${pendingGrowthTable}. Enter Your Six-Digit Email Code Below Or Return To Your Live Table.`
                      : `Account Created For Table ${pendingGrowthTable}. Enter Your Six-Digit Email Code Below Or Return To Your Live Table.`}
                  </span>
                  <a
                    href={pendingGrowthReturnHref}
                    data-testid="growth-table-return-cta"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '10px 14px',
                      minHeight: 42,
                      borderRadius: 8,
                      background: 'linear-gradient(180deg, #1d4ed8, #1e40af)',
                      border: '1px solid rgba(56, 189, 248, 0.55)',
                      color: '#f8fafc',
                      fontWeight: 800,
                      fontSize: 13.5,
                      textDecoration: 'none',
                    }}
                  >
                    Return To Live Table {pendingGrowthTable}
                  </a>
                </div>
              )}
              <p className="bridge-verification-address">
                <Mail size={24} strokeWidth={1.6} aria-hidden="true" />
                <span>We Sent A Six-Digit Code To <strong>{formData.email}</strong></span>
              </p>
              <form noValidate onSubmit={handleVerifyCode}>
                <div className="bridge-field">
                  <label htmlFor="signup-email-code">Email Verification Code</label>
                  <input
                    id="signup-email-code"
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    autoComplete="one-time-code"
                    autoFocus
                    value={verificationCode}
                    onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="Enter Code"
                    aria-describedby="signup-code-help"
                  />
                  <small id="signup-code-help">Enter Or Paste The Code From Your Latest Email.</small>
                </div>
                {error && <div className="bridge-feedback" role="alert">{error}{errorDetail && <small>{errorDetail}</small>}</div>}
                <button type="submit" className="bridge-primary" disabled={verifying || !isEmailVerificationCode(verificationCode)}>
                  {verifying ? 'Verifying…' : 'Verify Email'}
                </button>
              </form>
              <p className="bridge-verification-help">If You Do Not See The Code In Your Inbox, Check Your Spam Or Junk Folder.</p>
              {resendNote && <p className="bridge-feedback" role="status">{resendNote}</p>}
              <div className="bridge-verification-actions">
                <button type="button" className="bridge-link" onClick={handleResendCode} disabled={resending || resendIn > 0}>
                  {resending ? 'Sending…' : resendIn > 0 ? `Resend Code In ${resendIn}s` : 'Resend Code'}
                </button>
                <button type="button" className="bridge-link" onClick={() => { goToFormStep(1); setStep('info'); }}>Change Email</button>
                <a className="bridge-link" href="https://mail.google.com/" target="_blank" rel="noopener noreferrer" data-testid="email-pending-open-gmail">Open Gmail</a>
                {!iabInfo?.googleBlocked && (
                  <button type="button" className="bridge-link" data-testid="email-pending-switch-google" onClick={() => handleOAuthSignIn('google')}>
                    Use Google Instead
                  </button>
                )}
              </div>
              <p className="bridge-foot">Already Have An Account? <button type="button" className="bridge-link" onClick={signInToExistingAccount}>Sign In</button></p>
              <style jsx>{`
                .bridge-verification-address { margin: 0 0 1.2rem; display: flex; align-items: center; gap: .8rem; }
                .bridge-verification-address :global(svg) { color: #81daff; flex: none; }
                .bridge-verification-address strong { display: block; overflow-wrap: anywhere; color: #e6f9ff; }
                .bridge-verification small, .bridge-verification-help { color: #b5c7d2; font-size: .86rem; line-height: 1.5; }
                #signup-code-help { font-family: Arial, Helvetica, sans-serif; font-size: clamp(.8125rem, 3.35vw, .875rem); letter-spacing: -.012em; }
                @media (max-width: 345px) { #signup-code-help { margin-inline: -8px; text-align: center; } }
                .bridge-feedback small { display: block; }
                .bridge-verification-help { margin: 1.1rem 0 .15rem; }
                .bridge-verification-actions { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .25rem 1rem; }
                .bridge-verification-actions button, .bridge-foot button { min-height: 44px; }
                .bridge-verification-actions button:disabled { color: #aab9c2; cursor: default; text-decoration: none; }
                .bridge-foot { border-top: 1px solid #3c5361; margin: .2rem 0 0; padding-top: .3rem; }
              `}</style>
            </div>
          )}
          {step === 'success' && (
            <SignupWelcome
              playerNumber={assignedPlayerNumber}
              alias={formData.pokerAlias}
              city={formData.city}
              state={formData.outsideUs ? formData.country : formData.state}
              onContinue={() => {
                const candidate = signupClubPath || signupContinueNext(null);
                const safeTarget = typeof safeRedirectPath === 'function'
                  ? safeRedirectPath(candidate, '/hub')
                  : (candidate || '/hub');
                window.location.assign(safeTarget);
              }}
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
        </BridgeAuthShell>
      )}
    </>
  );
}
