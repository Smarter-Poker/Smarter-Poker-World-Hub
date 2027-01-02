# An unfinished task is not an overdue reward (alert 467016)

Alert: `OfferwallCreditOverdue` for Offery, 2027-01-01 05:07Z, "1 starts and 0 missing-reward claims past the credit window".

Production read at about 05:20Z (`offerwall_user_activity`, one row per player and task):

| partner      | tasks started | ever paid | started over 7 days ago | of those, unpaid | turn 7 days old within 6 days |
| ------------ | ------------- | --------- | ----------------------- | ---------------- | ----------------------------- |
| Offerwall.GG | 27            | 1         | 13                      | 13               | 13                            |
| OGAds        | 5             | 0         | 0                       | 0                | 5                             |
| Admantum     | 3             | 0         | 0                       | 0                | 2                             |
| Offery       | 2             | 0         | 1                       | 1                | 1                             |

All partners together have one missing-reward claim: Offerwall.GG, 2026-12-27 (row 465616).

Offery has never sent a postback. Two players have started two of its tasks, which is too few to say whether its
postbacks work.

Test on the old and new code: `node --test __tests__/owner-micro-task-ops-are-from-the-ledger.law.test.mjs`
