# Poker Near Me Venue Page: Report A Problem, Live Games, Hours, Last Checked, Player Notes (2026-12-01)

## What Changed And Why It Was Broken

| Item | Root cause | Fix | Guard |
|---|---|---|---|
| Report A Problem | Players had no way to say a listing was wrong; the only bug route was the global widget, with no venue, field or link | `pnm_venue_reports` + `pnm_submit_venue_report` write the report and a `[BUG]` `live_help_tickets` row in one transaction; that table's `zz_bug_report_reaches_owner` trigger delivers it to the owner Messenger Report A Bug inbox with a phone push. No second delivery path | Test pins the `[BUG]` ticket insert, the RPC call, no other delivery, the footer the route parses, rate-limit keys |
| Live games | The banner showed one evidence kind at a time: one observed game hid every catalog game, and catalog rooms read "Cash Games Offered" beside a hero that could read "Live Tables Reported" | `venueLiveGameSections.mjs` splits Running Now (observed), Estimated Activity (modeled), Games Spread (PokerAtlas catalog, never a count), each with its own clock | Test feeds mixed evidence and asserts catalog rows never carry tables and stale observations never count |
| Hours | The Hours fact read `venue.hours`, a column that is empty on all 678 rooms, so every page said Not Listed; the populated columns held two bulk defaults (122 clubs share one pair, 197 rooms share a bare 24/7) | `venueHours.mjs` prints stored `hours_weekday` and `hours_weekend` except the bulk defaults and impossible spans | Test asserts every bulk default prints nothing and real values print |
| Freshness | Each block used its own wording, or none at all | `venueLastChecked.mjs`: one "Last Checked Mon D, YYYY, h:mm AM TZ" stamp, assembled from Intl parts so the server and browser renders match, in the venue's own zone, and only from a real past timestamp | Test pins the format, refuses future times and requires a stamp on the live, upcoming, cash and series blocks |
| Player Notes | New | `pnm_venue_player_notes`. The API never returns a user id; it names only the viewer and accepted friends (the check-in rule), refuses links, emails and phones, applies checkProfanity and the `can_review` restriction, and allows 3 notes an hour | Test asserts no user id, the Player fallback, newest first and the refusals |

## Method For Future Agents

1. Fix the source (data rule, API shape, schema constraint) rather than the rendering symptom.
2. Put the rule in a pure module and import it in the page, so the rule can be tested.
3. Add a test that fails the build if the rule regresses, and register it in `__tests__/_test-guards-exist.test.mjs`.
4. For each fix, record why it broke (table above). Then check the neighbouring paths for the same fault: the hero status, the banner, and the schedule badge all had the wording fault.
