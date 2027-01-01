# Three laws of January 1 run in the gate (2027-01-01)

`a-reversal-never-leaves-its-pack-counting` (#5424) and `the-retired-buy-in-names-what-replaced-it` (#5433) were merged and
named in no workflow, so no check had ever run them. Nor was `a-union-refusal-says-what-to-empty` (#5429). All three now run in the PostgreSQL 17 part of Pre-Deploy Safety Checks,
which every change to the database, an API route or a library runs.

The reversal law also stopped at the migration that made the fix. It now plays every later migration that changes
`fn_offerwall_settle`, so one that takes the line out fails: with it removed, 150 reward Diamonds read as purchased again.

**Why it broke.** Tests here run only when a workflow names them, and nothing says so when one is not.
