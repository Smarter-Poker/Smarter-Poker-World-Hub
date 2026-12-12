# Data Retention: Addresses, User Agents, Logs And Scraped Data

Set 2026-12-11 (front door security lane). Implemented by
`public.fn_retention_sweep(p_batch)` in Club Arena migration
`20261211213411_retention_limits_for_addresses_and_logs.sql`, run hourly at
:23 by pg_cron job `retention-sweep` (outside the :50-:03 break window,
`statement_timeout` 30 s, `lock_timeout` 1 s). The job is database-internal
maintenance in the same form as the existing prune jobs
(`client-error-events-prune`, `ca-ops-telemetry-retention`, ...); it calls no
World Hub route, so the Open Claw dispatcher rule for HTTP crons does not
apply, and it carries the `periodic-work: retention only` marker that Club
Arena's no-band-aids gate requires.

How it stays off hot tables: every step touches at most 5,000 rows per run
(owner-capped at 20,000), in its own sub-transaction so a refused step never
stops the others; the two big tables walk a cursor
(`smarter_private.retention_cursors`) over their existing `created_at`
indexes, so a run never re-reads finished rows; the function holds an advisory
lock so two runs never overlap. Measured on production 2026-12-11: the
`action_audit_logs` batch read is an index scan on `idx_audit_logs_ip_time`
(0.8 s cold for 5,000 rows), the `data_audit_log` batch read an index scan on
`idx_data_audit_log_created_at` (34 ms). Backlogs clear in about a day
(117,696 old addresses in `action_audit_logs`; 116,437 old shell telemetry
rows).

"Keyed name" below means `smarter_private.fn_front_door_key(kind, value)`: a
salted HMAC-SHA256 (salt generated in the database, never exported), stored as
`h:` plus 40 hex characters. The same address always gives the same name, so
"these two accounts used one network" still works on old rows; the address
itself cannot be read back. Columns of type `inet` cannot hold a name and are
cleared instead.

## The Limits

| Data | Where | Limit | What Happens |
|---|---|---|---|
| Raw network address | `action_audit_logs.ip_address` (engine connects, run-it-twice, marketplace and chip actions) | 30 days | Replaced by a keyed name. The row, including every money row, is kept. |
| Raw address and user agent | `anti_cheat_device_sightings` (by `last_seen`) | 30 days; row deleted after 400 days idle | Keyed names; multi-account matching on old sightings still works name-to-name. |
| Raw address and user agent | `user_sessions` (by `last_active`) | 30 days; row deleted after 400 days idle | Address cleared (`inet`), agent keyed. |
| Raw address | `pwa_prompt_log`, `notification_prompt_log`, `anti_farming_ips`, `abuse_logs`, `signup_abuse_log` | 30 days | Keyed name. |
| Raw address and user agent | `user_tos_acceptances` | 30 days | Address cleared, agent keyed. The acceptance itself (account, policy, version, time) is kept forever. |
| Raw address and user agent | `venue_verification_log`, `qr_code_scans`, `table_sessions` | 30 days | Keyed names. |
| Raw address and user agent in append-only security audit tables | `admin_audit_log`, `audit_trail` | 30 days | Changed only through the tables' sanctioned erasure path (`app.audit_erasure`), so they stay append-only for everything else. The copy that path writes to `ca_audit_erasure_log` gets the same keyed names, so no raw copy survives there either. Rows are never deleted. |
| Crash reports (full page URLs with query strings, user agents, stacks) | `client_crash_log` | 90 days | Deleted. |
| Client error events | `client_error_events` | 14 days (already in place: `client-error-events-prune`) | Unchanged. |
| App shell telemetry | `client_shell_telemetry` | 90 days | Deleted. |
| Signup error archive (emails, raw metadata) | `signup_errors_archive` | 90 days | Deleted. |
| Scrape audit rows for scraped tournament data | `data_audit_log` rows for `venue_daily_tournaments` and `poker_events` | 180 days | Deleted. The scraped tournaments themselves are product data and follow their own lifecycle. |
| CSP violation samples | `smarter_private.csp_violation_shapes` | 90 days since last seen | Deleted. |
| Signup front-door passes | `smarter_private.front_door_passes` | 1 day after expiry (they live 15 minutes) | Deleted. |
| Front-door day counters | `smarter_private.front_door_daily_outcomes` | 400 days | Deleted. |
| Durable rate-limit buckets | `rate_limit_buckets` | Already pruned (`rate-limit-prune`); World Hub keys are HMACs, never raw addresses | Unchanged. |

## Excluded On Purpose, And Why

| Excluded | Why |
|---|---|
| Ledgers, wallets, chip and diamond balances and their audits (`ca_ledger_*`, `ca_diamond_balance_audit`, `ca_union_treasury_log`, settlement and promo receipts, `transaction_idempotency_keys` beyond its own 30-day job) | Money records: accounting and the owner's financial laws (World Hub and Club Arena CLAUDE.md 10.6 / 10.9) require them. |
| Hand history and hand facts | Game integrity and dispute evidence; retention is owned by the existing hand-history jobs. |
| `data_audit_log` rows for `rake_attributions` | Rake is money evidence. Only the scrape rows (`venue_daily_tournaments`, `poker_events`) are deleted. |
| Money action types in `action_audit_logs` (`marketplace_purchase`, `marketplace_refund`, `chips_minted`, `chip_transfer`) and every other row of it | Rows are kept forever; only the raw address is replaced. Deleting the engine telemetry rows after 400 days needs a plain `created_at` index on a 972,000-row hot table that the engine writes; building it inside a migration would lock the engine's writes, so it is left for a `CREATE INDEX CONCURRENTLY` change of its own. No row there is older than 400 days before April 2027. |
| `commander_audit_logs` addresses | Its tamper-evidence hash chain (`commander_audit_chain_hash`) covers `ip_address`; changing a stored address would break verification of every later entry. Follow-up for the Club Commander lane: write a keyed name at insert time instead of the raw address. |
| `auth.*` (sessions, refresh tokens, flow state, audit log) | Owned and pruned by Supabase Auth (`supabase_auth_admin`); live sessions need their address while they are live. `auth.audit_log_entries` holds 0 rows. |
| `ca_audit_erasure_log` rows written by other erasures | They are the record of a deliberate erasure; only the copies this job writes are pseudonymised. |
| `operational_alert_events`, `cron.job_run_details`, engine and recovery event tables | Operational records with their own retention jobs; none stores a visitor address. |

## Checking It

```sql
SELECT public.fn_retention_sweep(5000);            -- owner only; returns rows per step
SELECT * FROM smarter_private.retention_cursors;   -- where the two cursors are
SELECT jobname, schedule, active FROM cron.job WHERE jobname = 'retention-sweep';
```

A step that fails reports `refused: <SQLSTATE>` in the returned object and the
other steps still run.
