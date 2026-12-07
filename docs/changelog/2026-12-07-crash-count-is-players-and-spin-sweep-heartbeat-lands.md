# The crash count is players' crashes, and the spin sweep's heartbeat lands

Digest item for 2026-12-06: "45 app crashes".

| Crashes | Where they came from | State |
| --- | --- | --- |
| 42 | One local build at `http://127.0.0.1:3569` (Academy course pages), run against production's service key | Never reached a player. The reporter now stores a crash only on the production server, and never for a local page (`src/lib/crashSource.mjs`, used by both writers of `client_crash_log`) |
| 3 | `/hub/venues/bellagio-poker-room`, "Cannot access 'ag' before initialization", introduced by #3715 | Fixed 27 minutes later by #3721, which also added its law |

Found while sweeping for writes the database refused that day:

- `spin-sweep` wrote its heartbeat with status `attention`, which
  `probe_heartbeats_status_check` refuses (17 times in a day). The 2026-08-31
  repair changed the response and left the heartbeat. They are now one value,
  and a law checks the literal every probe writes.
- The same job read `v_spin_reserve_health` unfiltered. PostgREST answers at most
  1,000 rows and the view holds 4,741, nearly all empty pools of retired
  certification clubs. It paged `reserve_thin` for clubs that no longer run
  Spins and could miss the one pool players use. It now reads pools that have
  run a Spin or have a fault, and calls a pool thin only if its ledger moved in
  the last 7 days. An unreadable ledger keeps the alarm on.
- The magazine's Hand Of The Month read of `ca_shared_hands` is refused (42501)
  and the error was dropped, so the section was silently empty. The error is now
  logged; the grant is a Club Arena migration.

Found when this change was submitted: the Vercel upload was two files under its
14,000-file ceiling, so any pull request that added three files would have been
refused. 11 test families that `build:vercel` never runs are no longer uploaded
(GitHub still runs them).
