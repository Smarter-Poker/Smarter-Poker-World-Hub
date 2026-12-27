# Micro Tasks: what was untrue, why, and what stops it (2026-12-24)

Laws: `__tests__/micro-tasks-tell-the-truth.law.test.mjs`, `__tests__/player-survey-quality.test.mjs`.

| Untrue | Why | Fix | What stops it returning |
| --- | --- | --- | --- |
| Every task had 7 to 15 star ratings of 3.5 to 5.0. The ratings table had 0 rows | `ratings.mjs` made them from a hash of the offer id. The browser and the card had two more fallbacks (4.5 and 7), and a law pinned the invention | Stars are the average of `micro_task_player_ratings`, or null and 0 | Law on the feed, the rate route and the rendered card |
| Payments and screen-outs counted as stars | They were scored 5, 4 and 2 in the same total | Removed | Law |
| Anybody could rate anything | `rate.js` never asked whether the player took part | A start, click or result of theirs is required; an unreadable history answers 503 | Law runs the route |
| About 409 of 418 live tasks showed a guessed time (12, 5, 3, 2 or 8 minutes) | `estimateOfferMinutes` returned a number per category when the partner gave none. The sync stored it in `claimed_minutes` as if it were stated, and the learning step could then hide an offer for overrunning a guess | `statedOfferMinutes` returns the partner's number or null. Both columns are nullable | Law from the partner row to the card |
| "50% Screen-Out Guarantee" and "Unlimited Daily Earnings" on every task | Copy written ahead of the rule. The settlement pays half only when the partner reports a screen-out and the listed amount is known, up to 500 house Diamonds a day. Installs and sign-ups have no screen-out | Shown on surveys only, with the condition and the limit. The header states the limit on completed tasks | Law ties the copy to the installed SQL |
| "Highest Likelihood" ranked tasks by stars | `successRateOf` fell back to the rating | Uses measured or partner conversion only | Law on ratings |
| A finished task that paid 0 was listed at its full price | `diamonds || payout` read 0 as missing | 0 is shown as 0 | Law |

## The Player Survey never paid anybody

Production on this day: 4 completed attempts, 4 failed, 0 paid. Two separate causes.

**The gate refused honest people.** The reading floor counted every word of every option, so choosing a state needed 18.75 seconds. The floors of the 57 questions added up to 262 seconds in a survey sold as five minutes, and 8 answers under their floor failed the attempt. All four attempts were judged on this gate; three carry the speed flag and one has no other flag. Short, missing and repeated answers were only reported after the attempt was spent.

Now speed is recorded and never rejects on its own. It rejects only with a missed reading check or a contradiction. The floor counts the question, not its options. A missing, short, copied or repeated answer is refused while its question is on screen, and an older attempt that still holds one is sent back to that question without being spent. The reading checks, the fake site, contradictions, straight lines on both grids and nonsense text still reject. A failed attempt is scored once; before this, sending it again later could pass it on elapsed time.

Counted from the stored flags: 1 of the 4 passes as recorded. The other 3 hold an answer the player would now be asked to fix. Nobody was paid retroactively.

**The payment was refused too.** `award_diamonds_v2` books the reward as `player_profile_survey`, which the diamond journal files under `catalog_v2`. That line allowed 500 a day and refuses above it (`P0407 DR7:user_over_daily_cap`), so a 1,000 Diamond award could not pass on any day. Club Arena migration `20261223065439` raises the line to 5,000. Whether it is installed was not checked from here. The route answered a refusal with "Survey saved." and closed the survey, so the player could never collect.

Now a pass is stored before the payment. A refused payment says so, stays collectable on the survey page, keeps the survey on the feed, and opens `PlayerSurveyRewardNotPaid`, which closes when that player is paid. The journal decides whether a player was paid, because a repeat call answers `action_limit` or `already_claimed`, not only `duplicate`. The pass is read from the attempt row: a player may update their own `player_profile_survey` row, so it proves nothing.

## Known limits

- Stored guesses stay in `micro_task_offers` until the next sync runs with this code (daily, `/api/cron/micro-task-sync`). A partner that fails that sync keeps its old rows.
- `offerwall_user_activity.start` is reported by the browser, so taking part is as strong as that record.
- A player can write `rewarded_at` on their own survey row. It pays them no Diamonds, but the 10 chip referral reward reads it. Closing that needs a grant change.
