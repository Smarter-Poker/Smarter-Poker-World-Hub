# The early check stopped too early

58 of the 127 changes merged on December 27 took over an hour from opened to merged. 51 of those 58 had been pushed more
than once. A change that passed the first time took about 15 minutes.

The check before a push (that morning) was meant to stop this. Every push that later failed was replayed through it: of
the 25 tests that refused somebody it had run 2. It allowed itself 60 seconds of one worker and left 157 to 487 tests out
of each push, most of them under three seconds long. Two rules were also invisible to it: one that searches with
`git grep`, and one whose folder could not be read from its text.

Now every test the change can have broken runs, a slow one too when it refused somebody lately, and any test that refused
two pushes runs always. The same replay finds all 27. A push that calls a database function nobody called before says so,
because its other half may still be open in Club Arena.

**Withdrawn the same evening.** It made pushes crawl: up to 400 test files read from one external drive that every
agent on the Mac shares. Tests no longer run before a push at all. See `2026-12-27-not-every-change-is-the-same.md`.
