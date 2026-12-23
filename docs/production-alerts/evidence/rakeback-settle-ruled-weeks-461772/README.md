# rakeback-period-settle failing every Monday (alert 461772)

Read from production on 2026-12-22.

- `cron_health_log`: last run 2026-12-21 10:30:01Z, `http_500`, 350 ms.
- `rakeback_periods` past their end and still `pending`: 1,767 rows,
  280,142.41 chips, all under Midway Union (`clubs.is_union = true`), weeks
  ending 2026-08-16 to 2026-09-06.
- The week ending 2026-12-20 is paid: 1,055 periods, 127,844.99 chips, 3 clubs.
  The two weeks before it are paid too. The database's own weekly close pays
  them; no player was missed because of this failure.
- `fn_settle_club_rakeback_batch` answers `club_not_found` for a union.
- Ruling: Club Arena
  `docs/changelog/2026-10-03-the-money-alerts-phase-six-proved-are-closed.md`,
  "Left as it is, by ruling" (owner, 2026-09-02, migration `20260902172302`).

The law passes 5 of 5 on the fix and fails 5 of 5 on the previous handler
(`API_ROUTE_VM_ROOT` pointed at `origin/main`'s copy).
