# Route Audit WH-D7: The Large Training Files, The Poker Aggregators And WH-D6's Contained Lows (2026-12-10)

Branch `wip/security-wh-d7-large-training-2026-12-10`, based on `main` at
`0f6a29e6` (every earlier 2026-12-10 lane merged). Continuation of WH-D4
(`2026-12-10-wh-d4-poker-training-promo.md`) and WH-D6
(`2026-12-10-wh-d6-training-poker-rest.md`). Nothing here is deployed or
live-verified. Every result comes from local tests that run the real handlers
against stand-in clients, plus read-only catalog reads of production (function
definitions only; no user rows).

## Fixes

| Severity | Route | Cause | Fix |
|---|---|---|---|
| Medium | `pages/api/training/custom-train.js` | `gameId` was any sanitized query string. A Custom Training attempt completes through `fn_complete_training_attempt_v2`, which writes `training_progress`, the daily/weekly/monthly/alltime leaderboard rows and the Diamond reward for the attempt's `game_id`, and the route also upserted canonical cache rows under that `game_id` | Only a `TRAINING_LIBRARY` game id is accepted (404 `TRAINING_GAME_NOT_FOUND` otherwise), the same rule `get-question` applies. Every launcher already builds library ids (`customTrainingLaunchContract.mjs` `CANONICAL_GAME_IDS`) |
| Medium | `pages/api/training/node-chain.js` `mode=runouts` | Signed out, in-memory limiter only. The payload cache is keyed by the caller's `?flop=` text, so every new flop value re-read up to four 500-row pages of `solved_spots_gold` strategy matrices before answering 404 | The turn-node index is flop-independent and is now read once per five-minute TTL and shared (`readRunoutIndex`); an unknown flop is answered from the cached index |
| Low (WH-D6) | `pages/api/poker/leaderboards.js` | Public, CDN-shared answer carried every ranked player's account id (`user.id`) | Entries carry `key` (`r<rank>`, unique only inside one answer) and the profile name fields, no id. A caller who sends a token gets `is_viewer: true` on their own row and a `private, no-store` answer; a token that does not verify marks nobody and is still private. `pages/hub/leaderboards.js` keys rows by `key`, sends the session token, finds its row by `is_viewer`, and includes the viewer in the SWR key |
| Low (WH-D6) | `pages/api/poker/game-predictions.js`, `peak-activity.js` | Venue name matched in ILIKE with `%`/`_` stripped (changing the name) and the timezone lookup wrapped a raw resolved name in `%...%` | `likeLiteral`: backslash-escapes `%`, `_`, `\`, drops `*` (a PostgREST wildcard that cannot be escaped); an empty literal skips the lookup |
| Low (WH-D6) | `pages/api/training/drill-pack.js` POST | Signed a share token for any anonymous caller with a caller-chosen `creatorName` | Sign-in required (401); the creator name comes from the caller's `profiles.display_name` or `username`. No page sent `creatorName`; all three callers already use `authedFetch`. `e2e/training-wave9-interactive.spec.ts` now expects 401 for a signed-out mint |
| Low (WH-D6) | `pages/api/club-arena/table-chat.js` `dealer_msg` | Stored display name contained an emoji (repo rule: no emoji in source) | `'Dealer'`. Nothing in the tree matched on the old string |
| Low | `pages/api/poker/venues.js` `fetchPublicHomeGroups` | The shared-cached listing published every public home game host's `owner_id` (account id) at once | Not selected and not returned. Nothing that renders the list reads it. The single home-game detail (`?id=<uuid>`, `private, no-store`) keeps it for its Add Friend and Message Host buttons (`pages/hub/venues/[id].js`) |

Test: `__tests__/public-leaderboards-like-filters-and-drill-pack-creators-wh-d7.test.mjs`,
14 cases, 14 pass. On the files before this branch (`API_ROUTE_VM_ROOT` with
`git show HEAD:` copies of the nine changed route files): 13 fail, 1 passes (the
legitimate Custom Training catalog case). One of the 13, "legitimate: the
signed-out leaderboard still names and ranks players with a unique key per
row", asserts the new `key` field and so cannot pass on the old shape.

Imported mid-file in `__tests__/_test-guards-exist.test.mjs` (line 1484);
reachability checked with a script (no orphans); the guard file itself was not
executed. The Phase 2 training inventory was regenerated
(`node scripts/training-surface-inventory.mjs --write`) and
`__tests__/training-surface-inventory.test.mjs` passes.

## Left (confirmed, not fixed)

- **Medium, needs a product decision: Training levels are not gated on the server.** `get-question`, `batch-preload` and `custom-train` accept any `level` 1 to 12; the arena page takes it from `?level=`. `fn_complete_training_attempt_v2` multiplies the Diamond reward by level (1.00 to 2.00) and on a pass sets `training_progress.level` to `level + 1` for the game. A Custom attempt is 10 hands against a campaign's mastery minimum. So a signed-in player can play level 12 directly, earn the 2x multiplier and unlock levels without the earlier ones. Rewards stay under the DR7 daily cap. `src/guards/MasteryGate.ts` ("Level 1 is always accessible", level-locked denials) is not wired into any route. A server gate would read `training_progress.authority_level` in the shared delivery path; it was not built because a placement or retry flow that starts above the unlocked level would break and the rule is the owner's.
- **Low, `get-question.js` `artifactId`/`holding`:** a caller can pick the exact solver spot and holding served inside a progress-bearing campaign attempt. The answer is solver-public data either way.
- **Low, `training/health.js`:** public, eight count queries per hit behind the in-memory limiter only.
- **Low, `poker/venues.js` UUID detail:** still returns the host `owner_id` (product feature, see above).
- **Low, `training/spot-drill.js`:** public provenance includes `machineId` and `pipelineCommit` (operational detail only).
- **Reported by WH-D6, still open:** `table-chat.js` `send` throws on `tableData.table_state.seats` (every send 500s).

## Deploy Prerequisites

None. No migration, no new environment variable. The leaderboard page and API
change together in this branch; an old page against the new API loses only the
"Your Rank" bar until it reloads.

## Coverage, Stated Plainly

Depths: **F** handler and its in-file helpers read line by line (blank,
comment-only and one-line punctuation lines removed from the view; long
constant tables skimmed). **R** handler read line by line, in-file helpers at
decision lines. **D** decision lines only: every `req.` input, every write, every
`.or(`/`ilike`/`like`/`select('*')`, model or outbound call (there are none in
the aggregators: no `fetch(` in any of the 17 poker files, so no SSRF surface).
Imported library modules were read only where noted.

| File | Lines | Depth | Verdict |
|---|---|---|---|
| training/record-question.js | 763 | F | OK (identity from the token; signed receipt bound to user, game and question; delivered-slot check; replay is idempotent and refuses a different answer) |
| training/get-question.js | 1033 | F | OK; Low left (artifactId choice); level not gated (Left) |
| training/batch-preload.js | 1808 | F | OK (token id on every write; duel token signed; attestation cohort limited to the audit account); level not gated (Left) |
| training/spot-drill.js | 963 | F | OK (durable limiter pre-auth, per user and per address; answer-revealed, non-progress); Low left (provenance detail) |
| training/smart-practice.js | 450 | F | OK |
| training/custom-train.js | 425 | F | FIXED (catalog game id) |
| training/resume-attempt.js | 313 | F | OK (attempt bound to token id; re-signs only unanswered hands or the stored submission id) |
| training/reissue-questions.js | 384 | F | OK (replay is practice-only from the caller's own completed attempt) |
| training/analytics.js | 512 | F | OK |
| training/audit-hand-history.js | 931 | F | OK (participant check; only the caller's hole cards; filter from the token id) |
| training/coaching-summary.js | 445 | F | OK |
| training/recommendations.js | 289 | F | OK |
| training/bookmark-solution.js | 240 | F | OK |
| training/spot-of-the-day.js | 224 | F | OK |
| training/preflop-ranges.js | 245 | F | OK (static data) |
| training/rake-comparison.js | 215 | F | OK |
| training/health.js | 150 | F | Low left |
| training/browse-solutions.js | 325 | F | OK |
| training/node-chain.js | 407 | F | FIXED (shared runout index) |
| training/solver-api.js | 279 | F | OK |
| training/texture-aggregate.js | 189 | F | OK (game type allow-listed, per-type cache) |
| training/roi-correlation.js | 222 | F | OK |
| training/drill-pack.js | 88 | F | FIXED |
| training/hand-of-the-day.js | 1106 | R (handler 865-1106, public path 786-864, recovery cursor 596-640; helpers 1-595 at write and filter lines) | OK |
| training/academy/practice-session.js | 39 | F, plus `createPhasePracticeSessionHandler` in `src/lib/academy/phasePracticeVault.server.mjs` (grading helpers not read) | OK (token id; no Diamonds) |
| training/grade-range.js | 293 | not re-read (WH-D6 F handler) | - |
| training/academy/progress.js | 334 | not re-read (WH-D4 lines 52-283, WH-D6 PATCH) | - |
| poker/leaderboards.js | 263 | F | FIXED |
| poker/game-predictions.js | 368 | R | FIXED (literal ILIKE) |
| poker/peak-activity.js | 390 | R | FIXED (literal ILIKE) |
| poker/calendar-feed.js | 520 | R (handler 120-520) | OK (ids numeric, state and day allow-listed) |
| poker/game-trends.js | 215 | F | OK (server-computed snapshot write) |
| poker/platform-counts.js | 164 | F | OK |
| poker/venue-activity.js | 210 | R (lines 1-160) | OK (signed in, VIP-gated) |
| poker/venues.js | 2437 | D, plus `fetchPublicHomeGroups` (120-390) and the UUID detail branch (700-830) read line by line | FIXED (listing owner_id); Low left (detail owner_id) |
| poker/events-calendar.js | 1146 | D (filters 381-476 read) | OK (search stripped of `()'",;%_\` before `.or(`) |
| poker/series.js | 1085 | D | OK (search and tour stripped before `.or(`) |
| poker/daily-tournaments.js | 1166 | D | OK (weekday filter built from server dates) |
| poker/live-tables.js | 1036 | D | OK (search escaped, `.ilike()` method) |
| poker/tour-schedule.js | 561 | D | OK (stop name escaped) |
| poker/tours.js | 659 | D | OK |
| poker/venue-predictions-batch.js | 438 | D | OK (ids through a static table) |
| poker/venue-tournament-calendar.js | 342 | D | OK |
| poker/scraper-health.js | 499 | D | OK |
| poker/promotions.js | 234 | not re-read (WH-D6 F handler) | - |
| club-arena/table-chat.js | - | the one changed line only | FIXED (Dealer name) |

Totals: 46 rows. F 27, R 5, D 10 (`venues` and `events-calendar` with named
sections read in full), not re-read 3 (each read across earlier lanes), and the
one changed `table-chat.js` line.
The large poker aggregators (`venues`, `events-calendar`, `series`,
`daily-tournaments`, `live-tables`, `tours`, `tour-schedule`) remain at
decision-line depth outside the sections named above.
