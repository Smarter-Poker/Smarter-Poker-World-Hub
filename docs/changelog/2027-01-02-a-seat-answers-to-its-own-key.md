# A seat answers to its own key (January 2, 2027)

**Found** while checking that no other route hands a key to whoever types an address.
- Checking in at a table (`/table-scan/<code>`), reserving at a charity event, and joining as a guest
  through `/api/growth/capture` all replaced the key of a player already saved under that email or
  phone, and answered with the new one. The real player's phone stopped working for that seat.
- "Pass My Seat" and the roll call took a bare email address or phone number as proof, so anybody who
  knew a player's address could release that player's seat.

**Did anybody?** No. There are no seats: 603 saved contacts, 602 written by our own search.

**Changed.** `keyForSavedContact` (`src/lib/growth/pokerLeadTokens.server.mjs`) is the one rule: a saved
record keeps its key and its name, and the key is in the answer only for a new record or for the phone
that already holds it. Passing or declining a seat needs the emailed link, the key or the pass code. The
page says so instead of asking for an address. A host record an account already owns is protected like
one with a PIN. A sponsor's request no longer answers with a key nothing used.

A returning player on a new phone still checks in and sees the seat; only the host, or the first phone,
can release it.

Guard: `__tests__/a-seat-answers-to-its-own-key.law.test.mjs`.
