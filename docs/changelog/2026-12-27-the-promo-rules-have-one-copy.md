# The promo rules have one copy

2026-12-27. Signup, the help assistant and the Diamond Store. Wording only.

- **Wrong:** signup and help said promo chips stop at 0.25/0.50 and at 50 chip events, and help said they expire after 30 days. The store said the 20 VIP renewal chips expire after 30 days. Club Arena had ended all of that (#14675 and #14719).
- **Why:** three pages each held a typed copy. The test compared two of them, and only some of their sentences.
- **Fix:** `src/lib/promo/promoChipRules.mjs` holds the rules and all three read it.
- **Guard:** `__tests__/low-chips-notice.test.mjs` refuses the old rules and refuses a page that types them itself. In Club Arena, `tests/the-hub-states-the-same-promo-rules.law.test.ts` fails when the Terms change until its author has updated this file.
