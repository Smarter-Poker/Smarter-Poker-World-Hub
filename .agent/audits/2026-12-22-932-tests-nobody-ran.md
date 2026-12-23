# 932 tests nobody ran (2026-12-22)

The gate lists its tests by hand. 932 of the files in `__tests__` were named by no workflow and no npm script, so each
pinned a fix that could come undone with every check green.

All were run on current main. Two need PostgreSQL 17, one failed for a real reason: the freerolls calendar's timeout
timer was `unref`'d, so while the live lookup hung nothing kept the process alive to fall back. The timer is cleared
when the race ends, so it never needed that. The rest pass.

`scripts/ci/run-unlisted-tests.mjs` now runs whatever no workflow lists, in the required TypeScript Check job
(Pre-Deploy Safety Checks already uses 22 of its 30 minutes). Six files that need PostgreSQL 17 are named and capped.
Pinned by `__tests__/every-test-is-run-by-something.law.test.mjs`.

The `tests/` folder is covered too. One test there still expected the card detector's old threshold (18, now 12 by the
comment beside the constant) and was corrected. Three that attack a running server are named and left out.
