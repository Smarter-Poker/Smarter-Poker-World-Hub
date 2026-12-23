# Daily rewards pay a weekly check-in ladder

Daily Member Rewards paid 4 diamonds a date, 12 per 7 dates and 48 per 30 dates,
for missions only, the same for VIP and free members. A Passport visit paid a
stamp and nothing else. No ruling set those numbers; they were literals in the
database functions and in copy on both clients.

Club Arena migration `20261223045500` (owner-approved 2026-12-22) moves every
amount and limit into `smarter_private.daily_v1_reward_terms`. From the first
whole Chicago date after it installs: the daily check-in pays 5, 5, 10, 10, 15,
15, 40 by day of the weekly streak (VIP double), daily missions pay 5 (VIP 10),
and a member can receive 60 a date and 600 per rolling 30 dates (VIP 120 and
1,200). A World Hub visit or a Club Arena check-in pays it, once per date.

World Hub changes, numbers and copy only:

- `src/config/diamondRewards.js` gains `daily_v1_checkin`, corrects
  `daily_v1_mission`, and exports `DAILY_REWARD_TERMS` for the reward list.
- The Passport page shows today's line from the status response's `terms`
  ("Day 7 Of 7 · Check-In Pays 40 Diamonds", then "Check-In Diamonds Recorded")
  and the diamonds on each visit receipt. The stamp notice carries the amount,
  and a paid visit emits `DIAMONDS_EARNED` so the header balance refreshes.
- The reward art catalog and the collection guide no longer spell "4 Diamonds"
  or "4 / 12 / 48".

**Order of delivery.** `scripts/check-reward-catalog-drift.mjs` compares this
config with the live `diamond_reward_catalog`. The migration adds the
`daily_v1_checkin` row and sets `daily_v1_mission` to 5, so this change is green
only once the migration is installed, and every other pull request here is red
on that check between the two. Install the migration, then merge this at once.

Guard: `tests/daily-passport.test.mjs` pins the list to the approved terms, the
Passport line to the server's numbers, and the absence of any spelled amount in
the Passport sources.
