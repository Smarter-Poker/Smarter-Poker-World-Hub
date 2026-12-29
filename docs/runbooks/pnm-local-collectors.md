# Poker Near Me local collector installation

The existing tour, daily-tournament and series LaunchAgents run immutable protected
source through `scripts/local_scraper_runtime.py`. PokerAtlas retains its
separate existing generation. This does not create another business schedule.

Use the configured external Python environment and a protected full revision:

```sh
python3 scripts/local_scraper_runtime.py install \
  --component tours \
  --repository "$PWD" --revision <protected-full-sha> \
  --root /Volumes/SmarterArchives/agent-evidence/extreme-archive/production-runtimes/pnm/tours \
  --state /Volumes/SmarterArchives/agent-evidence/extreme-archive/production-runtimes/pnm/tours/state \
  --inputs "$PWD/data" \
  --python /Users/smarter.poker/.local/share/smarter-poker-venv/bin/python3 \
  --credential-store /Users/smarter.poker/.local/share/smarter-poker-runtimes/pokeratlas
```

For the daily collector replace component `tours` and both component directory
segments with `tournaments`. The installer references the canonical credential
store internally, validates project and permissions, and never copies secrets.
Do not source environment files or print credential contents.

For the series collector use component/directory `series`. Its maintained
catalog input is `master_poker_series_list.json` (the venue catalog is the live
directory, read at runtime; `all-venues.json` is retired); the runner preserves
`--daemon` and the existing six-hour business loop.

Create each component's `tmp` and existing log directory on the SSD before
loading its maintained plist. Install the checked-in
`scripts/com.smarter-poker.tour-scraper.plist` and
`scripts/com.smarter-poker.tournament-schedule-daemon.plist` and
`scripts/com.smarter-poker.series-scraper.plist` into their existing
LaunchAgent registrations only after protected integration. Preserve the tour
three-day interval and the daily collector's existing daemon behavior.
Do not start a second writer or alter another scraper's registration.

PokerAtlas keeps its existing root and logs under
`/Users/smarter.poker/.local/share`; its LaunchAgent is now maintained as
`scripts/com.smarter-poker.pokeratlas-daemon.plist`.

Every LaunchAgent that runs `runner.py` sets `ExitTimeOut` to 30 seconds
(`LAUNCHD_EXIT_TIMEOUT_SECONDS`). On a stop the runner forwards the signal to
its collector's process group and SIGKILLs that group after
`STOP_GRACE_SECONDS` (10), so no collector outlives its runner. Without
`ExitTimeOut` launchd SIGKILLs the runner 5 seconds after SIGTERM, before it
can do that. On 2026-12-01 at 06:51 and 07:35 Chicago (incident
`4cdcc541-f030-48c0-bc0e-78368c8e942f`) a release restart
(`launchctl kickstart -k`) killed the PokerAtlas runner that way; the orphaned
collector kept the writer lock for another 96 seconds, the replacement
collector exited 0 on the held lock, and the runner raised
`LocalScraperRuntimeFailure` `daemon_exited_0`. Nothing caught it earlier
because the PokerAtlas plist was not in the repository and the other plists
had no test of their stop budget. `test_launchd_lets_every_runner_finish_its_own_stop`
in `scripts/test_local_scraper_runtime.py` now fails the build when a
maintained runner plist omits or lowers `ExitTimeOut`.

To install a changed plist, `launchctl bootout` the job, wait until its old
collector PID has exited (the loaded copy still has the old timeout), copy the
plist into `~/Library/LaunchAgents`, then `launchctl bootstrap` it and confirm
`launchctl print gui/$(id -u)/<label>` reports `exit timeout = 30`.

Run the installed runner's `check --root <component-root>`, verify launchd's
actual command and PID, then require collector persistence/readback and affected
public API behavior. A running process or current heartbeat alone is not proof
of fresh source coverage. Successful tour jobs exit rather than looping.

Unknown event prices, games, durations and locations remain unknown. Explicit
tour-stop summaries are distinct from individual events. Date-less source
entries and guessed-year promotions are rejected. PokerAtlas remains catalog
data, not running-table activity; Bravo live remains intentionally disabled.

Runtime roots contain installed production code/state and must be retained.
They live on the retained SSD2 archives volume, under
`/Volumes/SmarterArchives/agent-evidence/extreme-archive/production-runtimes/pnm`
(series, tours, tournaments and the shared `pdf-packages`), never in an
`agent-work` scratch tree. On 2026-11-16 between 22:45 and 23:35 Chicago the
SSD1 agent-work tree lost 498 of its 501 folders, including the three runtimes
then installed at `/Volumes/SmarterWork/agent-work/pnm-production-runtimes-20261009`,
and the collectors stayed down for eleven hours. `install` now refuses a root,
state or Python path whose given or resolved spelling passes through
`agent-work` or `.agent-trees` (`production_runtime_in_scratch_agent_work`).
Install the PDF adapters with
`<venv python> -m pip install --target <production root>/pdf-packages -r scripts/pnm-pdf-requirements.txt`
using an SSD TMPDIR and cache.
Remove only the delivery worktree, dependencies and task-owned scratch after
publication, not these registered production roots or their credential store.

## How the collectors decide what to read (2026-12-01)

- **The directory is the roster.** Every collector reads the listed rooms from
  the database view `pnm_listed_room_pokeratlas_slugs` (service role only).
  A room is collected only if it is listed and carries a PokerAtlas slug. A
  listed room without a slug is never read, so attach the slug (verified on
  its PokerAtlas page: same name, same city, same street address) in a `pnm_`
  migration. The live-games collector refuses to run when the view returns
  fewer than 300 slugs (a truncated or failed read), rather than shrinking
  coverage. Laws: `pnm-collectors-follow-the-directory.law`,
  `pnm-all-venues-json-is-retired.law`.
- **The directory alone is the live-games roster (2026-12-05).** The
  live-games collector fetches `/poker-room/<slug>/cash-games` for every slug
  the view returns. Until release `ad125daf` it also required the slug in
  `data/pokeratlas-slug-map.json`, a crawl of PokerAtlas region pages from
  2026-08-29 installed with each release: on 2026-12-05 the view held 520
  slugs and the collector read 471. Of the 49 it never fetched, 46 were not in
  the crawl (Binion's, Sahara, The D, Prime Social, Texas Card House Austin)
  and 3 were in it under an activity-feed caption instead of a name (Texas
  Card House Dallas, Encore Boston Harbor, Chasers Salem). The file is now
  labels only (PokerAtlas's display name and discovery region for a slug it
  holds cleanly); a listed slug without a label is named as the directory
  names it, and a missing or damaged file removes labels, not rooms. A new
  slug in a `pnm_` migration needs no file change. Fetched one by one on
  2026-12-05, those 49 slugs answered: 4 with cash games, 21 with PokerAtlas's
  "no cash game information" page, 21 with 404, 2 with a redirect to another
  room's path, 1 (`offsuit-poker-lounge-houston`) with its own page under a
  shortened title. Each of those is an answer the collector records (rows,
  the seven-day no-cash cache, the identity quarantine); none is skipped.
  The tournament daemon still skips `venue_type` `charity`.
  `test_every_listed_slug_is_read_whether_or_not_the_slug_map_has_it`,
  `test_a_missing_or_damaged_slug_map_does_not_shrink_the_roster`
  (`scripts/test_pokeratlas_persistence.py`); the law
  `pnm-collectors-follow-the-directory.law.test.mjs`.
- **A page is the requested room when PokerAtlas says so.** The collector
  accepts a response whose canonical link is the requested
  `/poker-room/<slug>/cash-games` path. Without one it compares the title and
  h1 with the name it holds and with the words of the slug, and either is
  enough. Wording alone refused `offsuit-poker-lounge-houston` (title "Offsuit
  Houston, TX Cash Game Information", h1 "Offsuit Poker Lounge"); a refusal
  that is not a redirect holds the sweep cursor on that room every cycle.
  `test_a_page_whose_canonical_link_names_the_requested_room_is_that_room`,
  `test_a_room_named_by_the_directory_is_recognised_by_its_pokeratlas_slug`.
- **A listed slug the collector cannot read is counted in every cycle.** When
  PokerAtlas redirects a listed slug to another room's path, the live-games
  collector records it in `pokeratlas-room-identity-quarantine.json` and skips
  it for seven days. An entry binds only its exact slug, name and roster, so
  it stops applying, with no cleanup, as soon as the directory carries the
  corrected slug (the two entries of 2026-12-02 stopped binding at the first
  cycle after migration `20261205233453`; the file is never pruned and an
  entry that binds nothing is only a record). A slug a data-truth rule
  refuses (numeric, on the non-US or non-production lists, a room with no
  name) is named in `listed_slugs_refused`. Each cycle's `status_reason`
  (`scraper_metrics`, `heartbeat.json`, the evidence file, the scraper health
  page) ends with `listed_slugs_in_identity_quarantine:<n>`,
  `listed_slugs_refused:<n>` and `listed_rooms_unresolved:<n>` when above
  zero; the heartbeat and evidence name the slugs. A room with two slugs is
  unresolved only when neither can be read, so an alias that redirects to the
  room's own other slug is counted as a quarantined slug and not as an
  unresolved room. None of these changes `run_status`. To clear one: open the
  quarantine file, fetch the old and new PokerAtlas pages, and correct the
  slug (and the address, if the room's own site confirms a move) in a `pnm_`
  migration. On 2026-12-02 `ccg-poker-burr-ridge` and
  `windy-city-poker-mokena` were quarantined; the first cycle said `partial`,
  every later one `success`, and the count stayed in one WARNING line of
  `runtime.log` until 2026-12-05.
  `test_a_quarantined_listed_room_is_counted_in_every_cycle_record`,
  `test_a_listed_slug_a_data_truth_rule_refuses_is_named_and_counted`.
- **Every cycle record says when the whole roster was last read.** A cycle
  reads one nine-minute slice and reports on that slice, so a collector that
  kept re-reading the first slice reported `success` with saved rows every
  time. `pokeratlas-sweep-state.json` now carries, beside the cursor, what
  each slug of the sweep in flight answered and a summary of the last sweep
  that reached the end of the roster. The heartbeat and the evidence file
  carry it as `full_sweep`: `status` (`current`, `awaiting_first_full_sweep`,
  `overdue`), `last_completed_at`, `hours_since_last_full_sweep`,
  `rooms_checked`, `rooms_unresolved`, `rooms_unresolved_by_cause`,
  `slugs_by_outcome`, and `in_flight` (slugs answered so far, and `pinned`:
  the slug the cursor is held on and for how many cycles). The same records
  carry `listed_rooms`, `listed_rooms_unresolved` and its causes
  (`quarantined`, `refused`, `erroring`) for the current cycle. A full sweep
  takes five or six cycles (about two and a half hours); after six hours
  without one `status` is `overdue` and `status_reason` ends with
  `full_sweep_overdue_hours:<n>`. It does not change `run_status`, and
  nothing polls it: it is read where the cycle record is read. The memory of
  the last full sweep survives a new sweep, a changed roster and a reset
  cursor; a release older than this one rewrites the file without it.
  `test_repeating_the_first_batch_keeps_writing_while_the_full_sweep_goes_overdue`,
  `test_a_completed_sweep_states_the_rooms_it_checked_and_the_rooms_it_could_not`,
  `test_a_room_that_holds_the_cursor_is_named_and_counted_as_erroring`.
- **One event is one row.** `venue_daily_tournaments.start_time` is part of
  the upsert key, so a BEFORE trigger (`trg_pnm_vdt_canonical_start_time`)
  writes every time as `H:MMAM`/`H:MMPM`, and the tournament daemon applies the
  same rule before its batch dedup. A time without AM/PM is never guessed.
- **Failed cycles page only for our faults.** Third-party site errors (dead
  hosts, blocks, timeouts) are counted in `status_reason`, never a failed cycle
  on their own (`classify_tournament_cycle`).

## Process lifecycle

- **Every fetch tier and browser lifecycle operation has a finite deadline.**
  Incident `f4f42314-8a71-4aa6-b2e6-88d191c5efb6` recorded a primary fetch
  timeout at 2026-12-10 07:49:58 UTC. Inbox investigation evidence associates
  it with the Mac load spike; the primary 240-second safety bound remains in
  place. The follow-up source audit reproduced separate gaps: Playwright
  fallback, a slow urllib response body, and session teardown could block
  outside any deadline while the between-cycle watchdog could not run.
  Both fallback tiers now use the same 240-second whole-fetch bound, and
  connect (including outgoing teardown) and standalone disconnect use the
  existing 60-second lifecycle budget. A terminal disconnect is reported as
  `disconnect_timeout` through the same run-bound marker and alert outbox.
  A deadline's completion and expiry share lock-protected state, so a callback
  already dispatched when `Timer.cancel()` runs cannot kill an operation
  whose completion retired it first. The regression tests run stalled
  operations in isolated processes and fire cancelled callbacks after both
  success and failure. They are in `BrowserOperationDeadlineTests` and
  `test_disconnect_timeout_reaches_the_inbox_from_the_exiting_writer`, under
  the existing build safety gate. These repairs do not establish what created
  the host load spike, nor replace the required Mac installation/readback.
- **A completed connection owns no remaining kill callback.** The related
  audit reproduced the same dispatched-timer race in the daily tournament
  daemon and the maintained series discovery source, after both a successful
  start and a failed start. Their connection deadlines now retire under a
  lock before returning or cleaning up a failure. The tournament start still
  has its 90-second await limit and 60-second hard-kill grace; discovery still
  has its 90-second hard deadline. Regression cases replay a callback after
  cancellation and run a genuinely stalled startup in an isolated process to
  prove the active deadline still exits. The existing tournament suite in the
  build safety gate and `test_series_discovery_handoff.py` in the discovery
  contracts workflow enforce these cases. Install the tournament change with
  `--component tournaments` through the immutable Mac runtime route above.
  Discovery is referenced by `poker-series-auto-pilot.yml` and the manual
  `run_series_pipeline.sh` entrypoint; it is not the local `series` runtime.
  On 2026-12-10, GitHub reported that workflow as `disabled_manually`, last
  updated 2026-09-15 at 21:25:28 UTC. Its maintained contracts run in CI, but
  this source hardening does not establish a production invocation. Preserve
  that disabled state; do not enable or trigger it as part of this repair.
  Bravo live remains intentionally disabled. No schedule changes are needed.
- If the previous PokerAtlas cycle confirmed writes or healthy progress, the
  next cycle gets one attempt even when host sleep or the configured backoff
  spans the 30-minute stale threshold. A failed attempt leaves the original
  stale clock in place. On release `ba279fe1`, the watchdog ran immediately
  after detecting a long sleep and exited before the requested reconnect.
  This was reproduced while investigating December 4 incident
  `6047448f-f458-4bc3-8ea9-96db60e7c4fe`. The incident payload contains
  only `daemon_exited_1`; that code also covers browser deadlines.
- For a new fault, use the inbox payload's `detected_at` to locate the exit in
  the Mac's `runtime.log`. The inbox receipt can arrive after recovery. For a
  deliberate PokerAtlas watchdog exit, `terminal_observation` distinguishes
  stale data, a connect timeout and a fetch timeout. Missing evidence leaves
  the cause unknown. Outstanding alerts from older runners keep their event
  keys and continue to resolve through the existing outbox.
- A PokerAtlas recovery now requires 15 minutes of process uptime and a
  confirmed cycle metric from that same invocation within the past 30 minutes.
  A verified empty sweep, checkpoint advance or maintenance cycle qualifies.
  Failed and partial cycles leave the alert open. Delivery retries continue
  while the runner waits for proof.
- **A collector stops when its runner is gone.** The runner exports
  `SMARTER_RUNTIME_SUPERVISOR_PID`; `scripts/supervised_runtime.py` makes the
  collector exit once its parent changes, so a killed runner cannot leave an
  orphan holding the writer lock.
- **A restart hands over the lock.** The PokerAtlas collector waits up to 90 s
  for an outgoing writer to release `daemon.lock` (its plist has a 300 s
  ThrottleInterval, so exiting at once cost five minutes per restart). A writer
  that never lets go is still refused.
- **Stop only your own PIDs.** To restart one collector use
  `launchctl kickstart -k gui/$(id -u)/com.smarter-poker.<job>`; never kill by
  name pattern.

## PokerAtlas supervisor: where it runs, check, restart and rollback (2026-12-05)

The "Ops Mac" in these notes is the owner's Mac Studio. The PokerAtlas runtime
root is `/Users/smarter.poker/.local/share/smarter-poker-runtimes/pokeratlas`
(`R` below): `current` → `releases/<full sha>`, `runner.py` (the installed copy
of `scripts/local_scraper_runtime.py`), `episode`, `outbox/`, `receipts/`,
`outbox-damaged/`, `supervisor-state.json`, `runtime.log` and
`pokeratlas-logs/` (`heartbeat.json`, `last-cycle-result.json`). Its LaunchAgent
is `com.smarter-poker.pokeratlas-daemon`. The root also holds the credential
files: list it with `ls`, and never print a `*.json` file from it.

**Installed is not running.** `install` and `rollback` change the files and stop.
The supervisor launchd already started keeps the code it loaded until it is
restarted. `check` therefore reports, under `running`, the release revision and
`runner.py` digest the live supervisor loaded and the revision its collector
loaded, and exits 1 with `installed_release_not_running` while a supervisor is
alive and either differs from `current`, or states nothing (every runner before
this one). A stopped job is reported as `supervisor_running: false` and is not
this fault. The comparison is printed before the failure.

Install procedure, as measured on the Mac Studio on 2026-12-05 (`W` is the
shared clone, `REV` the full protected sha):

1. `git -C $W fetch origin main`; record `readlink $R/current`,
   `pgrep -fl smarter-poker-runtimes/pokeratlas` (two PIDs: runner, collector)
   and `/opt/homebrew/bin/python3.13 $R/runner.py check --root $R --repository $W`.
2. Install with the new revision's own installer:
   `git -C $W show $REV:scripts/local_scraper_runtime.py > /tmp/lsr-$REV.py`, then
   `/opt/homebrew/bin/python3.13 /tmp/lsr-$REV.py install --component pokeratlas --repository $W --revision $REV --root $R --state $R --inputs $W/data --python /Users/smarter.poker/.local/share/smarter-poker-venv/bin/python3`
   (no `--credential-store`), and remove the temporary file. It prints
   `restart_required`. `check` now fails with `installed_release_not_running`:
   that is the expected state between install and restart.
3. Wait for an idle moment: `=== CYCLE #n COMPLETE` followed by
   `Next scrape in 15 minutes` at the end of `$R/runtime.log` (a cycle takes
   about ten minutes). Then
   `launchctl kickstart -k gui/$(id -u)/com.smarter-poker.pokeratlas-daemon`.
   Never kill by name. `install` does not do this itself, because only a
   person or agent reading the log can pick the idle moment.
4. Verify: the old collector PID is gone; the new runner and collector run from
   `releases/$REV`; `launchctl print` shows `exit timeout = 30`; `check` passes
   with `running.matches_installed: true`; the first full cycle of the new
   process ends with `Errors: 0` and saved rows; `$R/outbox` gains no file and
   `operational_alert_events` no `local.pokeratlas-runtime` row for 30 minutes.

**Rollback.** `runner.py rollback --root $R --repository $W --revision <full sha>`
repoints `current` at a release directory that is already installed and
restores that revision's `runner.py` from the repository. It refuses a revision
that is not a full sha (`revision_must_be_full_sha`), is not present as a real
directory under `releases/` (`rollback_release_not_installed`), has any file
that no longer matches its manifest (`release_file_changed`,
`release_file_missing`) or the repository at that revision
(`installed_source_mismatch`), or is not on protected main
(`release_not_complete_on_protected_main`); a refusal changes nothing. Then
restart as in step 3 and verify as in step 4. The catalog input in the state
directory is data and stays as the newest install wrote it. A runner older
than this section has no `rollback` and no running-release check of its own.

Why each of these exists (the defects were reproduced against release
`49c2f0c3` before they were fixed; the tests named are in
`scripts/test_local_scraper_runtime.py` unless marked, and CI runs both files in
`build-safety-gate.yml`):

- **A recovery and its episode advance are one step.** The recovery record and
  the `episode` number that keys the next failure were two separate writes.
  Stopped between them, the restarted runner reused the old key, found the
  outbox file already there and never queued the next failure; and because the
  recovery record existed, nothing advanced the episode afterwards. The whole
  recovery is now written first as one journal (`recovery.json`) and applied
  from it; every path that reads the episode or the queue finishes an
  unfinished journal first.
  `test_a_recovery_interrupted_at_any_write_still_separates_the_next_failure`
  stops the runner before each write and requires first firing, first
  recovery, second distinct firing, with no duplicate.
- **One damaged record never stops the queue.** Delivery and recovery read the
  outbox in name order and raised on the first unreadable record, on every
  retry, so everything sorted after it stayed undelivered. A damaged record is
  moved unchanged to `outbox-damaged/`, written to `runtime.log`, and raised as
  its own `outbox_record_damaged` alert naming the file; the other records are
  delivered one by one. A recovery is sent only after its own firing has a
  receipt, and a recovery whose firing was never delivered is set aside with
  it. Only an unreachable inbox ends a delivery pass early. Inspect the
  preserved file, then leave it or remove it; nothing reads that folder.
  `test_a_damaged_queue_record_is_preserved_and_never_blocks_other_alerts`,
  `test_a_recovery_is_never_delivered_ahead_of_its_own_firing`.
- **Delayed delivery tells the true outage.** On 2026-12-04 a firing queued at
  04:28 Chicago could not be delivered while the host was offline and arrived
  with its recovery at 10:43:04 UTC, 363 ms apart. A recovery now carries
  `detected_at` (copied from its firing), `recovery_verified_at` and
  `outage_seconds`, all from the Mac's clock at the moment they happened. The
  inbox's `received_at` is the delivery time and the runner adds no delivery
  time of its own. For a firing that recorded no `detected_at`,
  `outage_seconds` is null and the summary says the duration is unknown.
  `test_a_recovery_delivered_late_still_states_the_outage_it_measured`.
- **The watchdog's measurements travel with its alert.** When the stale-data
  watchdog exits, the collector now leaves minutes since the last successful
  save, process uptime and consecutive failures in its terminal marker, and the
  alert carries them as `watchdog_evidence` and in its summary. They are taken
  only from the marker carrying the exited process's run id and only as
  bounded whole numbers; a marker left by an earlier process contributes
  nothing. `test_watchdog_measurements_reach_the_alert_only_from_the_process_that_exited`;
  `test_watchdog_exit_leaves_its_measurements_for_this_runs_supervisor`
  (`scripts/test_pokeratlas_persistence.py`).
- **Installed is not running.** Release `bc591b8c` was installed on 2026-12-03
  at 03:12 Chicago, and the supervisor that failed at 04:28 the next day was
  still release `ba279fe1` (the incident payload names it); `check` compared
  files on disk only and passed. The supervisor now writes `supervisor-state.json` (pid,
  the digest of the `runner.py` it loaded, release revision, run id) at each
  start, and the collector writes its release revision, that digest and the run
  id into `heartbeat.json` and every `last-cycle-result.json`, so each cycle
  record names the code that made it. Whether a supervisor is alive is read
  from `run.lock`, which it holds for life; `run` waits one second for that
  lock so the probe cannot make a starting supervisor give up.
  `test_check_fails_until_the_running_supervisor_is_the_installed_release`,
  `test_check_refuses_a_live_supervisor_that_states_nothing_or_a_collector_on_other_code`,
  `test_the_check_probe_never_makes_a_starting_supervisor_give_up`,
  `test_the_supervisor_gives_its_collector_the_release_identity`;
  `test_the_heartbeat_states_the_release_supervisor_and_run_that_wrote_it`
  (`scripts/test_pokeratlas_persistence.py`).
- **A rollback is rehearsed.**
  `test_rollback_restores_an_intact_installed_release_and_its_own_supervisor`
  rolls back, runs the restored release, refuses each damaged or unknown
  target, and rolls forward again.
- **A page without a challenge is not an error.** Scrapling 0.4.7 logs
  `ERROR: No Cloudflare challenge found.` for every page that has no challenge
  when the session is opened with `solve_cloudflare=True`, and has no setting
  for it; `runtime.log` held 9,057 such lines on 2026-12-05 beside cycles
  reporting `Errors: 0`. The collector's earlier filter sat on the root
  handlers, but the line is written by Scrapling's own handler. The filter now
  sits on the `scrapling` logger and drops only an ERROR record whose whole
  message is that sentence. `ExpectedFetchConditionsAreNotErrorsTests`
  (`scripts/test_pokeratlas_persistence.py`).

## When the drives drop (2026-12-01, 09:25-09:30 Chicago)

SSD1 disconnected, so SSD2-Archives (nested inside SmarterArchives) could not
mount, and the tournament and series collectors crash-looped (exit 2) until
both drives re-enumerated five minutes later; the mount-tree LaunchAgent put
every volume back and launchd restarted the collectors on its own. Do not move
runtimes to the internal disk (owner storage policy) and do not create
`/Volumes/SmarterArchives` by hand (that is the skeleton-folder failure the
mount-tree script exists to repair). Check `diskutil list external`, wait for
the re-enumeration, then verify each job's PID and the next cycle's writes.
The PokerAtlas collector runs from `~/.local/share` and is unaffected.

## Changing what the directory lists

Removing listed rooms lowers the live counts, and CI's live-contracts check
fails every open pull request whose `src/lib/venueCount.mjs` claims more than
live (2026-12-01: retiring two duplicates failed four PRs at once). Order it:
1. Lower the constants first (a figure below live is only a warning): run
   `node scripts/check-venue-count-snapshot.mjs --print` with the live change
   in mind, update `venueCount.mjs` and `public/.well-known/ai-facts.json`.
2. Apply the migration; commit it under its installed version with its lineage
   entry (`check-shared-schema-lineage.py --propose`).
3. Refresh the snapshot pair after the newest `pnm_` migration
   (`node scripts/refresh-pnm-directory-snapshot.mjs`).
Production builds refresh the snapshot pair from the live directory on their
own (`refresh-pnm-directory-snapshot-at-build.mjs`); the committed copy must
still be no older than the newest `pnm_` migration.

## The hardening method (every fix)

1. Find why it broke, from evidence (rows, logs, the code path), not a guess.
2. Fix the source in code or schema, never a watcher, cron or repair loop.
3. Make the regression impossible or loud: a constraint, a trigger, a gate, or
   a test that fails CI, named after the rule it keeps (`*.law.test.mjs`),
   registered in `__tests__/_test-guards-exist.test.mjs`. A test that loops
   over files asserts the count first.
4. Verify the live result (database read-back, the public API, the next
   collector cycle), then record the reasoning in the commit, the migration
   header and this runbook.

## State regulator cross-check & non-US / dedup guards (2026-12-01)

- **State regulator cross-check (on-demand, read-only):** run
  `python3 scripts/pnm_state_regulator_crosscheck.py` to compare the directory
  snapshot against official California CGCC (`ActiveGEGE`) and California DOJ/OAG
  (`cardroomlist`) registries. Any listed room whose regulator status says
  `Not Operating` or `No Gaming Activities` is flagged with exit code 1. Never
  run it on a schedule.
- **Paris, France / non-US slug guard:** PokerAtlas's `regions/texas` page can
  surface Paris, France clubs (homonym with Paris, TX). All three verified
  Paris, France slugs (`club-montmartre-paris`, `imperial-club-paris`,
  `paris-club-elysees`) plus regions `paris` and `france` are quarantined in
  `scripts/scraper_data_truth.py`.
- **PokerAtlas non-recurring empty schedule copy:** rooms displaying
  `"Although <room> does not have a daily (recurring) tournament schedule..."`
  (including verified-page initials such as `WTCH` for West Texas Card House)
  now confirm empty recurring schedules cleanly instead of falling into
  `empty_marker_text_unrecognized` / `scrape_status = 'error'`.
- **Series cross-source deduplication:** when `pokeratlas_html` writes a
  complete verified flight schedule for a series, `retirable_series_event_ids`
  retires superseded lower-priority `cardplayer` (`scraped_inferred`) fallback
  rows for the same `series_uid` so fallback summaries never duplicate flights
  (2026-12-01, Borgata December Deep Stack Series). `build_series_parent_record`
  also HTML-unescapes `series_name` before writing `poker_series`.
- **Borgata SingleTwoColumn series & weekday punctuation (2026-12-02):**
  between 2026-11-23 and 2026-11-26 Borgata moved its active multi-day series
  (`December Deep Stack Week`, Dec 7-12) into a `SingleTwoColumn` block linking
  `assets.contentstack.io/.../mgm-borgata-casino-poker-deepstack_combine.pdf`
  (`Day 1A: Mon, Dec 7`, comma after weekday) while leaving the upcoming
  `Winter Poker Open` showcase card without a schedule PDF link yet.
  `scripts/tour_stealth_scraper.py` now parses both `showcase-item-N` cards and
  `SingleTwoColumn` multi-day series blocks via semantic `h2` +
  `data-testid="single-two-column-primary-cta"` markers (never generated CSS
  classes), accepts optional weekday punctuation (`Mon, Dec 7`), and strictly
  certifies every stop's year and boundary dates from the linked Contentstack
  PDF while leaving unlinked showcase cards unguessed with an explicit
  diagnostic. Hardened by
  `test_borgata_single_two_column_series_weekday_certified_and_unlinked_showcase_not_guessed`
  and `test_borgata_single_two_column_rejects_conflicting_years_and_missing_boundary_dates`
  in `scripts/test_tour_stealth_scraper.py`.

## Collector hosting: Mac Studio vs. Hetzner assessment (2026-12-01)

The four PNM collectors remain on the owner's Mac Studio under LaunchAgents
backed by SSD2 Archives. Verified infrastructure constraints:

1. Club Arena's Hetzner hosts (`ca-engine` / `ca-backup`) are strictly isolated
   production game-engine servers and must never host browser scrapers.
2. `openclaw-dispatcher` (Hetzner server `127861894`) is deployed exclusively
   through `.github/workflows/deploy-openclaw.yml` (`Runtime provisioning is
   separate; publication never installs on Hetzner`) and operates from a
   datacenter IP without residential-egress Playwright provisioning for
   Cloudflare-protected PokerAtlas pages.
3. Moving collectors off the Mac requires a dedicated non-engine host with
   provisioned Playwright/Chromium runtime and verified egress (or a licensed
   data API); until then, keep all four runtimes on SSD2 Archives with the
   `ExitTimeOut = 30`, supervisor-watch, and 90-second lock handover guards.

## Daily tournament dates and venue websites (2026-12-29)

The collector skipped calendar entries that matched a weekly schedule and
generated four dates from each weekday. Bally's Lincoln therefore showed
eight future events from two weekly rows. The daily collector now reads
the actual calendar cells for regular events and exceptions alike. Only a
dated record can reach the writer. A partial page cannot establish cancellation.
Each live daemon cycle retires unverified generated dates before the first
venue fetch. Deployments can interrupt a pass, so the end-of-cycle sweep
also retries retirement. Both paths recheck flags and human verification
at write time. Targeted and dry runs skip the global sweep. The accuracy check compares dates, times and
buy-ins and returns a nonzero status for unread rooms.

Each daily cycle includes eligible rooms with websites even if they have
never returned tournaments. Read the configured property path first, then
same-site schedule links and any linked PDFs. The venue evidence field
`official_site` distinguishes a response from a matched property. A blocked
site or a weekly announcement alone cannot confirm individual dates.
Check `scripts/test_tournament_schedule_daemon.py` before installation.
Verify a new batch against the source calendar and the public venue schedule.

### Room evidence and independent discovery

The daily tournament collector records room-specific evidence for the four
Texas rooms whose previous calendar links failed. Look for agent
`PNM ROOM SOURCE REVIEW` in `data_audit_log` and inspect `new_data.room_check`.
Each source has a URL and a hash when readable. A missing hash means the
source could not be verified. A directory's open label, a historical post,
or an empty public ticket calendar cannot establish a poker schedule or
authorize cancellations. Compare the room identity, address and timestamp
before acting on a changed listing. Count `regional_checked` separately
from successful tournament reads.

The separate six-hour series collector also checks PokerAtlas and ChipGuide
state listings. It selects up to eight jurisdictions per cycle, starting
with the least recently attempted. Check `discovery.directories` in the
series heartbeat and the `directory_checks` table in the private review
database. Compare `last_attempt` and `last_success` by state and source.
An unsuccessful fetch preserves the prior successful read. Review candidates
against the existing room, tour and series catalogs before publication.
Directory links cannot create tournament dates.
