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

export const VIP_MENU_STATES = Object.freeze([
  'member', 'intro', 'verify', 'comeback', 'regular', 'update_card', 'term_ending', 'unknown',
]);

/** fnv1a32 over the UTF-8 bytes (contract section 4). */
export function fnv1a32(text) {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(String(text))) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

export function vipSignupCopyVariant(key) {
  return fnv1a32(`vip-signup-copy-v1:${key}`) % 2 === 0 ? 'a' : 'b';
}

export function termEndLabel(termEndsAt) {
  const at = new Date(termEndsAt);
  if (!Number.isFinite(at.getTime())) return null;
  return at.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'America/Chicago' });
}

/**
 * { label, line, pill } for a web (not native) menu row, or null when the row
 * must be hidden (member). Throws on a state the contract does not name.
 */
export function expectedVipRowCopy(menuOffer, { userId } = {}) {
  const state = menuOffer?.state;
  if (!VIP_MENU_STATES.includes(state)) throw new Error(`unknown menuOffer state ${JSON.stringify(state)}`);
  if (state === 'member') return null;
  if (state === 'intro') {
    return vipSignupCopyVariant(userId) === 'a'
      ? { label: 'Sign Up For VIP', line: 'Includes 25 Chips And 500 Diamonds', pill: '$1 First Month' }
      : { label: 'Sign Up For VIP', line: 'Get 25 Chips And 500 Diamonds With VIP', pill: 'Just $1' };
  }
  if (state === 'verify') return { label: 'Sign Up For VIP', line: 'Verify Your Phone For 1 Free Month Of VIP', pill: 'Free Month' };
  if (state === 'comeback') return { label: 'Sign Up For VIP', line: 'Come Back For $10, Then $20/Month. Cancel Anytime.', pill: '$10 First Month' };
  if (state === 'regular') return { label: 'Sign Up For VIP', line: '20 Promo Chips And 500 Diamonds Every Month', pill: '$20/Month' };
  if (state === 'update_card') {
    return { label: 'Update Your Card', line: 'Your VIP Renewal Payment Failed. Update Your Card To Turn VIP Back On.', pill: 'Action Needed' };
  }
  if (state === 'unknown') return { label: 'Sign Up For VIP', line: 'Unlimited Play And Every VIP Perk', pill: null };
  // term_ending
  const day = termEndLabel(menuOffer.termEndsAt);
  if (!day) throw new Error('term_ending without a readable termEndsAt');
  const after = menuOffer.afterTermState;
  const tail = after === 'intro'
    ? 'Keep It For $1 With 25 Chips And 500 Diamonds'
    : after === 'comeback'
      ? 'Keep It For $10, Then $20/Month'
      : 'Keep It For $20/Month';
  return { label: 'Keep Your VIP', line: `Your VIP Ends ${day}. ${tail}`, pill: `Ends ${day}` };
}

/**
 * Where a tap must land (contract section 5), as a predicate over the final
 * URL. `fromPath` is the path (and query) the menu was opened on; `entry` is
 * wh_menu or ca_menu.
 */
export function expectedVipRowDestination(state, { entry, fromPath }) {
  const params = (url) => new URL(url).searchParams;
  const at = (url, pathname) => new URL(url).pathname === pathname;
  if (state === 'intro') {
    return {
      describe: `/hub/vip-membership/monthly?start=checkout&entry=${entry}`,
      matches: (url) => at(url, '/hub/vip-membership/monthly') && params(url).get('start') === 'checkout' && params(url).get('entry') === entry,
      checkoutExpected: true,
    };
  }
  if (['comeback', 'regular', 'unknown', 'term_ending'].includes(state)) {
    return {
      describe: `/hub/vip-membership/monthly?entry=${entry}`,
      matches: (url) => at(url, '/hub/vip-membership/monthly') && params(url).get('entry') === entry && params(url).get('start') !== 'checkout',
      checkoutExpected: false,
    };
  }
  if (state === 'verify') {
    return {
      describe: `/hub/verify-phone?next=${encodeURIComponent(fromPath)}`,
      matches: (url) => at(url, '/hub/verify-phone') && String(params(url).get('next') || '').split('?')[0] === String(fromPath).split('?')[0],
      checkoutExpected: false,
    };
  }
  if (state === 'update_card') {
    return {
      describe: `/hub/vip-membership/manage?entry=${entry}`,
      matches: (url) => at(url, '/hub/vip-membership/manage') && params(url).get('entry') === entry,
      checkoutExpected: false,
    };
  }
  throw new Error(`no destination for state ${state}`);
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
