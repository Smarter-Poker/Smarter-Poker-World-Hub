# ScheduledJobFailing 466546: retiring old Diamonds stops the VIP job

Read from production on 2026-12-31, read only.

- **11:20:01Z:** `/api/cron/vip-stipend` called `expire_lifetime_vip_diamond_lots` once. It answered 500 after 8,029 ms.
  The database log shows it cancelled at its time limit, inside `fn_ca_burn`.
- **Why it was slow:** `fn_ca_burn` adds up the whole Diamond Mint ledger (958,249 rows) for each burn. That read alone
  took 170 ms when timed.
- **Why today:** the first Lifetime lots were issued on October 2 and last 90 days. 55 members' lots were due now, 64
  will be by the next run. No lot has ever been marked expired.
- **Why it would not recover:** the call is one transaction, so nothing it did was kept, and the number due only grows.
- **What it blocks:** the route answered 500 there, before the 500 Diamond yearly stipend, the 2,000 Diamond Lifetime
  grant, the owed renewal chips and the Stripe event check. December's grants were already paid. January's are due at
  the 11:20Z run on January 1, for 24 real Lifetime members. There are no yearly Card members today.

**A later limit.** On January 30 and 31, 878 more lots come due. At about 0.2 s each, one 45 second run retires roughly
200, so that takes several days, each reported as a failed run with this reason. Members are paid on every one of
them. The lasting cure is a cheaper `fn_ca_burn`, which is Club Arena's function and is not changed here.

**Regression test on the old route:** 3 of 4 cases fail. With the fix all 4 pass.
