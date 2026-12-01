# 2026-12-01 Poker Near Me Directory Health Pages Only On Drift That Persists

Reliability incident `997045a4` (`OpenClawOperationalAlert`, `jobname=pnm-directory-health`), second firing at 13:35 UTC on 2026-12-01.

## What Happened

The Open Claw job compares the live public directory (`/api/poker/venues?view=directory`) with the published fallback snapshot (`/data/poker-venue-directory-snapshot.json`) every hour at :35 and pages after two consecutive failures. Dispatcher journal, UTC:

| Sample | Live | Snapshot | Drift | Cause |
| --- | --- | --- | --- | --- |
| 11:35 | 455 | 455 | 0 | |
| 12:35 | 519 | 455 | 64 | `pnm_directory_lists_every_pokeratlas_room` applied 11:50; its snapshot shipped with #3476 (merged 12:49) |
| 13:35 | 536 | 519 | 17 (different ids) | `pnm_directory_lists_the_remaining_pokeratlas_rooms` applied 13:04; its snapshot shipped with #3478 (merged 13:31) |
| 14:35 | 536 | 536 | 0 | recovered |

The snapshot is generated from the live directory after a listing migration is applied, and it reaches production with the next Vercel deploy. So every listing change opens a release window of drift that closes on deploy. Each of these two windows was under an hour and covered one sample. The failure streak counted the two unrelated windows as one condition that failed twice.

The first firing (2026-11-30 00:35 CST) was a real stale snapshot: the same 10 ids stayed drifted from hour to hour because #3455 committed a snapshot generated before its migrations. #3464 fixed it at the source, with a prebuild check that refuses a snapshot older than the newest `pnm_` migration.

## Fix

`scripts/openclaw-cron-dispatcher.py` `_pnm_directory_health_job` keeps the drifted id set from the previous comparison. A drift failure continues a streak only when ids that were already drifted at the previous sample still exceed the budget (5 ids or 2%). A drift with no ids in common with the previous sample starts a new streak at 1. Any other failure in the same run (hash, manifest, age, fetch) counts exactly as before. The structured log now reports `persistent_drift_count`.

The budget and the two-sample rule are unchanged. The monitor still pages when a snapshot stays behind the same venues for two samples (the 2026-11-30 case). It also still pages when churn never lets the snapshot catch up, because those ids stay in the drifted set.

## Why Nothing Caught It Sooner

The streak counter was generic: it counted failing samples, not the condition that failed. Before 2026-12-01, listing changes never landed twice in consecutive hours, so the gap never showed. The phase-13 Open Claw test covered only a sustained outage.

## Regression Protection

`__tests__/openclaw-pnm-directory-drift-pages-only-when-it-persists.test.mjs` runs in Pre-Deploy Safety Checks (`__tests__/openclaw*.test.mjs`, and registered in `__tests__/_test-guards-exist.test.mjs`). It loads the real dispatcher and replays:

- The 2026-12-01 timeline: no page. This test fails against the previous dispatcher, which reaches `consec_fail: 2, alert_sent: true`.
- The 2026-11-30 timeline: pages on the second sample with the original message, and recovers after the refresh.
- Continuing churn: pages.
- A non-drift failure next to new drift: keeps counting.

## Release Rule For Listing Migrations

A `pnm_` migration that changes which rooms are listed takes effect in production as soon as it is applied. Run `npm run pnm:snapshot:refresh` right after applying it and merge the snapshot in the same PR promptly, so the release window stays short of two samples.
