# A club is created through one door (2026-12-28)

**What was wrong.** `/api/club-arena/create-club` picked a random five digit club number and inserted the club itself. If another club held that number the request failed (101 clubs of 90,000 numbers, about 1 in 890), and the route skipped the membership limit, the name check and the switch that closes club creation.

**Why it broke.** Club Arena moved to `fn_create_club_atomic` and this older route was left with its own copy of the work. No page here or in Club Arena calls it, so nobody saw the difference.

**The repair.** The route asks the same database function, signed in as the player. The function looks for a free number, up to 25 times, and commits the club, the owner and the request together.

**What stops it coming back.** `__tests__/a-club-is-created-through-one-door.law.test.mjs` runs the route and refuses any page, route or library that inserts into `clubs`.
