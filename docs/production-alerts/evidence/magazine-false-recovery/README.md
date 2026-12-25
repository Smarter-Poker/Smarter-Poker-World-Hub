# The magazine watch reported a recovery that had not happened

Rows 462783, 463179 and 463180 in `operational_alert_events`, read 2026-12-23.

| Row | Time (UTC) | What it says |
|---|---|---|
| 462783 | Dec 22 | the daily refresh failed |
| 463179 | Dec 23 12:50:37.84 | the daily refresh has not finished for 13.5 hours |
| 463180 | Dec 23 12:50:37.86 | "daily-refresh-failed is back on schedule", closing 462783 |

No refresh had succeeded. `magazineWatchConditions` reports `daily-refresh-stale` instead of `daily-refresh-failed`
once 13.5 hours pass, and `magazineWatchEvents` read the missing subject as a recovery.

The new case in `__tests__/magazine-safeguards.law.test.mjs` fails on the previous code and passes with the fix.

The refresh itself still fails: the Anthropic API account is out of credit. This change does not fix that.
