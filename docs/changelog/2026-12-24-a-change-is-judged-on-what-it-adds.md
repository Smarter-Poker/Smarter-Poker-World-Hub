# A change is judged on what it adds (2026-12-24)

**What was wrong.** Several required checks compare the code with the live database. When a database change was
installed before its code merged, every open pull request failed for it: CHECK 9 (the reward catalog) alone failed 29
runs in three days. Two other required checks, U4.2 and U4.3, had the opposite fault: `continue-on-error`, meant to
last "until the current findings are cleared", was never removed, so neither could fail, and the phantom-table check
had been added a second time in the safety gate because of it.

**What changed.**

- `scripts/ci/only-new-problems.mjs` wraps those checks. When one fails, it runs again on main as it was before the
  change. A line this change prints that main does not is a problem it adds, and holds it. An identical failure on main
  is reported and does not. If main cannot be compared, the failure stands.
- `.github/workflows/live-drift.yml` runs every wrapped check in full after each merge and keeps one self-closing
  `live-drift` issue open while any of them fails, so an excused problem still has a reader.
- U4.2 can now fail, and is the only place the phantom-table check runs. U4.3 keeps its real tests; the production
  half moved to Live Drift.
- Conflict markers are checked once, in `No Conflict Markers`, which now also finds indented ones.

Pinned by `__tests__/a-change-is-judged-on-what-it-adds.law.test.mjs`, which runs the wrapper for real and also fails
if any required check ignores its own failure.
