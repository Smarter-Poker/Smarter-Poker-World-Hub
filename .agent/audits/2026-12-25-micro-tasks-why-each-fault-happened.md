# Micro Tasks: Why Each Fault Happened, And What Stops It (2026-12-25)

| Fault | Why it happened | Changed at the source | Locked by |
|---|---|---|---|
| Real payout refused with HTTP 500 (Dec 22) | `fn_offerwall_settle` changed the balance before it wrote the journal row, and the Diamond guard (DR6) refuses that order | Journal first (20261223143501); the release of a held reward uses the same order | PostgreSQL proof: every balance change was journaled first |
| The refused message was then lost | The only copy was the partner's, and partners stop after a few tries | Stored before settling; the player's next visit finishes it | `a-partner-payout-is-never-lost.law` |
| New players met the hardest tasks first | The list was ordered by reward alone | Effort is read from the partner's own words and leads the order | `a-task-says-what-it-takes.law` |
| "Where are my Diamonds?" had no answer | The feed read only two of the ledger's statuses | The ledger decides one stage and one sentence for every started task | same law |
| A payment showed as two rows; one unpaid step closed a whole task | Rows were matched by offer id, which some partners leave out | Matched by transaction; a step closes only itself | same law |
| Tasks nobody could finish stayed listed | One launch was counted twice, and people still playing counted as failures | Distinct players who had time to finish | `micro-task-engine` tests |
| Casinos and a sports market were listed | The gates looked for category words those products leave out | `competitors.mjs`, used by both gates | payout law |
| One person could be paid for one task on several accounts | Launch looked at one account | The platform's linked-account check, before the task opens | payout law |
| A payment could not be matched | The page opened the partner even when the start was not recorded | It opens only once the start is on record | Club Arena `a-first-task-is-easy-to-find.law` |
| Players with no club had no Micro Tasks | The view was built inside the club's offers | It belongs to the account | same law |
| Nobody noticed any of it | No check opened the page as a player | Daily phone check of the live page | `promotions-phone-check-changes-nothing.law` |

## Two faults of this change itself
- `fn_micro_task_funnel` was installed without first proving that it was new. It was (one migration has ever named it). The repository's push gate has this rule but did not run: a new git worktree has no `.husky/_`, and git skips a missing hook folder without saying so. In a new worktree, copy or generate `.husky/_` before the first push.
- The first install was refused whole by the live-table guard, because table DDL and a function that names the player table were in one message. They are separate files now, and the payout law holds later offerwall files to that shape.

## Installed after approval
Saved tasks on the account (`offerwall_saved_tasks`): approved by Dan and installed 2026-12-25, 5:18 PM Chicago, as version 20261225231811 from `20261225184159_offerwall_saved_tasks_and_notices.sql`. The same file makes the paid notice once per payment and allows one open Help Ticket per player and task.

## Cards That Did Not Say What To Do (same day, second pass)
Dan rejected the first pictures: a player still had to open a task to learn what to do. The words came from partners writing for each other ("Install & follow instructions", "to unlock this content"), and 249 Offerwall.GG tasks promised steps the catalog did not have, because the daily sync could fetch 55 a day. `whatToDo.mjs` turns each task into one to three plain steps (`toDo` in the feed), and `engine/missingSteps.mjs` fetches missing goals while players read the list. Locked by `a-card-says-what-to-do.law`, on real catalog rows.
