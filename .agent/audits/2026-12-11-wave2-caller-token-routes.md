# 2026-12-11 Security wave 2: the last caller-owned service-role routes

Follows `2026-12-10-storage-buckets-and-service-role-overuse.md` (Part 2,
"Backlog") and lane X3 (open PR #3958, which converts four of the eleven and
records reasons for the rest). The W3-A heuristic found 36 caller-owned routes;
#3898 converted 25. This wave settled every one of the remaining eleven, plus
the two shared reads the backlog named, against the live rules of project
kuklfnapbkmacvwxktbh (`pg_policies`, `information_schema.column_privileges`,
`has_function_privilege`, profile triggers; read-only SELECTs on 2026-12-11).

## Switched to the caller's token (`src/lib/server/callerSupabase.js`)

| Route | Tables | Live rule that makes it safe |
|---|---|---|
| `hendonmob/sync` GET, POST | profiles | `profiles_select` (authenticated, true); `profiles_update` (auth.uid() = id); authenticated may SELECT and UPDATE hendon_url and the three hendon_* stat columns. No profile trigger refuses those columns for a non-service caller (`fn_guard_profile_privileged_columns` guards money/VIP columns only; `fn_validate_home_url_fields` checks a changed hendon_url, which this route never writes). The POST used to select `full_name`, which authenticated may NOT read; it was unused and is gone (otherwise the switch would have answered 400 for everyone). |
| `training/drill-pack` POST (creator name) | profiles | display_name and username are readable by authenticated. GET (open share link) touches no table. |
| `training/academy/assessment` GET | academy_enrollments, academy_review_queue, academy_lesson_progress, academy_assessment_attempts, academy_milestones | each has SELECT `user_id = auth.uid()` for authenticated; every column is readable. The route only reads. |

Token verification still uses the service client (as in #3898). The route's own
user filters stay; the row rules are now the second wall.

Proof: `__tests__/caller-token-routes-keep-to-their-own-rows.test.mjs` (an
in-memory database whose caller client applies the rules above: another
account's row is invisible and cannot be updated, full_name is refused) and
three new cases in `caller-owned-routes-act-as-the-caller.test.mjs`. Both fail
on the base tree (`CALLER_TOKEN_SOURCE_ROOT` / `H2_SOURCE_ROOT` pointed at
`git archive origin/main`): 4 of 5 and 3 of 30, and pass after.

## Kept on the service key, with the reason

| Route / read | Reason (live rule read 2026-12-11) |
|---|---|
| `auth/mfa/check-trusted` | Reads `user_mfa_factors.proof_epoch`; authenticated may SELECT only id, user_id, enabled (column grants). The proof epoch must not become browser-readable, so this stays a server read. |
| `auth/mfa/send-code` | Same table and columns as above. (Also a file of open PR #3958, not touched here.) |
| `email/send-verification` | Reads profile columns whose browser grants are restricted (email). File of open PR #3958, not touched here. |
| `messenger/insert-missed-call-notification` | Writes a notification for ANOTHER account (the callee) through `notify()`; cross-account by design, after `findSharedConversation` proves the two share a conversation. |
| `assistant/stats` leak aggregate (`readLeakStatsAggregate`) | Calls `get_personal_assistant_leak_stats(p_user_id)`, SECURITY DEFINER, EXECUTE not granted to authenticated (it takes any user id). Keeping it server-only is the safe shape. |
| Sandbox live-play gate (`checkSandboxAccess`) | A fair-play gate: it must see the player's live-session state whatever the player's own rules show. Reading it as the caller could let hidden rows open the Sandbox during live play. |
| `poker/checkins/streak`, `video/transcode-status`, `live/heartbeat`, `live/leave-stream` | Converted by open PR #3958 (lane X3); not touched here. |

## Not done here

- A fresh sweep of the other ~390 non-admin routes that import the service key
  was not repeated; the 36-route heuristic list is now fully settled.
