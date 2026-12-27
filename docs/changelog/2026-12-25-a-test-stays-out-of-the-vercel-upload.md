# A test stays out of the Vercel upload unless the build runs it (December 25, 2026)

Main was at 13,727 of the 14,000 files `check-vercelignore-parity.mjs` allows. At
14,000 every pull request is refused, whatever it changes. That happened on
December 7, 14, 16 and 17, and each time one more family of tests was excluded by
name.

**Cause.** `.vercelignore` uploaded every test by default, so ordinary work filled it.

**Fix.** Tests are out by default. The upload is 12,876 files, and a new test adds none.
The build runs the same tests as before, proven inside `run-in-vercelignore-view.mjs`.

**One check could not move.** The Training inventory calls a function unwired when no
file names it, tests included. In the upload it cannot tell, so it is skipped there
and enforced on every pull request.

**Guard.** `__tests__/a-test-is-not-uploaded-unless-the-build-runs-it.law.test.mjs`.
