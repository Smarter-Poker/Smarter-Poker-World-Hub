# A Failed Check Names Its Test

"CHECK 8: Auth-critical files exist" runs the shared test suite, thousands of tests that have nothing to do with sign-in. When one failed, a pull request showed that name and "Process completed with exit code 1". It and "Every Test No Workflow Lists" failed 83 jobs from midday December 26 to midday December 27, and each author read the log to learn which test.

`scripts/ci/name-the-failing-test.mjs` runs beside the ordinary test output and writes each failed test on the pull request with its file, line and reason, nine at most and then a count. It changes no verdict. Pinned by `a-failed-check-names-its-test.law`, which runs real failing files through it.
