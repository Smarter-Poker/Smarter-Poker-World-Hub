/**
 * WHAT EACH POKER NEAR ME TAB RENDERS ON THE SERVER (2026-11-30).
 *
 * Measured on production 2026-11-29: /hub/poker-near-me/series, /tours,
 * /daily-tournaments and /events-calendar all served the same server HTML as
 * /venues - the first 24 rooms of the directory in __NEXT_DATA__ and eight
 * "Featured Poker Rooms" cards - and no series, tour or tournament at all.
 * The Series tab's server HTML contained no series. The status rail on every
 * tab said "Schedule: No events reported" while the schedule was still
 * loading, which is a false statement, not a loading state.
 *
 * Each tab now declares what it serves before the browser takes over:
 *   - the room tabs (venues, map, live games, saved, tools) keep the
 *     server-rendered directory, which is their content;
 *   - the event tabs render a neutral loading panel for their own content
 *     with a real link to the page that renders that content on the server
 *     (/hub/poker-series, /hub/poker-tours, /hub/daily-tournaments,
 *     /hub/events-calendar), and never a room list posing as their content.
 *
 * Pure: no imports.
 */

export const EVENT_TAB_SERVER_CONTENT = Object.freeze({
  series: Object.freeze({
    heading: 'Poker Series',
    loading: 'Loading Current And Upcoming Poker Series.',
    href: '/hub/poker-series',
    linkLabel: 'Open The Full Poker Series Schedule',
  }),
  tours: Object.freeze({
    heading: 'Poker Tours',
    loading: 'Loading Tour Circuits And Their Upcoming Stops.',
    href: '/hub/poker-tours',
    linkLabel: 'Open Every Poker Tour',
  }),
  'daily-tournaments': Object.freeze({
    heading: 'Daily Tournaments',
    loading: "Loading Today's Daily Tournaments.",
    href: '/hub/daily-tournaments',
    linkLabel: 'Open The Daily Tournament List',
  }),
  'events-calendar': Object.freeze({
    heading: 'Events Calendar',
    loading: 'Loading The Poker Events Calendar.',
    href: '/hub/events-calendar',
    linkLabel: 'Open The Events Calendar',
  }),
});

/**
 * `{ kind: 'events', ...copy }` for an event tab, `{ kind: 'directory' }` for
 * a room tab. Unknown slugs are the caller's 404 and never reach here.
 */
export function tabServerContent(slug) {
  const events = EVENT_TAB_SERVER_CONTENT[String(slug || '')];
  return events ? { kind: 'events', slug, ...events } : { kind: 'directory', slug: slug || 'venues' };
}

/** Whether the tab's server render carries the room directory. */
export function tabServesDirectory(slug) {
  return tabServerContent(slug).kind === 'directory';
}
