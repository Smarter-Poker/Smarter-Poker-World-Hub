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

## 8. Found on the way, not fixed: the test browser itself sometimes crashes

"Browser: Personal Assistant" failed twice on December 27, on two branches, with "Target crashed" while
opening Hand Replay in WebKit. Repeating that one test about 140 times against saved builds crashed 3
times, and the system log named the same place for the two it kept: a null pointer in the drawing thread
(ThreadedCompositor) of the Linux WebKit that Playwright installs. That thread is not part of Safari on
an iPhone, so this is no evidence that a player's phone crashes. The two hosted failures are probably
the same crash; their machines kept no such log. A build from before the Matte Silver
frames (#4863) did not crash in 36 tries, a later one crashed 3 times in about 61: too few to blame the
design. If it fails a third time, look at Playwright's WebKit version first.
