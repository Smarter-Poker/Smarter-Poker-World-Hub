# The safety gate runs in parallel (2026-12-24)

**What changed.** `Pre-Deploy Safety Checks` ran about 105 steps one after another in one job. The same steps now
run in five parts at once: source and live contracts, tests (two shards), training authority and React rules,
PostgreSQL 17, and the PokerAtlas and scraper runtime. The required name is now a small job that passes only when
every part succeeded. No check was removed and no check became optional.

**Why it was slow.** Each new check was appended to the same job. It took 7 to 8 minutes in November and 22 to 28
in December. Runners were not the limit: on 2026-12-24 the median wait for one was 2 seconds (218 jobs).

**Measured before.** Median 22.8 minutes over 131 runs of the 120 most recently merged pull requests; it was the
last required check to finish on 75 of them. Largest steps: CHECK 8 300 s, PokerAtlas 188 s, PostgreSQL 152 s,
CHECK 28B 90 s, CHECK 24 90 s, full-history checkout 71 s.

**What stops it coming back.** `__tests__/the-gate-runs-in-parallel.law.test.mjs` runs the real verdict script and
fails if a part is missing from `needs`, if a skipped, cancelled, failed or missing part could pass, if a step is
added to the job that only adds up the parts, if a part waits for another, or if two slow checks share a part.
`required-checks-run-in-the-merge-queue` now applies its rules to every part of a required check. Tests that ask
"does the required gate run X" read the parts through `__tests__/helpers/required-gate.mjs`.
