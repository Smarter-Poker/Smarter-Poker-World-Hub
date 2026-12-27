# Evidence: the Trivia failover check failed on every run

Read from production on 2026-12-23. No alert row existed.

- API log: `POST /rest/v1/rpc/trivia_tournament_scheduler_job` answered 403 every five minutes. The Postgres log holds
  57 `permission denied for function trivia_tournament_scheduler_job` between 18:30Z and 23:10Z.
- The function's only grant is to `postgres`. The Phase 6 migration keeps it private on purpose. Its body is the
  constant `openclaw:trivia-nightly-tournament`, which the driver already used as its fallback.
- The failover could still step in: `service_role` holds acquire, tick, release, the two dispatchers, the horse
  answers function and SELECT on the runs table (read with `has_function_privilege`).
- Every healthy check answered `ok: false`, and `critical-pager` leaves that answer out of its own result, so a
  failover that really broke would have looked the same and reached nobody.

Tests: `node --test __tests__/trivia-vercel-failover-and-backup-page.law.test.mjs`. The mock now refuses the private
function as production does. On the old driver 5 of 9 cases fail; on this one 9 of 9 pass.
