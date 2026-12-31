# a-cancelled-call-reaches-nobody

Trivia's `trivia_monthly_championship_standings_v1` and `trivia_championship_event_status_v1` were cancelled at the 8 second limit on every request from 2026-12-30 19:32Z to 2026-12-31 06:43Z: 173 and 174 requests at the gateway, all 500. `operational_alert_events` holds no row about them.

Why nothing was raised:

- `pages/api/trivia/championship.js` calls `reportApiError`, which only writes to the console.
- `scheduled_job_watch_v1` raises `DatabaseCallNearItsTimeLimit` from `pg_stat_statements`. A cancelled statement is not counted there.

How often this would fire: in the 24 hours to 2026-12-31 07:44Z the gateway shows four functions cancelled for a server client on this library version (`supabase-js/2.112.4`): the two above, `fn_low_chips_candidates` (11 times) and `fn_sp_critical_scan` (2). The last two came from a different Node version, and I did not confirm that they are this app. That is at most four rows for the day. Browser and engine calls use other clients and are not covered.

A first version failed the production build, because `src/components/seo/DailyTournamentFilterHubPage.jsx` brings the server client into a browser bundle and the alert writer needs `node:crypto`. The import is now inside a `typeof window === 'undefined'` branch, and `next build --webpack` compiles.
