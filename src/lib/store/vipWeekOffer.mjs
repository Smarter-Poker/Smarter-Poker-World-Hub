/**
 * THE VIP CARD AT THE END OF THE FREE WEEK: WHAT IT SAYS AND WHERE IT MAY OPEN.
 *
 * Pure. The database decides which showing is due and records it
 * (public.fn_vip_week_offer_due / _show); /api/store/vip-week-offer decides the
 * price by the rule checkout charges from. Nothing here decides either, and
 * nothing is remembered in the browser. Club Arena's lobby shows the same offer:
 * both repositories check their words against one fixture
 * (__tests__/fixtures/vip-week-offer-words.json here).
 */
import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { VIP_SIGNUP_PROMO_COPY } from './vipSignupPromo.mjs';
import { formatStoreUsd } from './wholeDollarPrice.mjs';

export const VIP_WEEK_MOMENTS = Object.freeze(['day_5', 'day_6', 'day_7', 'ended', 'day_14', 'month_ended']);
/** Said when asking. The server keeps a showing this app could not draw: a tab from before it shows nothing. */
export const VIP_WEEK_OFFER_SHOWS = Object.freeze(['month_ended']);
export const VIP_WEEK_PRICES = Object.freeze(['intro', 'verify', 'regular']);

/** Pages a member is reading, not playing, paying, talking or watching. Everything else is left alone. */
const CALM = new Set([
  'daily-rewards', 'daily-tournaments', 'events-calendar', 'friends', 'hand-history', 'leaderboards', 'my-clubs',
  'my-tournaments', 'my-venues', 'new-player-rewards', 'news', 'notifications', 'pages', 'poker-near-me',
  'poker-series', 'poker-tours', 'profile', 'promotions', 'saved-posts', 'session-history', 'settings',
  'smarter-rewards', 'social-media',
]);

export function vipWeekOfferMayOpen(path) {
  const parts = String(path || '').split(/[?#]/, 1)[0].split('/').filter(Boolean);
  return parts[0] === 'hub' && (parts.length === 1 || CALM.has(parts[1]));
}

const whole = (value) => (Number.isSafeInteger(value) && value >= 0 ? value : 0);

/** The server's answer, or null when it is not one this app can show whole. */
export function parseVipWeekOffer(ok, body) {
  const offer = ok === true && body?.success === true ? body.offer : null;
  if (!offer || !VIP_WEEK_MOMENTS.includes(offer.moment) || !VIP_WEEK_PRICES.includes(offer.price)) return null;
  if (!Number.isFinite(Date.parse(offer.endsAt))) return null;
  const used = {
    rabbitHunts: whole(offer.recap?.rabbitHunts),
    timeBanks: whole(offer.recap?.timeBanks),
    throwables: whole(offer.recap?.throwables),
  };
  return {
    moment: offer.moment,
    price: offer.price,
    endsAt: offer.endsAt,
    recap: Object.values(used).some((n) => n > 0) ? { ...used, handsWithHud: null, diamondCost: null } : null,
  };
}

const FIRST = `$${formatStoreUsd(VIP_INTRO_OFFER.firstPeriodCents / 100)}`;
const REGULAR = `$${formatStoreUsd(VIP_INTRO_OFFER.regularCents / 100)}`;

/** In the member's own time zone, to the minute: that is when it ends. */
export function vipWeekEndText(endsAt, timeZone) {
  const at = new Date(endsAt);
  const day = at.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone });
  const time = at.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone });
  return `${day}, At ${time}`;
}

export function vipWeekOfferCopy(offer, { now = Date.now(), timeZone } = {}) {
  const when = vipWeekEndText(offer.endsAt, timeZone);
  const left = Math.max(1, Math.ceil((Date.parse(offer.endsAt) - now) / 86400000));
  let title;
  let line;
  if (offer.moment === 'ended') {
    title = 'Your VIP Week Has Ended';
    line = `It Ended ${when}. Nothing Was Charged.`;
  } else if (offer.moment === 'month_ended') {
    title = 'Your Free VIP Month Has Ended';
    line = `It Ended ${when}. Nothing Was Charged.`;
  } else if (offer.moment === 'day_14') {
    title = 'VIP Is Still Open To You';
    line = `Your Free Week Ended ${when}. This Is Our Only Reminder.`;
  } else {
    title = left === 1 ? 'Last Day Of Your VIP Week' : `${left} Days Left Of Your VIP Week`;
    line = `Your Free Week Ends ${when}. Nothing Is Charged When It Ends.`;
  }
  const intro = offer.price === 'intro';
  const running = ['day_5', 'day_6', 'day_7'].includes(offer.moment);
  return {
    title,
    line,
    plate: intro
      ? { amount: FIRST, unit: 'Today', note: `Then ${REGULAR} A Month, Cancel Anytime After The First 10 Days Of Activation`, uniform: true }
      : {
          amount: REGULAR,
          unit: 'A Month',
          note: 'Cancel Anytime After The First 10 Days Of Activation',
          uniform: true,
          verify: offer.price === 'verify' ? `Verify Your Email To Unlock The ${FIRST} First Month` : undefined,
        },
    cta: intro ? `Start VIP For ${FIRST}` : 'Join VIP',
    terms: [
      // Joining early does not add the days that are left to the paid month.
      running && 'Your Paid Month Starts The Day You Join.',
      intro && VIP_SIGNUP_PROMO_COPY.renewalDisclosure,
      intro && VIP_SIGNUP_PROMO_COPY.offerChipsNote,
      intro && VIP_SIGNUP_PROMO_COPY.paymentLimit,
    ].filter(Boolean).join(' ') || null,
    recapTitle: running ? 'Your Week So Far' : 'Your Week With VIP',
  };
}
