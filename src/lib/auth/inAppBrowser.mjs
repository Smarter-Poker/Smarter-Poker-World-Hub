/**
 * In-App Browser (IAB) detection & Facebook campaign auth helpers.
 *
 * Why this exists:
 *  1. Google OAuth hard-blocks embedded mobile WebViews (Facebook, Messenger,
 *     Instagram, TikTok, Snapchat, Line, Android WebView `; wv)`) with
 *     `Error 403: disallowed_useragent`. Sending Facebook lead-ad traffic into
 *     "Continue With Google" silently drops conversions.
 *  2. Players arriving from Facebook / Messenger already hold an active
 *     Facebook session inside the in-app browser, so promoting "Continue With
 *     Facebook" above Google gives them a 1-tap signup flow.
 *  3. Campaign-matched signup headlines (`utm_medium=lead_ad` / `utm_campaign`)
 *     keep message match between paid Facebook ads and `/auth/signup`.
 */

const FB_IAB_RE = /\b(FBAN\/FBIOS|FBAN\/FB4A|FBAV\/|FB_IAB|FBIOS|FB4A)\b/i;
const MESSENGER_IAB_RE = /\b(FBAN\/Messenger|MessengerForiOS|MessengerForAndroid|FB_IAB\/MESSENGER|Orca-Android)\b/i;
const IG_IAB_RE = /\bInstagram\b/i;
const OTHER_BLOCKED_WEBVIEW_RE = /\b(TikTok|musical_ly|BytedanceWebview|Snapchat|Line\/|Twitter|LinkedInApp|Pinterest)\b/i;
const ANDROID_WV_RE = /;\s*wv\)/i;

function oneParam(val) {
  if (Array.isArray(val)) return String(val[0] || '').trim();
  return typeof val === 'string' ? val.trim() : '';
}

/**
 * Inspect a browser User-Agent string and classify in-app browser constraints.
 * Pure & SSR-safe (returns all-false when `userAgent` is empty).
 */
export function detectInAppBrowser(userAgent) {
  const ua = typeof userAgent === 'string' ? userAgent : '';
  if (!ua) {
    return {
      isInAppBrowser: false,
      isMetaIAB: false,
      isFacebookIAB: false,
      isMessengerIAB: false,
      isInstagramIAB: false,
      googleBlocked: false,
      appName: null,
    };
  }

  const isMessengerIAB = MESSENGER_IAB_RE.test(ua);
  const isInstagramIAB = IG_IAB_RE.test(ua);
  const isFacebookIAB = !isMessengerIAB && !isInstagramIAB && FB_IAB_RE.test(ua);
  const isMetaIAB = isMessengerIAB || isInstagramIAB || isFacebookIAB;
  const isOtherWebView = OTHER_BLOCKED_WEBVIEW_RE.test(ua) || ANDROID_WV_RE.test(ua);
  const isInAppBrowser = isMetaIAB || isOtherWebView;

  let appName = null;
  if (isMessengerIAB) appName = 'Messenger';
  else if (isInstagramIAB) appName = 'Instagram';
  else if (isFacebookIAB) appName = 'Facebook';
  else if (/TikTok|musical_ly|BytedanceWebview/i.test(ua)) appName = 'TikTok';
  else if (/Snapchat/i.test(ua)) appName = 'Snapchat';
  else if (/LinkedInApp/i.test(ua)) appName = 'LinkedIn';
  else if (/Twitter/i.test(ua)) appName = 'X';
  else if (/Line\//i.test(ua)) appName = 'Line';
  else if (isOtherWebView) appName = 'this in-app browser';

  return {
    isInAppBrowser,
    isMetaIAB,
    isFacebookIAB,
    isMessengerIAB,
    isInstagramIAB,
    googleBlocked: isInAppBrowser,
    appName,
  };
}

/**
 * True when "Continue With Facebook" should be promoted above Google as the
 * primary 1-tap social sign-in option (inside Meta's IAB or for Meta ad clicks).
 */
export function shouldPromoteFacebookAuth({ userAgent = '', query = {}, firstTouch = null } = {}) {
  const iab = detectInAppBrowser(userAgent);
  if (iab.isMetaIAB) return true;

  // Club invite links opened in a real browser (Safari/Chrome) keep Google
  // first because Google OAuth works fastest outside Meta's WebView.
  if (oneParam(query?.invite)) return false;

  const utmSource = (
    oneParam(query?.utm_source) ||
    String(firstTouch?.acquisition_utm_source || '')
  ).toLowerCase();
  if (utmSource === 'facebook' || utmSource === 'fb' || utmSource === 'instagram' || utmSource === 'ig' || utmSource === 'meta') {
    return true;
  }

  const fbclid = oneParam(query?.fbclid) || String(firstTouch?.acquisition_fbclid || '');
  if (fbclid) return true;

  return false;
}

/**
 * User-facing message when Google Sign-In is clicked inside an embedded WebView
 * where Google enforces `403 disallowed_useragent`.
 */
export function googleBlockedInAppMessage(iab) {
  const app = iab?.appName || 'this in-app browser';
  if (iab?.isMetaIAB) {
    return `Google Sign-In Is Blocked Inside ${app}'s In-App Browser. Tap "Continue With Facebook" Above For 1-Tap Sign-In, Use Email Below, Or Tap The Menu (⋯) And Choose "Open In Browser".`;
  }
  return `Google Sign-In Is Blocked Inside ${app}. Use Facebook Or Email Below, Or Open This Page In Safari Or Chrome.`;
}

/**
 * Return tailored headline/subhead copy for paid Meta Lead Ad / campaign traffic
 * so `/auth/signup` preserves message match. Returns `null` for normal organic
 * traffic so default copy and existing E2E tests stay unchanged.
 */
export function resolveCampaignSignupCopy({ query = {}, firstTouch = null, isMetaIAB = false } = {}) {
  const source = (
    oneParam(query?.utm_source) ||
    String(firstTouch?.acquisition_utm_source || '')
  ).toLowerCase();
  const medium = (
    oneParam(query?.utm_medium) ||
    String(firstTouch?.acquisition_utm_medium || '')
  ).toLowerCase();
  const campaign = (
    oneParam(query?.utm_campaign) ||
    String(firstTouch?.acquisition_utm_campaign || '')
  ).toLowerCase();
  const intent = oneParam(query?.intent).toLowerCase();
  const fbclid = oneParam(query?.fbclid) || String(firstTouch?.acquisition_fbclid || '');

  const isMetaCampaign =
    source === 'facebook' ||
    source === 'fb' ||
    source === 'instagram' ||
    source === 'meta' ||
    medium === 'lead_ad' ||
    medium === 'lead-ad' ||
    medium === 'paid_social' ||
    Boolean(fbclid) ||
    Boolean(isMetaIAB);

  if (!isMetaCampaign && !intent) return null;

  const topic = `${intent} ${campaign}`.replace(/[_-]+/g, ' ');
  if (/\b(gto|train|trainer|solver|study|academy)\b/.test(topic)) {
    return {
      eyebrow: 'Free GTO Poker Training',
      headline: 'Start Training Smarter — Free',
      detail: 'Tap Continue With Facebook Below For Instant 1-Tap Access To GTO Drills, Preflop Charts & Free Poker Tools.',
    };
  }
  if (/\b(club|clubs|arena|home\s*game|home\s*games|private)\b/.test(topic)) {
    return {
      eyebrow: 'Poker Arena & Private Clubs',
      headline: 'Join The Tables — Free Account',
      detail: 'Tap Continue With Facebook Below For 1-Tap Access To Private Poker Clubs, Home Games & Live Room Schedules.',
    };
  }
  if (/\b(live|venue|venues|near\s*me|tournament|tournaments|freeroll|freerolls)\b/.test(topic)) {
    return {
      eyebrow: 'Live Poker & Daily Tournaments',
      headline: 'Unlock Live Poker Intel — Free',
      detail: 'Tap Continue With Facebook Below For 1-Tap Access To Live Poker Rooms, Tournament Schedules & Bankroll Tools.',
    };
  }
  if (medium === 'lead_ad' || medium === 'lead-ad' || isMetaIAB) {
    return {
      eyebrow: 'Finish Your Free Account',
      headline: '1-Tap Access With Facebook',
      detail: 'You Are One Tap Away — Use Continue With Facebook Below Or Complete With Email.',
    };
  }
  return null;
}

/**
 * Constant Facebook scope passed to Supabase `signInWithOAuth`.
 *
 * Verified live against `auth.smarter.poker/auth/v1/authorize`: Supabase GoTrue
 * automatically includes `email` as Facebook's base scope. Passing
 * `'email,public_profile'` caused GoTrue to emit duplicate
 * `scope=email,email,public_profile`. Passing `'public_profile'` produces the
 * exact deduplicated `scope=email public_profile`.
 */
export const FACEBOOK_OAUTH_SCOPES = 'public_profile';
