# 2026-12-24: the required gate had grown from 8 to 28 minutes

`Pre-Deploy Safety Checks` is required on every pull request. Its run time, measured on green
pull request runs: 7.7 min (Nov 10), 10 to 11 (Dec 5), 11 to 15 (Dec 12), 19 to 24 (Dec 18),
22 to 28 (Dec 24). CHECK 8 went from 70 s to 450 to 675 s over the same days.

**Cause.** `_test-guards-exist.test.mjs` imports over 1,000 test files into one process, so
13,500 tests ran one after another on one core. `--test-concurrency` (2026-12-22) splits work
by file, and to Node this is one file.

**Change.** CHECK 8 sets `SHARED_RUN_PARTS=4` and starts four files that each run a quarter
of the same discovered list. Run without the variable, `_test-guards-exist.test.mjs` still
runs everything. A new test still needs no line anywhere.

**Proof.** The same tree run both ways on two cores: 562 s in one process, 340 s in four. No
test of the one-process run is missing from the split run, and the same tests fail in both
(eight, all needing PostgreSQL 17, which that machine lacks). A guard test fails if CHECK 8
stops starting any part.
