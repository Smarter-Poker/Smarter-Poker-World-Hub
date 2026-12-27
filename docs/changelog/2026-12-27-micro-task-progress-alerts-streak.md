# Micro Task progress, high-pay alerts, and the daily streak (2026-12-27)

Payment rules are unchanged: $1 publisher revenue = 100 Diamonds, a single
reward of 5,000 Diamonds or more stays on the existing 7-day hold, and
screen-out consolation stays capped at 500 a day. No postback is invented.

## What a player gets

- Every started game stays on In Progress with the reachable milestones
  (PR #4917), the Diamonds already credited, and time left when the partner
  published a window such as "within 30 days".
- A reminder goes out through the existing Micro Task reminder run, and the
  same words appear in the app, before that published deadline.
- High-pay alerts are off until the player turns them on. At most one a
  Chicago day and three in seven days. Only a screened offer first seen in
  the last seven days, paying at least 1,000 Diamonds, and well-rated
  (three player ratings averaging 4.0+, or measured success of 50%+).
- Daily streak: 5 Diamonds on each consecutive verified day from day 2,
  at most 5 a day and 35 in seven days. The existing 50 at 3 days and 150
  at 7 days stay. Consolation does not count. Fraud-flagged credits do not
  count. Each award is `offerwall_ledger.kind = streak_bonus`.

## Why each gap existed

| Gap | Why it broke | What stops it returning |
| --- | --- | --- |
| In Progress named the task and its steps, but not what had already been credited or how long was left | The history row was built for missing-Diamond claims. Deadlines were treated as absent because partners rarely send `expires_at`, even when the requirements name a day window | `progressTracker.mjs` reads paid milestones and `offerDeadline.mjs` reads only a published window. The law fails if the card drops credited Diamonds or invents a deadline |
| Reminders spoke about the next unpaid step, never about a deadline | The December 25 reminder was written for unfinished tasks 1 to 14 days old. It had no deadline clock | The same reminder run prefers a task whose published deadline is inside 36 hours. The law drives `pickReminder` with a 15-day window |
| No high-pay alert existed | Catalog sync stored new rows and told operators about partner failures. Players were never a recipient, and a default-on promo would have been spam | Opt-in switch `micro_task_big_offer` defaults off. Caps are counted from the player's own `notifications` rows. Sync and light refresh call `runBigOfferAlerts`. No new cron |
| The streak paid 50 and 150, but not a daily bonus, and the award never entered the offerwall ledger | The December 24 repair paid `award_diamonds_v2` only. Ledger kinds were credit, reversal, screenout, pending and test | Daily 5 is its own catalog key. `payStreakBonuses` writes `streak_bonus`. The law pays a seven-day run and reads the ledger kind |

## Amounts

House-funded, conservative, outside the partner share:

- Day 1: 0
- Each later consecutive verified day: 5 Diamonds
- Day 3: also 50
- Day 7: also 150
- Daily component cap: 5 a day, 35 in any seven Chicago days

The SQL is held in `__tests__/fixtures/20261227120000_micro_task_progress_alerts_and_daily_streak.sql` until production records the install. The shared-schema lineage check admits a file under `supabase/migrations/` only after that. The nightly freeze runs until 04:15 America/Chicago.

`src/config/diamondRewards.js` does not list `micro_task_streak_day` while that catalog row is absent from production. The drift check compares the two, and `award_diamonds_v2` pays only a catalog row. The 5 Diamond amount stays in `streakBonus.mjs`. After the freeze ends, the catalog row is installed first, then the config key is added so main and production stay in agreement.
