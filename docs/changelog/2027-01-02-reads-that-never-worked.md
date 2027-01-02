# Three Reads That Never Worked, And Why Nothing Said So

Found on January 2, 2027 by grouping production's refused database calls by address.

## 1. Edit Profile showed every player 0 Followers and 0 Following

**Why.** It counted rows in `follows`, a table nobody writes (0 rows). Every other screen uses `social_follows` (2,350 rows).
**Fix.** It reads `social_follows`.

## 2. The flyer a host shares carried the standard title instead of the event's

**Why.** It asked `growth_live_clocks` for `small_blind` and `big_blind`. That table keeps its levels in `blind_structure`
and has never had those columns, so the database refused the whole read, title and town included. The route took the
refusal for "no such event". It was written that way on December 30.
**Fix.** It reads `blind_structure` and takes the first level.

## 3. One of the two phone checks at verification was refused every time

**Why.** After a code matches, the server looks for another account that already owns the number. It asked
`arena_phone_bindings`, which refuses the server, and treated the refusal as "nobody has it" (64 times in a day).
**Damage.** None. Every number in that table is also in `ca_signup_promo_verified_phones`, which was asked next (472 of 472).
**Fix.** It asks that one table, and a read that fails stops the verification with Try Again, as the first check already did.
**Found on the way.** That Try Again could not work. The code was used up before the check, and Twilio approves a code
once, so the same code typed again was answered "expired". The proven code is now kept until the check has answered.

## What keeps them from coming back

- `scripts/ci/check-world-hub-schema-contract.mjs` read only `.from()` queries. It now reads every address written by hand
  (`/rest/v1/<table>?select=...`) and refuses a table or column that is not in the live schema. It found number 1 by itself.
- The phone test's database let any table be read, so it passed. The new case refuses what production refuses.
- `__tests__/a-shared-event-flyer-carries-its-own-event.test.mjs` draws a flyer from a saved event.

`queryDiamondBalance` in `src/lib/authUtils.js` is removed: nothing called it.
