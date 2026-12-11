# WH-E1: Table Chat Send And Training Level Authority (2026-12-10)

Branch `wip/security-wh-e1-chat-and-training-levels-2026-12-10`, from main `3b3a2cf1`.
Production catalog read only (columns, constraints, policies, triggers, function
definitions, grants). No user rows read, no DDL, no migration.

## 1. `pages/api/club-arena/table-chat.js` `send` Answered An Error On Every Message

### Cause (read, not assumed)

The seat check read `active_tables` with `.eq('id', tableId)`, selected only
`status`, then read `tableData.table_state.seats`.

Catalog, `public.active_tables`: `id, club_id, table_id, game_type, stakes,
player_count, max_players, status, created_at`. There is no `table_state`
column, and its `id` is its own key: the poker table's id is
`active_tables.table_id`. Every caller sends `tables.id` (`table_chat.table_id`
references `tables(id)`). So the lookup found no row (404 "Table not found"), and
had it found one, `undefined.seats` threw (500). No player line was ever saved.
The test stand-ins of PR #3848 and WH-D6 answered `table_state` for a query that
never selected it, which is why their suites stayed green.

### Fix

- The live seat is read from `table_seats`: `table_id = tableId`,
  `user_id = caller`, `left_at IS NULL`, `terminal_closed_at IS NULL`,
  `limit(1)` (the same rule `pages/api/horses/*` count seated players by). A seat
  read error is 503, never an assumed seat.
- Not seated: staff of the table's own club (WH-D6's club filter kept), now
  through `isClubStaffMembership` (active owner, co-owner or admin), the rule
  `dealer_msg` and `mute` already use. Before, the check was `owner`/`admin`
  with no status check, so an inactive owner passed and a co-owner did not.
- The line is inserted with the caller's own token (`callerDb(token)`, the same
  client the WH-D6 history read uses). `authenticated` holds INSERT on
  `table_chat`, so every database rule a browser is held to now binds this
  route: `table_chat_insert` (author is `auth.uid()`, `message_type = 'player'`,
  `NOT fn_table_chat_is_silenced(table_id)` = no table/tournament `ban_chat` and
  no live mute, `fn_ca_can_read_table_chat(table_id)`), the restrictive
  `table_chat_not_at_an_anonymous_table` (PR 13018), and the
  `zz_restriction_social_guard` trigger. The service role never writes a player
  line. A `42501` refusal is 403 `chat_refused` with no database text; before,
  the service-role write ignored the table and tournament `ban_chat` flags
  entirely.
- Unchanged: the route's anonymous-table refusal, the staff club binding for
  `dealer_msg`/`mute`, and the history read rule.

The fix is in the route only; no database change is needed.

### Callers (request shape confirmed)

- `src/components/club-arena/TableChatHUD.js` (two sends, `{ action: 'send', tableId, message }`, bearer token), mounted by `src/components/poker/MultiTableView.jsx` with `tables.id`.
- `src/hooks/useTableConnection.js` (`history` only).
- Club Arena (`/home/claude/smarter-poker-club-arena/src`, read only) does not call this route; its `TableChat.tsx` inserts into `table_chat` directly under the same browser policies.

### Tests

- New `__tests__/table-chat-send-saves-a-seated-players-line-wh-e1.test.mjs`: 9 pass. On the previous `table-chat.js` (`H2_SOURCE_ROOT`): 8 fail, 1 passes (the anonymous-table refusal, already in place). Its stand-in answers only the columns asked for and models `active_tables` as production has it.
- `__tests__/table-chat-staff-actions-are-bound-to-the-tables-club-wh-d6.test.mjs` (7 pass) and `__tests__/operator-console-bounds-and-anonymous-table-chat.test.mjs` (19 pass): their `active_tables`/`table_state` stand-in replaced by `table_seats`.
- `__tests__/public-leaderboards-like-filters-and-drill-pack-creators-wh-d7.test.mjs`: 14 pass.

## 2. Training Level Authority

### What was reported, and what the code and catalog show

WH-D7 reported that `get-question`, `batch-preload` and `custom-train` accept any
level 1 to 12, so a player could play Level 12 directly, earn the 2.00x
multiplier and unlock levels without the earlier ones.

That is not what production does. `training_attempts` has exactly one writer,
`fn_start_training_attempt_v2` (SECURITY DEFINER, EXECUTE for `service_role`
only; `anon`/`authenticated` hold SELECT only on `training_attempts`,
`training_attempt_hands`, `training_answers`, `training_progress`; no other
function body inserts into `training_attempts`). Installed since
`20260907010000_training_server_authoritative_completion.sql`, it refuses a
`campaign`, `custom` or `daily` attempt without a parent when
`p_level > greatest(1, training_progress.authority_level)` with 403
`TRAINING_ATTEMPT_LEVEL_LOCKED`; a `daily` attempt must be Level 1; a retry or
`replay` must name a completed parent of the same user, game and level, and
`replay` is `practice_only` (no reward, no progress). `fn_complete_training_attempt_v2`
is the only path that pays `training_reward` or moves `training_progress`, and it
only completes an existing attempt. `authority_level` only rises
(`greatest(...)`). So a scored Level 12 attempt cannot be started by a player
who has not unlocked it, and resume and record-question can only ever see an
attempt whose level was unlocked when it started.

What was real: the shared delivery (`src/lib/training/trainingAttemptDelivery.mjs`)
wrote the attempt's question snapshots into `training_question_snapshots`
before asking the database, so a locked level got persisted work before its 403.

### UI rule mirrored

`src/components/training/LevelSelector.tsx`: Level 1 always; level `i` when
`i <= highest_level_unlocked` (from `pages/api/training/progress.js`: highest
verified non-practice pass plus one, alongside `training_progress.authority_level`)
or the verified high score on `i - 1` is at least its passing grade (85, 90 for
Level 12). The database's `passed` is `correct >= ceil(hands x 0.85)` (0.90 at
Level 12) and sets `authority_level = level + 1`, so both read the same evidence.
Every other entry point (skill tree, clinics, category pages, hub cards,
spot-of-the-day, quiz gauntlet, solutions links) launches `level=1` or no level
(defaults to 1).

### Fix

`assertTrainingAttemptLevelUnlocked` in the shared delivery, called at the top of
`prepareTrainingAttemptDelivery` and `recoverTrainingAttemptHand` (every
attempt-starting path: `get-question`, `batch-preload`, `custom-train`,
`hand-of-the-day` (daily, Level 1, never reads), `reissue-questions` (replay, never reads)), before any snapshot write or attempt start. It holds the
database rule exactly: `campaign`, `custom`, `daily`, no parent, level above 1,
reads `training_progress.authority_level` for the caller and game (default 1),
refuses with the same 403 `TRAINING_ATTEMPT_LEVEL_LOCKED` the routes already
surface. Parent retries and replays are left to the database's parent check.
An unreadable progress row defers to the database rule (which still refuses) so
a read blip cannot lock a player out of a level they hold.

Not changed, with reasons:

- `resume-attempt` and `record-question`: they act only on an existing attempt;
  the only way one exists is through the database gate, and the unlock never
  goes down, so a check there is unreachable.
- `src/guards/MasteryGate.ts`: not wired. It is an HMAC mastery-token scheme that
  nothing issues and no client presents; wiring it would refuse every current
  launch. The authority is `training_progress.authority_level`.
- Unscored practice (coach mode, spot drill, replay) stays unrestricted; none of
  it reaches `fn_complete_training_attempt_v2`'s reward.
- No SQL is needed. For the record, the database rule already reads:
  `SELECT greatest(1, coalesce(progress.authority_level, 1)) INTO unlocked_level ... IF p_level > unlocked_level THEN RETURN ... 'TRAINING_ATTEMPT_LEVEL_LOCKED'`.

### Test Harness

`tests/helpers/trainingBatchPreloadHarness.mjs`: its `fn_start_training_attempt_v2`
stand-in accepted any level, unlike production. It now holds the same rule, and
an unseeded `training_progress` answers `unlockedLevel` (default 12, the stand-in
player has passed every level) so existing suites that request Levels 2 to 12
keep their meaning; a test can seed `training_progress` to lower it.

### Tests

- New `__tests__/training-attempt-level-is-the-unlocked-level-wh-e1.test.mjs`: 9 pass. On the previous module: 5 fail (four restricted cases and the progress-read shape), 4 pass (the legitimate cases).
- New `__tests__/training-batch-preload-level-is-the-unlocked-level-wh-e1.test.mjs` (the real batch-preload route): 2 pass. On the previous module: 1 fails (snapshots were written before the 403), 1 passes (legitimate).
- Existing, all pass after the change: training-campaign-batch-game-matrix 54, training-standalone-concept-delivery 8, training-solved-spots-are-reachable 15, training-pko-bounty-charts 5, training-attestation-continuation-real-geometry 16, training-runtime-supervisor 9, training-chip-chair-short-stack-charts 6, unlock-gate-shows-no-fabricated-data.law 5, training-hardening-invariants.law 5, training-batch-canonical-replacement 21, training-preload-persistence-contention 9, training-chart-games-end-to-end 19, training-resteal-wars-charts 5, training-folded-cards-guard 4, training-early-seat-short-stack-charts 4, training-pio-v31-serving 26, training-level-launch-authority 3, training-daily-challenge-authority 25, training-reissue-authority 8, training-question-review 25, training-reference-is-public-c 10, training-solver-contract 33, training-question-order-contract 3, training-surface-inventory 1. Before the harness change, training-campaign-batch-game-matrix had 3 failures (Levels 2 to 12 for a player with no progress row), which is what led to it.

Inventory regenerated (`node scripts/training-surface-inventory.mjs --write`): line moves, the new export, two new tests.

## What A Player Notices

- Table chat in the World Hub's multi-table view saves again. A player at a table or event that bans chat, or who is muted, gets "You cannot chat at this table right now".
- Training: nothing for a legitimate launch. A hand-edited `?level=` above the unlocked level gets the same 403 as before, sooner.

## Deploy Prerequisites

None. No migration, no environment variable. Uses `SUPABASE_SERVICE_ROLE_KEY` and `NEXT_PUBLIC_SUPABASE_URL` as the route already did.

## Left

- `dealer_msg` (service role, `message_type = 'dealer'`, which the browser policy forbids) does not consult table or tournament `ban_chat`. Staff posting a dealer line at a chat-banned table may be intended; not changed.
- WH-D7 Low on `get-question` `artifactId`/`holding` stays as reported.
