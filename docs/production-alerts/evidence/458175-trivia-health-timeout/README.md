# 458175: Trivia question health check cancelled by the statement timeout

Alert rows: `operational_alert_events` 455959 (2026-12-13), 456085 (2026-12-14),
458175 (2026-12-18, delivered twice), and the earlier 283167 (2026-10-27). Each
payload: "Trivia question health check did not finish: canceling statement due to
statement timeout". Sender: `pages/api/cron/trivia-pool-guard.js` through
`phase3HealthFailureEvent` (target_task_id present).

## Measured (PokerIQ-Production, 2026-12-18 about 05:10Z, read-only)

`pg_stat_statements` for the PostgREST call of `trivia_question_health_v1`:
108 calls, mean 6,186 ms, max 7,842 ms, stddev 571 ms. The cron calls it as
`service_role`, whose statement_timeout is 8 s, so ordinary variance cancels it.

Per-part timings (one self-aborting DO block, each piece run alone):

| part | ms |
| --- | --- |
| trivia_tournament_capacity_v1(256) | 838 |
| trivia_tournament_capacity_v1(512) | 641 |
| one read of trivia_eligible_question_pool_v1 (11,814 rows) | 273 |
| empty_profile_categories (NOT EXISTS against the view) | 293 |
| rejection reasons (eligibility view) | 336 |
| revision integrity | 541 |
| 60-day seen set | 147 |

The Nightly and Daily runway statements each ran three correlated counts against the
view (six more reads).

## Probe of the fix (rolled back)

The exact replacements of `20261218182257` (installed 2026-12-18 12:22 Central) were applied to the live definition, the
result installed as `pg_temp.trivia_health_probe`, both called with `p_record => false`
in the same transaction, which then ended in RAISE EXCEPTION (nothing committed):

```
PROBE old_ms=6889 new_ms=2518 diffs=[] conditions_equal=t after_success=true
```

Every metric (including the derived `tournament_512`, also compared with
`trivia_tournament_capacity_v1(512)`) and the alarm set were identical.
