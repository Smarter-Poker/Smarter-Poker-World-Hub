# Signup States The Promo Rules In Force

The signup page and the help assistant said "Up To 10x" and that a 25 chip deposit ended the promo limits. Both now say what Club Arena's Terms say: the rules stay on after a deposit, cashouts can total 100 times the promo chips plus deposits until 100 is deposited, and promo chips nobody plays go back after 7 days (Dan, 2026-12-26).

**Why it broke.** The Terms changed in Club Arena and these two copies are written out by hand here. The test compared only the first sentences.

**What stops it.** `__tests__/low-chips-notice.test.mjs` now checks the deposit rule, the limit and the 7 days in both.
