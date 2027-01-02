/**
 * How far players get in Poker Near Me: of the pages opened to look for a game, how many led
 * to a room or tournament, and how many of those to something a player does with it. These
 * are uses, not people, because people are not counted here; a step can pass 100%.
 */
const LOOKING = new Set(['lobby', 'venues', 'map', 'live-games', 'daily-tournaments', 'events-calendar', 'series', 'tours', 'locations', 'saved', 'more', 'roadtrip', 'compare', 'alerts']);
const A_GAME = new Set(['venue-page', 'tournament', 'series-page', 'tour-page']);
const GOING = new Set(['directions_click', 'call_waitlist', 'call_click', 'website_click', 'waitlist_join_click', 'tournament_prereg_click', 'calendar_subscribe', 'reminder_set', 'going_set', 'checkin_done']);
const COMING_BACK = new Set(['room_saved', 'alert_saved', 'review_sent', 'tables_reported', 'bankroll_prefill']);

export function whereTheyStop(rows) {
  const total = (test) => (rows || []).filter(test).reduce((sum, row) => sum + (Number(row.uses) || 0), 0);
  const view = (row) => row.event === 'page_view';
  const steps = [
    ['Looked For A Game', total((row) => view(row) && LOOKING.has(row.surface))],
    ['Opened A Room Or Tournament', total((row) => view(row) && A_GAME.has(row.surface))],
    ['Took A Step To Go', total((row) => GOING.has(row.event))],
    ['Saved, Reported Or Reviewed', total((row) => COMING_BACK.has(row.event))],
  ];
  // The last two both follow opening a room, so both are measured against it.
  return steps.map(([label, uses], index) => {
    const from = index === 0 ? null : steps[index === 1 ? 0 : 1][1];
    return { label, uses, share: from ? Math.round((100 * uses) / from) : null };
  });
}
