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
- **One event is one row.** `venue_daily_tournaments.start_time` is part of
  the upsert key, so a BEFORE trigger (`trg_pnm_vdt_canonical_start_time`)
  writes every time as `H:MMAM`/`H:MMPM`, and the tournament daemon applies the
  same rule before its batch dedup. A time without AM/PM is never guessed.
- **Failed cycles page only for our faults.** Third-party site errors (dead
  hosts, blocks, timeouts) are counted in `status_reason`, never a failed cycle
  on their own (`classify_tournament_cycle`).

## Process lifecycle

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
