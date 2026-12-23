# A dropped function has no callers left (2026-12-23)

`20260513_drop_zombie_functions.sql` dropped `calculate_session_comps(uuid)` as unused. A trigger function still called it. PostgreSQL records no dependency for a call made inside a function body, so the drop succeeded, the file only proved the function was gone, and every Club Commander checkout was rolled back until December.

- **The rule.** A changed migration that drops a function, without creating one of that name, must search `pg_proc.prosrc` for the name in a `DO` block and raise if a body still calls it. Three repositories share this database, so only the catalog can see every caller.
- **The check.** `scripts/ci/check-dropped-function-callers.mjs`, in the build safety gate beside the column safety check. Its test refuses the May file by name.
- **The limit.** It proves that the question is asked, not that the pattern is right. Club Commander's SQL laws hold the same rule, and Club Arena's rehearsal re-checks the callers themselves.

The checkout fix itself ships from the Club Commander repository.
