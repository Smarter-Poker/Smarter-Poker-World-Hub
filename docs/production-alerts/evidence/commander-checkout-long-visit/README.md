# commander-checkout-long-visit

Read from production on 2026-12-24 between 05:05 and 05:15 UTC. Nothing was written.

- **Refusals** (`commander_system_log`, action `write_failed`, last ten days): 27 rows, all
  `playerSessionClose:commander_player_sessions.update`, all in venue 3711,
  "Commander Floor Sandbox (Never A Real Room)".
  - 24 from 2026-12-23 15:51:00Z to 2026-12-24 02:50:58Z, code 42883,
    `function calculate_session_comps(uuid) does not exist`. Repaired by Commander's
    migration 20261224033943.
  - 3 from 03:50:45Z to 04:51:12Z, code 22003, `numeric field overflow`. This is the fault here.
- **Postgres log** for the three: the statement is the `INSERT INTO commander_player_stats` in
  `update_player_stats_from_session()`; the detail is "A field with precision 4, scale 2 must
  round to an absolute value less than 10^2".
- **Columns**: `avg_session_hours` and `longest_session_hours` are `numeric(4,2)`;
  `total_hours` is `numeric(10,2)`.
- **The row that causes it**: venue 3711, 1 visit, 273.97 hours. The next check-out writes an
  average of about 137.
- **Exposure**: no refusal was logged at a real room. Open visits at 05:10Z: 45 at Club JAQK
  (oldest 36 hours), 1 at The Felt Society (251 hours), 1 in the sandbox.
- **Alerts**: `operational_alert_events` has no row for any of the 27 refusals.
- **Installed function**: `md5(pg_get_functiondef(...))` = `2541ca21eceeef89d5e074312f2eb399`.
  The regression test builds that same definition, so the migration's pin accepts it.
