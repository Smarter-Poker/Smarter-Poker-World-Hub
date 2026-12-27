# A refused writer is not a stale magazine

2026-12-24. The owner was paged that the magazine's daily refresh "has not finished since Dec 22, 5:20 PM Central, so the Live Edition is going stale".

## What happened

The Anthropic account ran out of credit, so the writer refused the three desks that write new pieces (release notes, retold stories, Strategy Lab). The refresh rebuilt the December issue anyway, last at 5:20 AM on Dec 24. `dailyRefreshFailure` counted any desk error as a failed run, so every run was recorded as failed and the watch called the magazine stale. The one thing that needed a person, the credit, was at the end of a cut-off sentence.

## The fix

A run that rebuilt the issue is a clean run. A refusal by the writer is kept in the run's own record (`writer_down_since`, `writer_error`) and raises `magazine_writer_refused`: what is waiting, since when, why, and what fixes it, once and then weekly. Missing credit or a refused key alerts at once; an overload gets one more run first. Faults of our own (GitHub, the database, the rebuild) are still failed runs.

Calling these runs clean would have moved the feature wire's reading start past the outage and dropped the features shipped during it, so the start is held at `writer_down_since` (up to the existing seven days).

The release early warning reads the same record, so it still names the writer when copied text would hold the issue on the 1st.

## Proof

`__tests__/magazine-safeguards.law.test.mjs`, SAFE 5.
