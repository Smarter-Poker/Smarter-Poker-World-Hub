# One activity cap, one copy of its limits

Companion to Club Arena migration `20261223065439` (owner-approved 2026-12-22).

What a person can earn from activity is now one combined cap in the database: 300 diamonds
a day and 3,000 per 30 days, VIP 600 and 6,000, social 50 a day inside it, an easter egg at
most 100. The World Hub held the old numbers, 110 / 150 a day and 3,300 / 4,500 a month, in
`src/config/diamondRewards.js`, `DiamondRewardService.ts`, the store's perk list and an FAQ
answer, and `/api/rewards/progress` added up the ledger itself.

- `/api/rewards/progress` reads the limits and the use from `fn_ca_daily_bonus_caps`, the
  same row and count an award is paid against. If that read fails it says `partial`.
- The static copy lives in `src/config/diamondRewards.js` only; the store and the tracker read it.
- Easter eggs above 100 now say 100, which is what they pay. They count toward the cap.
- First purchase says 100. The database pays it when the first diamond purchase settles.
- "Daily Legend" asked for thirty full days in a row. Ten full days are the whole 30-day cap,
  so thirty can no longer happen. It asks for ten.
- The monthly lifetime grant stopped for horses. The cron no longer asks for them.
- The trivia prize wheel answers 429 `activity_limit` when there is no room; the spin is kept.

Release it after the Club Arena migration is installed: until then the database still pays
under the old limits.
