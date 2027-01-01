# Second cause, read 2026-12-30 (read-only)

- `cron_health_log`: `rakeback-period-settle` last ran 2026-12-28T10:30:01.985Z, `error`, `http_500`, two failures in a row. No second alert was raised, because the first episode never closed.
- API gateway log, 10:30:01Z: two pages of pending periods read, six `settle_club_rakeback` calls of about 50 ms each, one final count. All answered HTTP 200.
- `rakeback_periods`, week ending 2026-12-27: 1,204 paid at 10:26:00Z; the last small clubs at 10:30:00, 10:31:00, 10:32:00, 10:33:00, 10:34:00 and 10:35:00Z. Nothing from that week is pending.
- `fn_process_weekly_accounting_scope` answers `{"success": true, "skipped": true, "reason": "already_running"}` when the weekly close holds its lock.

**Inferred, not read:** that the six calls received that answer. Response bodies are not kept.
