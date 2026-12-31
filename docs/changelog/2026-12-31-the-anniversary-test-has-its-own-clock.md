# The anniversary test has its own clock

From 00:00 UTC on December 31 the TypeScript Check failed on World Hub pull requests. The test for the
one-month anniversary reward worked out "one month ago" from today. November has no 31st, so JavaScript gave
December 1, and the reward was correctly refused. The test would fail on any day the month before does not have.

The test now uses fixed dates. The reward's own rule is unchanged.
