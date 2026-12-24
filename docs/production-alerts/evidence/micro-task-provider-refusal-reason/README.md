# micro-task-provider-refusal-reason (alert 463165)

Read 2026-12-23, about 12:10 UTC.

- 11:31:46 UTC: the Micro Task catalog sync recorded `MicroTaskProviderSyncFailed` for `offerwallgg` with the error
  `offerwallgg_http_403`. It is the only row in `micro_task_sync_log`. The other enabled partners answered.
- The adapter threw the status code and dropped the partner's answer, so nobody could tell a blocked address from an
  unapproved placement or a bad key.
- The sync only ever sent `firing`. A later good sync left the row open for ever.

**Not established:** why Offerwall.GG refused. The sync introduces itself with the address `8.8.8.8`
(`CATALOG_SYNC_IP`), which a fraud filter may reject, but nothing recorded proves it. The next failed sync will say.

**Tests:** the refusal test in `__tests__/micro-task-engine.test.mjs` fails on main's adapter. That file runs in
`build-safety-gate.yml`.
