# Home Games: Root Cause And Hardening Ledger

Read this before changing Home Games in World Hub or Club Commander. Each entry is a defect that reached review or production during the December 16 and 17, 2026 build: what broke, why, how it was fixed at the cause, and what now fails if it comes back. Add an entry for every new fix; a fix without a pin is not finished.

Method for every fix: reproduce it, fix the cause rather than the symptom, verify live, then ask what else has the same shape and pin the class, not only the instance.

## Database

| Defect | Why It Broke | Fix | What Pins It |
| --- | --- | --- | --- |
| A player could not withdraw from a seat (`SYSTEM_ONLY_FIELD`). | The seat functions wrote an RSVP timestamp that only the database trigger may maintain. | #4217: the functions stop assigning it; the trigger owns it. | `home-game-event-seats-postgres.test.mjs` reproduces the withdrawal, a move, a refused third-party release and the protected field. |
| Two players could race for one seat. | Seat claims were checked and then written without a uniqueness guarantee. | The December 16 seat releases: uniqueness is enforced in the database. | The same test runs 100 simultaneous claims and requires exactly one winner. |
| Signed-in discovery showed no personal results. | The directory made a second read of a service-only roster; its authorization error suppressed everything. | #4229: the viewer's membership comes back in the already-authorized projection, one request. | `poker-near-me-console-home-games.test.mjs` requires one call per directory read and a fail-closed result. |
| Seat holds expired at the wrong moment for rooms outside UTC. | Expiry was computed on server wall-clock time, and its tests depended on the machine's zone. | The December 16 seat time zone release: expiry uses the room's zone and instants. | Seat tests set zones explicitly; `home-game-desk-phase.test.mjs` adds daylight saving dates for the desk. |
| The break timer vanished when a host switched devices; an ended game showed no elapsed time. | The timer lived in the browser, and ending a game left table clocks open. | #4239: both are stored and closed in the database. | `home-game-planner-postgres.test.mjs` (continuity and recap). |
| Opt-in alerts stored the wrong title, message and category. | `SELECT * INTO heading, detail, kind` over a four-column list assigns by position and silently drops a column. | #4242 (`20261217041000`): the three columns are named. | `home-game-alerts-postgres.test.mjs` checks all five topics and a mute; `home-game-star-into-a-list.law.test.mjs` refuses the pattern in any later migration. |
| One seat action sent up to five live updates to every open screen. | Row-level triggers on reservations, RSVPs, tables and games, plus an explicit send in `hg_command`, each called `realtime.send`; screens hid it behind a 200 ms debounce. | `hg_board_signal` sends once per group per transaction; seven functions use it. | `home-game-reliability-postgres.test.mjs` requires exactly one update for each of 23 actions; the migration refuses any other function that sends to the board directly. |
| A retried seat claim told the player their own seat was taken. | The claim was not idempotent and the client minted a new key on every request. | The server returns the reservation the caller already holds; the client keeps one key per tap and retries only network failures. | `home-game-reliability-postgres.test.mjs`, `home-game-seat-claim.test.mjs`. |
| A seat at a second table of the same game was refused as `SEAT_TAKEN`. | A unique index was never mapped to a meaningful error. | It now returns `ALREADY_AT_TABLE`. | `home-game-reliability-postgres.test.mjs`. |
| A second host device could silently overwrite a newer seat move. | `move` was the only host write with no stale-state guard. | The client sends the seat it showed; the server refuses a mismatch with `SEAT_CHANGED`. | Host-device test in `home-game-reliability-postgres.test.mjs`. |
| An account that had hosted or joined a game could not be deleted. | Owner and host foreign keys RESTRICT, four NO ACTION keys, and nine user columns with no key at all. | SET NULL or CASCADE keys plus one cleanup path, `hg_account_leaves`. | `home-game-trust-postgres.test.mjs` deletes a host and member and scans every uuid column; the migration refuses to finish if any Home Games key still blocks deletion. |
| Nothing in the database said hosts take no rake or players are of age. | The rules lived in no layer at all. | Versioned terms (`hg_terms_acceptance`) and a screen on listing text; the two blocking triggers ship after the screens that record acceptance. | `home-game-trust-postgres.test.mjs`; `home-game-listing-text.test.mjs` proves the SQL and JavaScript rule lists are identical. |
| Closing a group left games, requests, arrival details and links behind; addresses outlived the night. | Closing only flipped a flag, and nothing ran when a game ended. | A close trigger and an end-of-night trigger clear them as part of the same write. | `home-game-trust-postgres.test.mjs`. |
| Three different fallback time zones for a group (New York, Chicago, UTC). | The trigger silently rewrote a missing zone, hiding the disagreement. | A missing or unknown zone is refused; one default. | `home-game-operations-postgres.test.mjs`; `home-game-timezone-fallback.law.test.mjs` refuses a new hard-coded fallback. |
| Players in several groups got so many pushes they turned all of them off, urgent ones included. | No limit across groups. | Six non-urgent pushes a day per player, decided once when the alert is created, plus one summary; urgent alerts never capped. | `home-game-alerts-postgres.test.mjs`. |
| A player with no working device never learned a game was cancelled. | Urgent alerts reached only the in-app bell. | One email per urgent notification, consent rechecked at send, fixed text with no address; the host report counts it. | `home-game-alerts-postgres.test.mjs`, `home-game-alert-email.test.mjs`. |
| Home Games failures were visible only to someone who opened the staff page. | No alert was ever raised. | Seat-claim, push-failure and stuck-game checks write to the internal alert inbox from the existing dispatcher, never to the owner. | `home-game-operations-postgres.test.mjs`. |
| Host support reports carried only a topic. | No device details were collected or stored. | Bounded, cleaned diagnostics sent after the report is recorded. | `home-game-diagnostics.test.mjs`, `home-game-operations-postgres.test.mjs`. |

## Browser

| Defect | Why It Broke | Fix | What Pins It |
| --- | --- | --- | --- |
| A redeemed invitation key returned to the address bar. | The router restored the old address after the page cleaned it. | #4235: clean history is synchronized with router state. | `pnm-discovery-search-alerts-planner.test.mjs` pins the join page's history handling. |
| Two arrival forms appeared after a planner refresh. | Sibling components shared a key. | #4235: distinct keys. | `home-game-house-rules.test.mjs` requires one arrival editor and one discussion per game, with distinct keys. |
| An early viewer saw Camera Off until a manual refresh; two cameras could start at once. | The page read availability once, and starts on different servers did not exclude each other. | #4221: the page observes availability and starts take a shared lock. | `home-games-alternate-privacy.test.mjs` (discovery, occupied camera, concurrent start). |
| The desk showed "Unconfirmed Seats" for open seats and had no phase. | The label described the arithmetic rather than the meaning, and status was read from one flag. | #4244: one pure module, `gamePhase.mjs`, supplies phase, outlook and seat math. | `home-game-desk-phase.test.mjs`. |
| Preferred seat offered Seat 9 at a six-handed table. | The list was hardcoded to ten. | #4244: `preferredSeat.mjs` follows the table. | `home-game-preferred-seat.test.mjs`. |
| Alerts for a group without a social page had no action buttons. | The link pattern knew one of the two link shapes the database produces. | #4244: both shapes match. | `join-notice-push-actions.test.mjs`. |
| Emoji in a Home Games toast and two directory pages. | Rule 7 was checked by eye. | #4244: removed. | `home-game-no-emoji.test.mjs` scans the Home Games paths. |
| An alert link for a group without a social page opened the group but not the RSVP. | The page never read the link's parameters. | One effect opens the RSVP for an approved member and cleans the address. | `home-game-alert-rsvp-intent.test.mjs`. |
| Co-hosts could not start the room camera. | Owner-only checks in the camera route and the desk. | `groupCameraHost` uses the same staff rule as the desk. | `home-game-camera-cohost.test.mjs`. |
| The listing amenity and style keys were kept in four places. | Each screen and the API had its own copy. | One module, `listingOptions.mjs`. | `home-game-listing-options.test.mjs` compares it with the database whitelist. |
| Seats left the keyboard order and showed status by colour only. | Seats used `disabled` and colour alone. | Full accessible names, `aria-disabled`, text marks and rims; low-light text at 4.5:1 or better. | `home-game-seat-accessibility.test.mjs`. |
| Game health was split across three panels. | Each feature added its own figures. | One Insights panel, with links from the others. | `home-game-health-insights.test.mjs`. |

## Delivery

| Defect | Why It Broke | Fix | What Pins It |
| --- | --- | --- | --- |
| A regression test passed locally and would never have run again. Seven more Home Games test files had never run in CI. | This repository has no glob runner: a test runs only when a workflow names it. | #4244: every file is named. | `every-home-game-test-runs-in-ci.law.test.mjs` fails on any Home Games test no workflow names. |
| Pull requests were refused for the Vercel upload file ceiling (14,001 and 14,004 of 14,000). | Main sat within five files of the ceiling, so any release adding runtime files failed whatever it changed. | #4217 excluded CI-only tests; #4244 excluded 31 dead root artifacts, leaving about 25 files of room. | `check-vercelignore-parity.mjs` in the required checks; it also refuses excluding a file the build reads. |
| Concurrent releases conflicted on the migration history and upload manifests. | Every release appended at the same line. | #4239: Home Games entries are grouped away from the shared append point. | The lineage and parity checks in the required set. |
| Releases kept hitting the Vercel upload ceiling (14,001, 14,004, 14,003). | About 1,900 migration files were uploaded although the build never reads the old ones. | Migrations from before July 2026 leave the upload (543 files), leaving about 540 files of room. | `check-vercelignore-parity.mjs` refuses an exclusion the build depends on. |
| The staff operations figures had no page. | They were added as a button on an unrelated report. | #4244: `/hub/admin/home-game-operations`. | `home-game-operations-page.test.mjs`. |

## Club Commander

Recorded in the Commander repository, `docs/changelog/2026-12-17-home-host-scope.md` and `2026-12-17-home-host-shortcuts.md`, pinned by `tests/unit/homeHostScope.law.test.js`: commercial pages in the host's command palette and Settings, unbounded group edits, and a Start Game control that stayed disabled after a failure.

## Not Yet Verified On Hardware

Push on a physical iPhone and Android phone, a physical room camera, and a stream of several hours have not been tested on real devices. Browser, database and simulated-camera tests passed. Treat a report from a real device as new information, not as a regression.
