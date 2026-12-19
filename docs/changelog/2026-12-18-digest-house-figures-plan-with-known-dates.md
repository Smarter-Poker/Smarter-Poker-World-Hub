# The Digest's BBJ Rake And Horse Cash Rows Fit Their Time Limit

Date: 2026-12-18. Migration `20261219002145`. A merged file is not an installed
one: the rows return only once production records this version.

The 7 AM Central digest has had no BBJ rake and no horse cash result since the
2026-12-13 report. `fn_sp_digest_house_figures` was cancelled at its 30 s limit.

Its dates sat in a materialized CTE, so the planner could not see them. It
expected 2,045,784 seats where there are 12,909 and read all 20.6 million
`rake_attributions` rows. Known dates alone would have held only for part of a
month: for all of November the planner still chose the whole-table read.

The function now works its dates out first, plans each run for them, and reads
seats and rake one account at a time, with the rake rows fetched in bulk. Same
output, same figures, same 30 s limit.

Measured read-only on production: the old report did not finish in 31 s for
2026-12-17. The new reads took 0.6 s for December 1 to 17 and 4.3 s for all of
November, with data partly in memory. Net, rake and BBJ matched the old joins on
every day from December 11 to 17. The day and month figures also equal, to the
cent, the ones the December 10, 11 and 12 emails carried.

Law: `__tests__/digest-house-figures-plans-with-known-dates.law.test.mjs`. Native
proof: `scripts/verify-digest-player-report-postgres.mjs` compares 34 daily
reports before and after, and fails if the report reads a whole hand table.
