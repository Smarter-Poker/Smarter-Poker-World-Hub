# A database call cancelled at its time limit is reported

When the database cancels a server call for taking too long, the server client now files one `DatabaseCallCancelled` alert a day for that function. Before this, Trivia's championship page failed on every request for eleven hours and nobody was told. The answer the page receives is unchanged.

Evidence: `docs/production-alerts/evidence/a-cancelled-call-reaches-nobody/`. Pinned by `__tests__/a-cancelled-call-reaches-the-alert-store.law.test.mjs`.
