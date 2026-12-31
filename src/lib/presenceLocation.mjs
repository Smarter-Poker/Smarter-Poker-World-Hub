/**
 * WHERE A SIGNED-IN PERSON IS, FOR THEIR CLUB'S PLAYER MANAGEMENT (Dan,
 * 2026-12-31): "for the guys that are just online ... where they are at, like
 * what World Hub page are they on".
 *
 * The World Hub says which page it is showing through
 * fn_report_presence_location(area, page), the same writer Club Arena's
 * heartbeat uses (Club Arena migration 20261231191743). The area is one of a
 * fixed list and the page is a short plain label chosen here from the route,
 * so nothing a person typed and no address is ever sent, stored or shown. A
 * device with Messenger Active Status off says nothing.
 *
 * Who may read it is decided by Club Arena's reader, ca_club_online_locations:
 * the club's owner of record the whole club, everyone else their own downline.
 */

/** Said again at most this often while the page has not changed. */
export const LOCATION_RESEND_MS = 110_000;

/** The label the database accepts (fn_report_presence_location). */
export const PAGE_LABEL_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 &.+-]{0,39}$/;

const WORLD_HUB = 'World Hub';
const POKER_ARENA = 'Poker Arena';
const COMMANDER = 'Club Commander';

/** First match wins. [pattern, area, page]. */
const PAGES = [
  [/^\/(commander|hub\/commander)(\/|$)/, COMMANDER, 'Club Commander'],
  [/^\/hub\/trivia(\/|$)/, WORLD_HUB, 'Trivia'],
  [/^\/hub\/(messenger|notifications)(\/|$)/, WORLD_HUB, 'Messenger'],
  [/^\/hub\/(social-media|social-pages|post|saved-posts|pages|friends|user|profile|profile-edit)(\/|$)/, WORLD_HUB, 'Social'],
  [/^\/hub\/(reels|lives|live|video-library)(\/|$)/, WORLD_HUB, 'Video'],
  [/^\/hub\/(news|article|magazine|wire)(\/|$)/, WORLD_HUB, 'News'],
  [/^\/hub\/(poker-academy)(\/|$)/, POKER_ARENA, 'Poker Academy'],
  [/^\/hub\/(poker-arena|training|gto-trainer|preflop-charts|poker-tools|memory-games|poker)(\/|$)/, POKER_ARENA, 'Training'],
  [/^\/hub\/(diamond-store|marketplace|merch-store|club-shop)(\/|$)/, WORLD_HUB, 'Diamond Store'],
  [/^\/hub\/vip-membership(\/|$)/, WORLD_HUB, 'VIP'],
  [/^\/hub\/(smarter-rewards|daily-rewards|new-player-rewards|promotions|invite)(\/|$)/, WORLD_HUB, 'Rewards'],
  [/^\/hub\/(poker-near-me|near-you|my-venues|venues|take-a-seat|my-poker-nights)(\/|$)/, WORLD_HUB, 'Poker Near Me'],
  [/^\/hub\/(home-games)(\/|$)/, WORLD_HUB, 'Home Games'],
  [/^\/hub\/(tournaments|tours|series|poker-series|poker-tours|daily-tournaments|my-tournaments|events-calendar|weekly-games)(\/|$)/, WORLD_HUB, 'Tournaments'],
  [/^\/hub\/(bankroll|bankroll-manager|session-history|hand-history|toke-tracker)(\/|$)/, WORLD_HUB, 'Bankroll'],
  [/^\/hub\/leaderboards(\/|$)/, WORLD_HUB, 'Leaderboards'],
  [/^\/hub\/personal-assistant(\/|$)/, WORLD_HUB, 'Personal Assistant'],
  [/^\/hub\/(settings|avatars|email-preferences)(\/|$)/, WORLD_HUB, 'Settings'],
  [/^\/hub\/help(\/|$)/, WORLD_HUB, 'Help'],
];

/** The area and plain label of a World Hub route. */
export function hubLocation(pathname) {
  const raw = typeof pathname === 'string' ? pathname.split(/[?#]/)[0] : '';
  const path = raw.startsWith('/') ? raw : `/${raw}`;
  for (const [pattern, area, page] of PAGES) if (pattern.test(path)) return { area, page };
  return { area: WORLD_HUB, page: 'Home' };
}

/**
 * A reporter that says a page once, again when it changes, and otherwise at
 * most once every LOCATION_RESEND_MS. `send(area, page)` resolves to
 * `{ error }` the way a Supabase call does; a report that did not land is said
 * again on the next call.
 */
export function createLocationReporter({ send, activeStatus = () => true, now = () => Date.now() }) {
  let last = null;
  return async function report(userId, pathname) {
    if (!userId || !activeStatus()) return false;
    const { area, page } = hubLocation(pathname);
    const at = now();
    if (
      last &&
      last.userId === userId &&
      last.area === area &&
      last.page === page &&
      at - last.at < LOCATION_RESEND_MS
    )
      return false;
    const previous = last;
    last = { userId, area, page, at };
    try {
      const result = await send(area, page);
      if (result?.error) throw result.error;
      return true;
    } catch {
      // Decorative: a missed report only leaves the person reading "Online".
      last = previous;
      return false;
    }
  };
}
