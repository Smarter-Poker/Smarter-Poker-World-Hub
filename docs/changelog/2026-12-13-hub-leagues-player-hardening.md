# Player Poker Leagues pages: confirmed defects fixed at the root (2026-12-13)

Pages: `pages/hub/commander/leagues/index.js`, `pages/hub/commander/leagues/[id].js`.
Helpers: `src/lib/commanderLeagueDisplay.js`. Guards:
`__tests__/commander-league-player-hardening.test.mjs` (registered in
`__tests__/_test-guards-exist.test.mjs`) and `__tests__/commander-league-display.test.mjs`.

Coded to the Commander league API contract that ships with the server change of
the same day (practice leagues excluded, `events_count`, `champion_name`,
`rank`/`qualified`/`clinched` on `/leagues/my`, `played` on rank history,
`points_from_cut`, `payout_ladder`, `sponsor`, `finalized`/`review_until`,
`/public/league-rankings`).

| # | Fix | Root cause | Guard test |
|---|-----|------------|------------|
| 1 | My Leagues shows `Rank #N Of M`, Qualified and Clinched, or "Not Yet Ranked" | The card read `my_rank`, which the server never sent | My Leagues reads rank, qualified and clinched...; the list page reads the mapped row... |
| 2 | My Leagues hides any league not active, upcoming or completed (and practice) | Rows were rendered whatever their league status | My Leagues reads rank, qualified and clinched... |
| 3 | League cards read `events_count` and `champion_name`; organizer, venue and accrued pool reads removed (season label shown instead) | The cards read fields the public list does not send, so they printed "League Organizer" | league cards read events_count and champion_name... |
| 4 | Both pages get the token from `getFreshAccessToken()` (SDK `getSession()` refresh); the staff `/standings` fallback is gone; a public-standings 401 shows "Sign In To See Standings" | The raw stored token was sent after expiry and silently 401'd; a 404 fell back to a staff-only route | league pages refresh an expired session...; a 401 is Sign In... |
| 5 | Join shows ALREADY_JOINED, LEAGUE_CLOSED and generic errors, a success line, and revalidates My Season | Any failure went to `console.warn` only and My Season was never refetched | join shows its errors and success... |
| 6 | A public-standings 404 (practice or missing) says "Standings Are Not Available For This League" | Every non-OK standings response rendered as "No Standings Yet" | detail page shows Sign In, Not Available and Retry states... |
| 7 | Events tab maps `players`, `multiplier`, `tournament_id`; completed events show the date only; upcoming events come from `/leagues/[id]` `events` with their start time | The card read `field_size`, `points_multiplier`, `buyin_amount` and printed a "TBD" clock for date-only events | events merge scored public-standings events with upcoming scheduled events |
| 8 | Rank History renders `played: false` as "Did Not Play" with no points | Every entry printed "League Event +0 Pts" | a rank-history entry the player sat out reads Did Not Play... |
| 9 | Cut-line gap reads `points_from_cut` | The page read `points_to_cut_line`, which does not exist | the cut-line gap reads points_from_cut |
| 10 | 5xx and network failures show an error with Retry, distinct from "League Not Found" / "No Leagues Found"; the error screen renders inside `CommanderPageShell` | Every failure collapsed into the not-found screen, rendered outside the shell | a 401 is Sign In, a 404 is Not Found...; list page shows a Retry error... |
| 11 | "Chance To Make The Final" hidden when `make_final_pct` is null; the simulations line hidden under two simulations | `Number(null)` became 0%, and one simulation printed "Based On 1 Simulated Finishes" | no cut hides Chance To Make The Final... |
| 12 | Hall Of Fame entries show league name and season label | The entry read only `season`, so every row said "Past Season" | Hall Of Fame names each entry... |
| 13a | Smarter.Poker Rankings (top 25 of `/public/league-rankings?limit=50`) on the leagues index, visible signed out | Not wired | Smarter.Poker Rankings shows the top 25... |
| 13b | Sponsor shown as "Presented By"; linked only for an https URL | Not wired | a sponsor link is only rendered for an https URL |
| 13c | Projected Season Payouts from `payout_ladder` | Not wired (the page estimated from config only) | projected season payouts come from payout_ladder |
| 13d | Finalized banner: "Final Standings Published - Questions Accepted Until <local date time>" or "Review Window Closed" | Not wired | finalized standings announce the review window... |
| 13e | Question My Points can name a completed event (`tournament_id`); NOT_IN_LEAGUE explained | Not wired; a 403 showed the raw server text | Question My Points can name an event... |
| 14 | Dispute `useSWR` key is `mounted && id && hasMySeason ? ... : null` | The key was gated on `hasMySeason` only | Question My Points ... its SWR key is mounted-gated |
| 15 | Realtime subscriptions on `commander_leagues` / `commander_league_standings` removed; the list SWR polls every 60 s and the detail SWR every 30 s, both with `revalidateOnFocus` | Pages read live updates straight from raw tables that the public could also read (earnings, account ids, merge data); public SELECT on them is being revoked, and the API routes are the only supported read path | league pages poll the API instead of subscribing to raw league tables |
