# A social signup records its referral at once (2026-12-22)

Follow-up to every-shared-link-keeps-its-referrer (#4514).

Read from production, signups since 2026-11-15 that carry a referrer: email 100 of 100 on record; Google 13 of 14 and
Facebook 27 of 32, about 70 seconds late. The missing six (ARCHIKNOCK and five unfinished Facebook accounts) saved their
referrer at the `begin` step of `/api/profile/signup-details` and never finished Step 2, which was the only place that
recorded the referral. The database trigger that records it for email signups runs when the account is created, before a
social account has a referrer. None of the six has verified a phone, so nobody was owed anything.

Fix: `begin` calls `fn_settle_signup_referral` right after it saves the referrer. It records the referral; it joins
nobody, and pays only when phone, email and KINGS CLUB membership are all true. A refusal is logged and never blocks the
signup. `ensure-profile` used an empty `referred_by` as its sign of an unclaimed club invite; an unfinished Step 2 is now
a sign too, because `referred_by` is set earlier. The database half (every settling event falls back to the saved
referrer) is a Club Arena migration.

Proof: `__tests__/signup-referral-delivery.test.mjs`.
