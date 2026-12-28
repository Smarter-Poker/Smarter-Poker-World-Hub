# Club money routes ask the freeze, and no club is deleted

Issues 1607 and 1307.

**What was wrong.** `/api/club-arena/delete-club` deleted a club's members, agents and about 28 tables of money, audit
and game records one at a time, threw the errors away, and only then asked to delete the club, which the database
refuses for every real club. Nothing came back. `leave-club`, `rakeback` and `spin-activation` moved chips with the
service key, which the maintenance freeze exempts, without asking whether the platform was frozen.

**Why.** `delete-club` was written on February 28, before clubs were retained; the retention guard went into the database
and the route was never told. CHECK 18 arrived on September 1 with every existing route in a baseline it skips in
silence, so these four were never asked the question.

**Now.** `delete-club` identifies the caller and answers 410: clubs are retired, not deleted (Retire Club in Club
Settings, `fn_retire_settled_club`). `leave-club` and `rakeback` answer 410; nothing called them, and production holds no
row either ever wrote. Leaving is `fn_member_leave_to_treasury` and rakeback is settled weekly by
`fn_process_weekly_accounting`. `spin-activation` asks `refuseWhileFrozen` before it seeds or closes a Spin wallet.
`create-club` had already moved to the player's own session (#5053), where the database applies the freeze itself.

**Pinned by** `__tests__/club-arena-money-routes-ask-the-freeze.law.test.mjs`, which reads the syntax tree of every
route. Eight other routes break the freeze rule today. They are listed there write by write and reported on issue 1307.
