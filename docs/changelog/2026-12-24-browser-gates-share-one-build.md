# The browser gates share one build (2026-12-24)

**What changed.** One job builds the app and every browser gate runs against that build in parallel. The tests that
`npm run build` runs first now run once, beside the build. `Required browser gates` is a small job that passes only
when every part passed. A pull request made only of documentation, tests, migrations or other workflows skips the
browsers (`scripts/ci/browser-gates-scope.mjs`); anything else, or a change that cannot be read, runs all of them.

**Why it was slow.** Three jobs built the same commit separately, 5 to 8 minutes each, two of those minutes being
the same tests three times, and each then ran its gates in a line. Medians over the 120 most recently merged pull
requests: 20.9, 24.1 and 23.6 minutes. A docs-only pull request waited 25 minutes.

**A required check that was not required.** The owner made the full Chromium and WebKit footer suite required on
2026-12-22. The name was added to the scripts and tests, but main's ruleset was last edited on 2026-11-28 and never
listed it, so a failure blocked nothing. The suite is now part of `Required browser gates`, which the ruleset does
name.

**Public repository.** The shared build is an artifact anyone signed in to GitHub can download, so the packer
refuses a build that contains the service-role key, never packs env files, and keeps it for one day.

**What stops it coming back.** `__tests__/the-required-browser-gates-always-report.law.test.mjs`: one builder only,
every part named in `needs`, the real verdict script run against failed, skipped and missing parts, the scope list,
the secret refusal, and every gate running exactly once in a required part.
