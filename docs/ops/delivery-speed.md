# Why A Finished Change Waited, And What Keeps It From Coming Back

Measured on December 26 and 27, 2026 from GitHub's own records. Figures for any day:
`node scripts/push-to-live.mjs`.

## 1. A check that hung on its own download, and did not count

**What happened.** "U4.4: Policy functions are executable" failed on #4921 because both tries to
download the code hung (3 minutes, then 5). Main did not require the check, so the change merged.

**Why.** To compare one change with main it downloaded every commit of all 541 branches: 3.6 GB, 78
seconds on a good day. "Safety: source and live contracts" did the same (72 seconds, 155 at worst).

**Fix.** U4.4 takes two commits, which hold its whole answer. The safety check needs history, so it
takes every commit but not the old contents of every file: the fetch took 6 seconds against 141 side by
side. U4.4 now runs on every pull request and in the merge queue, so main can require it.

**Guard.** `__tests__/a-checkout-takes-only-what-the-job-reads.law.test.mjs` (it runs the real check on a
two-commit copy), `required-checks-run-in-the-merge-queue.law.test.mjs`.

## 2. Browser checks nobody counted

**What happened.** "Home Games, Trivia and Marketplace browser gates" and the two Poker Near Me checks
were not required. They ended last (a median of 459 seconds against 332 for the slowest required part),
so agents waited for them by hand. #4922 and #4928 merged while Home Games was red.

**Why.** They were kept out when they shared one long job, and nobody came back. Their failures were
of two kinds. Some were real defects in pages. The others were the tests: they asked for a page state
within five seconds on a machine shared by two browsers and the server, and one put a saved search on
the phone while the page it had just opened was still reading it.

**Fix.** Every browser job is now a part of `Required browser gates`, the long one is split in two, Poker
Near Me runs in three, and those Home Games tests are repaired. Nothing is left to wait for by hand.

**Guard.** `the-required-browser-gates-always-report.law.test.mjs`: a job that uses the browser build and
is not a part fails the test.

## 3. Uneven machines

GitHub gives this account 40 machines at once. One pull request started 44 checks and used about 120
machine minutes, so with several open a part waited up to 13 minutes. Every part spends about 90 seconds
getting ready.

**Fix.** The 28 suites are dealt out by measured time over 14 machines instead of 15, each testing for
about 90 to 260 seconds. No suite was dropped and no command changed.

| 45 passing runs, replayed | before | after |
| --- | --- | --- |
| last browser check to finish, after the build | 459 s | 377 s |
| last required one | 332 s | 377 s |
| machine minutes after the build | 71.2 | 68.6 |

The first real run agreed: 13 parts took 163 to 363 seconds, and one 406. A suite was moved out of that one.
In the second the longest was 420 seconds, on a machine that was slow at every step, its downloads too.
The saving in machines is small. What was won is that one check now ends the wait. Fewer machines were
possible (13) and would have made the longest part longer still. Installing only
Chromium where WebKit is not needed would save about 17 seconds in four parts; it needs a second set of
caches and was left out.

**Guard.** `browser-parts-stay-even.law.test.mjs` holds the measured seconds of every suite. A suite
without a time, a part over the limit, or two parts that fit on one machine fail it.

## 4. Choosing parts by what changed: measured and not built

Every import was followed from the pages each part opens, from `_app`, and into the API routes those
pages can call. Over the last 60 merges the choice would have skipped 34 of 900 parts, 0.6 machines for
each pull request, because nearly every change touches something `_app` loads, artwork, or an API that
several pages call. It could not be proved safe either: Tailwind builds one stylesheet for every page
from every file under `src` and `pages`.

The simple rule stayed ("can this change reach a page at all?") and learned three more folders that no
page reads: `supabase/history`, `tests` and `.husky`. That skips the browsers for 2 of the last 70 merges,
database-only changes that ran all of them.

## 5. Ready, and not merged

**Why.** `PUBLISHING.md` told agents to read the checks and then merge by hand: of ten merges looked at,
one used GitHub's own auto-merge. `scripts/agent-push.sh` tried to merge after 90 seconds, which ten
minutes of checks always refused.

**Fix.** The agent that owns the pull request arms GitHub's merge when the finished work is pushed
(`gh pr merge <number> --squash --auto`). No workflow, timer or bot does.

**Guard.** `a-ready-change-merges-by-itself.law.test.mjs`, and
`tests/unfinished-work-is-never-auto-merged.test.mjs` still forbids a workflow to merge.

## 6. A stall that named nothing

Only the code download had its own limit. Any other step that stopped answering ran until its job was
ended, and four of the required jobs had no limit, which means six hours.

**Fix.** Every step that downloads, installs, builds or runs a long suite in a job behind a required check
has a limit of about three times its slowest normal run.

**Guard.** `a-stalled-step-ends-by-name.law.test.mjs`.

## 7. Nobody could see how often a first try fails

`scripts/push-to-live.mjs` now shows, for each day, the share of changes that passed on their first
answer, how many pushes failed a required check, and which checks failed most. Of 24 merges on December
26, 17 passed first time (71%).

## 8. The test browser itself sometimes crashed

"Browser: Personal Assistant" failed twice on December 27, on two branches, with "Target crashed" while
opening Hand Replay in WebKit. Repeating that one test about 140 times against saved builds crashed 3
times, and the system log named the same place for the two it kept: a null pointer in the drawing thread
(ThreadedCompositor) of the Linux WebKit that Playwright installs. That thread is not part of Safari on
an iPhone, so this is no evidence that a player's phone crashes. The two hosted failures are probably
the same crash; their machines kept no such log. A build from before the Matte Silver
frames (#4863) did not crash in 36 tries, a later one crashed 3 times in about 61: too few to blame the
design. If it fails a third time, look at Playwright's WebKit version first.

**Settled on December 27.** The check always meant to run with motion off, and said so where Playwright does not
read it: `reducedMotion` counts only inside `contextOptions`, and beside them it is dropped in silence. With motion on,
8 of 360 openings crashed; with it off, 0 of 360. The setting moved, and the check now asks the page itself whether
motion is off. The change of that morning (one reduced-motion hook, #4996) was right for players who ask for no motion
and did not cause or cure this.

## 9. First tries failed on something the author's machine could have said

**What happened.** From December 24 to 27, 67 runs of the Build Safety Gate failed on tests of this
repository, one or two different tests on each branch. Eleven were refused for a missing security
review, 6 for a conflict with main and 6 for a migration that was not installed.

**Why.** The hook that runs before a push ran a fixed handful of tests. In 62 of the 67 runs every
failing test named a file the change touched, or read a folder that held one. Nobody can know which of
2,500 tests those are, and nothing told them.

**Fix.** `scripts/ci/first-try-checks.mjs` runs before every push. It finds those tests by reading them,
takes the change's own first, then those that refused somebody lately, then those that name a changed
file, and stops at about 60 seconds of one worker (34 to 41 seconds on two processors). It says how many
were left to CI. A test that also fails without the change does not stop the push.

**How much it catches.** Tried on days it had not learned from, it would have stopped 40 of 61 failed
runs (66%): 11 of 18 on December 25, 24 of 32 on the 26th, 5 of 11 on the 27th. With no limit it would
have been 58. Half as much time again would give 48. It used today's tests for those days, so the figure
is an estimate. On three merges replayed as they were it refused none.

`--learn` reads the lately refused from GitHub and `--time` measures the tests; both write
`scripts/ci/first-try-record.json`. A push asks GitHub nothing. An old record only catches less.

**Withdrawn on the evening of December 27.** No test runs before a push any more; section 14 says what runs where.

## 10. The security review was asked for by GitHub, ten minutes late

**Why.** It counted only in the pull request's body, and the machine that opens pull requests writes that
body. An agent that had written its review in the commit was refused.

**Fix.** The review may stand in the body or in any commit of the pull request. The hook asks for it with
the same function. **Guard.** The same law.

## 11. Five errors that were advice hid the real one

**Why.** The type check in "TypeScript Check" is advice, but the Node setup step paints every line of it
as an error of the job. The same five lines came first on every failed run, above the test that failed.

**Fix.** That step switches the painting off, and the two lines from the Bankroll header spec are fixed
at their type.

## 12. The required checks were written down six times

**Why.** `scripts/check-branch-protection.mjs` named three of the ten and its `--fix` writes its list to
GitHub. It had also answered "could not tell" every day since main moved to a ruleset, in a step whose
failure is ignored.

**Fix.** `scripts/ci/required-checks.json` is the one list. The daily run compares it with the live
ruleset and names a check that stands on one side alone. It writes nothing there.
**Guard.** `the-required-checks-are-listed-once.law.test.mjs`.

## 13. A clone where git runs no hooks

**Why.** The hooks are named by the `prepare` script, and `npm ci --ignore-scripts` skips it. Git then
pushes without a word. **Fix.** `scripts/agent-push.sh` wires them in, and refuses a tree in which git
would still run none. A plain `git push` from such a clone is not covered. **Guard.** The law of section 9.

## 14. Every change was treated the same (2026-12-27, owner order)

**What happened.** A change of three files that let a picture frame grow ran 34 checks and 131 machine
minutes. Before that, the hook ran up to 400 test files, a scan of every page, and for a `.ts` file a
second checkout of the whole site with two runs of the compiler, all from one external drive that every
agent on the Mac shares.

**Why.** Every fault that reached main was given a check, each check ran for every change, and nobody
weighed what a change waits for. This page itself made it worse that morning by moving tests in front of
the push.

**What runs now.** `scripts/ci/change-tier.mjs` decides, and says why in the check called "What this
change touches".

| | runs |
| --- | --- |
| Before a push | the branch is still open, the pushed commit is the one on disk, the changed files parse. No tests |
| Every merge | TypeScript with no errors, no conflict marker, no undefined name, every changed code file parses, every changed picture and data file opens |
| Simple: nothing about money, sign-in, the database, every page or the checks | one build, and one job with the secret scan, the live database's tables and functions, the wording rules and the tests that read what changed |
| Full: the rest | the parts it can break. The scrapers only for scrapers, PostgreSQL only for server code and migrations, the browser groups only when a page can look different |

What a stranger may read is full too: a change to twelve public Home Games routes was called simple that evening
(#5002). Its browser check, run afterwards, still pressed the old screen: the host page had moved to a Save button and the
check had not. The page was right; the check now follows it.

A change that cannot be read is full. Every path in `.github/CODEOWNERS` is full.

**No merge has zero checks** (owner, the same evening). The TypeScript check only listed errors until then; the
push hook was what stopped a new one. The three errors main had are fixed and any error now stops the merge.

**What was given up.** A simple
change is built but not opened in a browser before it merges.

**Guard.** `__tests__/not-every-change-is-the-same.law.test.mjs`.
