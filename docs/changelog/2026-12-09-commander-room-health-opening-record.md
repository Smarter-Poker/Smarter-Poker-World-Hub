# Commander Room Health Uses The Recorded Opening

## Scope And Ownership

This is the World Hub reporting correction for the owner's December 9 request to repair the Commander alert that said "9 events never finished; 3 days left open." The overall UI and finite operational repair checkpoint is `smarter-poker-commander/docs/changelog/2026-12-09-cobalt-tool-panels-and-room-lifecycle.md`. Agent `cfae5488b25b/release_access` owns this Hub source delivery; the root agent separately owns Commander publication and any reviewed database transaction. This change makes no database writes, closes no room or tournament, creates no payout, adds no schedule, and changes no tournament admission rule.

Owned worktree: `/dev/shm/cfae5488b25b-hub-room-health`; branch `preview/commander-room-health-20261209`. The starting source was `acba882c25ba39e136ca321c93f69a0347609eed`. Protected main advanced to `c305aa7356c13f4d5d925bf360b6e443f6c4559d`; the owned branch fast-forwarded cleanly, preserving the concurrent training delivery. None of that revision's application changes is part of this patch.

## Cause And Maintained Correction

`loadCommanderRoomHealth` used `commander_venue_settings.updated_at` to decide whether a business day had been open for twenty hours. That column records any settings edit. A recent unrelated save could hide an old opening, while an old settings edit could falsely age a newly opened room. The old wording counted room flags as "days," and treated clock inactivity as proof of an event's outcome.

Commander Open Day records `opened_at` and `business_date` in `desk_customization.tc_config.last_open_day`. The digest now reads that installed canonical record and keeps the existing twenty-hour threshold. It preserves the recorded business date rather than deriving a date from UTC or a settings timestamp. The explicit `room_open` boolean owns the room state. The installed nested `room_status` alias is a fallback only when that boolean is null; a stale alias cannot reopen an explicitly closed room.

Missing opening records, invalid timestamps, timestamps without a timezone, future openings, and invalid business dates remain visible as explicit review issues. No fallback changes a timestamp or guesses an age. The existing `days_left_open` venue-ID list remains available; `open_days_overdue` adds the opening/date evidence, and `open_days_unknown` identifies the missing or invalid part.

The attention title now distinguishes rooms open over twenty hours from open rooms without a valid opening record. Live events with twelve hours of clock inactivity are described as needing result review. Their status, entries, cash receipts, settlement, and existing review workflow remain unchanged. The existing assembly still raises one non-dispatched attention item only when the read succeeds and reports an issue.

## Operational Evidence Boundary

Read-only production inspection reproduced nine inactive live events and three open room flags. Two disabled QA rooms have canonical opening records and no current occupants or live operations. The public room lacks a canonical opening record. Those facts are inputs to the separate finite operational repair, not authority to manufacture a day-close report.

Maintained seed sources strongly match the Friday Freezeout and the room's old session batch: `scripts/seed-live-tournament.js` and `scripts/seed-jaqk-full-room.js`. Their distinct backdated timestamps, configuration, entry batch, and simulated elimination details agree with recorded data. Later edits exist, and the retained audit history begins after those edits. The other two event producers were not located by exact name, description, or UUID. No event outcome is inferred from that incomplete history. This patch deliberately keeps unresolved state visible.

## Regression Protection And Verification

- Original room-health baseline: 3 tests passed.
- New regressions against the original implementation: 5 failed and 2 passed. They reproduced both wrong-age directions, unknown records, the open-status alias, and misleading outcome wording.
- Corrected room-health suite: 8 tests passed, including the existing-workflow execution contract. The fake query respects selected columns and filters, so omitting the canonical record cannot accidentally pass.
- All directly affected digest suites, including the existing daily-digest renderer/loader tests: 100 tests passed, zero skips. Command: `node --test __tests__/digest-*.test.mjs __tests__/daily-digest.test.mjs`.
- Both changed native modules passed `node --check`.
- `.github/workflows/build-safety-gate.yml` now executes the room-health suite in the existing required safety job. No existing check or assertion is removed or weakened.
- The private locked install completed with 1,192 packages. An initial sparse checkout omitted the maintained `.npmrc`; materializing that unchanged file restored the repository's existing install configuration. No package, lockfile, shared dependency, or credential configuration was changed.

Normal exact-candidate hooks, protected CI, squash merge, the existing `hub-vanguard` Vercel Git source build, and production identity/read-only behavior proof remain required before this delivery is complete. Verification must not invoke outward digest publication, email, or SMS. Final provider evidence belongs in this delivery's PR record.

During PR 3821 review, before merge, the connected Commander writer/consumer review found an older Open Day reader also allowed a stale alias to override an explicit false boolean. That reader is corrected separately in Commander. This Hub query now honors the boolean first. The strengthened regression first failed with actual overdue rooms `[1, 2, 4]` versus expected `[2, 4]`, proving the stale alias incorrectly reopened room 1. It then covers explicit false plus open alias, explicit true plus closed alias, and null or absent booleans plus open alias. All 100 affected digest tests passed again with zero skips after this correction. No review record or timestamp is rewritten to hide an issue.

After the root agent's separately reviewed eight-record cleanup, a fresh read-only production snapshot at `2026-12-09T20:44:54.719240Z` was passed through the actual application helper. It returned exactly three events needing result review, zero overdue dated openings, one open room (1996) with `missing_opening_record`, zero stranded seats, and total four. The title was `Club Commander rooms: 3 events need result review; 1 open room has no valid opening record`. No outward digest, email, or SMS was invoked. Input SHA-256: `75307fee183f5b179ba0b886d76210c865cd83498f7038897aae4f6bf15f3436`; application helper SHA-256: `04974c37579b410e568736b016e45a478422308fd3cab44ecd764ee238c58efa`. This proves the corrected assembly on those actual records; production publication is a separate required result.

## Reference Receipt

Full portable policies were freshly emitted and read at `2026-12-09T20:55:57.567Z` after interruption, together with `AGENTS.md`, `CLAUDE.md`, `AGENT-PLAYBOOK.md`, `PUBLISHING.md`, path instructions, the parent checkpoint, and directly affected lifecycle source. This is a Linux host. Policy version 2.9; manifest `e78254a8d7b401b5e9f8fdcefa1f6f36088fa1a7128e1c2d18622c2a952ac2cb`.

- OWNER: `f5633d1b9e2b3d3ad7f30dea9e89691ec3044e05ff68471e7d9d8de36e079256`
- OPERATING: `a8bc3c04dce3354ebdd51a89c0b7d715af3344edcc794d33f6b3ad64506961d5`
- HARDENING: `d5fc451ce5caf6d6b5e64597a13883e1246581678fe53c962339d0a66136993e`
- INDEX: `adce89c3f838f2f373cd504a00329d53906404d1dd42a647f672af6c16f95555`
