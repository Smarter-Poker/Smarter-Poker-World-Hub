# A New Period Is Loading, Not Empty (2026-12-23)

**What a player saw.** On Bankroll Manager, changing the time period or venue
showed "No Data For This Period" on the chart, the previous period's Net Results
and empty venue stats until the new rows arrived.

**Why.** `loadData` raises `isLoading` only on the first load (so a background
refresh does not blank the page). A filter change is not a background refresh:
the rows on screen belong to a different question. The ledger already knew that
(`reportReady`), and the Reports page used it, but the dashboard did not.

**Why nobody was told.** The Bankroll live check found it on its first real run.
Until 2026-12-22 that check failed earlier every time: first on the pinned
revision, then on the page shell's daily check-in.

**Now.** `periodLoading` is one rule in the page, used by the chart, Net Results
and venue stats. A failed read says it could not load. Pinned by
`__tests__/bankroll-shell-wiring.test.mjs` and walked by `bankroll-live`.
