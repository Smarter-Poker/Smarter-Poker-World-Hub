/**
 * The one place that decides which signup offer a signed-out visitor sees.
 *
 * Why it exists: the top bar, the engaged popup, the phone sticky bar, the
 * returning-visitor row and Google One Tap each decided alone, each with its
 * own "dismissed" flag. A guest on /hub/diamond-store got the bar and a popup
 * over the store at once, and closing one never closed the others.
 *
 * The rule: surfaces say they are ready (`setGuestOfferReady`), this module
 * names one winner (`getActiveGuestOffer`), and only the winner renders.
 * Google One Tap mounts only on pages with no bar (GuestConversionBar.jsx).
 * Closing any of them closes all of them for the visit. The engaged triggers
 * (exit intent, deep scroll, tool use) no longer open a popup: they spotlight
 * the offer already on screen. Pinned by
 * __tests__/one-signup-offer-per-page.law.test.mjs.
 */

export const GUEST_OFFERS_DISMISSED_KEY = 'sp_guest_offers_dismissed_v1';
export const GUEST_OFFERS_EVENT = 'sp:guest-offers-changed';
/** The Weekly Wire bar already listens for this one. */
export const GUEST_BAR_DISMISSED_EVENT = 'sp:guest-bar-dismissed';

/** Flags the separate surfaces used to write. Any of them counts as a "no". */
export const LEGACY_DISMISSED_KEYS = Object.freeze([
  'sp_guest_conversion_bar_dismissed_v1',
  'sp_mobile_sticky_cta_dismissed_v1',
  'sp_returning_pill_dismissed_v1',
]);

/** First ready surface wins. */
export const GUEST_OFFER_PRIORITY = Object.freeze([
  'mobile-sticky',
  'returning-guest',
  'guest-bar',
]);

export function pickGuestOffer(ready) {
  return GUEST_OFFER_PRIORITY.find((id) => ready.has(id)) || null;
}

const ready = new Set();
const listeners = new Set();
const actionListeners = new Set();
let active = null;
let spotlight = null;
let spot = null;

function announce() {
  active = pickGuestOffer(ready);
  for (const listener of [...listeners]) listener();
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent(GUEST_OFFERS_EVENT, { detail: { active } }));
  }
}

export function setGuestOfferReady(id, isReady) {
  if (!GUEST_OFFER_PRIORITY.includes(id)) throw new Error(`Unknown guest offer: ${id}`);
  const next = Boolean(isReady) && !readGuestOffersDismissed();
  if (ready.has(id) === next) return;
  if (next) ready.add(id);
  else ready.delete(id);
  announce();
}

export const getActiveGuestOffer = () => active;

export function subscribeGuestOffers(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The engaged trigger that is highlighting the offer on screen, or null. */
export const getGuestOfferSpotlight = () => spotlight;
export function setGuestOfferSpotlight(next) {
  if (spotlight === next) return;
  spotlight = next || null;
  announce();
}

/** `clicked` or `dismissed`, from whichever surface was on screen. */
export function announceGuestOfferAction(action) {
  for (const listener of [...actionListeners]) listener(action);
}
export function onGuestOfferAction(listener) {
  actionListeners.add(listener);
  return () => actionListeners.delete(listener);
}

/**
 * The hand a calculator has on screen, so "Save This Hand" saves that hand:
 * { toolSlug, toolName, spotTitle, summaryText, redirectPath }, or null.
 */
export const getGuestOfferSpot = () => spot;
export function setGuestOfferSpot(next) {
  if (!next && !spot) return;
  spot = next || null;
  announce();
}

function sessionStore() {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage || null;
  } catch (_) {
    return null;
  }
}

export function readGuestOffersDismissed(store = sessionStore()) {
  try {
    return [GUEST_OFFERS_DISMISSED_KEY, ...LEGACY_DISMISSED_KEYS].some((key) => store?.getItem(key) === '1');
  } catch (_) {
    return false;
  }
}

export function dismissGuestOffers(store = sessionStore()) {
  try {
    store?.setItem(GUEST_OFFERS_DISMISSED_KEY, '1');
    // Read by the Weekly Wire bar, which is not a signup offer.
    store?.setItem(LEGACY_DISMISSED_KEYS[0], '1');
  } catch (_) {
    /* storage refused: the offer still closes for this page */
  }
  announceGuestOfferAction('dismissed');
  spotlight = null;
  ready.clear();
  announce();
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    window.dispatchEvent(new CustomEvent(GUEST_BAR_DISMISSED_EVENT));
  }
}

/** Pages where a visitor is paying, or managing what they paid for. */
export function isGuestOfferCheckoutRoute(rawPath) {
  const path = String(rawPath || '').split(/[?#]/, 1)[0].replace(/\/+$/, '');
  return (
    /(?:^|\/)checkout(?:\/|$)/.test(path) ||
    /^\/hub\/diamond-store\/(?:cart|orders)(?:\/|$)/.test(path) ||
    /^\/hub\/merch-store\/fulfillment(?:\/|$)/.test(path) ||
    (/^\/hub\/vip-membership\/./.test(path) && path !== '/hub/vip-membership/compare')
  );
}

/**
 * What the offer says on each page. Every line names something a free account
 * really does. `redirectPath` is set only when signing up should land the
 * visitor somewhere other than the page they are on. First match wins.
 */
const OFFERS = [
  {
    id: 'odds',
    match: /^\/(?:tools\/(?:poker-odds-calculator|odds\/|plo-matchups\/)|hub\/poker-tools)/,
    line: 'Save Your Hands And Their Odds To A Free Account',
    cta: 'Save My Hands Free',
    spotLine: 'Save This Hand And Its Odds To A Free Account',
    spotCta: 'Save This Hand Free',
    unlockKey: 'engaged-tools',
  },
  {
    id: 'toke',
    match: /toke(?!n)|downcount|poker-dealer/,
    line: 'Log Your First Down In The Free Toke Tracker',
    cta: 'Log Your First Down',
    unlockKey: 'engaged-seo',
    redirectPath: '/hub/toke-tracker/shift',
  },
  {
    id: 'home-game',
    match: /home-(?:poker-)?games?(?:-|\/|$)/,
    line: 'Plan Your Next Home Game With Club Commander',
    cta: 'Host A Home Game',
    unlockKey: 'home-game-host',
    // This copy ships on every page. A contract test compares it to the
    // current plan without importing billing or host access into _app.
    subtitle: 'Free Player Account. Listing And Hosting A Home Game Are Free. No Card Needed.',
    benefits: [
      'Schedule Games And Manage RSVPs',
      'Show Only A General Area On The Map',
      'Players Contact The Host Directly For The Address',
    ],
    redirectPath: '/hub/commander/home-games?host=1',
  },
  {
    id: 'bankroll',
    match: /bankroll|poker-tax|winrate|variance/,
    line: 'Keep Your Session Log In The Free Bankroll Manager',
    cta: 'Start My Session Log',
    unlockKey: 'engaged-tools',
    redirectPath: '/hub/bankroll-manager',
  },
  {
    id: 'trivia',
    match: /trivia/,
    line: 'Keep Your Trivia Scores On A Free Account',
    cta: 'Save My Trivia Scores',
    unlockKey: 'engaged-learn',
  },
  {
    id: 'freerolls',
    match: /^\/freerolls(?:\/|$)/,
    line: 'Play The Daily Freerolls With A Free Account',
    cta: 'Join The Freerolls Free',
    unlockKey: 'engaged-seo',
    redirectPath: '/hub/club-arena/',
  },
  {
    // Club Commander is a paid plan, so the free offer is the room listing.
    id: 'commander',
    match: /^\/(?:club-commander|features\/club-commander)(?:\/|$)/,
    line: 'Run A Poker Room? Create Your Account To Claim Its Listing',
    cta: 'Claim My Poker Room',
    unlockKey: 'engaged-seo',
    redirectPath: '/hub/poker-near-me/claim-venue',
  },
  {
    id: 'tools',
    match: /^\/tools(?:\/|$)/,
    line: 'Save Your Calculator Results To A Free Account',
    cta: 'Create Free Account',
    unlockKey: 'engaged-tools',
  },
  {
    id: 'training',
    match: /^\/(?:hub\/training|features\/poker-training)/,
    line: 'Track Your Training Progress With A Free Account',
    cta: 'Track My Progress Free',
    unlockKey: 'engaged-learn',
  },
  {
    id: 'learn',
    match: /^\/(?:learn|glossary|rules|games|guides)(?:\/|$)/,
    line: 'Practice What You Just Read In The Free Training Levels',
    cta: 'Practice This Free',
    unlockKey: 'engaged-learn',
  },
  {
    id: 'series',
    match: /^\/(?:daily-tournaments|poker-series|hub\/(?:series|poker-series|poker-tours|tours|tournaments|daily-tournaments))(?:\/|$)/,
    line: 'Follow Tournament Series And Poker Rooms With A Free Account',
    cta: 'Follow Series Free',
    unlockKey: 'engaged-venues',
  },
  {
    id: 'rooms',
    match: /^\/(?:poker-rooms|hub\/(?:venues|poker-near-me))(?:\/|$)/,
    line: 'Save Your Favorite Poker Rooms To A Free Account',
    cta: 'Save My Poker Rooms',
    unlockKey: 'engaged-venues',
  },
  {
    id: 'video',
    match: /^\/hub\/video-library(?:\/|$)/,
    line: 'Bookmark Poker Videos With A Free Account',
    cta: 'Bookmark Videos Free',
    unlockKey: 'engaged-learn',
  },
  {
    id: 'store',
    match: /^\/hub\/(?:diamond-store|merch-store|marketplace)(?:\/|$)/,
    line: 'You Need A Free Account To Shop The Diamond Store',
    cta: 'Create Free Account',
    unlockKey: 'engaged-seo',
  },
];

const DEFAULT_OFFER = {
  id: 'default',
  line: 'Poker Tools, Training Games And Bankroll Tracking On One Free Account',
  cta: 'Create Free Account',
  unlockKey: 'engaged-seo',
};

export function guestOfferForPath(rawPath, currentSpot = null) {
  const path = String(rawPath || '/').split(/[?#]/, 1)[0].toLowerCase();
  const { match, spotLine, spotCta, ...offer } = OFFERS.find((o) => o.match.test(path)) || DEFAULT_OFFER;
  if (currentSpot && spotLine) return { ...offer, line: spotLine, cta: spotCta };
  return offer;
}

/**
 * Poker Near Me asks for an account when a player taps Save or an alert, and once at the foot of
 * a page. The bar above every screen and the email box over it took the place of the answer a
 * player came for (owner order 2027-01-02), so neither shows on these pages.
 */
const POKER_NEAR_ME = ['/hub/poker-near-me', '/hub/venues', '/hub/daily-tournaments', '/hub/events-calendar', '/hub/poker-series', '/hub/series', '/hub/poker-tours', '/hub/tours'];
export function isPokerNearMePath(rawPath) {
  const path = String(rawPath || '').split(/[?#]/, 1)[0];
  return POKER_NEAR_ME.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}
