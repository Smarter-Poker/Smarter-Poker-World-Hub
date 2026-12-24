# spin-sweep-double-deal-timeout (2026-12-23)

`ScheduledJobFailing` for `spin-sweep` opened on December 18 and twice on December 22 (rows 458870, 462438, 462485).
Each said only `http_500`.

**Cause on December 22.** The job calls `fn_detect_double_dealing(120)`, which was canceled at 8 seconds.

| hour (UTC) | canceled calls | alert opened |
| --- | --- | --- |
| December 22 04:00 | 2 (04:37, 04:52 runs) | 462438 at 04:52 |
| December 22 06:00 | 2 (06:37, 06:52 runs) | 462485 at 06:52 |
| 24 hours to December 23 03:10 | 8 of 95 | |

December 18 was a different cause: that evening the function reported ordinary Lightning hands as double deals.
Club Arena migration `20261219003146` fixed it.

**The slow function** belongs to Club Arena. Its fix is migration `20261223031647`, posted on the alerts board
(Club Arena issue 5070) as a patch.

**This change** makes the alert say which check failed.

| tree | `spin-sweep-failure-names-its-reason.test.mjs` |
| --- | --- |
| `main` 335c6f2a + test | 1 of 4 pass |
| this branch | 4 of 4 pass |
