# Signup funnel alerts went to the owner's phone and not to the alert store

Read from production on 2026-12-22, about 21:15 UTC.

| When (UTC) | Title in the owner's inbox | Problem |
|---|---|---|
| 2026-12-20 17:17 | Signup Funnel Health Alert (1) | 18 of 18 older Meta leads had no 24-hour follow-up email |
| 2026-12-21 00:17 | Signup Funnel Health Alert (2) | 22 of 22 older Meta leads had none; 19 chip offers pending, 0 claimed |
| 2026-12-22 00:17 | Signup Funnel Health Alert (1) | 21 chip offers pending in 7 days, 0 claimed |

- `push_outbox` holds the 2026-12-22 phone push. The other two rows also carry `_push: inline`.
- `operational_alert_events` holds no row from this check.
- Sender: `runTicketQueueReconcileAndAlerts`, called hourly by `/api/cron/signup-welcome-back`. Added by #4379 on 2026-12-20.

## Test

`__tests__/signup-funnel-alerts-go-to-the-store.law.test.mjs`: 6 of 6 fail on `dfdeacb32`, 6 of 6 pass with the fix.
