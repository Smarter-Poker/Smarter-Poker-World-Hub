/**
 * WHAT THE "SIGN UP FOR VIP" ROW SAYS, FOR ONE ACCOUNT, DECIDED ONCE.
 *
 * Dan, 2026-12-17: "the top setting under both the world hub page, and the
 * poker arena page in the hamburger menu's should be 'sign up for vip'. where
 * they are offered the $1 Monthly VIP for the first month 25 Chips & 500
 * Diamonds." Then: "THEY SHOULD BOTH SAY $1", and the follow-up list built in
 * full the same day.
 *
 * WHY THIS FILE EXISTS. The first version of the row asked two questions in
 * two apps: "is this account VIP?" (each menu read that its own way) and "is
 * the $1 month available?" (the intro decision). Neither question knew about
 * a member whose renewal had failed, so that member was offered "Sign Up For
 * VIP", tapped it, and Checkout refused them (ACTIVE_SUBSCRIPTION_EXISTS): a
 * dead end. Nor did either know about a free month about to end, so a member
 * on the phone-verification month never saw the offer at all. And because each
 * app wrote its own words, they drifted ("1 USD" against "$1").
 *
 * So the server decides one `state` for the row from the same records Checkout
 * charges from, and every display only maps that state to words and a link.
 * resolveVipMenuOffer is the only place the precedence lives; the status route
 * calls it and both menus read its answer (Club Arena through the same route).
 *
 * Display only. Checkout still decides the price again and refuses a mismatch.
 */
import { VIP_INTRO_OFFER } from './vipIntroOffer.mjs';
import { VIP_COMEBACK_OFFER } from './vipComebackOffer.mjs';
import { VIP_SIGNUP_PROMO } from './vipSignupPromo.mjs';

export const VIP_MENU_OFFER_VERSION = 1;
export const VIP_MENU_OFFER_STATES = Object.freeze([
  'member',
  'intro',
  'verify',
  'comeback',
  'regular',
  'update_card',
  'term_ending',
  'unknown',
]);
/** A non-Card VIP term within this many days of its end shows "Keep Your VIP". */
export const VIP_TERM_ENDING_NOTICE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

/** A Card subscription whose renewal failed: VIP is off until it is paid. */
export const VIP_FAILED_RENEWAL_STATUSES = Object.freeze(['past_due', 'unpaid']);
/** A Card subscription that is neither serving nor failed: nothing to offer. */
const VIP_SETTLING_STATUSES = new Set(['incomplete', 'paused']);

function priceAfterOffers(introDecision, comebackDecision) {
  if (introDecision?.eligible === true) return { state: 'intro', cents: VIP_INTRO_OFFER.firstPeriodCents };
  if (introDecision?.eligible === false && introDecision?.reason === 'verify_contact') {
    return { state: 'verify', cents: VIP_INTRO_OFFER.firstPeriodCents };
  }
  if (introDecision?.eligible === false && comebackDecision?.eligible === true) {
    return { state: 'comeback', cents: VIP_COMEBACK_OFFER.firstPeriodCents };
  }
  if (introDecision?.eligible === false && comebackDecision?.eligible === false) {
    return { state: 'regular', cents: VIP_INTRO_OFFER.regularCents };
  }
  return { state: 'unknown', cents: null };
}

/**
 * The row's state for one account.
 *
 *   isLifetime          profile holds Lifetime VIP
 *   activeCardStatus    status of the newest VIP Card subscription in
 *                       active|trialing, or null
 *   otherCardStatus     status of the newest VIP Card subscription that is NOT
 *                       active|trialing but still blocks Checkout
 *                       (past_due|unpaid|incomplete|paused), or null
 *   subscriptionsUnread true when either subscription read failed: the row
 *                       says nothing it cannot back (an explicit flag, because
 *                       a parameter default would turn "could not read" into
 *                       "none" without a sound)
 *   entitlementActive   the profile's VIP entitlement is running now
 *   entitlementEndsAt   when a non-Card term ends (ISO), or null
 *   introDecision       resolveVipIntroOffer's answer ({ eligible, reason })
 *   comebackDecision    resolveVipComebackOffer's answer ({ eligible, reason })
 */
export function resolveVipMenuOffer({
  isLifetime = false,
  activeCardStatus = null,
  otherCardStatus = null,
  subscriptionsUnread = false,
  entitlementActive = false,
  entitlementEndsAt = null,
  introDecision = null,
  comebackDecision = null,
  now = Date.now(),
} = {}) {
  const base = {
    version: VIP_MENU_OFFER_VERSION,
    regularCents: VIP_INTRO_OFFER.regularCents,
    termEndsAt: null,
    afterTermState: null,
  };
  if (isLifetime || activeCardStatus === 'active' || activeCardStatus === 'trialing') {
    return { ...base, state: 'member', firstPeriodCents: null };
  }
  /* Before the term check: an unread subscription could be the Card plan
     behind a running entitlement, and a Card member must never be told that
     their VIP is ending. */
  if (subscriptionsUnread === true) return { ...base, state: 'unknown', firstPeriodCents: null };
  if (entitlementActive) {
    /* VIP ACCESS IS NOT A VIP SIGNUP (Dan, 2026-12-17: "make sure if they
       have never signed up for the $1 vip it is never hidden"; CLAUDE.md
       10.46). A free month from phone verification is access; the $1 signup
       is still theirs, and Card checkout admits it (a complimentary term never
       blocks it, migration 20261127074620). The intro decision says so: it
       answers vip_term_running only for a term checkout really refuses. */
    if (introDecision?.eligible === true) {
      return { ...base, state: 'intro', firstPeriodCents: VIP_INTRO_OFFER.firstPeriodCents };
    }
    if (introDecision?.eligible === false && introDecision?.reason === 'verify_contact') {
      return { ...base, state: 'verify', firstPeriodCents: VIP_INTRO_OFFER.firstPeriodCents };
    }
    // A paid term (Diamonds, a gift) checkout refuses until it ends: in its
    // last week, say when and what keeps VIP going.
    const endsAt = entitlementEndsAt ? Date.parse(entitlementEndsAt) : NaN;
    if (Number.isFinite(endsAt) && endsAt > now && endsAt - now <= VIP_TERM_ENDING_NOTICE_DAYS * DAY_MS) {
      const after = priceAfterOffers(introDecision, comebackDecision);
      return {
        ...base,
        state: 'term_ending',
        firstPeriodCents: after.state === 'verify' ? null : after.cents,
        termEndsAt: new Date(endsAt).toISOString(),
        afterTermState: after.state === 'verify' ? 'unknown' : after.state,
      };
    }
    return { ...base, state: 'member', firstPeriodCents: null };
  }
  if (VIP_FAILED_RENEWAL_STATUSES.includes(otherCardStatus)) {
    return { ...base, state: 'update_card', firstPeriodCents: null };
  }
  if (VIP_SETTLING_STATUSES.has(otherCardStatus)) {
    return { ...base, state: 'member', firstPeriodCents: null };
  }
  const offer = priceAfterOffers(introDecision, comebackDecision);
  return { ...base, state: offer.state, firstPeriodCents: offer.state === 'verify' ? VIP_INTRO_OFFER.firstPeriodCents : offer.cents };
}

/** Strict reader for a displayed answer; anything unexpected is 'unknown'. */
export function parseVipMenuOffer(ok, body) {
  const offer = body?.menuOffer;
  if (ok !== true || body?.success !== true || !offer || offer.version !== VIP_MENU_OFFER_VERSION) {
    return null;
  }
  if (!VIP_MENU_OFFER_STATES.includes(offer.state)) return null;
  if (offer.regularCents !== VIP_INTRO_OFFER.regularCents) return null;
  const termEndsAt =
    offer.state === 'term_ending' && typeof offer.termEndsAt === 'string' && Number.isFinite(Date.parse(offer.termEndsAt))
      ? offer.termEndsAt
      : null;
  if (offer.state === 'term_ending' && !termEndsAt) return null;
  const afterTermState = ['intro', 'comeback', 'regular', 'unknown'].includes(offer.afterTermState)
    ? offer.afterTermState
    : null;
  return {
    state: offer.state,
    firstPeriodCents: Number.isSafeInteger(offer.firstPeriodCents) ? offer.firstPeriodCents : null,
    termEndsAt,
    afterTermState: offer.state === 'term_ending' ? afterTermState || 'unknown' : null,
  };
}

/* ── Who sees the row (contract section 2) ─────────────────────────────── */

/**
 * `offer` is the parsed menuOffer (null while unanswered), `liveVip` the app's
 * own realtime VIP flag. A loading or member answer hides the row. A VIP whose
 * $1 signup is still open (intro, verify) or whose paid term is ending keeps
 * it; for any other answer a live VIP flag hides it at once (a payment that
 * just went through), and the hook re-reads the answer.
 */
export function vipMenuRowVisible(offer, liveVip) {
  if (!offer) return false;
  if (offer.state === 'member') return false;
  // Shown to a VIP on purpose: a free month that never took the $1 signup,
  // and a paid term in its last week.
  if (VIP_ROW_SHOWN_TO_A_MEMBER.includes(offer.state)) return true;
  // Any other answer next to a live VIP flag is from before a payment: hide.
  return liveVip !== true;
}

/** States the row keeps for an account whose VIP access is running. */
export const VIP_ROW_SHOWN_TO_A_MEMBER = Object.freeze(['intro', 'verify', 'term_ending']);

/* ── Wording test (contract section 4) ─────────────────────────────────── */

export function fnv1a32(text) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(String(text))) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function vipSignupCopyVariant(key) {
  if (!key) return 'a';
  return fnv1a32(`vip-signup-copy-v1:${key}`) % 2 === 0 ? 'a' : 'b';
}

/* ── Words (contract section 3) ─────────────────────────────────────────── */

const FIRST = `$${VIP_INTRO_OFFER.firstPeriodCents / 100}`;
const REGULAR = `$${VIP_INTRO_OFFER.regularCents / 100}`;
const COMEBACK = `$${VIP_COMEBACK_OFFER.firstPeriodCents / 100}`;
const CHIPS = VIP_SIGNUP_PROMO.chips;
const DIAMONDS = VIP_SIGNUP_PROMO.diamonds;

export const VIP_SIGNUP_ROW_LABEL = 'Sign Up For VIP';
export const VIP_SIGNUP_ROW_UNKNOWN_LINE = 'Unlimited Play And Every VIP Perk';

export function formatVipTermEnd(iso) {
  return new Date(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'America/Chicago',
  });
}

/**
 * { label, line, pill, tone } for a state. `native` (an app store prices the
 * membership) names no price. tone 'alert' is the red-lit plate.
 */
export function vipSignupRowCopy(offer, { variant = 'a', native = false } = {}) {
  const state = offer?.state || 'unknown';
  const label =
    state === 'update_card' ? 'Update Your Card' : state === 'term_ending' ? 'Keep Your VIP' : VIP_SIGNUP_ROW_LABEL;
  if (state === 'update_card') {
    return {
      label,
      line: 'Renewal Failed. Update Your Card To Turn VIP Back On.',
      pill: 'Action Needed',
      tone: 'alert',
    };
  }
  if (native) return { label, line: VIP_SIGNUP_ROW_UNKNOWN_LINE, pill: null, tone: 'chrome' };
  switch (state) {
    case 'intro':
      return variant === 'b'
        ? { label, line: `Get ${CHIPS} Chips And ${DIAMONDS} Diamonds With VIP`, pill: `Just ${FIRST}`, tone: 'chrome' }
        : { label, line: `Includes ${CHIPS} Chips And ${DIAMONDS} Diamonds`, pill: `${FIRST} First Month`, tone: 'chrome' };
    case 'verify':
      /* The $1 first month waits on a verified email (resolveVipIntroOffer,
         reason verify_contact). There is no phone free month (Dan,
         2026-12-17: "that doesn't exist anymore, its $1 VIP Only"). */
      return { label, line: 'Verify Your Email To Unlock It', pill: `${FIRST} First Month`, tone: 'chrome' };
    case 'comeback':
      return { label, line: `Come Back For ${COMEBACK}, Then ${REGULAR}/Month`, pill: `${COMEBACK} First Month`, tone: 'chrome' };
    case 'regular':
      return {
        label,
        line: `${VIP_SIGNUP_PROMO.renewalChips} Promo Chips And ${VIP_SIGNUP_PROMO.renewalDiamonds} Diamonds Every Month`,
        pill: `${REGULAR}/Month`,
        tone: 'chrome',
      };
    case 'term_ending': {
      const ends = formatVipTermEnd(offer.termEndsAt);
      const after = offer.afterTermState;
      return {
        label,
        line: `Your VIP Ends ${ends}. ${after === 'intro' ? `Keep It With ${CHIPS} Chips And ${DIAMONDS} Diamonds` : 'Keep It Going'}`,
        pill:
          after === 'intro' ? `${FIRST} First Month` : after === 'comeback' ? `${COMEBACK} First Month` : after === 'regular' ? `${REGULAR}/Month` : null,
        tone: 'chrome',
      };
    }
    default:
      return { label, line: VIP_SIGNUP_ROW_UNKNOWN_LINE, pill: null, tone: 'chrome' };
  }
}

/* ── Where the row leads (contract section 5) ───────────────────────────── */

export const VIP_SIGNUP_ENTRIES = Object.freeze(['wh_menu', 'ca_menu', 'wh_home', 'ca_lobby']);
export const VIP_MONTHLY_PATH = `/hub/vip-membership/${VIP_INTRO_OFFER.plan}`;
export const VIP_MANAGE_PATH = '/hub/vip-membership/manage';

export function vipSignupRowHref(offer, { entry } = {}) {
  const tag = VIP_SIGNUP_ENTRIES.includes(entry) ? entry : 'wh_menu';
  const state = offer?.state || 'unknown';
  /* No direct checkout from the row: a $1 buyer must read the $20 renewal
     terms before paying (Dan, 2026-12-17: "user who sign up for the $1 vip
     need to know that the following month, they will be charged the $20"),
     and the monthly page is where they are stated. */
  if (state === 'update_card') return `${VIP_MANAGE_PATH}?entry=${tag}`;
  return `${VIP_MONTHLY_PATH}?entry=${tag}`;
}

/** The entry a purchase page was opened from, or null. */
export function readVipSignupEntry(value) {
  const raw = Array.isArray(value) ? value[0] : value;
  return VIP_SIGNUP_ENTRIES.includes(raw) ? raw : null;
}
