# Trivia health calls horses silent before their time

Read from production on 2026-12-23, 01:10 to 01:20 UTC. No production write was made.

**What was wrong.** `trivia_tournament_health_v1` reported `horses_not_answering` in every Trivia tournament from
2026-12-19 19:00 UTC to 2026-12-22 (7 events, 23 scheduler runs answered HTTP 500). No horse had failed to answer.

**Cause.** `20261219002112` counts a horse seat with no first answer 150 seconds into a round. `20261219153544`, installed
later the same day, made the scheduler write each seat's answers at that seat's own time, 12 to 204 seconds in.

**Proof that nothing was silent**

| round | horse seats | due after 150 s | ended without an answer |
|---|---|---|---|
| 1 | 1,788 | 485 | 0 |
| 2 | 895 | 259 | 0 |
| 3 | 447 | 124 | 0 |
| 4 | 224 | 66 | 0 |
| 5 to 8 | 210 | 52 | 0 |

For each of the 23 alarms, the number of seats called silent was compared with the number whose own time
(`trivia_tournament_horse_due_offset_sec`) was still ahead when the run ended. They are equal in 21. In the other two
(2026-12-21 02:07, 10 against 8; 2026-12-22 19:02, 59 against 58) the extra seats were 1.4 s and 0.1 s past their time.
That is where the 30 second allowance comes from: it covers one full 18 second scheduler tick.

**Why it mattered.** A single failed run does not page; two in a row do. The false reading used up half of that, and it
recorded a healthy event as unhealthy.

**Test.** `scripts/trivia/pvp-runback-replica/job-watch.sql`, run by `run.sh` in `Pre-Deploy Safety Checks`. On the
previous function it fails with "horses that are not due yet are not silent"; on the new one it passes. December 17
(216 of 256 never opened) and a seated field that never answers are still reported at 150 seconds.
Run locally on PostgreSQL 16 (only the `job_watch` part of `run.sh`); CI runs it on 17.
