# 2026-12-06 Trivia audit: what broke, why, and what now stops it recurring

Scope: everything shipped for Trivia on 2026-12-06 (World Hub #3732, #3738,
#3740, #3741, #3742, #3743, #3746; workers #234). Two independent reviewers
read every change end to end; each finding below was confirmed against the
code or the installed database before it was fixed.

| # | Defect | Why it happened | Fix | Hardening (what fails if it returns) |
|---|--------|-----------------|-----|--------------------------------------|
| 1 | The backup email step ran before the Nightly owner and could delay the 8 PM start by 20 + N x 20 s | Its budget covered only the sends, not the claim or mark RPCs, and it was awaited in front of the owner on the assumption it was "bounded" | Runs alongside the owner, awaited after it; every RPC carries an abort signal | workers test: route has no `await runNightlyEmailReminders(`, `Promise.allSettled([emailStep])` after the owner, every RPC gets an AbortSignal |
| 2 | Email outcome writes that failed were silent | supabase-js returns `{ error }`, it does not throw; the try/catch never fired | `unmarked` counted and logged | workers test: an error or `false` mark is counted |
| 3 | Players cut off by the email budget never got an email | Marked `failed`, and the claim's NOT EXISTS made that permanent | `released` deletes the unattempted claim so the next minute sends it | migration 20261207011004 + test |
| 4 | Email ignored three of the four stored opt-outs | Only `email_preferences` was checked; the other preference tables were not looked up | All opt-outs honoured | test pins each column |
| 5 | Entered players waiting for their round were offered "Play A 1v1 Now" | `entered` and `countdown` were listed as "waiting" states without asking whether the player is entered | Shortcut only for players with no entry | retention-screens test asserts both states return false |
| 6 | Seat-ticket holders saw first-free wording (My Run), nothing on the Daily card, "Enter Nightly" on the banner | The seat ticket was added to the action and lobby, but three surfaces branched only on `free`/`firstNightlyFree` | Each surface names the Daily seat | seat-ticket test checks all three |
| 7 | Digest called a missing champion a horse, a seat ticket a "free first entry", and in-flight emails "failed" | Two-way ternaries over three-way data; two free kinds share one funding_source | Three-way wording; `seat_ticket` and `emails_pending` from the database | digest tests render each case |
| 8 | A no-show alert was lost if delivery failed once | The review commits the outcome row before returning the alert; later runs skip that entrant | Alerts come from a durable pending list, stamped only after a good receipt | migration 20261207011357 + noshow test pins read -> deliver -> stamp order |
| 9 | Alert text claimed "tried to open the round" for an absent player whose refund failed | One summary template for two causes | Worded by cause | migration test |
| 10 | Refused, thrown or forbidden-key opens were never recorded as attempts, so exactly those platform failures read as "absent" | `recordPlayAttempt` returned early on `!built.ok` and was skipped on throw | Recorded on every path with an outcome code | noshow test pins each path |
| 11 | The pool guard reported healthy when the seat-ticket or no-show step failed, and an earlier throw skipped both | The steps were appended after the pool checks and their errors only became action text | They run first, never throw, and fold into `healthy` | tests updated to require `stepsHealthy` |
| 12 | Crowd rehearsal: two failures could sum to exit 0, the wait could outlast the job, and it shared the player's rate-limit address | Shell arithmetic exit codes; unrelated timeouts; one runner | Own job on its own runner, explicit `exit 1`, 25-minute wait cap | live-proof test |
| 13 | Hub card and banner showed the pool differently, and both said "Projected" over a zero projection | Two copies of the same calculation | One `nightlyPoolFact` | retention-screens test covers the zero-projection case |
| 14 | Two installed migrations replaced functions without the md5 pin the same-day law (#3747) requires | The law merged while the work was in flight and was not read before writing | Named in a closed, test-enforced list with schema_migrations proof | law test fails if the list grows |
| 15 | A Daily score earned its seat ticket only at the next hourly run | Issuance lived only in the hourly guard | Row trigger issues at submit; hourly stays as backstop | migration 20261207023846 (installed after the Nightly settled) + seat-ticket test |

Not changed, by decision: a ticket or first-free entry is not restored when an
event is cancelled (consistent with the first-free grant); the email is
transactional and has no unsubscribe link (opt-outs are honoured server-side).
