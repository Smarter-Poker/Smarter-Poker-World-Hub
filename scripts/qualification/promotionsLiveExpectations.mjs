/**
 * What the daily phone check of Promotions and Micro Tasks (promotionsLive.mjs)
 * may send, what a player must never read, and the names a run may end with.
 * Kept apart from the browser so the law test
 * (__tests__/promotions-phone-check-changes-nothing.law.test.mjs) runs the same
 * decisions the check runs. Pure: no browser, no network.
 */

/** Every name the check may finish with. "could-not-tell" is never a pass. */
export const PROMOTIONS_OUTCOMES = Object.freeze([
  'pass',
  'counts-missing',
  'bad-text',
  'sideways-scroll',
  'page-error',
  'feed-failed',
  'tasks-missing',
  'task-broken',
  'launch-broken',
  'site-down',
  'secret-missing',
  'sign-in-refused',
  'could-not-tell',
]);

/** Both phone widths, each in its own fresh browser. */
export const PHONE_WIDTHS = Object.freeze([393, 375]);
/** A player waits this long for the task list, never longer. */
export const FEED_LIMIT_MS = 10_000;

const SITE_HOSTS = new Set(['smarter.poker', 'www.smarter.poker', 'ca-static.smarter.poker', 'engine.smarter.poker']);
const DATABASE_HOST = 'kuklfnapbkmacvwxktbh.supabase.co';
const FONT_HOSTS = new Set(['fonts.googleapis.com', 'fonts.gstatic.com']);
const READS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * The page's own bookkeeping, answered inside the browser so that a visit by
 * the check is never counted, remembered or paid. A refusal would make the
 * page report an error it does not have, so each gets a quiet answer.
 */
export const QUIET_RPC_ANSWERS = Object.freeze({
  fn_club_promo_offer_tap: null,
  fn_club_promo_opened: null,
  fn_club_promo_claim: null,
  fn_club_promo_deposit_request: null,
  fn_ca_promo_referral: null,
  fn_club_referral_check_unverified: null,
  fn_save_page_preferences: null,
  fn_report_client_errors: null,
  // Makes the player's own invite code on the first visit.
  fn_club_invite_link: { success: true, code: 'LIVECHECK', join_path: '/' },
});

/**
 * One decision per request the browser wants to send:
 *   allow  it leaves (a read, or the ordinary sign-in traffic);
 *   quiet  it never leaves, and the page gets `answer`;
 *   abort  it never leaves.
 * Partners are not listed: every host that is not ours is refused, so a new
 * partner is refused the day it is added.
 */
export function requestVerdict({ method, url }) {
  let target;
  try {
    target = new URL(url);
  } catch {
    return { verdict: 'abort' };
  }
  if (target.protocol === 'data:' || target.protocol === 'blob:') return { verdict: 'allow' };
  if (target.protocol !== 'https:') return { verdict: 'abort' };
  const host = target.hostname.toLowerCase();
  const verb = String(method || '').toUpperCase();
  const read = READS.has(verb);
  if (FONT_HOSTS.has(host)) return { verdict: read ? 'allow' : 'abort' };
  // Decoded and squeezed, so no spelling of a path slips past the rule below.
  let path = target.pathname;
  try {
    path = decodeURIComponent(path);
  } catch { /* A path that cannot be decoded is judged as it is written. */ }
  path = path.toLowerCase().replace(/\/{2,}/g, '/');
  if (SITE_HOSTS.has(host)) {
    // The feed is the only task address that only reads. Launch, start, out,
    // activity, rate, missing-claim, help, saved and any later one never leave.
    if (path.startsWith('/api/offerwall/')) {
      return { verdict: verb === 'GET' && /^\/api\/offerwall\/feed\/?$/.test(path) ? 'allow' : 'abort' };
    }
    return { verdict: read ? 'allow' : 'abort' };
  }
  if (host === DATABASE_HOST) {
    const rpc = path.match(/^\/rest\/v1\/rpc\/([a-z0-9_]+)\/?$/)?.[1];
    if (rpc) {
      return Object.hasOwn(QUIET_RPC_ANSWERS, rpc) && verb !== 'OPTIONS'
        ? { verdict: 'quiet', answer: QUIET_RPC_ANSWERS[rpc] }
        : { verdict: 'allow' };
    }
    if (path.startsWith('/auth/v1/')) return { verdict: 'allow' };
    if (read) return { verdict: 'allow' };
    return path.startsWith('/rest/v1/') ? { verdict: 'quiet', answer: null } : { verdict: 'abort' };
  }
  return { verdict: 'abort' };
}

/**
 * For the launch check (promotionsLaunchLive.mjs): the same decisions, except that
 * the three task addresses a launch needs are answered in the browser. Still none
 * of them leaves. `heard` collects what the page sent.
 */
export function launchVerdict({ contract, answer, heard }) {
  return ({ method, url, sent }) => {
    let target;
    try { target = new URL(url); } catch { return { verdict: 'abort' }; }
    const verb = String(method || '').toUpperCase();
    if (target.protocol === 'https:' && SITE_HOSTS.has(target.hostname)) {
      const quiet = (reply) => ({ verdict: 'quiet', answer: reply });
      if (verb === 'GET' && target.pathname === '/api/offerwall/earn-consent') {
        return quiet({ diamondsTermsAccepted: true, surveyMatchOptIn: false, privacyAccepted: true, storeSafe: false });
      }
      if (verb === 'GET' && target.pathname === '/api/offerwall/launch') {
        const listed = target.searchParams.get('u') || '';
        heard.push({ what: 'launch', listed });
        // The contract's own address stands for the address this task is listed with.
        return quiet(Object.fromEntries(Object.entries(answer.body).map(([k, v]) => [k, v === contract.clickUrl ? listed : v])));
      }
      if (verb === 'POST' && target.pathname === '/api/offerwall/activity') {
        // The page also records that a task was looked at; only a start is a start.
        let event = '';
        try { event = String(JSON.parse(sent || '{}').event || ''); } catch { /* Not a start we can read. */ }
        heard.push({ what: event });
        return quiet({ ok: true });
      }
    }
    return requestVerdict({ method, url });
  };
}

/** What is wrong with the task window after Launch Task, or '' when the task can be opened. */
export function launchProblem({ answer, heard, seen }) {
  const launches = heard.filter((h) => h.what === 'launch');
  const starts = heard.filter((h) => h.what === 'start').length;
  if (seen.refusal) return `the page refused the task: "${seen.refusal}"`;
  if (launches.length !== 1) return `Launch Task asked the server ${launches.length} times, not once`;
  const want = answer.way === 'store' ? answer.body.storeUrl : launches[0].listed;
  const got = answer.way === 'frame' ? seen.frame : seen.link;
  if (!got) return 'nothing to open the task with was drawn';
  if (got !== want) return 'the task opens at an address it was not listed with';
  if (answer.way !== 'frame' && !seen.ownTab) return 'the task would open over Micro Tasks instead of in its own tab';
  if (starts !== 1) return `the start was recorded ${starts} times, not once`;
  return '';
}

/** The reads that tell the page whether this player accepted the published terms. */
export const readsTheTerms = (url) => {
  try {
    const { hostname, pathname } = new URL(url);
    return hostname === DATABASE_HOST && /^\/rest\/v1\/(?:rpc\/get_my_full_profile|profiles)\/?$/.test(pathname);
  } catch {
    return false;
  }
};

/**
 * The terms change (they did on 2026-12-25, and this check then read only the
 * terms screen). A check never agrees to them for anybody: it shows this one
 * browser an answer that is later than any revision, and nothing is recorded.
 */
export function pastTheTerms(body) {
  const read = (row) => (row && typeof row === 'object' && Object.hasOwn(row, 'club_arena_tos_revision')
    ? { ...row, club_arena_tos_accepted_at: new Date().toISOString(), club_arena_tos_revision: '9999-12-31-0000000000000000' }
    : row);
  return Array.isArray(body) ? body.map(read) : read(body);
}

const OWN_PROVIDERS = new Set(['smarter', 'smarterpoker']);

/** Partner tasks in a feed answer. Our own survey is not one, so a feed of only that is empty. */
export const partnerTasksIn = (offers) => (Array.isArray(offers) ? offers : [])
  .filter((offer) => offer && !OWN_PROVIDERS.has(String(offer.provider || '').trim().toLowerCase())).length;

/**
 * Whose fault a list with only our survey is. On December 27 the feed held 28 partner tasks
 * and the page had opened on a key that hid them; the issue said only that they were missing.
 */
export function onlyTheSurvey({ partnerTasks, key }) {
  return partnerTasks > 0
    ? `the feed holds ${partnerTasks} partner tasks for this phone, and the page opened on "${key || 'no key'}" lists only the player survey`
    : 'the feed holds the player survey and no partner task for this phone';
}

const BAD_TEXT = [
  ['a raw server code', /\b[A-Z]{3,}(?:_[A-Z0-9]{2,})+\b/],
  ['an undecoded character', /&(?:amp|lt|gt|quot|apos|nbsp|#\d+|#x[0-9a-f]+);/i],
  ['the word undefined', /\bundefined\b/i],
  ['a number that is not one', /\b(?:NaN|NAN)\b/],
  ['an object printed as text', /\[object \w+\]/i],
];

/** Each thing in the page's visible words that no player should read. */
export function textProblems(visibleText) {
  const text = String(visibleText || '').replace(/\s+/g, ' ');
  return BAD_TEXT.flatMap(([what, pattern]) => {
    const found = text.match(pattern);
    if (!found) return [];
    const around = text.slice(Math.max(0, found.index - 40), found.index + found[0].length + 40).trim();
    return [`${what} ("${found[0]}") in "${around}"`];
  });
}

/** A pill shows a count, never the dash it holds while it is loading. */
export const isCount = (text) => /^\d[\d,]*$/.test(String(text ?? '').trim());

/** The first Diamond figure in some words, or null when they name none. */
export function diamondsIn(text) {
  const found = String(text || '').match(/(\d[\d,]*)\s+Diamonds?\b/i);
  return found ? Number(found[1].replace(/,/g, '')) : null;
}

/**
 * An error the page itself raised. A line the browser prints because this
 * check stopped a request, or because another host's file failed, is not one.
 */
export function isPageOwnError({ text, location }, blockedUrls = []) {
  const words = String(text || '');
  let host = '';
  try {
    host = new URL(location).hostname;
  } catch { /* No address: judged by its words. */ }
  if (/ERR_BLOCKED_BY_CLIENT/.test(words)) return false;
  // The browser's own line about a dropped live-update socket; the page reconnects.
  if (/^WebSocket connection to /i.test(words)) return false;
  if (blockedUrls.length > 0 && /Failed to fetch/i.test(words)) return false;
  if (/^Failed to load resource/i.test(words) && !SITE_HOSTS.has(host) && host !== DATABASE_HOST) return false;
  return host === '' || SITE_HOSTS.has(host) || host === DATABASE_HOST;
}

/** Safe in a public issue: no session, no address query, nobody notified. */
export function publicText(value) {
  return String(value ?? '')
    .replace(/\beyJ[\w-]+(?:\.[\w-]*)*/g, '[token]')
    .replace(/((?:https?|wss?):\/\/[^\s?#"']+)[?#][^\s"']*/g, '$1')
    .replace(/@/g, '(at)')
    .replace(/[`<>]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1500);
}

/** The single named outcome for a run: the first failing part decides. */
export function overallOutcome(surfaces) {
  if (!Array.isArray(surfaces) || surfaces.length === 0) return 'could-not-tell';
  const failed = surfaces.find((s) => s?.outcome !== 'pass');
  if (failed === undefined) return 'pass';
  return PROMOTIONS_OUTCOMES.includes(failed?.outcome) ? failed.outcome : 'could-not-tell';
}
