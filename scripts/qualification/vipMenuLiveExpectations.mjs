/**
 * What the Sign Up For VIP row must say and where it must lead, for a given
 * server answer: the contract both menus implement (World Hub
 * src/components/ui/VipSignupMenuRow.jsx, Club Arena HamburgerMenu.tsx), kept
 * here as plain data so the nightly live check (vipMenuLive.mjs) and its law
 * test read one copy. Dan, 2026-12-17: "BUILD ALL OF THESE".
 *
 * Pure: no browser, no network.
 */

/** Every name the check may finish with. "could-not-tell" is never a pass. */
export const VIP_MENU_OUTCOMES = Object.freeze([
  'pass',
  'row-missing',
  'wrong-copy',
  'wrong-destination',
  'site-down',
  'secret-missing',
  'sign-in-refused',
  'could-not-tell',
]);

/* The words and links are NOT copied here. They come from the module the
   World Hub row renders from (src/lib/store/vipMenuOffer.mjs), so the check
   cannot drift from the app, and Club Arena is held to the same words: a
   hand-kept copy of the table went stale within the hour it was written
   (2026-12-17). */
import {
  VIP_MENU_OFFER_STATES,
  fnv1a32,
  vipSignupCopyVariant,
  vipSignupRowCopy,
  vipSignupRowHref,
  formatVipTermEnd,
} from '../../src/lib/store/vipMenuOffer.mjs';

export { fnv1a32, vipSignupCopyVariant };
export const VIP_MENU_STATES = VIP_MENU_OFFER_STATES;

export function termEndLabel(termEndsAt) {
  const at = new Date(termEndsAt);
  if (!Number.isFinite(at.getTime())) return null;
  return formatVipTermEnd(termEndsAt);
}

export function expectedVipRowCopy(menuOffer, { userId } = {}) {
  const state = menuOffer?.state;
  if (!VIP_MENU_STATES.includes(state)) throw new Error(`unknown menuOffer state ${JSON.stringify(state)}`);
  if (state === 'member') return null;
  if (state === 'term_ending' && !termEndLabel(menuOffer.termEndsAt)) {
    throw new Error('term_ending without a readable termEndsAt');
  }
  const variant = state === 'intro' ? vipSignupCopyVariant(userId) : 'a';
  const { label, line, pill } = vipSignupRowCopy(menuOffer, { variant });
  return { label, line, pill };
}

export function expectedVipRowDestination(state, { entry, fromPath }) {
  if (!VIP_MENU_STATES.includes(state) || state === 'member') throw new Error(`no destination for state ${state}`);
  const href = vipSignupRowHref({ state }, { entry, returnPath: fromPath });
  const want = new URL(href, 'https://smarter.poker');
  const next = (url) => String(new URL(url).searchParams.get('next') || '').split('?')[0];
  return {
    describe: href,
    matches: (url) => {
      const got = new URL(url);
      if (got.pathname !== want.pathname) return false;
      if (state === 'verify') return next(url) === String(fromPath).split('?')[0];
      return [...want.searchParams].every(([key, value]) => got.searchParams.get(key) === value);
    },
    // The row never starts a checkout: the renewal terms come first.
    checkoutExpected: false,
  };
}

const squash = (text) => String(text || '').replace(/\s+/g, ' ').trim();

/** Compares the row's rendered text with the expected copy; null when it matches. */
export function copyMismatch(renderedText, expected) {
  const text = squash(renderedText);
  const missing = [expected.label, expected.line, expected.pill].filter(Boolean).filter((part) => !text.includes(part));
  if (!expected.pill && /\$\d/.test(text.replace(expected.line, '').replace(expected.label, ''))) {
    return `the row prints a price where the contract names none: "${text}"`;
  }
  return missing.length ? `missing ${missing.map((m) => `"${m}"`).join(', ')} in "${text}"` : null;
}

/** The single named outcome for a run: the first failing surface decides. */
export function overallOutcome(surfaces) {
  if (!Array.isArray(surfaces) || surfaces.length === 0) return 'could-not-tell';
  const failed = surfaces.find((s) => s.outcome !== 'pass');
  if (failed) return VIP_MENU_OUTCOMES.includes(failed.outcome) ? failed.outcome : 'could-not-tell';
  return surfaces.every((s) => s.outcome === 'pass') ? 'pass' : 'could-not-tell';
}
