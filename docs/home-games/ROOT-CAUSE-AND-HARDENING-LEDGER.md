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

## Delivery

| Defect | Why It Broke | Fix | What Pins It |
| --- | --- | --- | --- |
| A regression test passed locally and would never have run again. Seven more Home Games test files had never run in CI. | This repository has no glob runner: a test runs only when a workflow names it. | #4244: every file is named. | `every-home-game-test-runs-in-ci.law.test.mjs` fails on any Home Games test no workflow names. |
| Pull requests were refused for the Vercel upload file ceiling (14,001 and 14,004 of 14,000). | Main sat within five files of the ceiling, so any release adding runtime files failed whatever it changed. | #4217 excluded CI-only tests; #4244 excluded 31 dead root artifacts, leaving about 25 files of room. | `check-vercelignore-parity.mjs` in the required checks; it also refuses excluding a file the build reads. |
| Concurrent releases conflicted on the migration history and upload manifests. | Every release appended at the same line. | #4239: Home Games entries are grouped away from the shared append point. | The lineage and parity checks in the required set. |
| The staff operations figures had no page. | They were added as a button on an unrelated report. | #4244: `/hub/admin/home-game-operations`. | `home-game-operations-page.test.mjs`. |

## Club Commander

Recorded in the Commander repository, `docs/changelog/2026-12-17-home-host-scope.md` and `2026-12-17-home-host-shortcuts.md`, pinned by `tests/unit/homeHostScope.law.test.js`: commercial pages in the host's command palette and Settings, unbounded group edits, and a Start Game control that stayed disabled after a failure.

## Not Yet Verified On Hardware

Push on a physical iPhone and Android phone, a physical room camera, and a stream of several hours have not been tested on real devices. Browser, database and simulated-camera tests passed. Treat a report from a real device as new information, not as a regression.
