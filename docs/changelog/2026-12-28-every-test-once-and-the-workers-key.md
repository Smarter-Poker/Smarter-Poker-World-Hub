# Every Test Runs Once, And The Workers Key Is Really Proven (2026-12-28)

**Issue 1312, tests run by nothing.** `run-unlisted-tests.mjs` took "named in any workflow or npm
script" for "run". So a thousand files the shared run already starts ran a second time (5 min 40 s
of every deciding pull request), while files named only by a script nobody starts ran never. The set
is now what no step of a pull request starts, wherever the file lives (`test-files.mjs`), Python
included. Found by running them: two scraper watchdog tests had failed since December 26, and
`DiamondWalletUtils.test.js` needed jest, which is not installed, and tested a copy of the code; it
is replaced by `__tests__/the-wallet-reads-its-refusals.test.mjs`, which runs the real functions.

**Issue 1603, required checks.** Six workflows carried an empty `paths-ignore:`. They are gone, and a
law reads every workflow: each required check is reported by exactly one, on every pull request.

**Issue 1311, the workers key.** The dispatcher proved its key by asking the workers service for a
route that does not exist and expecting 404. It now knocks twice: a key that is wrong on purpose must
be refused, and ours must not be. A door that opens to any key pages; an hour of "could not tell",
which used to reach only a journal line, pages once. No change to the workers service was needed.

**Checks that failed other people's pull requests.**

- *Hand publication timing.* The owner had horse hand-recap posts removed for good on October 21 and
  production's `publish_horse_grounded_hand` writes nothing. The suite still raced two calls of the
  removed version and lost the race now and then. It is deleted;
  `__tests__/horse-hand-recap-posts-stay-removed.law.test.mjs` pins the removal instead.
- *Poker Near Me, "the Tournament Alerts toggle mounts".* The test brought each lazy section into view
  for a quarter of a second. Panels above still grow and a busy runner is slower than that. It now
  stays on a section until its panel has mounted.
- *PostgreSQL install.* apt gives a silent mirror 20 seconds and asks again.
