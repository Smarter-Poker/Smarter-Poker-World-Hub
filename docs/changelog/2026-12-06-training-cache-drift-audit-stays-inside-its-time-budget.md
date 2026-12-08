# The training cache drift audit stays inside its time budget

Reliability incident `46645774-29cb-405b-8907-da5177f6c17c`
(`OpenClawOperationalAlert`, job `/api/cron/training-cache-drift-audit`).
Migration `20261206203317_training_cache_drift_audit_stays_inside_its_time_budget.sql`,
installed in production as version `20261206203530`.

## What happened, in order

1. **2026-11-30.** A cleanup removed unbacked curated questions from
   `training_question_cache` but kept their play history in
   `training_question_events`. When players reopened those games the questions
   were recreated with counters at zero, so the counters disagreed with the
   history. The nightly audit repaired a few each run, reported `warning`, the
   route answered 503 twice in a row, and the alert fired at 02:10 Central on
   2026-12-06. Fixed by #3726 (`20261206170000`): a recreated question takes
   its counters from its history.
2. **2026-12-06, 19:05 UTC.** The hardening that followed (#3731,
   `20261206190500`) replaced `fn_training_cache_run_drift_audit(date)` with a
   whole body written from this repository's older copy. The installed body
   was newer: Club Arena migration `20261202102638` (incident `0e59f080`) had
   capped the audit at 800 rows per call. The replacement dropped that cap
   without anyone deciding to. The audit went back to hashing every solver
   and chart row on every call: 48,809 rows and 25.8 s on its first run, 35.9 s
   measured for the inspection step alone afterwards. The cron calls it as
   `service_role` through PostgREST, which cancels a statement after 8 s, so
   the 02:10 run on 2026-12-07 would have timed out exactly as on 2026-11-30
   and 2026-12-02.

## Why it could happen

The function is edited from two repositories that share one database, and a
`CREATE OR REPLACE` takes whatever body the author pasted. `20261206170000`
pinned the installed body of the functions it replaced with an md5 pre-flight;
`20261206190500` did not, so nothing noticed that its starting copy was stale.
The checks it carried only asked whether its own new feature was present.

## What changed

- The audit inspects at most 2,400 rows per call: rows never audited or
  changed since their last audit first (at most 1,200), then the clean rows
  audited longest ago. Every inspected row is stamped, so the rotation walks
  the whole table (about 34 days at 82,679 rows) and nothing is skipped
  forever. The 2026-12-02 cap had a hole of its own: it took the first 500
  rows of the day's shard by id, and a shard half holds about 2,580.
- Counter reconciliation covers the inspected rows plus the rows touched in
  the last 26 hours (kept from #3731), rows with recent play first, at most
  1,500.
- The migration refuses to run unless the installed body is the exact one it
  was written from, and runs the new audit under an 8 s limit before it
  commits.

Measured in production after install, as `service_role` with an 8 s limit:
healthy, 0 findings, 2,400 rows inspected, 2,820 counter rows checked, 2.05 s.

## What stops it coming back

- `__tests__/training-cache-drift-audit-stays-inside-its-time-budget.law.test.mjs`:
  the newest audit definition must keep every row cap and may not select rows
  by source class; any later migration that replaces a `fn_training_cache_*`
  function must first compare the installed body with a recorded md5.
- `scripts/ci/run-training-cache-pg17-law.mjs`, invariant (v): a 5,000-row
  seed is audited in bounded calls, drains, and the least recently audited
  row is always reached.
