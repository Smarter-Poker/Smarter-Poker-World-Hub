# The referral reward wording says what is paid (2026-12-22)

Owner rule, 2026-12-22: no referral bonus before the new player has verified phone and email and joined the KINGS CLUB.
The database enforces it for the 500 and 100 Diamonds in Club Arena migration 20261222202526.

Seven places still promised the reward "the moment they confirm their email", "per signup" or "for every friend who
signs up", and the Invite Friends share message told friends the referral link itself gave 500 Diamonds on signup. The
500 is the phone verification reward. All of them now state the rule, and `every-referral-is-paid.law.test.mjs` refuses
the old promises.

`/api/rewards/referral` and `/api/social/referral` need no behaviour change: a recorded referral that is still waiting
answers ok with a `waiting_*` reason and nothing awarded, and the database pays it on the last event.
