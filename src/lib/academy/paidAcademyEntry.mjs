/**
 * Paid traffic for the training and learn campaigns goes to the Poker Academy
 * (2026-12-11).
 *
 * ZERO IMPORTS: middleware.ts (edge), signupExperience.mjs and the Academy
 * entry page all use it.
 *
 * WHAT IS PAID. utm_medium is one of PAID_MEDIUMS (the same set
 * src/lib/acquisition/attributionSummary.mjs reports as paid), or the link
 * carries a Google Ads click id (gclid). fbclid and rdt_cid are not enough:
 * Meta and Reddit add them to organic shares too.
 *
 * WHAT IS A TRAINING OR LEARN CAMPAIGN. utm_campaign names learning:
 * train, learn, academy, lesson, course, beginner or school, in any case.
 *
 * WHERE IT ROUTES.
 *   1. Landing: a GET of a general entry (/, /hub, /hub/training, /learn)
 *      with a paid training campaign is redirected (307) to
 *      /hub/training/academy with the query string untouched, so every
 *      utm_* tag and click id reaches the Academy page, where first-touch
 *      attribution (src/lib/acquisition/firstTouch.mjs) records it as usual.
 *      A specific article or tool URL is never moved: an ad that names one
 *      keeps it.
 *   2. Signup: defaultSignupNext sends a paid training-campaign signup to the
 *      Academy welcome instead of the Training hub.
 */

export const ACADEMY_ENTRY_PATH = '/hub/training/academy';

export const PAID_MEDIUMS = Object.freeze([
  'cpc', 'ppc', 'paid', 'paid_search', 'paid_social', 'display', 'banner',
  'cpm', 'ad', 'ads', 'sponsored', 'affiliate',
]);

export const PAID_ACADEMY_ENTRY_PATHS = Object.freeze(['/', '/hub', '/hub/training', '/learn']);

const TRAINING_CAMPAIGN_RE = /train|learn|academy|lesson|course|beginner|school/i;

function clean(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

export function isPaidMedium(medium) {
  return PAID_MEDIUMS.includes(clean(medium));
}

export function isTrainingCampaign(campaign) {
  const value = clean(campaign);
  return Boolean(value) && value.length <= 128 && TRAINING_CAMPAIGN_RE.test(value);
}

/** A paid touch for a training or learn campaign, from URL params or a first-touch record. */
export function isPaidTrainingTouch({ medium, campaign, gclid } = {}) {
  const paid = isPaidMedium(medium) || (typeof gclid === 'string' && gclid.trim().length > 0);
  return paid && isTrainingCampaign(campaign);
}

function normalizePath(pathname) {
  if (typeof pathname !== 'string' || !pathname.startsWith('/')) return '';
  return pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
}

/**
 * The redirect target for a landing, or null to leave the request alone.
 * `search` is the raw query string (with or without '?') and is returned
 * byte for byte, so nothing about the campaign is rewritten.
 */
export function paidAcademyRedirect(pathname, search = '', method = 'GET') {
  if (method !== 'GET' && method !== 'HEAD') return null;
  if (!PAID_ACADEMY_ENTRY_PATHS.includes(normalizePath(pathname))) return null;
  const raw = typeof search === 'string' ? search.replace(/^\?/, '') : '';
  if (!raw) return null;
  let params;
  try {
    params = new URLSearchParams(raw);
  } catch {
    return null;
  }
  // A referral or invite link keeps its own route (next.config.js sends it to signup).
  if (params.has('ref') || params.has('invite')) return null;
  const touch = { medium: params.get('utm_medium'), campaign: params.get('utm_campaign'), gclid: params.get('gclid') };
  if (!isPaidTrainingTouch(touch)) return null;
  return `${ACADEMY_ENTRY_PATH}?${raw}`;
}

/** Same rule over a stored first-touch record (firstTouch.mjs or account metadata keys). */
export function firstTouchIsPaidTraining(firstTouch) {
  if (!firstTouch || typeof firstTouch !== 'object') return false;
  return isPaidTrainingTouch({
    medium: firstTouch.utm_medium || firstTouch.acquisition_utm_medium,
    campaign: firstTouch.utm_campaign || firstTouch.acquisition_utm_campaign,
    gclid: firstTouch.gclid || firstTouch.acquisition_gclid,
  });
}
