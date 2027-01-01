# A database call cancelled at its time limit is reported

When the database cancels a server call for taking too long, the server client now files one `DatabaseCallCancelled` alert a day for that function. Before this, Trivia's championship page failed on every request for eleven hours and nobody was told. The answer the page receives is unchanged.

Evidence: `docs/production-alerts/evidence/a-cancelled-call-reaches-nobody/`. Pinned by `__tests__/a-cancelled-call-reaches-the-alert-store.law.test.mjs`.

Added January 1, before any release:

- The page no longer waits for the report. It was awaited for up to two seconds on a call that had already failed. The answer now goes out at once, and Vercel's `waitUntil` keeps the function awake to finish the report.
- An alert closes by itself. Nothing could resolve one before. The five-minute job watch now closes a cancelled-call alert 24 hours after it was last received. A function still being cancelled files a new row for the new day, so a live fault always has an open alert.
