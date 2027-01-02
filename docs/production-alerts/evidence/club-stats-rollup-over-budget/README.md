# club-stats-rollup-over-budget

- `club-stats-maintenance` answered HTTP 200 with `status: partial` when `ca_roll_hand_stats_forward` ran out of time: 226 of 939 runs from December 15 to 24, 2026, and 2 of the last 28 read at 2026-12-31 20:12Z. No alert was ever raised.
- `withCronHealth` reads the status code. The route now answers 503 for that failure, so the second in a row opens `ScheduledJobFailing` in the alert store and the next good run closes it.
- On the old route the two new tests that cover this fail; the other seven in the file pass. With the change, all pass.
- The slowness itself is fixed in Club Arena, in the migration `20261231201332`.
