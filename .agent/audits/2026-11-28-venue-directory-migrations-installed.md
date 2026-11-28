# Venue directory migrations installed (2026-11-28)

Supabase project kuklfnapbkmacvwxktbh. Installed by the r5 coordinator through
the Supabase MCP `apply_migration`. This note records what each installed
migration did, read back with SELECTs after the install, and how the repo
files were made to match the installed text.

## What was installed

| Installed version | Name | Written as |
|---|---|---|
| 20261128164243 | venue_games_catalog_mapping_functions | 20261128050500_venue_games_from_pokeratlas_catalog.sql, part 1 of 3 |
| 20261128164318 | venue_games_catalog_fill_trigger | 20261128050500, part 2 of 3 |
| 20261128164501 | venue_games_catalog_backfill | 20261128050500, part 3 of 3 |
| 20261128164646 | pokeratlas_slugs_from_the_rooms_own_page | 20261128080000 (branch wip/claude/r4-venue-slugs-dupes) |
| 20261128164731 | duplicate_rooms_retired_into_their_canonical_row | 20261128080100 (same branch) |

20261128112757 touring_series_rows_are_not_rooms (written as 20261128050600)
was installed earlier and shipped in PR #3331.

Each repo file under `supabase/migrations/` is a comment header, then the exact
installed text from `supabase_migrations.schema_migrations.statements`
(compared by md5 with the database, byte for byte), then the original
commented ROLLBACK block. The slug and duplicate files are the originals with
their comments stripped, so their messages and log reasons still carry the
original numbers 20261128080000 and 20261128080100. All six files are recorded
in `supabase/history/installed-after-baseline.json`.

## Split and cancel history

- The original games file was one transaction (functions, trigger, backfill and
  a 30-case mapping self-test). The database client cancelled the confirmation
  prompt for that large single file automatically, before anything ran (at
  05:28 and 09:21 Central, three times; see
  `docs/handoff/2026-11-28-venue-migrations-INSTALL.md` on
  wip/claude/r4-venue-slugs-dupes). An earlier attempt at 02:04 Central was
  refused by the nightly release schema freeze. None of these applied anything.
- It was installed as three smaller migrations, comments stripped and without
  an explicit BEGIN/COMMIT (each `apply_migration` call is one transaction), in
  order functions, trigger, backfill, so the trigger existed before the
  backfill read the board.
- The 30-case mapping self-test is not in the installed text. The backfill
  part keeps four of the cases; the full set now lives in
  `__tests__/venue-directory-data-root-postgres.test.mjs` as test-owned SQL and
  runs against the installed functions on a scratch PostgreSQL cluster.
- The backfill's rolled-back probe at 04:3x UTC proved 58 rows, 43 listed. By
  the install one more of the 58 rows had become listed. The first backfill
  attempt, asserting 58/43, aborted on its own pre-check and applied nothing.
  The counts were re-read (58 rows, 44 listed) and the installed text asserts
  58/44.

## Read back after the install

- Games: 58 provenance rows in `venue_directory_enrichment_log` with reason
  `games_offered backfilled ... migration 20261128050500`, written
  16:45:01 UTC. The trigger has since filled one more room on a collector
  catalog write: 3383 FireKeepers Casino at 16:59:08 UTC (NLH, PLO, Limit HE),
  after its slug was corrected.
- Slugs: 6 corrected, each with a provenance row (7 log rows with
  20261128080000 including the 3435 retirement):
  3352 jamul-casino, 3383 firekeepers-battle-creek,
  3397 hard-rock-hollywood-ft-lauderdale, 3398 texas-card-house-houston,
  3402 daytona-beach, 3413 hollywood-park-inglewood.
- Retired (kept, inactive, hidden, redirecting; nothing deleted):
  3435 into 3383, 2037 into 3402, 1948 into 3454, 1892 into 3467,
  3427 into 3467. 5 rows in `venue_duplicate_retirement_log`; 4 enrichment
  log rows with 20261128080100.
- Schedule history unmoved: 442 `venue_daily_tournaments` rows still on
  2037/1948/1892/3427 (406 + 11 + 25 + 0), all inactive.
- Rows with a recorded verification (`last_verified_at`) among listed rooms:
  69, unchanged. A catalog read never stamps it.

## Room counts

Listed rooms (src/lib/poker-near-me/listedRooms.mjs:
`is_active AND is_suppressed = false AND id <> 3109 AND canonical_venue_id IS
NULL AND venue_type NOT IN ('series','tour','home_game')`), read after the
install: 470 listed, 41 states (FL 31, RI 1, MO 2 new since the last
snapshot), 0 without a state, 69 verified, games filled on 439; NLH 379,
PLO 154, limit or mixed 47, mixed 23. Raw active, unsuppressed, uncanonical
rows including series and tours: 562.

The hand snapshot in `src/lib/venueCount.mjs` had been 471 (above live).
While this branch was in review, PR #3346 moved it to the live 470 (41 states:
FL 33 to 31, RI 2 to 1, MO 0 to 2; label 470+) and refreshed the outage
directory `data/poker-venue-directory-snapshot.json` (generated
2026-11-28T16:55Z, after the install). This branch keeps those figures and
raises the per-game constants to the live read, which the refreshed directory
snapshot also gives: NLH 338 to 379, PLO 135 to 154, limit or mixed 31 to 47,
mixed 20 to 23 (labels 370+, 150+, 40+, 20+). Verified stays 69. Every figure
is at or below live.
