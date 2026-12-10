# Drift incident 778d0d84: orphaned check `reward_integrity_snapshot_v1`

Read on production (kuklfnapbkmacvwxktbh) 2026-12-10 ~15:00 UTC by the Production Alerts PRIMARY lane.

- `public.ca_drift_incidents` 778d0d84-6fa7-4fc3-9a8a-b4a2ef7fd4ad: source `fn_ca_orphaned_checks_watch`,
  dedupe `orphaned-checks:2026-12-10`, detected 06:18 UTC, metadata
  `orphans: [{fn: reward_integrity_snapshot_v1, args: "p_streak_hashes text[], p_mission_hashes text[]"}]`.
  It was the only open drift incident.
- `operational_alert_events` 455254: the 06:10 UTC chip-integrity attestation, "attention needed".
- `public.fn_ca_orphaned_checks()` returned exactly one row: `reward_integrity_snapshot_v1`.
- Caller: `pages/api/admin/diamond-liability.js` via `REWARD_INTEGRITY_RPC` in
  `src/lib/rewards/financialIntegrity.mjs`, passing its own cohort hashes. No cron job, sweep or function calls it.

Rolled-back probe (one MCP call, one `DO` block ending in `RAISE EXCEPTION`): inserting the exemption moved
`count(*) FROM fn_ca_orphaned_checks()` from 1 to 0:

```
ERROR:  P0001: PROBE_ROLLED_BACK before=1 after=0
```

Regression test: `node --test __tests__/a-caller-driven-integrity-rpc-carries-its-exemption.test.mjs`
fails (1 of 3) with the new migration removed, naming
`20261209165352_reward_integrity_snapshot.sql: public.reward_integrity_snapshot_v1`, and passes 3 of 3 with it.
